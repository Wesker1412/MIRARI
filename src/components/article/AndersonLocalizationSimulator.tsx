import React, { useState, useEffect, useRef, useMemo } from 'react';

const N_SITES = 161;
const CENTER_SITE = 80;
const DT = 0.15;
const T_HOP = 1.0;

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

interface EvolutionSnapshot {
  times: number[];
  sigmas: number[];
  ballisticRef: number[];
  prob: Float64Array;
  potential: Float64Array;
  psiRe: Float64Array;
  psiIm: Float64Array;
  norm: number;
  sigmaNow: number;
  ipr: number;
  nEff: number;
  currentTime: number;
}

function generatePotential(disorderW: number, seed: number): Float64Array {
  const V = new Float64Array(N_SITES);
  if (disorderW <= 0) return V;
  const rng = mulberry32(seed);
  for (let i = 0; i < N_SITES; i++) {
    V[i] = (rng() - 0.5) * disorderW;
  }
  return V;
}

function initWavepacket(k0: number, sigma0 = 4.5): { re: Float64Array; im: Float64Array } {
  const re = new Float64Array(N_SITES);
  const im = new Float64Array(N_SITES);
  let normSq = 0;
  for (let n = 0; n < N_SITES; n++) {
    const dx = n - CENTER_SITE;
    const env = Math.exp(-(dx * dx) / (4 * sigma0 * sigma0));
    const phase = k0 * dx;
    re[n] = env * Math.cos(phase);
    im[n] = env * Math.sin(phase);
    normSq += re[n] * re[n] + im[n] * im[n];
  }
  const invNorm = 1 / Math.sqrt(normSq);
  for (let n = 0; n < N_SITES; n++) {
    re[n] *= invNorm;
    im[n] *= invNorm;
  }
  return { re, im };
}

/**
 * 單步 Crank–Nicolson 么正時間推進：
 * (I + i*(dt/2)*H) ψ^{n+1} = (I - i*(dt/2)*H) ψ^n
 * 採用複數三對角 Thomas 演算法，精確保持 ∑|ψ_n|^2 = 1。
 */
function crankNicolsonStep(
  re: Float64Array,
  im: Float64Array,
  V: Float64Array,
  cPrimeRe: Float64Array,
  cPrimeIm: Float64Array,
  dPrimeRe: Float64Array,
  dPrimeIm: Float64Array,
  rhsRe: Float64Array,
  rhsIm: Float64Array
): void {
  const gamma = DT * 0.5;
  const off = -gamma * T_HOP; // 三對角矩陣 A 的上下副對角純虛部：a = c = i * off

  // 1. 計算右端項 rhs = (I - i*gamma*H) * psi
  for (let n = 0; n < N_SITES; n++) {
    const u = re[n];
    const v = im[n];
    const uLeft = n > 0 ? re[n - 1] : 0;
    const vLeft = n > 0 ? im[n - 1] : 0;
    const uRight = n < N_SITES - 1 ? re[n + 1] : 0;
    const vRight = n < N_SITES - 1 ? im[n + 1] : 0;

    const gv = gamma * V[n];
    const gt = gamma * T_HOP;
    rhsRe[n] = u + gv * v - gt * (vLeft + vRight);
    rhsIm[n] = v - gv * u + gt * (uLeft + uRight);
  }

  // 2. Thomas 演算法前向消去 (A 主對角 b_n = 1 + i*gamma*V_n, 副對角 = i*off)
  const b0Re = 1.0;
  const b0Im = gamma * V[0];
  const b0Mag2 = b0Re * b0Re + b0Im * b0Im;
  // c'_0 = (0 + i*off) / (b0Re + i*b0Im)
  cPrimeRe[0] = (off * b0Im) / b0Mag2;
  cPrimeIm[0] = (off * b0Re) / b0Mag2;
  // d'_0 = rhs_0 / b_0
  dPrimeRe[0] = (rhsRe[0] * b0Re + rhsIm[0] * b0Im) / b0Mag2;
  dPrimeIm[0] = (rhsIm[0] * b0Re - rhsRe[0] * b0Im) / b0Mag2;

  for (let n = 1; n < N_SITES; n++) {
    // denom = b_n - a_n * c'_{n-1}, 其中 a_n = 0 + i*off
    const acRe = -off * cPrimeIm[n - 1];
    const acIm = off * cPrimeRe[n - 1];
    const denomRe = 1.0 - acRe;
    const denomIm = gamma * V[n] - acIm;
    const denomMag2 = denomRe * denomRe + denomIm * denomIm;

    if (n < N_SITES - 1) {
      cPrimeRe[n] = (off * denomIm) / denomMag2;
      cPrimeIm[n] = (off * denomRe) / denomMag2;
    }

    // num = rhs_n - a_n * d'_{n-1}
    const adRe = -off * dPrimeIm[n - 1];
    const adIm = off * dPrimeRe[n - 1];
    const numRe = rhsRe[n] - adRe;
    const numIm = rhsIm[n] - adIm;
    dPrimeRe[n] = (numRe * denomRe + numIm * denomIm) / denomMag2;
    dPrimeIm[n] = (numIm * denomRe - numRe * denomIm) / denomMag2;
  }

  // 3. 回代求得新波函數
  re[N_SITES - 1] = dPrimeRe[N_SITES - 1];
  im[N_SITES - 1] = dPrimeIm[N_SITES - 1];
  for (let n = N_SITES - 2; n >= 0; n--) {
    const cxRe = cPrimeRe[n] * re[n + 1] - cPrimeIm[n] * im[n + 1];
    const cxIm = cPrimeRe[n] * im[n + 1] + cPrimeIm[n] * re[n + 1];
    re[n] = dPrimeRe[n] - cxRe;
    im[n] = dPrimeIm[n] - cxIm;
  }
}

function measureWavepacket(re: Float64Array, im: Float64Array): {
  prob: Float64Array;
  norm: number;
  sigma: number;
  ipr: number;
} {
  const prob = new Float64Array(N_SITES);
  let norm = 0;
  let meanN = 0;
  let ipr = 0;
  for (let n = 0; n < N_SITES; n++) {
    const p = re[n] * re[n] + im[n] * im[n];
    prob[n] = p;
    norm += p;
    meanN += n * p;
    ipr += p * p;
  }
  meanN /= Math.max(1e-12, norm);
  let varN = 0;
  for (let n = 0; n < N_SITES; n++) {
    const d = n - meanN;
    varN += d * d * prob[n];
  }
  return {
    prob,
    norm,
    sigma: Math.sqrt(varN / Math.max(1e-12, norm)),
    ipr,
  };
}

function simulateToSteps(
  disorderW: number,
  k0: number,
  seed: number,
  totalSteps: number
): EvolutionSnapshot {
  const potential = generatePotential(disorderW, seed);
  const { re, im } = initWavepacket(k0);
  const cPrimeRe = new Float64Array(N_SITES);
  const cPrimeIm = new Float64Array(N_SITES);
  const dPrimeRe = new Float64Array(N_SITES);
  const dPrimeIm = new Float64Array(N_SITES);
  const rhsRe = new Float64Array(N_SITES);
  const rhsIm = new Float64Array(N_SITES);

  const times: number[] = [0];
  const m0 = measureWavepacket(re, im);
  const sigmas: number[] = [m0.sigma];
  const ballisticRef: number[] = [m0.sigma];

  // 一維緊束縛群速度色散寬度參考：σ_ballistic(t) ≈ sqrt(σ0^2 + (v_rms * t)^2)
  const vRms = Math.sqrt(2) * T_HOP * Math.cos(0) * 0.45 + 1.15;

  for (let step = 1; step <= totalSteps; step++) {
    crankNicolsonStep(
      re,
      im,
      potential,
      cPrimeRe,
      cPrimeIm,
      dPrimeRe,
      dPrimeIm,
      rhsRe,
      rhsIm
    );
    if (step % 4 === 0 || step === totalSteps) {
      const t = step * DT;
      const m = measureWavepacket(re, im);
      times.push(t);
      sigmas.push(m.sigma);
      ballisticRef.push(Math.sqrt(m0.sigma * m0.sigma + Math.pow(vRms * t, 2)));
    }
  }

  const mFinal = measureWavepacket(re, im);
  return {
    times,
    sigmas,
    ballisticRef,
    prob: mFinal.prob,
    potential,
    psiRe: re,
    psiIm: im,
    norm: mFinal.norm,
    sigmaNow: mFinal.sigma,
    ipr: mFinal.ipr,
    nEff: mFinal.ipr > 1e-12 ? 1 / mFinal.ipr : N_SITES,
    currentTime: totalSteps * DT,
  };
}

export const AndersonLocalizationSimulator: React.FC = () => {
  const [disorderW, setDisorderW] = useState<number>(2.4);
  const [k0, setK0] = useState<number>(0.0);
  const [seed, setSeed] = useState<number>(20261123);
  const [logScale, setLogScale] = useState<boolean>(false);
  const [simSteps, setSimSteps] = useState<number>(180); // 預設已演化 t = 27.0 ℏ/t，靜態畫面即呈現局域化與擴散對比
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const waveCanvasRef = useRef<HTMLCanvasElement>(null);
  const spreadCanvasRef = useRef<HTMLCanvasElement>(null);

  const snapshot = useMemo(
    () => simulateToSteps(disorderW, k0, seed, simSteps),
    [disorderW, k0, seed, simSteps]
  );

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      setSimSteps((prev) => {
        if (prev >= 320) {
          setIsPlaying(false);
          return 320;
        }
        return prev + 2;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // 左側畫布：一維晶格機率密度 |ψ_n|^2（線性或對數尺度）與隨機位能 V_n
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    const padL = 48;
    const padR = 18;
    const padT = 46;
    const potH = 68;
    const waveTop = padT + potH + 22;
    const waveH = H - waveTop - 34;
    const plotW = W - padL - padR;

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      logScale
        ? '對數尺度機率包絡 log₁₀|ψₙ|²（直線斜坡即指數局域化鐵證）'
        : '一維緊束縛晶格波包機率密度 |ψₙ(t)|² 與隨機位勢 Vₙ',
      16,
      24
    );

    const sx = (n: number) => padL + (n / (N_SITES - 1)) * plotW;

    // 1. 頂部隨機在位位勢 V_n
    const potMidY = padT + potH * 0.5;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, potMidY);
    ctx.lineTo(padL + plotW, potMidY);
    ctx.stroke();

    const maxV = Math.max(1.0, disorderW * 0.55);
    const barW = Math.max(1.5, plotW / N_SITES);
    for (let n = 0; n < N_SITES; n++) {
      const vVal = snapshot.potential[n];
      const barH = (vVal / maxV) * (potH * 0.44);
      ctx.fillStyle = vVal >= 0 ? 'rgba(251, 191, 36, 0.72)' : 'rgba(56, 189, 248, 0.72)';
      if (barH >= 0) ctx.fillRect(sx(n) - barW * 0.5, potMidY - barH, barW, barH);
      else ctx.fillRect(sx(n) - barW * 0.5, potMidY, barW, -barH);
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`隨機晶格位勢 Vₙ ∈ [−${(disorderW / 2).toFixed(1)}t, +${(disorderW / 2).toFixed(1)}t]`, padL, padT - 4);

    // 2. 下部機率密度圖
    ctx.fillStyle = '#0b1220';
    ctx.strokeStyle = '#1e293b';
    ctx.fillRect(padL, waveTop, plotW, waveH);
    ctx.strokeRect(padL, waveTop, plotW, waveH);

    // 原點中心參考線 n = CENTER_SITE
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(sx(CENTER_SITE), waveTop);
    ctx.lineTo(sx(CENTER_SITE), waveTop + waveH);
    ctx.stroke();
    ctx.setLineDash([]);

    if (!logScale) {
      let maxP = 0.02;
      for (let n = 0; n < N_SITES; n++) {
        if (snapshot.prob[n] > maxP) maxP = snapshot.prob[n];
      }
      const py = (p: number) => waveTop + waveH - 6 - (p / (maxP * 1.08)) * (waveH - 18);

      // 面積填充
      ctx.beginPath();
      ctx.moveTo(sx(0), waveTop + waveH - 6);
      for (let n = 0; n < N_SITES; n++) {
        ctx.lineTo(sx(n), py(snapshot.prob[n]));
      }
      ctx.lineTo(sx(N_SITES - 1), waveTop + waveH - 6);
      ctx.closePath();
      ctx.fillStyle =
        disorderW > 0.5 ? 'rgba(52, 211, 153, 0.25)' : 'rgba(56, 189, 248, 0.25)';
      ctx.fill();

      ctx.strokeStyle = disorderW > 0.5 ? '#34d399' : '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let n = 0; n < N_SITES; n++) {
        const x = sx(n);
        const y = py(snapshot.prob[n]);
        if (n === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(maxP.toFixed(3), padL - 5, waveTop + 14);
      ctx.fillText('0.000', padL - 5, waveTop + waveH - 6);
    } else {
      // 對數尺度 log10(|ψ_n|^2) ∈ [-10, -0.5]
      const minLog = -10;
      const maxLog = -0.5;
      const pyLog = (p: number) => {
        const lp = Math.max(minLog, Math.min(maxLog, Math.log10(Math.max(1e-12, p))));
        return waveTop + waveH - 6 - ((lp - minLog) / (maxLog - minLog)) * (waveH - 16);
      };

      [-2, -4, -6, -8].forEach((lv) => {
        const y = waveTop + waveH - 6 - ((lv - minLog) / (maxLog - minLog)) * (waveH - 16);
        ctx.strokeStyle = '#1e293b';
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        ctx.fillStyle = '#64748b';
        ctx.font = '10px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`10^${lv}`, padL - 4, y + 3);
      });

      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let n = 0; n < N_SITES; n++) {
        const x = sx(n);
        const y = pyLog(snapshot.prob[n]);
        if (n === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // X 軸格點刻度
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    [-80, -40, 0, 40, 80].forEach((offset) => {
      const idx = CENTER_SITE + offset;
      ctx.fillText(`${offset}`, sx(idx), waveTop + waveH + 14);
    });
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText('晶格位置 n − n₀ (單位：晶格常數 a)', padL + plotW / 2, waveTop + waveH + 28);
  }, [snapshot, disorderW, logScale]);

  // 右側畫布：波包寬度 σ(t) 時間演化對照（彈道 ∝ t vs 安德森局域化飽和）
  useEffect(() => {
    const canvas = spreadCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    const padL = 52;
    const padR = 20;
    const padT = 46;
    const padB = 46;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('波包均方根寬度 σ(t) 演化：彈道擴散 vs. 干涉停滯', 16, 24);

    const maxT = Math.max(30, snapshot.currentTime);
    const maxSig = Math.max(
      28,
      ...snapshot.sigmas,
      snapshot.ballisticRef[snapshot.ballisticRef.length - 1] * 0.85
    );

    const tx = (t: number) => padL + (t / maxT) * plotW;
    const sy = (s: number) => padT + plotH - (Math.min(maxSig, s) / maxSig) * plotH;

    // 網格
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    [0, 0.25, 0.5, 0.75, 1].forEach((f) => {
      const y = padT + plotH * (1 - f);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${(maxSig * f).toFixed(0)}a`, padL - 6, y + 3);
    });

    // 理想無序為零之彈道擴散參考曲線 (∝ t)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    snapshot.times.forEach((t, idx) => {
      const x = tx(t);
      const y = sy(snapshot.ballisticRef[idx]);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // 古典擴散參考曲線 σ(t) = sqrt(σ0^2 + 2 D t)
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
    ctx.setLineDash([2, 3]);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    snapshot.times.forEach((t, idx) => {
      const sDiff = Math.sqrt(4.5 * 4.5 + 14.0 * t);
      const x = tx(t);
      const y = sy(sDiff);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // 實測 Crank-Nicolson 量子波包寬度 σ(t)
    ctx.strokeStyle = disorderW > 0.5 ? '#34d399' : '#38bdf8';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    snapshot.times.forEach((t, idx) => {
      const x = tx(t);
      const y = sy(snapshot.sigmas[idx]);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // 標記當前時間點
    const lastX = tx(snapshot.currentTime);
    const lastY = sy(snapshot.sigmaNow);
    ctx.fillStyle = disorderW > 0.5 ? '#34d399' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(lastX, lastY, 5, 0, Math.PI * 2);
    ctx.fill();

    // 圖例
    ctx.textAlign = 'left';
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('--- 完美晶體彈道極限 (σ ∝ t)', padL + 10, padT + 16);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('··· 古典歐姆擴散參考 (σ ∝ √t)', padL + 10, padT + 32);
    ctx.fillStyle = disorderW > 0.5 ? '#34d399' : '#38bdf8';
    ctx.fillText('━━ 實時量子 Crank–Nicolson 解', padL + 10, padT + 48);

    // 軸標籤
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      `無因次演化時間 t (ℏ / t_hop)   |   當前 t = ${snapshot.currentTime.toFixed(1)}`,
      padL + plotW / 2,
      H - 12
    );
  }, [snapshot, disorderW]);

  const regimeText =
    disorderW < 0.05
      ? '無無序完美晶格：布洛赫波包彈道自由擴張'
      : disorderW < 1.5
        ? '弱無序區域：長局域長度 ξ 下的緩慢背散射局域'
        : '強無序安德森局域化：相消干涉將電子徹底鎖死於原地';

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* 標題與狀態列 */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              一維安德森局域化即時量子波包模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              以 Crank–Nicolson 么正三對角求解器即時推進 Hψₙ = −t(ψₙ₊₁+ψₙ₋₁) + Vₙψₙ，見證無序干涉如何鎖死擴散
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              disorderW < 0.05
                ? 'border-sky-500/45 bg-sky-950/60 text-sky-300'
                : disorderW < 1.5
                  ? 'border-amber-500/45 bg-amber-950/60 text-amber-300'
                  : 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
            }`}
          >
            {regimeText}
          </span>
        </div>

        {/* 預設與控制按鈕列 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setDisorderW(0.0);
              setSimSteps(140);
              setIsPlaying(false);
            }}
            className="rounded-lg border border-sky-600/40 bg-sky-950/40 px-2.5 py-1.5 font-medium text-sky-300 hover:bg-sky-900/50"
          >
            完美晶體 (W = 0)
          </button>
          <button
            type="button"
            onClick={() => {
              setDisorderW(1.2);
              setSimSteps(200);
              setIsPlaying(false);
            }}
            className="rounded-lg border border-amber-600/40 bg-amber-950/40 px-2.5 py-1.5 font-medium text-amber-300 hover:bg-amber-900/50"
          >
            弱無序 (W = 1.2t)
          </button>
          <button
            type="button"
            onClick={() => {
              setDisorderW(3.0);
              setSimSteps(200);
              setIsPlaying(false);
            }}
            className="rounded-lg border border-emerald-600/40 bg-emerald-950/40 px-2.5 py-1.5 font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            強安德森局域 (W = 3.0t)
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isPlaying && simSteps >= 320) setSimSteps(0);
              setIsPlaying((p) => !p);
            }}
            className="rounded-lg border border-cyan-500/50 bg-cyan-950/50 px-2.5 py-1.5 font-semibold text-cyan-300 hover:bg-cyan-900/50"
          >
            {isPlaying ? '⏸ 暫停演化' : '▶ 播放時間演化'}
          </button>

          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setSimSteps(0);
            }}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
          >
            ↺ 重設 t = 0
          </button>

          <button
            type="button"
            onClick={() => setLogScale((v) => !v)}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
              logScale
                ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-300'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {logScale ? '顯示：對數包絡 log₁₀|ψ|²' : '顯示：線性密度 |ψ|²'}
          </button>

          <button
            type="button"
            onClick={() => setSeed((s) => (s + 7919) % 10000000)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
          >
            🎲 隨機重抽雜質分佈
          </button>
        </div>
      </div>

      {/* 雙視圖 Canvas */}
      <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas
            ref={waveCanvasRef}
            width={560}
            height={360}
            className="block w-full h-auto rounded-lg"
          />
        </div>
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas
            ref={spreadCanvasRef}
            width={560}
            height={360}
            className="block w-full h-auto rounded-lg"
          />
        </div>
      </div>

      {/* 觀測讀數面板 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">波包均方根寬度 σ(t)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {snapshot.sigmaNow.toFixed(2)} a
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">有效參與格點數 1/IPR</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {snapshot.nEff.toFixed(1)} 格點
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">在位無序振幅 W / t</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-cyan-300">
            {disorderW.toFixed(1)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">么正機率守恆 ∑|ψₙ|²</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-slate-200">
            {snapshot.norm.toFixed(6)}
          </div>
        </div>
      </div>

      {/* 互動滑桿控制列 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">晶格在位無序強度 W / t</span>
            <span className="font-mono font-bold text-emerald-300">
              W = {disorderW.toFixed(1)} t
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={5.0}
            step={0.1}
            value={disorderW}
            onChange={(e) => setDisorderW(parseFloat(e.target.value))}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.0 (完美週期)</span>
            <span>2.5</span>
            <span>5.0 (強局域)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">初始波包波數 k₀ a</span>
            <span className="font-mono font-bold text-cyan-300">
              {k0.toFixed(2)} rad
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1.4}
            step={0.05}
            value={k0}
            onChange={(e) => setK0(parseFloat(e.target.value))}
            className="mt-2 w-full accent-cyan-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.0 (靜止展開)</span>
            <span>1.4 (高速右射)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">演化時間步數 t</span>
            <span className="font-mono font-bold text-amber-300">
              t = {(simSteps * DT).toFixed(1)} ℏ/t
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={320}
            step={4}
            value={simSteps}
            onChange={(e) => {
              setIsPlaying(false);
              setSimSteps(parseInt(e.target.value, 10));
            }}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.0</span>
            <span>24.0</span>
            <span>48.0</span>
          </div>
        </div>
      </div>

      {/* 模型邊界聲明 */}
      <div className="mt-4 space-y-2 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-300">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] text-slate-400">
          數值模型邊界註記：採單電子無交互作用之一維 161 格點緊束縛模型（Δt = 0.15 ℏ/t_hop，反射邊界條件）。依一維單參數標度理論，任何非零均勻無序 W &gt; 0 之所有本徵態在無限長鏈上皆呈指數局域化；若局域長度 ξ 超過目前 161 格點視窗（例如 W &lt; 0.6），有限尺度內波包會先抵達邊界反射。真實固體另需考量多體電子交互作用與熱聲子去相干。
        </p>
      </div>
    </div>
  );
};
