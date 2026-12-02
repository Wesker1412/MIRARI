import React, { useEffect, useMemo, useRef, useState } from 'react';

interface TimePoint {
  t: number;
  mFree: number;
  rFree: number;
  complex: number;
  protein: number;
  proteinCtrl: number;
  kMInstant: number;
}

interface SteadyPoint {
  kM: number;
  proteinReg: number;
  proteinCtrl: number;
  rFree: number;
}

// 生物化學動力學常數（無因次化類生理尺度：濃度 nM，時間 min）
const GAMMA_M = 0.08; // 自由 mRNA 基礎降解率 (min^-1)
const GAMMA_R = 0.04; // 自由 miRNA-RISC 基礎降解率 (min^-1，相對較穩定)
const GAMMA_C = 0.24; // mRNA-miRNA 雙體複合物降解率 (min^-1)
const BETA_RECYCLE = 0.25; // 複合物降解時 miRNA-RISC 再循環釋放比例 (0 = 完全共降解, 1 = 完全催化)
const K_OFF = 0.03; // 雙體解離率 (min^-1)
const K_P = 0.45; // 翻譯速率常數 (min^-1)
const GAMMA_P = 0.06; // 目標蛋白降解率 (min^-1)
const MAX_TIME = 120; // min

function deterministicBurst(t: number, enabled: boolean): number {
  if (!enabled) return 0;
  // 數個週期性亞閾值漏轉錄突波（模擬轉錄雜訊）
  const bursts = [
    { center: 20, width: 3.2, amp: 0.65 },
    { center: 52, width: 3.5, amp: 0.78 },
    { center: 84, width: 3.0, amp: 0.60 },
  ];
  let sum = 0;
  for (const b of bursts) {
    const dt = t - b.center;
    sum += b.amp * Math.exp(-(dt * dt) / (2 * b.width * b.width));
  }
  return sum;
}

/**
 * 計算給定參數下 miRNA-mRNA 滴定系統的精確穩態解
 * 利用複合物穩態關係 C_ss = (kOn * M * R) / (kOff + GAMMA_C)
 * 將 dM/dt = 0 與 dR/dt = 0 化簡為自由 mRNA 之單變數二次方程式並求正實根
 */
function solveSteadyState(
  kM: number,
  kR: number,
  kOn: number
): { mFree: number; rFree: number; complex: number; proteinReg: number; proteinCtrl: number } {
  const proteinCtrl = (K_P / (GAMMA_P * GAMMA_M)) * kM;
  if (kR <= 1e-9 || kOn <= 1e-9) {
    const mFree = kM / GAMMA_M;
    return {
      mFree,
      rFree: 0,
      complex: 0,
      proteinReg: proteinCtrl,
      proteinCtrl,
    };
  }

  // 設 alpha = kOn * GAMMA_C / (K_OFF + GAMMA_C) 為不可逆捕獲有效速率
  // 由複合物穩態與消耗平衡：
  // dM/dt = kM - GAMMA_M*M - alpha*M*R = 0  =>  R = (kM - GAMMA_M*M) / (alpha*M)
  // dR/dt = kR - GAMMA_R*R - (1 - BETA_RECYCLE)*alpha*M*R = 0
  const alpha = (kOn * GAMMA_C) / (K_OFF + GAMMA_C);
  const consumeFrac = 1 - BETA_RECYCLE;

  // 代入 R(M) 到 dR/dt = 0 乘以 alpha*M：
  // alpha*kR*M - GAMMA_R*(kM - GAMMA_M*M) - consumeFrac*alpha*M*(kM - GAMMA_M*M) = 0
  // 整理 M 的二次式: A*M^2 + B*M + C0 = 0
  const A = consumeFrac * alpha * GAMMA_M;
  const B = alpha * kR + GAMMA_R * GAMMA_M - consumeFrac * alpha * kM;
  const C0 = -GAMMA_R * kM;

  let mFree = 0;
  if (Math.abs(A) < 1e-12) {
    mFree = -C0 / Math.max(1e-12, B);
  } else {
    const disc = Math.max(0, B * B - 4 * A * C0);
    mFree = (-B + Math.sqrt(disc)) / (2 * A);
  }
  mFree = Math.max(0, mFree);

  const rFree = Math.max(
    0,
    (kM - GAMMA_M * mFree) / Math.max(1e-9, alpha * Math.max(1e-9, mFree))
  );
  // 若 M 極小導致數值誤差，直接用 R_ss = kR / (GAMMA_R + consumeFrac * alpha * M)
  const rExact = kR / (GAMMA_R + consumeFrac * alpha * mFree);
  const rUse = Number.isFinite(rExact) ? rExact : rFree;
  const complex = (kOn * mFree * rUse) / (K_OFF + GAMMA_C);
  const proteinReg = (K_P / GAMMA_P) * mFree;

  return { mFree, rFree: rUse, complex, proteinReg, proteinCtrl };
}

/**
 * 以四階 Runge-Kutta (RK4) 積分雙向滴定 ODE 時間演化
 */
function integrateOdes(
  kMBase: number,
  kR: number,
  kOn: number,
  withBursts: boolean
): TimePoint[] {
  const dt = 0.25;
  const steps = Math.round(MAX_TIME / dt);
  const points: TimePoint[] = [];

  // 從無轉錄脈衝的穩態（僅有基礎 miRNA 池）或極低基準開始，觀察系統響應
  let m = 0.05;
  let r = kR > 0 ? kR / GAMMA_R : 0;
  let c = 0.0;
  let p = 0.0;
  let mCtrl = 0.05;
  let pCtrl = 0.0;

  const deriv = (
    mm: number,
    rr: number,
    cc: number,
    pp: number,
    mc: number,
    pc: number,
    tNow: number
  ) => {
    const kMNow = kMBase + deterministicBurst(tNow, withBursts);
    const bind = kOn * mm * rr;
    const unbind = K_OFF * cc;
    const dm = kMNow - GAMMA_M * mm - bind + unbind;
    const dr = kR - GAMMA_R * rr - bind + (unbind + BETA_RECYCLE * GAMMA_C * cc);
    const dc = bind - (K_OFF + GAMMA_C) * cc;
    const dp = K_P * mm - GAMMA_P * pp;
    const dmc = kMNow - GAMMA_M * mc;
    const dpc = K_P * mc - GAMMA_P * pc;
    return [dm, dr, dc, dp, dmc, dpc] as const;
  };

  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    if (i % 2 === 0) {
      points.push({
        t,
        mFree: m,
        rFree: r,
        complex: c,
        protein: p,
        proteinCtrl: pCtrl,
        kMInstant: kMBase + deterministicBurst(t, withBursts),
      });
    }

    if (i < steps) {
      const k1 = deriv(m, r, c, p, mCtrl, pCtrl, t);
      const k2 = deriv(
        Math.max(0, m + 0.5 * dt * k1[0]),
        Math.max(0, r + 0.5 * dt * k1[1]),
        Math.max(0, c + 0.5 * dt * k1[2]),
        Math.max(0, p + 0.5 * dt * k1[3]),
        Math.max(0, mCtrl + 0.5 * dt * k1[4]),
        Math.max(0, pCtrl + 0.5 * dt * k1[5]),
        t + 0.5 * dt
      );
      const k3 = deriv(
        Math.max(0, m + 0.5 * dt * k2[0]),
        Math.max(0, r + 0.5 * dt * k2[1]),
        Math.max(0, c + 0.5 * dt * k2[2]),
        Math.max(0, p + 0.5 * dt * k2[3]),
        Math.max(0, mCtrl + 0.5 * dt * k2[4]),
        Math.max(0, pCtrl + 0.5 * dt * k2[5]),
        t + 0.5 * dt
      );
      const k4 = deriv(
        Math.max(0, m + dt * k3[0]),
        Math.max(0, r + dt * k3[1]),
        Math.max(0, c + dt * k3[2]),
        Math.max(0, p + dt * k3[3]),
        Math.max(0, mCtrl + dt * k3[4]),
        Math.max(0, pCtrl + dt * k3[5]),
        t + dt
      );

      m = Math.max(0, m + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]));
      r = Math.max(0, r + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]));
      c = Math.max(0, c + (dt / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]));
      p = Math.max(0, p + (dt / 6) * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3]));
      mCtrl = Math.max(0, mCtrl + (dt / 6) * (k1[4] + 2 * k2[4] + 2 * k3[4] + k4[4]));
      pCtrl = Math.max(0, pCtrl + (dt / 6) * (k1[5] + 2 * k2[5] + 2 * k3[5] + k4[5]));
    }
  }

  return points;
}

export const MicroRnaThresholdSimulator: React.FC = () => {
  const [kM, setKM] = useState<number>(0.55);
  const [kR, setKR] = useState<number>(0.90);
  const [kOn, setKOn] = useState<number>(1.80);
  const [withBursts, setWithBursts] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(MAX_TIME);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dtSec = (now - last) / 1000;
      last = now;
      setCurrentTime((prev) => {
        const next = prev + dtSec * 24;
        if (next >= MAX_TIME) {
          setIsPlaying(false);
          return MAX_TIME;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // 理論滴定閾值轉錄速率 kM* = kR / (1 - BETA_RECYCLE)
  const kMThreshold = useMemo(() => kR / (1 - BETA_RECYCLE), [kR]);

  const steadyCurve = useMemo<SteadyPoint[]>(() => {
    const arr: SteadyPoint[] = [];
    const maxKM = 2.6;
    const nPts = 80;
    for (let i = 0; i <= nPts; i++) {
      const kmVal = (i / nPts) * maxKM;
      const ss = solveSteadyState(kmVal, kR, kOn);
      arr.push({
        kM: kmVal,
        proteinReg: ss.proteinReg,
        proteinCtrl: ss.proteinCtrl,
        rFree: ss.rFree,
      });
    }
    return arr;
  }, [kR, kOn]);

  const currentSteady = useMemo(() => solveSteadyState(kM, kR, kOn), [kM, kR, kOn]);

  const timeSeries = useMemo(
    () => integrateOdes(kM, kR, kOn, withBursts),
    [kM, kR, kOn, withBursts]
  );

  const currentSample = useMemo(() => {
    const idx = Math.min(
      timeSeries.length - 1,
      Math.max(0, Math.round((currentTime / MAX_TIME) * (timeSeries.length - 1)))
    );
    return timeSeries[idx];
  }, [timeSeries, currentTime]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // 深色實驗室背景
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#020617');
    bg.addColorStop(1, '#0b1224');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // ─── 左圖：穩態滴定閾值響應曲線 (kM -> Protein) ───
    const lx = 58;
    const ly = 44;
    const lw = 370;
    const lh = H - 94;
    const maxKM = 2.6;
    const maxPSteady = 250;

    // 亞閾值濾噪區背景著色
    if (kR > 0.05) {
      const threshX = lx + Math.min(1, kMThreshold / maxKM) * lw;
      ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
      ctx.fillRect(lx, ly, Math.max(0, threshX - lx), lh);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.05)';
      ctx.fillRect(threshX, ly, Math.max(0, lx + lw - threshX), lh);
    }

    // 網格線
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const gy = ly + (g / 4) * lh;
      ctx.beginPath();
      ctx.moveTo(lx, gy);
      ctx.lineTo(lx + lw, gy);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.strokeRect(lx, ly, lw, lh);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('A. 穩態轉錄閾值響應曲線 (Dose–Response)', lx, ly - 16);

    const toLX = (kmVal: number) => lx + Math.min(1, kmVal / maxKM) * lw;
    const toLY = (pVal: number) => ly + lh - Math.min(1, pVal / maxPSteady) * lh;

    // 閾值線 kM*
    if (kR > 0.05 && kMThreshold <= maxKM) {
      const tx = toLX(kMThreshold);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(tx, ly);
      ctx.lineTo(tx, ly + lh);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#fcd34d';
      ctx.font = '10px sans-serif';
      ctx.fillText(`閾值 k_M* = ${kMThreshold.toFixed(2)}`, Math.min(tx + 4, lx + lw - 90), ly + 14);
    }

    // 無 miRNA 線性基準 (虛線)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    steadyCurve.forEach((pt, idx) => {
      const x = toLX(pt.kM);
      const y = toLY(pt.proteinCtrl);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // 自由 miRNA 耗竭曲線 (紫色細線，輔助顯示海綿飽和)
    const maxRRef = Math.max(1e-6, kR / GAMMA_R);
    if (kR > 0.05) {
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      steadyCurve.forEach((pt, idx) => {
        const x = toLX(pt.kM);
        const y = ly + lh - Math.min(1, pt.rFree / maxRRef) * lh * 0.85;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    // miRNA 滴定輸出曲線 (亮翠綠實線)
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 3;
    ctx.beginPath();
    steadyCurve.forEach((pt, idx) => {
      const x = toLX(pt.kM);
      const y = toLY(pt.proteinReg);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // 當前操作點標記
    const opX = toLX(kM);
    const opY = toLY(currentSteady.proteinReg);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(opX, opY, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // 左圖座標軸文字與圖例
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('250', lx - 6, ly + 8);
    ctx.fillText('125', lx - 6, ly + lh / 2 + 4);
    ctx.fillText('0', lx - 6, ly + lh + 4);
    ctx.textAlign = 'center';
    ctx.fillText('0', lx, ly + lh + 16);
    ctx.fillText('1.3', lx + lw / 2, ly + lh + 16);
    ctx.fillText('2.6', lx + lw, ly + lh + 16);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('靶 mRNA 轉錄速率 k_M (nM/min)', lx + lw / 2, H - 14);

    ctx.textAlign = 'left';
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('--- 無調控線性輸出', lx + 10, ly + 30);
    ctx.fillStyle = '#34d399';
    ctx.fillText('━━ miRNA 滴定輸出', lx + 10, ly + 45);
    ctx.fillStyle = '#c084fc';
    ctx.fillText('━━ 自由 miRNA 庫存', lx + 10, ly + 60);

    // ─── 右圖：實時 ODE 時間演化與隨機轉錄突波濾噪 ───
    const rx = 490;
    const ry = 44;
    const rw = W - rx - 24;
    const rh = H - 94;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const gy = ry + (g / 4) * rh;
      ctx.beginPath();
      ctx.moveTo(rx, gy);
      ctx.lineTo(rx + rw, gy);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.strokeRect(rx, ry, rw, rh);

    const maxPTime = Math.max(
      90,
      ...timeSeries.map((pt) => Math.max(pt.proteinCtrl, pt.protein) * 1.15)
    );
    const toRX = (tVal: number) => rx + (tVal / MAX_TIME) * rw;
    const toRY = (pVal: number) => ry + rh - Math.min(1, pVal / maxPTime) * rh;

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('B. 即時 ODE 演化與轉錄突波濾噪 (RK4 積分)', rx, ry - 16);

    // 若開啟突波，繪製底部轉錄突波脈衝帶
    if (withBursts) {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
      ctx.beginPath();
      ctx.moveTo(rx, ry + rh);
      timeSeries.forEach((pt) => {
        const x = toRX(pt.t);
        const pulseH = (deterministicBurst(pt.t, true) / 1.0) * (rh * 0.25);
        ctx.lineTo(x, ry + rh - pulseH);
      });
      ctx.lineTo(rx + rw, ry + rh);
      ctx.closePath();
      ctx.fill();
    }

    // 無調控對照蛋白 (虛線)
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.78)';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    let startedCtrl = false;
    timeSeries.forEach((pt) => {
      if (pt.t > currentTime + 0.01) return;
      const x = toRX(pt.t);
      const y = toRY(pt.proteinCtrl);
      if (!startedCtrl) {
        ctx.moveTo(x, y);
        startedCtrl = true;
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // 受 miRNA 滴定調控蛋白 (青藍色實線)
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    let startedReg = false;
    timeSeries.forEach((pt) => {
      if (pt.t > currentTime + 0.01) return;
      const x = toRX(pt.t);
      const y = toRY(pt.protein);
      if (!startedReg) {
        ctx.moveTo(x, y);
        startedReg = true;
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.stroke();

    // 自由 miRNA 佔比參考線
    if (kR > 0.05) {
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      let startedR = false;
      timeSeries.forEach((pt) => {
        if (pt.t > currentTime + 0.01) return;
        const x = toRX(pt.t);
        const y = ry + rh - Math.min(1, pt.rFree / maxRRef) * rh * 0.65;
        if (!startedR) {
          ctx.moveTo(x, y);
          startedR = true;
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.stroke();
    }

    // 當前時間點白圓
    const curX = toRX(currentSample.t);
    const curY = toRY(currentSample.protein);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(curX, curY, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 右圖座標標籤與圖例
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(maxPTime.toFixed(0), rx - 6, ry + 8);
    ctx.fillText((maxPTime / 2).toFixed(0), rx - 6, ry + rh / 2 + 4);
    ctx.fillText('0', rx - 6, ry + rh + 4);
    ctx.textAlign = 'center';
    ctx.fillText('0 min', rx, ry + rh + 16);
    ctx.fillText('60 min', rx + rw / 2, ry + rh + 16);
    ctx.fillText('120 min', rx + rw, ry + rh + 16);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`模擬時間 t = ${currentSample.t.toFixed(1)} min`, rx + rw / 2, H - 14);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('--- 無調控蛋白 P_ctrl(t)', rx + 10, ry + 18);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('━━ miRNA 調控蛋白 P(t)', rx + 10, ry + 33);
    if (withBursts) {
      ctx.fillStyle = '#fcd34d';
      ctx.fillText('▲ 琥珀底波：漏轉錄突波雜訊', rx + 10, ry + 48);
    }
  }, [steadyCurve, currentSteady, timeSeries, currentSample, kM, kR, kMThreshold, withBursts, currentTime]);

  const regimeLabel =
    kR < 0.05
      ? '無 miRNA 調控：線性比例放大'
      : kM < kMThreshold * 0.92
        ? '亞閾值緩衝區：海綿閾值鎖定雜訊'
        : kM <= kMThreshold * 1.15
          ? '臨界閾值附近：超敏急遽切換區'
          : '超越滴定閾值：miRNA 耗竭、蛋白大量釋放';

  const suppressionPct =
    currentSample.proteinCtrl > 0.1
      ? Math.max(0, (1 - currentSample.protein / currentSample.proteinCtrl) * 100)
      : 0;

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-emerald-300">
              microRNA 轉錄後分子滴定與閾值開關模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              實時求解 mRNA–miRNA–複合物雙向滴定常微分方程（ODE），比較線性輸出與超敏閾值濾噪
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              kR < 0.05
                ? 'border-slate-500/45 bg-slate-800 text-slate-300'
                : kM < kMThreshold * 0.92
                  ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
                  : kM <= kMThreshold * 1.15
                    ? 'border-amber-500/45 bg-amber-950/60 text-amber-300'
                    : 'border-rose-500/45 bg-rose-950/60 text-rose-300'
            }`}
          >
            {regimeLabel}
          </span>
        </div>

        {/* 預設按鈕列 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setKM(0.55);
              setKR(0.90);
              setKOn(1.80);
              setWithBursts(true);
              setCurrentTime(MAX_TIME);
              setIsPlaying(false);
            }}
            className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1.5 font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            亞閾值濾噪模式
          </button>
          <button
            type="button"
            onClick={() => {
              setKM(1.65);
              setKR(0.90);
              setKOn(1.80);
              setWithBursts(false);
              setCurrentTime(MAX_TIME);
              setIsPlaying(false);
            }}
            className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-1.5 font-medium text-rose-300 hover:bg-rose-900/50"
          >
            超越閾值切換
          </button>
          <button
            type="button"
            onClick={() => {
              setKM(0.70);
              setKR(0.90);
              setKOn(0.10);
              setWithBursts(true);
              setCurrentTime(MAX_TIME);
              setIsPlaying(false);
            }}
            className="rounded-lg border border-amber-500/40 bg-amber-950/40 px-2.5 py-1.5 font-medium text-amber-300 hover:bg-amber-900/50"
          >
            弱結合親和力對照
          </button>
          <button
            type="button"
            onClick={() => {
              setKM(0.55);
              setKR(0.0);
              setKOn(1.80);
              setWithBursts(true);
              setCurrentTime(MAX_TIME);
              setIsPlaying(false);
            }}
            className="rounded-lg border border-slate-600 bg-slate-950 px-2.5 py-1.5 font-medium text-slate-300 hover:bg-slate-800"
          >
            無 miRNA 控制組
          </button>

          <button
            type="button"
            onClick={() => setWithBursts((b) => !b)}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
              withBursts
                ? 'border-amber-500/50 bg-amber-950/50 text-amber-300'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {withBursts ? '漏轉錄突波：開啟' : '漏轉錄突波：關閉'}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isPlaying && currentTime >= MAX_TIME - 0.5) setCurrentTime(0);
              setIsPlaying((p) => !p);
            }}
            className="rounded-lg border border-cyan-500/50 bg-cyan-950/50 px-2.5 py-1.5 font-semibold text-cyan-300 hover:bg-cyan-900/50"
          >
            {isPlaying ? '⏸ 暫停演化' : '▶ 播放動力學'}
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
          <div className="text-[11px] text-slate-400">受調控蛋白輸出 P(t)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            {currentSample.protein.toFixed(1)} nM
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">無 miRNA 對照 P_ctrl</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {currentSample.proteinCtrl.toFixed(1)} nM
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">剩餘自由 miRNA [R]</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-purple-300">
            {currentSample.rFree.toFixed(2)} nM
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">翻譯抑制率／閾值 k_M*</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {suppressionPct.toFixed(1)}% ({kMThreshold.toFixed(2)})
          </div>
        </div>
      </div>

      {/* 滑桿控制 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">靶 mRNA 轉錄速率 k_M</span>
            <span className="font-mono font-bold text-sky-300">{kM.toFixed(2)} nM/min</span>
          </div>
          <input
            type="range"
            min={0.05}
            max={2.5}
            step={0.05}
            value={kM}
            onChange={(e) => setKM(parseFloat(e.target.value))}
            className="mt-2 w-full accent-sky-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.05 (極低漏轉錄)</span>
            <span>2.50 (強激活)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">miRNA 合成速率 k_R</span>
            <span className="font-mono font-bold text-purple-300">{kR.toFixed(2)} nM/min</span>
          </div>
          <input
            type="range"
            min={0.0}
            max={1.8}
            step={0.05}
            value={kR}
            onChange={(e) => setKR(parseFloat(e.target.value))}
            className="mt-2 w-full accent-purple-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.00 (無調控)</span>
            <span>1.80 (高緩衝閾值)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">互補結合速率 k_on</span>
            <span className="font-mono font-bold text-emerald-300">{kOn.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.05}
            max={3.0}
            step={0.05}
            value={kOn}
            onChange={(e) => setKOn(parseFloat(e.target.value))}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.05 (弱錯配)</span>
            <span>3.00 (強種子區互補)</span>
          </div>
        </div>
      </div>

      {/* 模型邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：本模擬器採用質量作用定律之單靶點雙向滴定常微分方程（固定降解率 γ_M=0.08、γ_R=0.04、γ_C=0.24 min⁻¹ 與再循環比 β=0.25），暫未納入細胞內多靶點競爭（ceRNA 效應）、RISC 裝載飽和及空間亞細胞區室分布；實際發育調控（如線蟲 lin-4／lin-14）亦受多位點協同結合影響。
        </p>
      </div>
    </div>
  );
};
