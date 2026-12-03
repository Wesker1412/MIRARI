import React, { useEffect, useMemo, useRef, useState } from 'react';

const E_TOTAL = 2.0; // μM
const S_INITIAL = 50.0; // μM
const K1 = 1.0; // μM^-1 s^-1
const P_LUNG = 100.0; // mmHg
const P_MUSCLE = 20.0; // mmHg
const P_MAX = 120.0; // mmHg

interface TimeCoursePoint {
  t: number;
  sNorm: number;
  esNorm: number;
  esQssaNorm: number;
  pNorm: number;
}

interface SimulationData {
  ks: number;
  km: number;
  vmax: number;
  v0AtS0: number;
  v0NormAtS0: number;
  tEnd: number;
  fullCourse: TimeCoursePoint[];
  transientCourse: TimeCoursePoint[];
  rk4SaturationPts: Array<{ xRatio: number; vNorm: number }>;
  thetaLung: number;
  thetaMuscle: number;
  deltaTheta: number;
  hyperbolicSameP50Delta: number;
}

interface OdeState {
  s: number;
  es: number;
  p: number;
}

function odeDerivatives(
  st: OdeState,
  k1: number,
  kMinus1: number,
  kCat: number,
  eTotal: number
): OdeState {
  const eFree = Math.max(0, eTotal - st.es);
  const bindRate = k1 * eFree * st.s;
  const unbindRate = kMinus1 * st.es;
  const catRate = kCat * st.es;
  return {
    s: -bindRate + unbindRate,
    es: bindRate - unbindRate - catRate,
    p: catRate,
  };
}

function rk4Step(
  st: OdeState,
  dt: number,
  k1: number,
  kMinus1: number,
  kCat: number,
  eTotal: number
): OdeState {
  const kA = odeDerivatives(st, k1, kMinus1, kCat, eTotal);
  const sB: OdeState = {
    s: st.s + 0.5 * dt * kA.s,
    es: st.es + 0.5 * dt * kA.es,
    p: st.p + 0.5 * dt * kA.p,
  };
  const kB = odeDerivatives(sB, k1, kMinus1, kCat, eTotal);
  const sC: OdeState = {
    s: st.s + 0.5 * dt * kB.s,
    es: st.es + 0.5 * dt * kB.es,
    p: st.p + 0.5 * dt * kB.p,
  };
  const kC = odeDerivatives(sC, k1, kMinus1, kCat, eTotal);
  const sD: OdeState = {
    s: st.s + dt * kC.s,
    es: st.es + dt * kC.es,
    p: st.p + dt * kC.p,
  };
  const kD = odeDerivatives(sD, k1, kMinus1, kCat, eTotal);

  return {
    s: Math.max(0, st.s + (dt / 6) * (kA.s + 2 * kB.s + 2 * kC.s + kD.s)),
    es: Math.max(0, Math.min(eTotal, st.es + (dt / 6) * (kA.es + 2 * kB.es + 2 * kC.es + kD.es))),
    p: Math.max(0, st.p + (dt / 6) * (kA.p + 2 * kB.p + 2 * kC.p + kD.p)),
  };
}

function hillOccupancy(p: number, p50: number, nH: number): number {
  if (p <= 0) return 0;
  const pn = Math.pow(p, nH);
  const p50n = Math.pow(p50, nH);
  return pn / (p50n + pn);
}

function integrateEnzymeKinetics(p50Scale: number, kCat: number, nH: number): SimulationData {
  const kMinus1 = p50Scale; // s^-1, so Ks = k_{-1}/k_1 = p50Scale (μM)
  const ks = kMinus1 / K1;
  const km = (kMinus1 + kCat) / K1;
  const vmax = kCat * E_TOTAL;
  const v0AtS0 = (vmax * S_INITIAL) / (km + S_INITIAL);
  const v0NormAtS0 = v0AtS0 / Math.max(1e-9, vmax);

  // Characteristic substrate depletion timescale: (Km + S0) / Vmax
  const tChar = (km + S_INITIAL) / Math.max(0.2, vmax);
  const tEnd = Math.min(45.0, Math.max(2.5, tChar * 2.2));

  // Integrate transient window [0, 0.14s] with fine dt = 0.0005s
  const transientEnd = 0.14;
  const dtFine = 0.0005;
  const fineSteps = Math.round(transientEnd / dtFine);
  let stateFine: OdeState = { s: S_INITIAL, es: 0, p: 0 };
  const transientCourse: TimeCoursePoint[] = [
    {
      t: 0,
      sNorm: 1,
      esNorm: 0,
      esQssaNorm: S_INITIAL / (km + S_INITIAL),
      pNorm: 0,
    },
  ];
  for (let i = 1; i <= fineSteps; i++) {
    stateFine = rk4Step(stateFine, dtFine, K1, kMinus1, kCat, E_TOTAL);
    if (i % 4 === 0) {
      transientCourse.push({
        t: i * dtFine,
        sNorm: stateFine.s / S_INITIAL,
        esNorm: stateFine.es / E_TOTAL,
        esQssaNorm: stateFine.s / (km + stateFine.s),
        pNorm: stateFine.p / S_INITIAL,
      });
    }
  }

  // Integrate full course [0, tEnd] with dt = 0.002s (always stable for k1*S0 + k_{-1} + kCat <= 130)
  const dtFull = 0.002;
  const totalSteps = Math.round(tEnd / dtFull);
  const sampleStride = Math.max(1, Math.floor(totalSteps / 180));
  let stateFull: OdeState = { s: S_INITIAL, es: 0, p: 0 };
  const fullCourse: TimeCoursePoint[] = [
    {
      t: 0,
      sNorm: 1,
      esNorm: 0,
      esQssaNorm: S_INITIAL / (km + S_INITIAL),
      pNorm: 0,
    },
  ];
  for (let i = 1; i <= totalSteps; i++) {
    stateFull = rk4Step(stateFull, dtFull, K1, kMinus1, kCat, E_TOTAL);
    if (i % sampleStride === 0 || i === totalSteps) {
      fullCourse.push({
        t: i * dtFull,
        sNorm: stateFull.s / S_INITIAL,
        esNorm: stateFull.es / E_TOTAL,
        esQssaNorm: stateFull.s / (km + stateFull.s),
        pNorm: stateFull.p / S_INITIAL,
      });
    }
  }

  // Sample exact RK4 steady-state initial velocity across [S]/Km ratios
  const ratios = [0.25, 0.5, 1.0, 1.8, 2.8, 4.0, 4.8];
  const rk4SaturationPts = ratios.map((r) => {
    const sInit = r * km;
    let st: OdeState = { s: sInit, es: 0, p: 0 };
    const dtProbe = 0.001;
    // Let pre-steady-state transient settle for 80 ms, then measure dP/dt
    for (let step = 0; step < 80; step++) {
      st = rk4Step(st, dtProbe, K1, kMinus1, kCat, E_TOTAL);
    }
    const pBefore = st.p;
    for (let step = 0; step < 20; step++) {
      st = rk4Step(st, dtProbe, K1, kMinus1, kCat, E_TOTAL);
    }
    const measuredV0 = (st.p - pBefore) / (20 * dtProbe);
    return {
      xRatio: r,
      vNorm: Math.min(1, measuredV0 / Math.max(1e-9, vmax)),
    };
  });

  const thetaLung = hillOccupancy(P_LUNG, p50Scale, nH);
  const thetaMuscle = hillOccupancy(P_MUSCLE, p50Scale, nH);
  const deltaTheta = thetaLung - thetaMuscle;
  const hyperbolicSameP50Delta =
    hillOccupancy(P_LUNG, p50Scale, 1.0) - hillOccupancy(P_MUSCLE, p50Scale, 1.0);

  return {
    ks,
    km,
    vmax,
    v0AtS0,
    v0NormAtS0,
    tEnd,
    fullCourse,
    transientCourse,
    rk4SaturationPts,
    thetaLung,
    thetaMuscle,
    deltaTheta,
    hyperbolicSameP50Delta,
  };
}

export const EnzymeHillKineticsSimulator: React.FC = () => {
  const [nH, setNH] = useState<number>(2.8);
  const [p50Scale, setP50Scale] = useState<number>(26.0);
  const [kCat, setKCat] = useState<number>(8.0);
  const [activePreset, setActivePreset] = useState<string>('hb');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const sim = useMemo(
    () => integrateEnzymeKinetics(p50Scale, kCat, nH),
    [p50Scale, kCat, nH]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#020617');
    bg.addColorStop(1, '#0b1326');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // ─── PANEL A1 (Top-Left): Mass-Action RK4 Time-Course vs QSSA ───
    const ax = 54;
    const ay = 34;
    const aw = 398;
    const ah = 192;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let g = 1; g <= 3; g++) {
      const gy = ay + (g / 4) * ah;
      ctx.beginPath();
      ctx.moveTo(ax, gy);
      ctx.lineTo(ax + aw, gy);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.strokeRect(ax, ay, aw, ah);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('A1. 質量作用 RK4 時間演化與 ES 擬穩態 (QSSA)', ax, ay - 12);

    const drawCurveA1 = (
      pts: TimeCoursePoint[],
      tMax: number,
      accessor: (pt: TimeCoursePoint) => number,
      color: string,
      width: number,
      dashed: boolean,
      boxX: number,
      boxY: number,
      boxW: number,
      boxH: number
    ) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dashed ? [4, 4] : []);
      ctx.beginPath();
      pts.forEach((pt, idx) => {
        const px = boxX + (pt.t / tMax) * boxW;
        const py = boxY + boxH - Math.max(0, Math.min(1, accessor(pt))) * boxH;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    };

    drawCurveA1(sim.fullCourse, sim.tEnd, (p) => p.sNorm, '#38bdf8', 2.0, false, ax, ay, aw, ah);
    drawCurveA1(sim.fullCourse, sim.tEnd, (p) => p.pNorm, '#34d399', 2.0, false, ax, ay, aw, ah);
    drawCurveA1(sim.fullCourse, sim.tEnd, (p) => p.esQssaNorm, '#fcd34d', 1.4, true, ax, ay, aw, ah);
    drawCurveA1(sim.fullCourse, sim.tEnd, (p) => p.esNorm, '#f59e0b', 2.2, false, ax, ay, aw, ah);

    // Pre-steady-state zoomed inset inside A1 (top-right of A1)
    const ix = ax + aw - 148;
    const iy = ay + 12;
    const iw = 136;
    const ih = 72;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
    ctx.fillRect(ix, iy, iw, ih);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ix, iy, iw, ih);

    drawCurveA1(sim.transientCourse, 0.14, (p) => p.esQssaNorm, '#fcd34d', 1.2, true, ix, iy + 14, iw, ih - 18);
    drawCurveA1(sim.transientCourse, 0.14, (p) => p.esNorm, '#f59e0b', 1.8, false, ix, iy + 14, iw, ih - 18);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('前穩態放大 (0–140 ms)', ix + 6, iy + 11);

    // Legend & axes for A1
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('100%', ax - 6, ay + 9);
    ctx.fillText('50%', ax - 6, ay + ah / 2 + 4);
    ctx.fillText('0%', ax - 6, ay + ah + 4);

    ctx.textAlign = 'center';
    ctx.fillText('0', ax, ay + ah + 14);
    ctx.fillText(`${(sim.tEnd / 2).toFixed(1)}s`, ax + aw / 2, ay + ah + 14);
    ctx.fillText(`${sim.tEnd.toFixed(1)}s`, ax + aw, ay + ah + 14);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('━ [S]/[S]₀', ax + 8, ay + 15);
    ctx.fillStyle = '#34d399';
    ctx.fillText('━ [P]/[S]₀', ax + 78, ay + 15);
    ctx.fillStyle = '#f59e0b';
    ctx.fillText('━ [ES]/[E]ₜ', ax + 148, ay + 15);
    ctx.fillStyle = '#fcd34d';
    ctx.fillText('┅ QSSA', ax + 8, ay + 30);

    // ─── PANEL A2 (Bottom-Left): v_0([S]) Saturation Curve vs [S]/K_m ───
    const bx = 54;
    const by = 276;
    const bw = 398;
    const bh = 188;
    const maxRatio = 5.0;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let g = 1; g <= 3; g++) {
      const gy = by + (g / 4) * bh;
      ctx.beginPath();
      ctx.moveTo(bx, gy);
      ctx.lineTo(bx + bw, gy);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.strokeRect(bx, by, bw, bh);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('A2. 飽和初速曲線 v₀/Vₘₐₓ (Briggs–Haldane vs 1913 擬平衡)', bx, by - 12);

    // 1913 rapid equilibrium curve v = S / (Ks + S) where S = xRatio * Km
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const r = (i / 120) * maxRatio;
      const sConc = r * sim.km;
      const vEqNorm = sConc / (sim.ks + sConc);
      const px = bx + (r / maxRatio) * bw;
      const py = by + bh - vEqNorm * bh;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Exact QSSA curve v = r / (1 + r)
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const r = (i / 120) * maxRatio;
      const vNorm = r / (1 + r);
      const px = bx + (r / maxRatio) * bw;
      const py = by + bh - vNorm * bh;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Half-max marker at [S]/Km = 1, v/Vmax = 0.5
    const halfX = bx + (1 / maxRatio) * bw;
    const halfY = by + bh * 0.5;
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.4)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(halfX, by + bh);
    ctx.lineTo(halfX, halfY);
    ctx.lineTo(bx, halfY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Exact RK4 measured points
    for (const pt of sim.rk4SaturationPts) {
      const px = bx + (pt.xRatio / maxRatio) * bw;
      const py = by + bh - pt.vNorm * bh;
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#67e8f9';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`[S]=Kₘ (${sim.km.toFixed(1)} μM) → ½Vₘₐₓ`, halfX + 6, halfY + 12);

    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText('1.0', bx - 6, by + 9);
    ctx.fillText('0.5', bx - 6, by + bh / 2 + 4);
    ctx.fillText('0.0', bx - 6, by + bh + 4);

    ctx.textAlign = 'center';
    for (let r = 0; r <= 5; r++) {
      ctx.fillText(`${r}`, bx + (r / maxRatio) * bw, by + bh + 15);
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('無因次受質濃度 [S] / Kₘ', bx + bw / 2, H - 10);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#22d3ee';
    ctx.fillText('━ QSSA (Kₘ)', bx + 12, by + 16);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('┅ 1913 平衡 (Kₛ)', bx + 98, by + 16);
    ctx.fillStyle = '#f59e0b';
    ctx.fillText('● RK4 實測初速', bx + 206, by + 16);

    // ─── PANEL B (Right): Allosteric Oxygen Valve θ(pO2) ───
    const px0 = 506;
    const py0 = 34;
    const pw = W - px0 - 24;
    const ph = 430;

    // Shaded Working Muscle band (15..25 mmHg)
    const musLeft = px0 + (15 / P_MAX) * pw;
    const musRight = px0 + (25 / P_MAX) * pw;
    const musCenter = px0 + (P_MUSCLE / P_MAX) * pw;
    ctx.fillStyle = 'rgba(244, 63, 94, 0.13)';
    ctx.fillRect(musLeft, py0, musRight - musLeft, ph);

    // Shaded Lung Alveoli band (95..105 mmHg)
    const lungLeft = px0 + (95 / P_MAX) * pw;
    const lungRight = px0 + (105 / P_MAX) * pw;
    const lungCenter = px0 + (P_LUNG / P_MAX) * pw;
    ctx.fillStyle = 'rgba(16, 185, 129, 0.13)';
    ctx.fillRect(lungLeft, py0, lungRight - lungLeft, ph);

    // Grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let g = 1; g <= 4; g++) {
      const gy = py0 + (g / 5) * ph;
      ctx.beginPath();
      ctx.moveTo(px0, gy);
      ctx.lineTo(px0 + pw, gy);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.strokeRect(px0, py0, pw, ph);

    // Center lines for Muscle (20 mmHg) and Lung (100 mmHg)
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.55)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(musCenter, py0);
    ctx.lineTo(musCenter, py0 + ph);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
    ctx.beginPath();
    ctx.moveTo(lungCenter, py0);
    ctx.lineTo(lungCenter, py0 + ph);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#fda4af';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('肌肉 20', musCenter, py0 + 14);
    ctx.fillStyle = '#6ee7b7';
    ctx.fillText('肺泡 100', lungCenter, py0 + 14);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('B. 希爾協同曲線與生理氧氣閥門 θ(pO₂)', px0, py0 - 12);

    // Reference 1: Myoglobin monomer (nH=1, P50=2.8)
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    for (let i = 0; i <= 180; i++) {
      const p = (i / 180) * P_MAX;
      const th = hillOccupancy(p, 2.8, 1.0);
      const x = px0 + (p / P_MAX) * pw;
      const y = py0 + ph - th * ph;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Reference 2: Non-cooperative carrier at current P50 (nH=1)
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    for (let i = 0; i <= 180; i++) {
      const p = (i / 180) * P_MAX;
      const th = hillOccupancy(p, p50Scale, 1.0);
      const x = px0 + (p / P_MAX) * pw;
      const y = py0 + ph - th * ph;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Active Hill curve
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    for (let i = 0; i <= 200; i++) {
      const p = (i / 200) * P_MAX;
      const th = hillOccupancy(p, p50Scale, nH);
      const x = px0 + (p / P_MAX) * pw;
      const y = py0 + ph - th * ph;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Net delivery Δθ bracket & endpoints
    const yLung = py0 + ph - sim.thetaLung * ph;
    const yMuscle = py0 + ph - sim.thetaMuscle * ph;
    const bracketX = lungCenter + 14;

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lungCenter, yLung);
    ctx.lineTo(bracketX, yLung);
    ctx.lineTo(bracketX, yMuscle);
    ctx.lineTo(musCenter, yMuscle);
    ctx.stroke();

    // Endpoint markers
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(lungCenter, yLung, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.arc(musCenter, yMuscle, 5, 0, Math.PI * 2);
    ctx.fill();

    // Delivery delta label
    const midBracketY = (yLung + yMuscle) / 2;
    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`Δθ=${(sim.deltaTheta * 100).toFixed(1)}%`, bracketX - 6, midBracketY + 4);

    // Y axis labels
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    for (let pct = 0; pct <= 100; pct += 20) {
      const gy = py0 + ph - (pct / 100) * ph;
      ctx.fillText(`${pct}%`, px0 - 6, gy + 4);
    }

    // X axis labels
    ctx.textAlign = 'center';
    for (let p = 0; p <= 120; p += 20) {
      ctx.fillText(`${p}`, px0 + (p / P_MAX) * pw, py0 + ph + 15);
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('氧分壓 pO₂ (mmHg)', px0 + pw / 2, H - 10);

    // Legend inside Panel B bottom-right
    ctx.textAlign = 'left';
    ctx.fillStyle = '#34d399';
    ctx.fillText(`━ 當前 Hill (n_H=${nH.toFixed(1)}, P₅₀=${p50Scale.toFixed(1)})`, px0 + 14, py0 + ph - 46);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`┅ 非協同對照 (n_H=1.0, P₅₀=${p50Scale.toFixed(1)})`, px0 + 14, py0 + ph - 30);
    ctx.fillStyle = '#c084fc';
    ctx.fillText('┈ 肌紅蛋白儲氧基準 (n_H=1.0, P₅₀=2.8)', px0 + 14, py0 + ph - 14);
  }, [sim, nH, p50Scale]);

  const regimeBadge =
    kCat <= 1.2
      ? '米氏低催化擬平衡極限 (Kₘ ≈ Kₛ)'
      : nH >= 2.2
        ? '強正協同 S 型分子閥門'
        : nH <= 1.15
          ? '非協同雙曲線結合模式'
          : '中等協同轉換調節態';

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-emerald-300">
              米氏酶動力學與希爾協同效應雙面板模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              四階 Runge–Kutta 質量作用積分器對照 Briggs–Haldane 擬穩態，並即時量化肺泡與運動肌之間的協同輸氧效率
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              nH >= 2.2
                ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
                : 'border-sky-500/45 bg-sky-950/60 text-sky-300'
            }`}
          >
            {regimeBadge}
          </span>
        </div>

        {/* 預設情境按鈕列 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setNH(1.0);
              setP50Scale(2.8);
              setKCat(8.0);
              setActivePreset('mb');
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
              activePreset === 'mb'
                ? 'border-purple-400 bg-purple-950/70 text-purple-200'
                : 'border-purple-500/40 bg-purple-950/35 text-purple-300 hover:bg-purple-900/50'
            }`}
          >
            肌紅蛋白儲氧單體 (n_H = 1.0, P₅₀ = 2.8 mmHg)
          </button>
          <button
            type="button"
            onClick={() => {
              setNH(2.8);
              setP50Scale(26.0);
              setKCat(8.0);
              setActivePreset('hb');
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
              activePreset === 'hb'
                ? 'border-emerald-400 bg-emerald-950/70 text-emerald-200'
                : 'border-emerald-500/40 bg-emerald-950/35 text-emerald-300 hover:bg-emerald-900/50'
            }`}
          >
            血紅蛋白四聚體協同運輸 (n_H = 2.8, P₅₀ = 26 mmHg)
          </button>
          <button
            type="button"
            onClick={() => {
              setNH(1.0);
              setP50Scale(26.0);
              setKCat(8.0);
              setActivePreset('noncoop');
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
              activePreset === 'noncoop'
                ? 'border-amber-400 bg-amber-950/70 text-amber-200'
                : 'border-amber-500/40 bg-amber-950/35 text-amber-300 hover:bg-amber-900/50'
            }`}
          >
            假想非協同載體對比 (n_H = 1.0, P₅₀ = 26 mmHg)
          </button>
          <button
            type="button"
            onClick={() => {
              setNH(1.0);
              setP50Scale(26.0);
              setKCat(0.5);
              setActivePreset('mm1913');
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
              activePreset === 'mm1913'
                ? 'border-cyan-400 bg-cyan-950/70 text-cyan-200'
                : 'border-cyan-500/40 bg-cyan-950/35 text-cyan-300 hover:bg-cyan-900/50'
            }`}
          >
            經典米氏酶低催化擬平衡極限 (k_cat ≪ k₋₁)
          </button>
        </div>
      </div>

      {/* 雙面板主畫布 */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
        <canvas
          ref={canvasRef}
          width={920}
          height={510}
          className="block w-full h-auto rounded-lg"
        />
      </div>

      {/* 即時遙測數據卡 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">肺泡飽和度 θ(100 mmHg)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {(sim.thetaLung * 100).toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">運動肌飽和度 θ(20 mmHg)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-rose-300">
            {(sim.thetaMuscle * 100).toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">淨輸氧效率 Δθ (對照 n_H=1)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            {(sim.deltaTheta * 100).toFixed(1)}%{' '}
            <span className="text-xs font-normal text-slate-400">
              (vs {(sim.hyperbolicSameP50Delta * 100).toFixed(1)}%)
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">米氏常數 Kₘ 與初始飽和水準</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            Kₘ={sim.km.toFixed(1)} μM · v₀={(sim.v0NormAtS0 * 100).toFixed(1)}%Vₘₐₓ
          </div>
        </div>
      </div>

      {/* 三組滑桿控制列 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="hill-nh-slider" className="font-semibold text-slate-300">
              希爾協同係數 n_H
            </label>
            <span className="font-mono font-bold text-emerald-300">{nH.toFixed(1)}</span>
          </div>
          <input
            id="hill-nh-slider"
            type="range"
            min={1.0}
            max={4.0}
            step={0.1}
            value={nH}
            onChange={(e) => {
              setNH(parseFloat(e.target.value));
              setActivePreset('custom');
            }}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>1.0 (雙曲線)</span>
            <span>2.8 (血紅蛋白)</span>
            <span>4.0 (極限協同)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="p50-km-slider" className="font-semibold text-slate-300">
              半飽和尺度 P₅₀ / Kₛ
            </label>
            <span className="font-mono font-bold text-sky-300">
              {p50Scale.toFixed(1)} mmHg · μM
            </span>
          </div>
          <input
            id="p50-km-slider"
            type="range"
            min={2.0}
            max={45.0}
            step={0.5}
            value={p50Scale}
            onChange={(e) => {
              setP50Scale(parseFloat(e.target.value));
              setActivePreset('custom');
            }}
            className="mt-2 w-full accent-sky-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>2.8 (肌紅蛋白)</span>
            <span>26.0 (血紅蛋白)</span>
            <span>45.0</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="kcat-slider" className="font-semibold text-slate-300">
              催化速率 k_cat (對比 k₋₁={p50Scale.toFixed(1)})
            </label>
            <span className="font-mono font-bold text-amber-300">{kCat.toFixed(1)} s⁻¹</span>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input
              id="kcat-slider"
              type="range"
              min={0.5}
              max={30.0}
              step={0.5}
              value={kCat}
              onChange={(e) => {
                setKCat(parseFloat(e.target.value));
                setActivePreset('custom');
              }}
              className="w-full accent-amber-500"
            />
            <button
              type="button"
              onClick={() => {
                setKCat((prev) => (prev <= 1.0 ? 20.0 : 0.5));
                setActivePreset('custom');
              }}
              className="shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-amber-300 hover:bg-slate-800"
            >
              {kCat <= 1.0 ? '切高催化' : '切擬平衡'}
            </button>
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.5 (Kₘ≈Kₛ)</span>
            <span>Kₘ/Kₛ = {(sim.km / Math.max(1e-6, sim.ks)).toFixed(2)}×</span>
            <span>30.0 s⁻¹</span>
          </div>
        </div>
      </div>

      {/* 模型邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：Panel A 以固定總酶濃度 [E]ₜ = 2.0 μM、初始受質 [S]₀ = 50.0 μM 與結合常數 k₁ = 1.0 μM⁻¹s⁻¹ 進行全質量作用四階 Runge–Kutta 積分（dt = 0.002 s，前穩態放大 dt = 0.0005 s），省略產物抑制與逆催化反應；Panel B 之希爾方程為靜態唯象模型，實際血紅蛋白四聚體（α₂β₂）之協同性亦受波爾效應（pH、CO₂）與 2,3-BPG 異位效應調控。
        </p>
      </div>
    </div>
  );
};
