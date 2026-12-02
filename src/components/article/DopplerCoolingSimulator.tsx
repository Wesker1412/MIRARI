import React, { useEffect, useMemo, useRef, useState } from 'react';

// 鈉原子 (23Na D2 線) 實測物理常數
const M_NA = 3.8175e-26; // kg
const K_B = 1.380649e-23; // J/K
const HBAR = 1.0545718e-34; // J·s
const LAMBDA_NA = 589.0e-9; // m
const K_WAVE = (2 * Math.PI) / LAMBDA_NA; // ~1.0667e7 m^-1
const GAMMA_NA = 2 * Math.PI * 9.795e6; // ~6.154e7 rad/s
const V_GAMMA = GAMMA_NA / K_WAVE; // ~5.769 m/s (自然線寬對應都卜勒速度尺度)
const V_RECOIL = (HBAR * K_WAVE) / M_NA; // ~0.02946 m/s
const A_MAX = (HBAR * K_WAVE * GAMMA_NA) / (2 * M_NA); // ~9.065e5 m/s^2
const T_DOPPLER_UK = ((HBAR * GAMMA_NA) / (2 * K_B)) * 1e6; // ~235.0 μK

const N_ATOMS = 160;
const HALF_BOX_MM = 5.0; // 相空間視窗 [-5 mm, +5 mm]
const V_MAX_VIEW = 15.0; // m/s 顯示範圍
const DT_STEP = 2.0e-6; // 2 μs 物理推進步長

interface AtomState {
  x: Float64Array; // m
  v: Float64Array; // m/s
  flash: Float32Array; // 光子散射閃光強度
  timeUs: number;
  tempHistory: { tUs: number; tempUk: number }[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianPair(rng: () => number): [number, number] {
  const u1 = Math.max(1e-9, rng());
  const u2 = rng();
  const mag = Math.sqrt(-2 * Math.log(u1));
  return [mag * Math.cos(2 * Math.PI * u2), mag * Math.sin(2 * Math.PI * u2)];
}

function createInitialEnsemble(vWidth: number, seed: number): AtomState {
  const rng = mulberry32(seed);
  const x = new Float64Array(N_ATOMS);
  const v = new Float64Array(N_ATOMS);
  const flash = new Float32Array(N_ATOMS);

  let vSqSum = 0;
  for (let i = 0; i < N_ATOMS; i++) {
    const [g1, g2] = gaussianPair(rng);
    x[i] = g1 * 1.4e-3; // 初始雲團標準差 1.4 mm
    v[i] = Math.max(-V_MAX_VIEW * 0.95, Math.min(V_MAX_VIEW * 0.95, g2 * vWidth));
    vSqSum += v[i] * v[i];
  }
  const initTempUk = ((M_NA * (vSqSum / N_ATOMS)) / K_B) * 1e6;

  return {
    x,
    v,
    flash,
    timeUs: 0,
    tempHistory: [{ tUs: 0, tempUk: initTempUk }],
  };
}

function lorentzScat(deltaGamma: number, s0: number, u: number): { rPlus: number; rMinus: number } {
  const detPlus = deltaGamma - u; // +k 光束在原子參考系看來：速度 +v 引起紅移，使有效失諧降為 Δ - kv
  const detMinus = deltaGamma + u; // -k 光束在原子參考系看來：迎面而來引起藍移，使有效失諧變為 Δ + kv
  const rPlus = (GAMMA_NA * 0.5 * s0) / (1 + s0 + 4 * detPlus * detPlus);
  const rMinus = (GAMMA_NA * 0.5 * s0) / (1 + s0 + 4 * detMinus * detMinus);
  return { rPlus, rMinus };
}

interface AtomMetrics {
  timeUs: number;
  vRms: number;
  tempUk: number;
  trappedPct: number;
}

function computeAtomMetrics(st: AtomState): AtomMetrics {
  let vSqSum = 0;
  let inMolassesCount = 0;
  for (let i = 0; i < N_ATOMS; i++) {
    const vi = st.v[i];
    vSqSum += vi * vi;
    if (Math.abs(vi) < 1.2) inMolassesCount++;
  }
  const vRms = Math.sqrt(vSqSum / N_ATOMS);
  const tempUk = ((M_NA * (vSqSum / N_ATOMS)) / K_B) * 1e6;
  return {
    timeUs: st.timeUs,
    vRms,
    tempUk,
    trappedPct: (inMolassesCount / N_ATOMS) * 100,
  };
}

export const DopplerCoolingSimulator: React.FC = () => {
  const [deltaGamma, setDeltaGamma] = useState<number>(-0.5);
  const [s0, setS0] = useState<number>(0.45);
  const [vInit, setVInit] = useState<number>(6.5);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [seedCounter, setSeedCounter] = useState<number>(2026);
  const [metrics, setMetrics] = useState<AtomMetrics>(() => ({
    timeUs: 0,
    vRms: 6.5,
    tempUk: ((M_NA * 6.5 * 6.5) / K_B) * 1e6,
    trappedPct: 14,
  }));

  const ensembleRef = useRef<AtomState>(createInitialEnsemble(6.5, 2026));
  const rngRef = useRef<() => number>(mulberry32(9917));
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const resetEnsemble = (newVInit = vInit) => {
    const nextSeed = seedCounter + 17;
    setSeedCounter(nextSeed);
    const fresh = createInitialEnsemble(newVInit, nextSeed);
    ensembleRef.current = fresh;
    setMetrics(computeAtomMetrics(fresh));
  };

  // 實時物理推進 (Langevin 光學黏膠模擬)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;

    const stepPhysics = () => {
      const st = ensembleRef.current;
      const rng = rngRef.current;
      const halfBoxM = HALF_BOX_MM * 1e-3;

      // 每幀推進 6 個 2 μs 子步（共 12 μs 物理時間）
      const subSteps = 6;
      for (let step = 0; step < subSteps; step++) {
        for (let i = 0; i < N_ATOMS; i++) {
          const u = st.v[i] / V_GAMMA;
          const { rPlus, rMinus } = lorentzScat(deltaGamma, s0, u);
          const accel = V_RECOIL * (rPlus - rMinus);
          // 1D 等效反衝動量擴散係數 D_v = v_r^2 * (R_+ + R_-)，在最佳紅失諧 Δ=-0.5Γ, s0<<1 下恰收斂至 T_D = ħΓ/(2k_B)
          const dvNoiseStd = V_RECOIL * Math.sqrt((rPlus + rMinus) * DT_STEP);
          const [g1] = gaussianPair(rng);

          let nextV = st.v[i] + accel * DT_STEP + dvNoiseStd * g1;
          // 限幅避免藍失諧炸開時數值溢位
          if (nextV > 32) nextV = 32;
          if (nextV < -32) nextV = -32;

          let nextX = st.x[i] + nextV * DT_STEP;
          if (nextX > halfBoxM) nextX -= 2 * halfBoxM;
          if (nextX < -halfBoxM) nextX += 2 * halfBoxM;

          st.v[i] = nextV;
          st.x[i] = nextX;
          if (step === 0) {
            const pScat = Math.min(1, (rPlus + rMinus) * DT_STEP * 0.04);
            st.flash[i] = Math.max(st.flash[i] * 0.78, rng() < pScat ? 1.0 : 0);
          }
        }
        st.timeUs += DT_STEP * 1e6;
      }

      // 紀錄溫度歷史
      let vSqSum = 0;
      for (let i = 0; i < N_ATOMS; i++) {
        vSqSum += st.v[i] * st.v[i];
      }
      const tempUk = ((M_NA * (vSqSum / N_ATOMS)) / K_B) * 1e6;
      st.tempHistory.push({ tUs: st.timeUs, tempUk });
      if (st.tempHistory.length > 220) {
        st.tempHistory.shift();
      }

      setMetrics(computeAtomMetrics(st));
      rafId = requestAnimationFrame(stepPhysics);
    };

    rafId = requestAnimationFrame(stepPhysics);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, deltaGamma, s0]);

  // 理論平衡溫度預測（僅於紅失諧 Δ < 0 成立）
  const theoreticalTempUk = useMemo(() => {
    if (deltaGamma >= -0.02) return Infinity;
    return T_DOPPLER_UK * ((1 + s0 + 4 * deltaGamma * deltaGamma) / (4 * Math.abs(deltaGamma)));
  }, [deltaGamma, s0]);

  // 繪製 Canvas
  useEffect(() => {
    void metrics.timeUs;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const st = ensembleRef.current;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#020617');
    bg.addColorStop(1, '#091122');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // ─── 左側面板：對射雷射與原子相空間 (x, v) ───
    const lx = 48;
    const ly = 42;
    const lw = 388;
    const lh = H - 86;

    // 對射雷射光束視覺背景（紅失諧偏暖琥珀紅，藍失諧偏冰藍）
    const isBlue = deltaGamma > 0;
    const beamColor = isBlue ? 'rgba(56, 189, 248, 0.10)' : 'rgba(245, 158, 11, 0.10)';
    ctx.fillStyle = beamColor;
    ctx.fillRect(lx, ly + lh * 0.2, lw, lh * 0.6);

    // 速度零線
    const midY = ly + lh / 2;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(lx, midY);
    ctx.lineTo(lx + lw, midY);
    ctx.stroke();

    // 共振捕獲速度帶 v = ± |Δ|/k
    const vCap = Math.abs(deltaGamma) * V_GAMMA;
    if (vCap < V_MAX_VIEW) {
      const dyCap = (vCap / V_MAX_VIEW) * (lh / 2);
      ctx.strokeStyle = isBlue ? 'rgba(56, 189, 248, 0.45)' : 'rgba(52, 211, 153, 0.45)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(lx, midY - dyCap);
      ctx.lineTo(lx + lw, midY - dyCap);
      ctx.moveTo(lx, midY + dyCap);
      ctx.lineTo(lx + lw, midY + dyCap);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.strokeRect(lx, ly, lw, lh);

    // 對射光子流箭頭
    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = isBlue ? '#7dd3fc' : '#fbbf24';
    ctx.textAlign = 'left';
    ctx.fillText('→ +k 光束 (ω_L)', lx + 8, ly + 18);
    ctx.textAlign = 'right';
    ctx.fillText('← −k 光束 (ω_L)', lx + lw - 8, ly + lh - 10);

    // 繪製 160 顆原子在 (x, v) 相空間的位置
    const halfBoxM = HALF_BOX_MM * 1e-3;
    for (let i = 0; i < N_ATOMS; i++) {
      const px = lx + ((st.x[i] + halfBoxM) / (2 * halfBoxM)) * lw;
      const vClamped = Math.max(-V_MAX_VIEW, Math.min(V_MAX_VIEW, st.v[i]));
      const py = midY - (vClamped / V_MAX_VIEW) * (lh / 2);

      const speedRatio = Math.min(1, Math.abs(st.v[i]) / 8.0);
      const flash = st.flash[i];
      if (flash > 0.25) {
        ctx.fillStyle = `rgba(253, 224, 71, ${0.35 * flash})`;
        ctx.beginPath();
        ctx.arc(px, py, 6.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle =
        speedRatio < 0.16
          ? '#34d399'
          : isBlue
            ? '#f43f5e'
            : `rgb(${Math.round(56 + 195 * speedRatio)}, ${Math.round(211 - 95 * speedRatio)}, ${Math.round(248 - 170 * speedRatio)})`;
      ctx.beginPath();
      ctx.arc(px, py, 2.7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('A. 原子群相空間演化 (x, v_x) 與黏膠坍縮', lx, ly - 16);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`+${V_MAX_VIEW}`, lx - 6, ly + 8);
    ctx.fillText('0', lx - 6, midY + 4);
    ctx.fillText(`-${V_MAX_VIEW}`, lx - 6, ly + lh + 4);
    ctx.textAlign = 'center';
    ctx.fillText(`位置 x (±${HALF_BOX_MM} mm)   |   縱軸：速度 v_x (m/s)`, lx + lw / 2, H - 14);

    // ─── 右上圖：都卜勒輻射壓阻力曲線 F(v) 與即時速度分佈直方圖 ───
    const rx = 492;
    const ry1 = 42;
    const rw = W - rx - 22;
    const rh1 = 165;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.strokeRect(rx, ry1, rw, rh1);

    // 速度直方圖背景
    const nBins = 36;
    const bins = new Int32Array(nBins);
    let maxBin = 1;
    for (let i = 0; i < N_ATOMS; i++) {
      const idx = Math.floor(((st.v[i] + V_MAX_VIEW) / (2 * V_MAX_VIEW)) * nBins);
      if (idx >= 0 && idx < nBins) {
        bins[idx]++;
        if (bins[idx] > maxBin) maxBin = bins[idx];
      }
    }
    const binW = rw / nBins;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    for (let b = 0; b < nBins; b++) {
      const bh = (bins[b] / Math.max(12, maxBin)) * (rh1 * 0.82);
      ctx.fillRect(rx + b * binW + 0.5, ry1 + rh1 - bh, Math.max(1, binW - 1), bh);
    }

    // 畫 F(v) 曲線 (中心線 y = ry1 + rh1/2)
    const fMidY = ry1 + rh1 / 2;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(rx, fMidY);
    ctx.lineTo(rx + rw, fMidY);
    ctx.moveTo(rx + rw / 2, ry1);
    ctx.lineTo(rx + rw / 2, ry1 + rh1);
    ctx.stroke();

    ctx.strokeStyle = isBlue ? '#fb7185' : '#34d399';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    const fScale = A_MAX * 0.85;
    for (let k = 0; k <= 120; k++) {
      const vVal = -V_MAX_VIEW + (k / 120) * (2 * V_MAX_VIEW);
      const u = vVal / V_GAMMA;
      const { rPlus, rMinus } = lorentzScat(deltaGamma, s0, u);
      const accel = V_RECOIL * (rPlus - rMinus);
      const px = rx + (k / 120) * rw;
      const py = fMidY - Math.max(-1, Math.min(1, accel / fScale)) * (rh1 * 0.42);
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('B. 都卜勒淨力 F(v) 與即時速度分佈直方圖', rx, ry1 - 16);
    ctx.fillStyle = isBlue ? '#fda4af' : '#6ee7b7';
    ctx.font = '10px sans-serif';
    ctx.fillText(
      isBlue ? '藍失諧：正斜率反推加速（加熱）' : '紅失諧：負斜率黏膠阻尼 F ≈ −αv',
      rx + 8,
      ry1 + 16
    );

    // ─── 右下圖：有效溫度 T(t) 對數收斂曲線與都卜勒極限 T_D ───
    const ry2 = ry1 + rh1 + 38;
    const rh2 = H - ry2 - 44;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.strokeRect(rx, ry2, rw, rh2);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('C. 有效溫度演化 T(t)（對數尺度）vs 都卜勒極限', rx, ry2 - 12);

    const logMin = Math.log10(80); // 80 μK
    const logMax = Math.log10(300000); // 300 mK
    const toTempY = (tUk: number) => {
      const clamped = Math.max(80, Math.min(300000, tUk));
      const frac = (Math.log10(clamped) - logMin) / (logMax - logMin);
      return ry2 + rh2 - frac * rh2;
    };

    // 都卜勒極限基準線 235 μK
    const tdY = toTempY(T_DOPPLER_UK);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(rx, tdY);
    ctx.lineTo(rx + rw, tdY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#fcd34d';
    ctx.font = '10px sans-serif';
    ctx.fillText(`T_D = ħΓ/2k_B ≈ ${T_DOPPLER_UK.toFixed(0)} μK`, rx + 8, tdY - 5);

    // 溫度曲線
    if (st.tempHistory.length > 1) {
      const tStart = st.tempHistory[0].tUs;
      const tSpan = Math.max(120, st.tempHistory[st.tempHistory.length - 1].tUs - tStart);
      ctx.strokeStyle = isBlue ? '#fb7185' : '#38bdf8';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      st.tempHistory.forEach((pt, idx) => {
        const px = rx + ((pt.tUs - tStart) / tSpan) * rw;
        const py = toTempY(pt.tempUk);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('100 mK', rx - 4, toTempY(100000) + 4);
    ctx.fillText('1 mK', rx - 4, toTempY(1000) + 4);
    ctx.fillText('100 μK', rx - 4, toTempY(100) + 4);
    ctx.textAlign = 'center';
    ctx.fillText(`累計照射時間 t = ${metrics.timeUs.toFixed(0)} μs`, rx + rw / 2, H - 14);
  }, [deltaGamma, s0, metrics.timeUs]);

  const formattedTemp =
    metrics.tempUk >= 1000
      ? `${(metrics.tempUk / 1000).toFixed(2)} mK`
      : `${metrics.tempUk.toFixed(0)} μK`;

  const formattedTheoryTemp =
    !Number.isFinite(theoreticalTempUk)
      ? '∞ (失穩加熱)'
      : theoreticalTempUk >= 1000
        ? `${(theoreticalTempUk / 1000).toFixed(2)} mK`
        : `${theoreticalTempUk.toFixed(0)} μK`;

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-sky-300">
              雷射都卜勒冷卻與一維光學黏膠相空間模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              以鈉原子（²³Na D₂ 線，λ = 589 nm）為例，即時模擬光子動量阻尼與自發輻射反衝加熱之動態平衡
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              deltaGamma > 0.02
                ? 'border-rose-500/45 bg-rose-950/60 text-rose-300'
                : Math.abs(deltaGamma + 0.5) < 0.15 && s0 < 0.8
                  ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
                  : 'border-amber-500/45 bg-amber-950/60 text-amber-300'
            }`}
          >
            {deltaGamma > 0.02
              ? '藍失諧 (Δ > 0)：加速加熱爆散'
              : Math.abs(deltaGamma + 0.5) < 0.15 && s0 < 0.8
                ? '最佳紅失諧 (Δ = −Γ/2)：逼近都卜勒極限'
                : '紅失諧黏膠冷卻中'}
          </span>
        </div>

        {/* 預設按鈕 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setDeltaGamma(-0.5);
              setS0(0.45);
              resetEnsemble(6.5);
              setIsPlaying(true);
            }}
            className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1.5 font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            最佳紅失諧 (Δ = −0.5Γ)
          </button>
          <button
            type="button"
            onClick={() => {
              setDeltaGamma(-1.6);
              setS0(0.6);
              resetEnsemble(10.5);
              setIsPlaying(true);
            }}
            className="rounded-lg border border-sky-500/40 bg-sky-950/40 px-2.5 py-1.5 font-medium text-sky-300 hover:bg-sky-900/50"
          >
            大失諧寬速度捕獲
          </button>
          <button
            type="button"
            onClick={() => {
              setDeltaGamma(-0.5);
              setS0(3.2);
              resetEnsemble(6.5);
              setIsPlaying(true);
            }}
            className="rounded-lg border border-amber-500/40 bg-amber-950/40 px-2.5 py-1.5 font-medium text-amber-300 hover:bg-amber-900/50"
          >
            強雷射功率展寬 (s₀ = 3.2)
          </button>
          <button
            type="button"
            onClick={() => {
              setDeltaGamma(0.5);
              setS0(0.6);
              resetEnsemble(2.5);
              setIsPlaying(true);
            }}
            className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-1.5 font-medium text-rose-300 hover:bg-rose-900/50"
          >
            誤切藍失諧 (Δ = +0.5Γ)
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="rounded-lg border border-cyan-500/50 bg-cyan-950/50 px-2.5 py-1.5 font-semibold text-cyan-300 hover:bg-cyan-900/50"
          >
            {isPlaying ? '⏸ 暫停射線' : '▶ 繼續照射'}
          </button>
          <button
            type="button"
            onClick={() => resetEnsemble(vInit)}
            className="rounded-lg border border-slate-600 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
          >
            ↺ 重新注入熱原子雲
          </button>
        </div>
      </div>

      {/* 主畫布 */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
        <canvas
          ref={canvasRef}
          width={920}
          height={430}
          className="block w-full h-auto rounded-lg"
        />
      </div>

      {/* 指標卡 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">當前原子雲有效溫度</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            {formattedTemp}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">理論平衡溫度 (含 s₀)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {formattedTheoryTemp}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">均方根速度 v_rms</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {metrics.vRms.toFixed(2)} m/s
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">黏膠窄峰佔比 (|v|&lt;1.2)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-purple-300">
            {metrics.trappedPct.toFixed(0)}%
          </div>
        </div>
      </div>

      {/* 滑桿控制 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">雷射失諧量 Δ / Γ</span>
            <span className="font-mono font-bold text-amber-300">
              {deltaGamma >= 0 ? `+${deltaGamma.toFixed(2)}` : deltaGamma.toFixed(2)} Γ
            </span>
          </div>
          <input
            type="range"
            min={-2.5}
            max={1.2}
            step={0.05}
            value={deltaGamma}
            onChange={(e) => setDeltaGamma(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>−2.5 Γ (紅失諧)</span>
            <span>−0.5 Γ</span>
            <span>+1.2 Γ (藍失諧)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">單束飽和參數 s₀ = I / I_sat</span>
            <span className="font-mono font-bold text-sky-300">{s0.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={4.0}
            step={0.05}
            value={s0}
            onChange={(e) => setS0(parseFloat(e.target.value))}
            className="mt-2 w-full accent-sky-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.10 (低功率)</span>
            <span>4.00 (強功率展寬)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">注入初速寬度 σ_v</span>
            <span className="font-mono font-bold text-emerald-300">{vInit.toFixed(1)} m/s</span>
          </div>
          <input
            type="range"
            min={2.0}
            max={12.0}
            step={0.5}
            value={vInit}
            onChange={(e) => {
              const nextV = parseFloat(e.target.value);
              setVInit(nextV);
              resetEnsemble(nextV);
            }}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>2.0 m/s (預減速)</span>
            <span>12.0 m/s (高溫尾)</span>
          </div>
        </div>
      </div>

      {/* 模型邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：本模擬器採一維雙能階半經典 Langevin 近似（以鈉原子 ²³Na D₂ 線自然線寬 Γ/2π ≈ 9.8 MHz、λ = 589 nm、都卜勒極限 T_D ≈ 235 μK 為參數基準），忽略多能階塞曼簡併引起之偏振梯度（Sisyphus）亞都卜勒冷卻機制、駐波受激偶極力及原子間碰撞重吸收效應。
        </p>
      </div>
    </div>
  );
};
