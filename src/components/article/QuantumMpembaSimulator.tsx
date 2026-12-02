import React, { useState, useEffect, useRef, useMemo } from 'react';

const N_IONS = 10;
const HILBERT_DIM = 1 << N_IONS; // 1024
const DT = 0.05;
const TOTAL_STEPS = 60; // t from 0 to 3.0 (ħ / J₀)

interface TimePoint {
  t: number;
  dS2A: number;
  dS2B: number;
  cohA: number;
  cohB: number;
  pqA: number[];
  pqB: number[];
  mzA: number[];
  mperpA: number[];
  mzB: number[];
  mperpB: number[];
}

interface SimulationData {
  series: TimePoint[];
  crossingTime: number | null;
  crossingValue: number | null;
}

function popcount(x: number): number {
  let c = 0;
  let v = x;
  while (v > 0) {
    c += v & 1;
    v >>= 1;
  }
  return c;
}

const POPCOUNTS = new Uint8Array(HILBERT_DIM);
for (let i = 0; i < HILBERT_DIM; i++) {
  POPCOUNTS[i] = popcount(i);
}

function initTiltedFerromagnet(theta: number): { re: Float64Array; im: Float64Array } {
  const re = new Float64Array(HILBERT_DIM);
  const im = new Float64Array(HILBERT_DIM);
  const c = Math.cos(theta / 2);
  const s = Math.sin(theta / 2);
  for (let st = 0; st < HILBERT_DIM; st++) {
    const pop = POPCOUNTS[st];
    re[st] = Math.pow(c, N_IONS - pop) * Math.pow(s, pop);
  }
  return { re, im };
}

function buildCouplingMatrix(alpha: number): Float64Array {
  const J = new Float64Array(N_IONS * N_IONS);
  for (let i = 0; i < N_IONS; i++) {
    for (let j = i + 1; j < N_IONS; j++) {
      const val = 1.0 / Math.pow(j - i, alpha);
      J[i * N_IONS + j] = val;
      J[j * N_IONS + i] = val;
    }
  }
  return J;
}

function applyXYHamiltonian(
  re: Float64Array,
  im: Float64Array,
  J: Float64Array,
  outRe: Float64Array,
  outIm: Float64Array
): void {
  outRe.fill(0);
  outIm.fill(0);
  for (let i = 0; i < N_IONS; i++) {
    for (let j = i + 1; j < N_IONS; j++) {
      const jij = J[i * N_IONS + j];
      const mask = (1 << i) | (1 << j);
      for (let s = 0; s < HILBERT_DIM; s++) {
        if (((s >> i) & 1) !== ((s >> j) & 1)) {
          const s2 = s ^ mask;
          outRe[s2] += jij * re[s];
          outIm[s2] += jij * im[s];
        }
      }
    }
  }
}

function measureState(
  re: Float64Array,
  im: Float64Array,
  subSize: number
): {
  dS2: number;
  offDiagCoherence: number;
  pq: number[];
  mz: number[];
  mperp: number[];
} {
  const offset = Math.floor((N_IONS - subSize) / 2);
  const dimA = 1 << subSize;
  const maskA = ((1 << subSize) - 1) << offset;

  const rhoRe = new Float64Array(dimA * dimA);
  const rhoIm = new Float64Array(dimA * dimA);

  for (let s1 = 0; s1 < HILBERT_DIM; s1++) {
    const a1 = (s1 & maskA) >> offset;
    const base = s1 & ~maskA;
    for (let a2 = 0; a2 < dimA; a2++) {
      const s2 = base | (a2 << offset);
      const idx = a1 * dimA + a2;
      rhoRe[idx] += re[s1] * re[s2] + im[s1] * im[s2];
      rhoIm[idx] += im[s1] * re[s2] - re[s1] * im[s2];
    }
  }

  let trRho2 = 0;
  let trRhoQ2 = 0;
  const pq = new Array<number>(subSize + 1).fill(0);

  for (let a1 = 0; a1 < dimA; a1++) {
    const q1 = POPCOUNTS[a1];
    pq[q1] += rhoRe[a1 * dimA + a1];
    for (let a2 = 0; a2 < dimA; a2++) {
      const idx = a1 * dimA + a2;
      const mag2 = rhoRe[idx] * rhoRe[idx] + rhoIm[idx] * rhoIm[idx];
      trRho2 += mag2;
      if (q1 === POPCOUNTS[a2]) {
        trRhoQ2 += mag2;
      }
    }
  }

  const safeRho2 = Math.max(1e-12, trRho2);
  const safeRhoQ2 = Math.max(1e-12, trRhoQ2);
  const dS2 = Math.max(0, -Math.log(safeRhoQ2) + Math.log(safeRho2));
  const offDiagCoherence = Math.sqrt(Math.max(0, trRho2 - trRhoQ2));

  // Local ion magnetization <sigma^z_i> and transverse coherence sqrt(<sigma^x_i>^2 + <sigma^y_i>^2)
  const mz = new Array<number>(N_IONS).fill(0);
  const mperp = new Array<number>(N_IONS).fill(0);

  for (let site = 0; site < N_IONS; site++) {
    const bitMask = 1 << site;
    let ez = 0;
    let ex = 0;
    let ey = 0;
    for (let s = 0; s < HILBERT_DIM; s++) {
      const p = re[s] * re[s] + im[s] * im[s];
      const bit = (s >> site) & 1;
      ez += bit === 0 ? p : -p;
      if (bit === 0) {
        const sFlip = s | bitMask;
        // 2 * Re(psi^*_0 psi_1) for sigma^x, 2 * Im(psi^*_0 psi_1) for sigma^y
        const prodRe = re[s] * re[sFlip] + im[s] * im[sFlip];
        const prodIm = re[s] * im[sFlip] - im[s] * re[sFlip];
        ex += 2 * prodRe;
        ey += 2 * prodIm;
      }
    }
    mz[site] = ez;
    mperp[site] = Math.sqrt(ex * ex + ey * ey);
  }

  return { dS2, offDiagCoherence, pq, mz, mperp };
}

function evolveTrajectory(
  theta: number,
  J: Float64Array,
  subSize: number
): Array<ReturnType<typeof measureState>> {
  const { re, im } = initTiltedFerromagnet(theta);
  const k1r = new Float64Array(HILBERT_DIM);
  const k1i = new Float64Array(HILBERT_DIM);
  const k2r = new Float64Array(HILBERT_DIM);
  const k2i = new Float64Array(HILBERT_DIM);
  const k3r = new Float64Array(HILBERT_DIM);
  const k3i = new Float64Array(HILBERT_DIM);
  const k4r = new Float64Array(HILBERT_DIM);
  const k4i = new Float64Array(HILBERT_DIM);
  const tr = new Float64Array(HILBERT_DIM);
  const ti = new Float64Array(HILBERT_DIM);
  const hr = new Float64Array(HILBERT_DIM);
  const hi = new Float64Array(HILBERT_DIM);

  const results: Array<ReturnType<typeof measureState>> = [];
  for (let step = 0; step <= TOTAL_STEPS; step++) {
    if (step % 2 === 0) {
      results.push(measureState(re, im, subSize));
    }
    if (step === TOTAL_STEPS) break;

    applyXYHamiltonian(re, im, J, hr, hi);
    for (let i = 0; i < HILBERT_DIM; i++) {
      k1r[i] = hi[i];
      k1i[i] = -hr[i];
      tr[i] = re[i] + 0.5 * DT * k1r[i];
      ti[i] = im[i] + 0.5 * DT * k1i[i];
    }
    applyXYHamiltonian(tr, ti, J, hr, hi);
    for (let i = 0; i < HILBERT_DIM; i++) {
      k2r[i] = hi[i];
      k2i[i] = -hr[i];
      tr[i] = re[i] + 0.5 * DT * k2r[i];
      ti[i] = im[i] + 0.5 * DT * k2i[i];
    }
    applyXYHamiltonian(tr, ti, J, hr, hi);
    for (let i = 0; i < HILBERT_DIM; i++) {
      k3r[i] = hi[i];
      k3i[i] = -hr[i];
      tr[i] = re[i] + DT * k3r[i];
      ti[i] = im[i] + DT * k3i[i];
    }
    applyXYHamiltonian(tr, ti, J, hr, hi);
    for (let i = 0; i < HILBERT_DIM; i++) {
      k4r[i] = hi[i];
      k4i[i] = -hr[i];
      re[i] += (DT / 6) * (k1r[i] + 2 * k2r[i] + 2 * k3r[i] + k4r[i]);
      im[i] += (DT / 6) * (k1i[i] + 2 * k2i[i] + 2 * k3i[i] + k4i[i]);
    }
  }
  return results;
}

export const QuantumMpembaSimulator: React.FC = () => {
  const [thetaA, setThetaA] = useState<number>(0.45);
  const [thetaB, setThetaB] = useState<number>(1.25);
  const [alpha, setAlpha] = useState<number>(1.1);
  const [subSize, setSubSize] = useState<3 | 4>(4);
  const [cursorIdx, setCursorIdx] = useState<number>(15);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);

  const curveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sectorCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const simData: SimulationData = useMemo(() => {
    const J = buildCouplingMatrix(alpha);
    const resA = evolveTrajectory(thetaA, J, subSize);
    const resB = evolveTrajectory(thetaB, J, subSize);
    const series: TimePoint[] = [];
    for (let i = 0; i < resA.length; i++) {
      const t = i * 2 * DT;
      series.push({
        t,
        dS2A: resA[i].dS2,
        dS2B: resB[i].dS2,
        cohA: resA[i].offDiagCoherence,
        cohB: resB[i].offDiagCoherence,
        pqA: resA[i].pq,
        pqB: resB[i].pq,
        mzA: resA[i].mz,
        mperpA: resA[i].mperp,
        mzB: resB[i].mz,
        mperpB: resB[i].mperp,
      });
    }

    let crossingTime: number | null = null;
    let crossingValue: number | null = null;
    if (series.length > 1) {
      const initDiff = series[0].dS2B - series[0].dS2A;
      for (let i = 1; i < series.length; i++) {
        const prevDiff = series[i - 1].dS2B - series[i - 1].dS2A;
        const currDiff = series[i].dS2B - series[i].dS2A;
        if (initDiff > 0.05 && prevDiff > 0 && currDiff <= 0) {
          const frac = prevDiff / (prevDiff - currDiff);
          crossingTime = series[i - 1].t + frac * (series[i].t - series[i - 1].t);
          crossingValue =
            series[i - 1].dS2A + frac * (series[i].dS2A - series[i - 1].dS2A);
          break;
        }
        if (initDiff < -0.05 && prevDiff < 0 && currDiff >= 0) {
          const frac = -prevDiff / (currDiff - prevDiff);
          crossingTime = series[i - 1].t + frac * (series[i].t - series[i - 1].t);
          crossingValue =
            series[i - 1].dS2B + frac * (series[i].dS2B - series[i - 1].dS2B);
          break;
        }
      }
    }

    return { series, crossingTime, crossingValue };
  }, [thetaA, thetaB, alpha, subSize]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setCursorIdx((prev) => (prev + 1) % simData.series.length);
    }, 110);
    return () => window.clearInterval(timer);
  }, [isPlaying, simData.series.length]);

  const safeIdx = Math.min(cursorIdx, simData.series.length - 1);
  const current = simData.series[safeIdx];

  // 左畫布：繪製兩條 Entanglement Asymmetry ΔS_A^(2)(t) 曲線與 Mpemba 交叉點
  useEffect(() => {
    const canvas = curveCanvasRef.current;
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
    const padT = 44;
    const padB = 46;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Rényi-2 糾纏不對稱度 ΔS_A^(2)(t) 與莫佩巴交叉點', 16, 24);

    const maxT = 3.0;
    const maxY = Math.max(
      1.4,
      ...simData.series.map((p) => Math.max(p.dS2A, p.dS2B) * 1.1)
    );

    const tx = (t: number) => padL + (t / maxT) * plotW;
    const sy = (v: number) => padT + plotH - (v / maxY) * plotH;

    // 網格線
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
      ctx.fillText((maxY * f).toFixed(2), padL - 6, y + 3);
    });

    [0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0].forEach((tv) => {
      const x = tx(tv);
      ctx.strokeStyle = '#162032';
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(tv.toFixed(1), x, padT + plotH + 15);
    });

    // U(1) 完全對稱基準線 ΔS = 0
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, sy(0));
    ctx.lineTo(padL + plotW, sy(0));
    ctx.stroke();
    ctx.setLineDash([]);

    // 繪製 State A (較低初態不對稱)
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    simData.series.forEach((p, idx) => {
      const x = tx(p.t);
      const y = sy(p.dS2A);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // 繪製 State B (高傾角初態不對稱)
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    simData.series.forEach((p, idx) => {
      const x = tx(p.t);
      const y = sy(p.dS2B);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // 莫佩巴交叉標記
    if (simData.crossingTime !== null && simData.crossingValue !== null) {
      const cx = tx(simData.crossingTime);
      const cy = sy(simData.crossingValue);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.75)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, padT);
      ctx.lineTo(cx, padT + plotH);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#070b14';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = cx > padL + plotW * 0.65 ? 'right' : 'left';
      ctx.fillText(
        `莫佩巴交叉 t* = ${simData.crossingTime.toFixed(2)}`,
        cx + (cx > padL + plotW * 0.65 ? -8 : 8),
        Math.max(padT + 18, cy - 10)
      );
    }

    // 當前時間游標線與圓點
    const curX = tx(current.t);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(curX, padT);
    ctx.lineTo(curX, padT + plotH);
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(curX, sy(current.dS2A), 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(curX, sy(current.dS2B), 4.5, 0, Math.PI * 2);
    ctx.fill();

    // 圖例
    ctx.textAlign = 'right';
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`━━ 初態 A (θ=${thetaA.toFixed(2)} rad)`, padL + plotW - 6, padT + 16);
    ctx.fillStyle = '#f43f5e';
    ctx.fillText(`━━ 初態 B (θ=${thetaB.toFixed(2)} rad)`, padL + plotW - 6, padT + 34);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      `無因次演化時間 t (ℏ / J₀)  |  目前時間 t = ${current.t.toFixed(2)}`,
      padL + plotW / 2,
      H - 12
    );
  }, [simData, current, thetaA, thetaB]);

  // 右畫布：離子自旋鏈局部投影 & 磁荷扇區分佈 p_q(t)
  useEffect(() => {
    const canvas = sectorCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`10 離子自旋鏈 (子系統 A = 中央 ${subSize} 離子) 與磁荷扇區 p_q(t)`, 16, 24);

    // 上半部：兩條離子自旋鏈的橫向對稱破缺向量 m_⊥ 與 ⟨σ^z⟩
    const offset = Math.floor((N_IONS - subSize) / 2);
    const drawChain = (
      yCenter: number,
      label: string,
      color: string,
      mz: number[],
      mperp: number[]
    ) => {
      ctx.fillStyle = color;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(label, 18, yCenter - 26);

      const xStart = 44;
      const spacing = (W - 72) / (N_IONS - 1);

      // 標示子系統 A 框
      const boxL = xStart + offset * spacing - 16;
      const boxW = (subSize - 1) * spacing + 32;
      ctx.fillStyle = 'rgba(251, 191, 36, 0.08)';
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = 1;
      ctx.fillRect(boxL, yCenter - 18, boxW, 38);
      ctx.strokeRect(boxL, yCenter - 18, boxW, 38);

      for (let i = 0; i < N_IONS; i++) {
        const cx = xStart + i * spacing;
        const inA = i >= offset && i < offset + subSize;
        ctx.fillStyle = inA ? 'rgba(30, 41, 59, 0.95)' : '#0f172a';
        ctx.strokeStyle = inA ? '#fbbf24' : '#334155';
        ctx.lineWidth = inA ? 1.5 : 1;
        ctx.beginPath();
        ctx.arc(cx, yCenter, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 繪製布洛赫傾角向量 (垂直分量 mz, 水平分量 mperp 代表 U(1) 破缺程度)
        const vx = mperp[i] * 10;
        const vy = -mz[i] * 10;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(cx, yCenter);
        ctx.lineTo(cx + vx, yCenter + vy);
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx + vx, yCenter + vy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    drawChain(78, `初態 A (t=${current.t.toFixed(2)}) · 子系統 A 相干度 ‖ρ_off‖ = ${current.cohA.toFixed(3)}`, '#38bdf8', current.mzA, current.mperpA);
    drawChain(142, `初態 B (t=${current.t.toFixed(2)}) · 子系統 A 相干度 ‖ρ_off‖ = ${current.cohB.toFixed(3)}`, '#f43f5e', current.mzB, current.mperpB);

    // 下半部：子系統 A 各磁荷扇區佔據機率 p_q(t) 柱狀對照
    const barTop = 198;
    const barH = H - barTop - 44;
    const padL = 48;
    const padR = 24;
    const plotW = W - padL - padR;

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('子系統磁荷扇區分佈 p_q = Tr(Π_q ρ_A) — 寬廣扇區譜如何加速退相干', 18, barTop - 10);

    const nSectors = subSize + 1;
    const groupW = plotW / nSectors;
    const maxP = 0.7;

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    [0, 0.25, 0.5].forEach((pv) => {
      const y = barTop + barH - (pv / maxP) * barH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(pv.toFixed(2), padL - 6, y + 3);
    });

    for (let q = 0; q < nSectors; q++) {
      const gx = padL + q * groupW + groupW * 0.18;
      const bw = groupW * 0.28;
      const hA = (Math.min(maxP, current.pqA[q]) / maxP) * barH;
      const hB = (Math.min(maxP, current.pqB[q]) / maxP) * barH;

      ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.fillRect(gx, barTop + barH - hA, bw, hA);

      ctx.fillStyle = 'rgba(244, 63, 94, 0.85)';
      ctx.fillRect(gx + bw + 4, barTop + barH - hB, bw, hB);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`q=${q}`, gx + bw + 2, barTop + barH + 14);
    }

    ctx.fillStyle = '#64748b';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('黃框代表量測子系統 A；橫向偏擺箭頭代表局部 U(1) 磁化對稱破缺', W / 2, H - 10);
  }, [current, subSize]);

  const isInverted = current.dS2B < current.dS2A && thetaB > thetaA + 0.1;

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* 標題與操作列 */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              離子阱長程 XY 自旋鏈與量子莫佩巴效應模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              精確求解 N = 10 量子自旋鏈酉演化，追蹤兩個不同初始傾角 θ 在子系統 A 中的 Rényi-2 糾纏不對稱度 ΔS_A^(2)(t)
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              isInverted
                ? 'border-amber-500/50 bg-amber-950/60 text-amber-300'
                : 'border-cyan-500/45 bg-cyan-950/60 text-cyan-300'
            }`}
          >
            {isInverted
              ? '⚡ 已發生莫佩巴反超：高破缺初態 B 更對稱'
              : simData.crossingTime !== null
                ? `預測交叉時刻 t* ≈ ${simData.crossingTime.toFixed(2)}`
                : '無交叉參數區間'}
          </span>
        </div>

        {/* 預設情境按鈕 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setThetaA(0.45);
              setThetaB(1.25);
              setAlpha(1.1);
              setSubSize(4);
              setCursorIdx(0);
              setIsPlaying(true);
            }}
            className="rounded-lg border border-amber-600/45 bg-amber-950/45 px-2.5 py-1.5 font-medium text-amber-300 hover:bg-amber-900/50"
          >
            PRL 2024 典型交叉 (α=1.1)
          </button>
          <button
            type="button"
            onClick={() => {
              setThetaA(0.35);
              setThetaB(1.45);
              setAlpha(0.7);
              setSubSize(4);
              setCursorIdx(0);
              setIsPlaying(true);
            }}
            className="rounded-lg border border-rose-600/45 bg-rose-950/45 px-2.5 py-1.5 font-medium text-rose-300 hover:bg-rose-900/50"
          >
            強長程極速反超 (α=0.7)
          </button>
          <button
            type="button"
            onClick={() => {
              setThetaA(0.45);
              setThetaB(1.25);
              setAlpha(3.0);
              setSubSize(4);
              setCursorIdx(0);
              setIsPlaying(true);
            }}
            className="rounded-lg border border-sky-600/45 bg-sky-950/45 px-2.5 py-1.5 font-medium text-sky-300 hover:bg-sky-900/50"
          >
            近似最近鄰耦合 (α=3.0)
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="rounded-lg border border-cyan-500/50 bg-cyan-950/50 px-2.5 py-1.5 font-semibold text-cyan-300 hover:bg-cyan-900/50"
          >
            {isPlaying ? '⏸ 暫停演化' : '▶ 繼續演化'}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setCursorIdx(0);
            }}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
          >
            ↺ 回到 t = 0
          </button>
        </div>
      </div>

      {/* 雙視圖畫布 */}
      <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas
            ref={curveCanvasRef}
            width={560}
            height={360}
            className="block w-full h-auto rounded-lg"
          />
        </div>
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas
            ref={sectorCanvasRef}
            width={560}
            height={360}
            className="block w-full h-auto rounded-lg"
          />
        </div>
      </div>

      {/* 即時觀測讀數 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">初態 A 不對稱度 ΔS_A(t)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            {current.dS2A.toFixed(3)} nat
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">初態 B 不對稱度 ΔS_B(t)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-rose-300">
            {current.dS2B.toFixed(3)} nat
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">莫佩巴交叉時間 t*</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {simData.crossingTime !== null ? `${simData.crossingTime.toFixed(2)} ℏ/J₀` : '未交叉'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">子系統非對稱相干差</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {current.cohB < current.cohA ? 'B < A (已反超)' : 'B ≥ A'}
          </div>
        </div>
      </div>

      {/* 互動滑桿控制列 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-sky-300">初態 A 傾角 θ_A</span>
            <span className="font-mono font-bold text-slate-200">{thetaA.toFixed(2)} rad</span>
          </div>
          <input
            type="range"
            min={0.15}
            max={1.0}
            step={0.05}
            value={thetaA}
            onChange={(e) => setThetaA(parseFloat(e.target.value))}
            className="mt-2 w-full accent-sky-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.15 (近對稱)</span>
            <span>1.00</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-rose-300">初態 B 傾角 θ_B</span>
            <span className="font-mono font-bold text-slate-200">{thetaB.toFixed(2)} rad</span>
          </div>
          <input
            type="range"
            min={0.6}
            max={1.55}
            step={0.05}
            value={thetaB}
            onChange={(e) => setThetaB(parseFloat(e.target.value))}
            className="mt-2 w-full accent-rose-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.60</span>
            <span>1.55 (近 π/2 破缺)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-amber-300">離子交互作用指數 α</span>
            <span className="font-mono font-bold text-slate-200">{alpha.toFixed(1)}</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={3.0}
            step={0.1}
            value={alpha}
            onChange={(e) => setAlpha(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.5 (極長程)</span>
            <span>3.0 (短程)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-300">演化時間 t / 子系統</span>
            <span className="font-mono font-bold text-slate-200">t = {current.t.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={simData.series.length - 1}
            step={1}
            value={safeIdx}
            onChange={(e) => {
              setIsPlaying(false);
              setCursorIdx(parseInt(e.target.value, 10));
            }}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-2 flex gap-1.5 text-[11px]">
            {[3, 4].map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setSubSize(sz as 3 | 4)}
                className={`flex-1 rounded px-2 py-1 font-mono transition ${
                  subSize === sz
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-700 bg-slate-900 text-slate-300'
                }`}
              >
                N_A = {sz}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 模型邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-300">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] text-slate-400">
          數值模型邊界註記：本模擬器為確保瀏覽器即時互動效能，以 N = 10 離子純態（2¹⁰ = 1024 維希爾伯特空間）及四階龍格－庫塔（RK4, Δt = 0.05 ℏ/J₀）求解封閉 U(1) 長程 XY 哈密頓量演化，並對中央 N_A = 3 或 4 離子子系統計算精確的 Rényi-2 糾纏不對稱度（Joshi 等人 2024 年 PRL 實驗系統為 12 顆 ⁴⁰Ca⁺ 離子並包含實驗讀出雜訊與微弱退相干）。有限系統長時演化會出現微弱量子回復（Revival）振盪。
        </p>
      </div>
    </div>
  );
};
