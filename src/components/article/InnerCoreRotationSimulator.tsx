import React, { useEffect, useMemo, useRef, useState } from 'react';

type TrajectoryModel = 'asymmetric_backtrack' | 'multidecadal_sinusoid';

interface CoreStatePoint {
  year: number;
  phiDeg: number; // Relative angular displacement wrt mantle (deg, 2000.0 = 0)
  rateDegPerYr: number; // Instantaneous differential rotation rate (deg/yr)
}

const YEAR_MIN = 1991;
const YEAR_MAX = 2024;
const TURN_YEAR = 2009.0;
const FWD_RATE = 0.34; // deg/yr characteristic super-rotation peak rate (~2003-2008)
const WAVEFORM_DT = 0.02;
const WAVEFORM_LEN = 220; // 4.4 s window around PKIKP arrival

// Smooth C1 transition helper for turnaround around TURN_YEAR
function smoothStep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes schematic inner-core differential angular displacement Δφ(t)
 * and instantaneous rate dφ/dt (deg/yr) relative to the mantle.
 *
 * - 'asymmetric_backtrack': captures Wang et al. (2024) finding of ~2003-2008
 *   super-rotation followed by ~2008-2023 backtracking at ~2-3x slower speed.
 * - 'multidecadal_sinusoid': captures Yang & Song (2023) ~70-year symmetric
 *   multidecadal oscillation scenario.
 */
function evaluateCoreTrajectory(
  year: number,
  model: TrajectoryModel,
  asymmetryRatio: number
): CoreStatePoint {
  if (model === 'multidecadal_sinusoid') {
    // Period T = 70 yr, peak around 2009.0 (turning point), previous turning point ~1974
    const period = 70;
    const omega = (2 * Math.PI) / period;
    const tPeak = 2009.0;
    const ampDeg = 2.4;
    const phase = omega * (year - (tPeak - period / 4));
    const phiDeg = ampDeg * Math.sin(phase) - ampDeg * Math.sin(omega * (2000.0 - (tPeak - period / 4)));
    const rateDegPerYr = ampDeg * omega * Math.cos(phase);
    return { year, phiDeg, rateDegPerYr };
  }

  // Asymmetric backtracking trajectory (piecewise integrated rate for exact C1 continuity)
  const step = 0.1;
  const evalRate = (t: number): number => {
    const bwdRate = -FWD_RATE / Math.max(1.0, asymmetryRatio);
    // Pre-2001 gradual ramp up from slower/sub-rotating 1990s toward 2003-2008 super-rotation
    const rampIn = smoothStep(1992.0, 2002.5, t);
    const turn = smoothStep(TURN_YEAR - 1.0, TURN_YEAR + 1.0, t);
    const earlyRate = 0.14;
    const forwardRate = earlyRate + (FWD_RATE - earlyRate) * rampIn;
    return forwardRate * (1 - turn) + bwdRate * turn;
  };

  // Integrate from anchor 2000.0 -> year
  let phiDeg = 0;
  const dir = year >= 2000.0 ? 1 : -1;
  const dist = Math.abs(year - 2000.0);
  const steps = Math.max(1, Math.ceil(dist / step));
  const h = (dir * dist) / steps;
  for (let i = 0; i < steps; i++) {
    const tMid = 2000.0 + (i + 0.5) * h;
    phiDeg += evalRate(tMid) * h;
  }

  return {
    year,
    phiDeg,
    rateDegPerYr: evalRate(year),
  };
}

interface WaveformResult {
  times: Float64Array;
  refWave: Float64Array;
  obsWave: Float64Array;
  correlation: number;
  travelTimeShiftMs: number;
}

/**
 * Synthesizes band-limited PKIKP + inner-core scattered coda waveforms
 * for reference epoch and target epoch. When Δφ(t_obs) re-occupies Δφ(t_ref),
 * travel-time perturbation vanishes and scattered coda phases re-align (R -> 1).
 */
function synthesizePkikpComparison(phiRef: number, phiObs: number): WaveformResult {
  const times = new Float64Array(WAVEFORM_LEN);
  const refWave = new Float64Array(WAVEFORM_LEN);
  const obsWave = new Float64Array(WAVEFORM_LEN);

  // Sensitivity ~ -28 ms per degree of differential inner-core rotation along SSI -> YKA/ILAR
  const travelSensitivityMsPerDeg = -28.0;
  const travelTimeShiftMs = (phiObs - phiRef) * travelSensitivityMsPerDeg;
  const dtRefSec = (phiRef * travelSensitivityMsPerDeg) / 1000.0;
  const dtObsSec = (phiObs * travelSensitivityMsPerDeg) / 1000.0;

  const evalSignal = (t: number, phi: number, dtSec: number): number => {
    const tShifted = t - dtSec;
    // Direct PKIKP Ricker-like wavelet centered at 1.15 s
    const tp = tShifted - 1.15;
    const f0 = 1.65;
    const arg = Math.PI * f0 * tp;
    const direct = (1 - 2 * arg * arg) * Math.exp(-arg * arg);

    // Inner-core heterogeneity coda (sensitive to lateral velocity structure sweeping past ray)
    const codaModes = [
      { tau: 1.75, amp: 0.42, freq: 9.2, kPhi: 1.85, width: 0.34 },
      { tau: 2.35, amp: 0.34, freq: 11.8, kPhi: -2.45, width: 0.42 },
      { tau: 2.95, amp: 0.28, freq: 13.6, kPhi: 3.1, width: 0.48 },
      { tau: 3.55, amp: 0.19, freq: 10.4, kPhi: -1.9, width: 0.45 },
    ];

    let coda = 0;
    for (const m of codaModes) {
      const dtM = tShifted - m.tau;
      const env = Math.exp(-(dtM * dtM) / (2 * m.width * m.width));
      coda += m.amp * env * Math.cos(m.freq * dtM + m.kPhi * phi);
    }

    return direct + coda;
  };

  let sumRefObs = 0;
  let sumRef2 = 0;
  let sumObs2 = 0;

  for (let i = 0; i < WAVEFORM_LEN; i++) {
    const t = i * WAVEFORM_DT;
    times[i] = t;
    const r = evalSignal(t, phiRef, dtRefSec);
    const o = evalSignal(t, phiObs, dtObsSec);
    refWave[i] = r;
    obsWave[i] = o;
    sumRefObs += r * o;
    sumRef2 += r * r;
    sumObs2 += o * o;
  }

  const denom = Math.sqrt(sumRef2 * sumObs2);
  const correlation = denom > 1e-12 ? Math.max(-1, Math.min(1, sumRefObs / denom)) : 1;

  return { times, refWave, obsWave, correlation, travelTimeShiftMs };
}

export const InnerCoreRotationSimulator: React.FC = () => {
  const [obsYear, setObsYear] = useState<number>(2019.0);
  const [refYear, setRefYear] = useState<number>(2005.0);
  const [asymmetryRatio, setAsymmetryRatio] = useState<number>(2.5);
  const [model, setModel] = useState<TrajectoryModel>('asymmetric_backtrack');
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const trajectoryCurve = useMemo(() => {
    const pts: CoreStatePoint[] = [];
    for (let y = YEAR_MIN; y <= YEAR_MAX + 0.001; y += 0.25) {
      pts.push(evaluateCoreTrajectory(Number(y.toFixed(2)), model, asymmetryRatio));
    }
    return pts;
  }, [model, asymmetryRatio]);

  const refState = useMemo(
    () => evaluateCoreTrajectory(refYear, model, asymmetryRatio),
    [refYear, model, asymmetryRatio]
  );

  const obsState = useMemo(
    () => evaluateCoreTrajectory(obsYear, model, asymmetryRatio),
    [obsYear, model, asymmetryRatio]
  );

  const waveform = useMemo(
    () => synthesizePkikpComparison(refState.phiDeg, obsState.phiDeg),
    [refState.phiDeg, obsState.phiDeg]
  );

  // Respect prefers-reduced-motion; play only on user toggle
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      setObsYear((prev) => {
        const next = prev + dt * 2.4;
        return next > YEAR_MAX ? YEAR_MIN : Number(next.toFixed(2));
      });
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Draw Earth cross-section, trajectory chart, and PKIKP waveform comparison
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    // Subtle background grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // ─── PANEL A (Left): 2D Earth Interior Cross-Section & PKIKP Ray Path ───
    const cx = 198;
    const cy = 242;
    const rEarth = 160;
    const rCMB = 88; // ~2900 km depth (3480 km / 6371 km)
    const rICB = 34; // ~5150 km depth (1221 km / 6371 km)

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('A. 地球內部剖面與 PKIKP 地震波射線', 18, 24);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.fillText('地函鎖定參考系（內核旋轉視覺放大 25×）', 18, 40);

    // Mantle
    const mantleGrad = ctx.createRadialGradient(cx, cy, rCMB, cx, cy, rEarth);
    mantleGrad.addColorStop(0, '#33221c');
    mantleGrad.addColorStop(0.7, '#1f2937');
    mantleGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = mantleGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, rEarth, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Liquid Outer Core
    const outerGrad = ctx.createRadialGradient(cx, cy, rICB, cx, cy, rCMB);
    outerGrad.addColorStop(0, '#9a3412');
    outerGrad.addColorStop(0.55, '#7c2d12');
    outerGrad.addColorStop(1, '#451a03');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, rCMB, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.6)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Solid Inner Core (rotating by magnified Δφ)
    const visualMag = 25;
    const rotRad = (obsState.phiDeg * visualMag * Math.PI) / 180;
    const refRotRad = (refState.phiDeg * visualMag * Math.PI) / 180;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotRad);

    const innerGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, rICB);
    innerGrad.addColorStop(0, '#fef08a');
    innerGrad.addColorStop(0.65, '#f59e0b');
    innerGrad.addColorStop(1, '#b45309');
    ctx.fillStyle = innerGrad;
    ctx.beginPath();
    ctx.arc(0, 0, rICB, 0, Math.PI * 2);
    ctx.fill();

    // Heterogeneity markers inside solid inner core to visualize rotation & re-alignment
    ctx.strokeStyle = 'rgba(69, 26, 3, 0.75)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 8, Math.sin(a) * 8);
      ctx.lineTo(Math.cos(a) * (rICB - 3), Math.sin(a) * (rICB - 3));
      ctx.stroke();
    }
    // Primary red heterogeneity lobe marker
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(rICB * 0.56, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fef2f2';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.restore();

    // Reference orientation ghost tick on ICB ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(refRotRad);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rICB + 2, 0);
    ctx.lineTo(rICB + 10, 0);
    ctx.stroke();
    ctx.restore();

    // ICB boundary stroke
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, rICB, 0, Math.PI * 2);
    ctx.stroke();

    // Source (SSI - South Sandwich Islands) & Array (YKA / ILAR)
    const srcAngle = 0.38 * Math.PI; // lower-right hemisphere
    const rcvAngle = -0.68 * Math.PI; // upper-left hemisphere
    const sx = cx + Math.cos(srcAngle) * rEarth;
    const sy = cy + Math.sin(srcAngle) * rEarth;
    const rx = cx + Math.cos(rcvAngle) * rEarth;
    const ry = cy + Math.sin(rcvAngle) * rEarth;

    // Reference PKP(BC) grazing ray (outer core only)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(cx + 46, cy - 38, rx, ry);
    ctx.stroke();
    ctx.setLineDash([]);

    // PKIKP ray passing directly through inner core
    const p1x = cx + (sx - cx) * 0.21;
    const p1y = cy + (sy - cy) * 0.21;
    const p2x = cx + (rx - cx) * 0.21;
    const p2y = cy + (ry - cy) * 0.21;

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(p1x, p1y);
    ctx.stroke();

    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(p1x, p1y);
    ctx.lineTo(p2x, p2y);
    ctx.stroke();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(p2x, p2y);
    ctx.lineTo(rx, ry);
    ctx.stroke();

    // Source star / marker
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff1f2';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Receiver triangle
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(rx, ry - 6);
    ctx.lineTo(rx - 5.5, ry + 5);
    ctx.lineTo(rx + 5.5, ry + 5);
    ctx.closePath();
    ctx.fill();

    // Labels
    ctx.fillStyle = '#fda4af';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('SSI 南桑威奇群島震源', sx - 44, sy + 16);

    ctx.fillStyle = '#7dd3fc';
    ctx.textAlign = 'center';
    ctx.fillText('YKA / ILAR 陣列', rx + 8, ry - 11);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('地函 (0–2900 km)', cx, cy - rEarth + 18);
    ctx.fillStyle = '#fdba74';
    ctx.fillText('液態外核 (2900–5150 km)', cx, cy - rCMB + 16);
    ctx.fillStyle = '#fef08a';
    ctx.fillText('固態內核 (5150–6371 km)', cx, cy + rICB + 14);

    // Legend under globe
    ctx.textAlign = 'left';
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#34d399';
    ctx.fillText('━ PKIKP 穿核射線', 20, H - 30);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('│ t_ref 基準方位', 132, H - 30);
    ctx.fillStyle = '#f87171';
    ctx.fillText('● 內核異質體方位', 238, H - 30);

    // ─── PANEL B (Top Right): Differential Rotation Trajectory Δφ(t) ───
    const bx = 408;
    const by = 46;
    const bw = W - bx - 22;
    const bh = 166;

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('B. 內核相對於地函之累積旋轉相位 Δφ(t) (1991–2024)', bx, 24);

    // Phase shaded background regions
    const yearToX = (y: number) => bx + ((y - YEAR_MIN) / (YEAR_MAX - YEAR_MIN)) * bw;
    const phiMin = -1.6;
    const phiMax = 3.0;
    const phiToY = (p: number) => by + bh - ((p - phiMin) / (phiMax - phiMin)) * bh;

    // 2003-2008 super-rotation band
    const x2003 = yearToX(2003);
    const x2008 = yearToX(2008.5);
    const x2023 = yearToX(2023);

    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.fillRect(x2003, by, x2008 - x2003, bh);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
    ctx.fillRect(x2008, by, x2023 - x2008, bh);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, bw, bh);

    // Zero baseline
    const yZero = phiToY(0);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(bx, yZero);
    ctx.lineTo(bx + bw, yZero);
    ctx.stroke();

    // Reference orientation horizontal dashed line
    const yRefPhi = phiToY(refState.phiDeg);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(bx, yRefPhi);
    ctx.lineTo(bx + bw, yRefPhi);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw trajectory curve
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    trajectoryCurve.forEach((pt, idx) => {
      const px = yearToX(pt.year);
      const py = phiToY(pt.phiDeg);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Markers for t_ref and t_obs
    const rxDot = yearToX(refYear);
    const ryDot = phiToY(refState.phiDeg);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(rxDot, ryDot, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const oxDot = yearToX(obsYear);
    const oyDot = phiToY(obsState.phiDeg);
    ctx.fillStyle = waveform.correlation >= 0.92 ? '#34d399' : '#fb7185';
    ctx.beginPath();
    ctx.arc(oxDot, oyDot, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Annotations
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#7dd3fc';
    ctx.textAlign = 'center';
    ctx.fillText('超速正轉', (x2003 + x2008) / 2, by + 14);
    ctx.fillStyle = '#fcd34d';
    ctx.fillText(
      model === 'asymmetric_backtrack' ? `慢速回溯 (~${asymmetryRatio.toFixed(1)}× 減速)` : '對稱反轉半週期',
      (x2008 + x2023) / 2,
      by + 14
    );

    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText('+2.5°', bx - 5, phiToY(2.5) + 3);
    ctx.fillText('0°', bx - 5, yZero + 3);
    ctx.fillText('-1.0°', bx - 5, phiToY(-1.0) + 3);

    ctx.textAlign = 'center';
    for (const yr of [1995, 2000, 2005, 2010, 2015, 2020]) {
      ctx.fillText(String(yr), yearToX(yr), by + bh + 14);
    }

    // ─── PANEL C (Bottom Right): Synthesized PKIKP Waveform Comparison ───
    const wx = 408;
    const wy = 266;
    const ww = W - wx - 22;
    const wh = 160;

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('C. 合成 PKIKP 穿核地震波形比對（散射尾波與直達相位）', wx, 250);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.strokeRect(wx, wy, ww, wh);

    const wMidY = wy + wh / 2;
    const wAmpScale = wh * 0.38;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.beginPath();
    ctx.moveTo(wx, wMidY);
    ctx.lineTo(wx + ww, wMidY);
    ctx.stroke();

    // Reference waveform (cyan dashed)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    for (let i = 0; i < WAVEFORM_LEN; i++) {
      const px = wx + (i / (WAVEFORM_LEN - 1)) * ww;
      const py = wMidY - waveform.refWave[i] * wAmpScale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Observed waveform (emerald on rematch, amber/rose otherwise)
    const isRematch = waveform.correlation >= 0.92;
    ctx.strokeStyle = isRematch ? '#34d399' : '#fb923c';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < WAVEFORM_LEN; i++) {
      const px = wx + (i / (WAVEFORM_LEN - 1)) * ww;
      const py = wMidY - waveform.obsWave[i] * wAmpScale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Waveform legend & live correlation badge inside panel
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`--- 基準年份 ${refYear.toFixed(1)}`, wx + 10, wy + 16);
    ctx.fillStyle = isRematch ? '#34d399' : '#fb923c';
    ctx.fillText(`━━ 觀測年份 ${obsYear.toFixed(1)}`, wx + 128, wy + 16);

    ctx.textAlign = 'right';
    ctx.font = 'bold 11px monospace';
    ctx.fillStyle = isRematch ? '#34d399' : '#fcd34d';
    const rematchNote =
      isRematch && Math.abs(obsYear - refYear) >= 3.0
        ? ' [回溯重現 Re-match!]'
        : '';
    ctx.fillText(`R = ${waveform.correlation.toFixed(3)}${rematchNote}`, wx + ww - 10, wy + 16);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PKIKP 相對走時窗（秒）：直達波 + 內核非均質散射尾波 (Coda)', wx + ww / 2, H - 14);
  }, [
    obsYear,
    refYear,
    asymmetryRatio,
    model,
    trajectoryCurve,
    refState,
    obsState,
    waveform,
  ]);

  const regimeLabel =
    model === 'multidecadal_sinusoid'
      ? '約 70 年多十年震盪模型 (Yang & Song 2023)'
      : obsState.rateDegPerYr > 0.05
        ? '超速正轉期 (Super-rotation)'
        : obsState.rateDegPerYr < -0.05
          ? '慢速回溯反轉期 (Backtracking)'
          : '轉折停滯窗口 (Turnaround)';

  const isWaveformRematch =
    waveform.correlation >= 0.92 && Math.abs(obsYear - refYear) >= 3.0;

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* Header & Presets */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-amber-300">
              地球固態內核回溯旋轉與 PKIKP 地震波形反演實驗室
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              對照南桑威奇群島重複地震穿過內核至北美 YKA / ILAR 陣列的波形相似度反轉與累積旋轉相位
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              isWaveformRematch
                ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
                : 'border-amber-500/45 bg-amber-950/60 text-amber-300'
            }`}
          >
            {isWaveformRematch ? '✓ 跨年代波形重現 (R ≥ 0.92)' : regimeLabel}
          </span>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setModel('asymmetric_backtrack');
              setAsymmetryRatio(2.5);
              setRefYear(2003.5);
              setObsYear(2008.0);
            }}
            className="rounded-lg border border-sky-500/40 bg-sky-950/40 px-2.5 py-1.5 font-medium text-sky-300 hover:bg-sky-900/50"
          >
            2003–2008 超速正轉階段
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setModel('asymmetric_backtrack');
              setAsymmetryRatio(2.5);
              setRefYear(2005.0);
              setObsYear(2019.0);
            }}
            className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1.5 font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            2008–2023 慢速回溯反轉 (慢 2.5 倍)
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setModel('multidecadal_sinusoid');
              setAsymmetryRatio(1.0);
              setRefYear(2005.0);
              setObsYear(2015.0);
            }}
            className="rounded-lg border border-purple-500/40 bg-purple-950/40 px-2.5 py-1.5 font-medium text-purple-300 hover:bg-purple-900/50"
          >
            約 70 年多十年週期震盪模型
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="rounded-lg border border-cyan-500/50 bg-cyan-950/50 px-2.5 py-1.5 font-semibold text-cyan-300 hover:bg-cyan-900/50"
          >
            {isPlaying ? '⏸ 暫停年代掃描' : '▶ 自動掃描 1991–2024'}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setModel('asymmetric_backtrack');
              setAsymmetryRatio(2.5);
              setRefYear(2005.0);
              setObsYear(2019.0);
            }}
            className="rounded-lg border border-slate-600 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
          >
            ↺ 重設
          </button>
        </div>
      </div>

      {/* Main Canvas */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
        <canvas
          ref={canvasRef}
          width={920}
          height={460}
          className="block w-full h-auto rounded-lg"
        />
      </div>

      {/* KPI Cards */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">觀測年份 t_obs / 基準 t_ref</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            {obsYear.toFixed(1)} vs {refYear.toFixed(1)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">內核累積相對相位 Δφ(t)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {obsState.phiDeg >= 0 ? '+' : ''}
            {obsState.phiDeg.toFixed(2)}°（{obsState.rateDegPerYr >= 0 ? '+' : ''}
            {obsState.rateDegPerYr.toFixed(2)}°/yr）
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">PKIKP 波形互相關係數 R</div>
          <div
            className={`mt-1 font-mono text-sm sm:text-base font-bold ${
              waveform.correlation >= 0.92 ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {waveform.correlation.toFixed(3)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">相對基準走時差 δt</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-cyan-300">
            {waveform.travelTimeShiftMs >= 0 ? '+' : ''}
            {waveform.travelTimeShiftMs.toFixed(1)} ms
          </div>
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">觀測重複地震年份 t_obs</span>
            <span className="font-mono font-bold text-amber-300">{obsYear.toFixed(1)}</span>
          </div>
          <input
            type="range"
            min={YEAR_MIN}
            max={YEAR_MAX}
            step={0.5}
            value={obsYear}
            onChange={(e) => {
              setIsPlaying(false);
              setObsYear(parseFloat(e.target.value));
            }}
            aria-label="觀測重複地震年份"
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>1991</span>
            <span>2008 轉折</span>
            <span>2024</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">對照基準年份 t_ref</span>
            <span className="font-mono font-bold text-sky-300">{refYear.toFixed(1)}</span>
          </div>
          <input
            type="range"
            min={1995}
            max={2010}
            step={0.5}
            value={refYear}
            onChange={(e) => {
              setIsPlaying(false);
              setRefYear(parseFloat(e.target.value));
            }}
            aria-label="對照基準年份"
            className="mt-2 w-full accent-sky-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>1995</span>
            <span>2005 (正轉中期)</span>
            <span>2010</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">回溯減速倍率 (正轉／反轉比)</span>
            <span className="font-mono font-bold text-emerald-300">
              {model === 'multidecadal_sinusoid' ? '對稱週期' : `${asymmetryRatio.toFixed(1)}×`}
            </span>
          </div>
          <input
            type="range"
            min={1.0}
            max={3.5}
            step={0.1}
            value={asymmetryRatio}
            onChange={(e) => {
              setModel('asymmetric_backtrack');
              setAsymmetryRatio(parseFloat(e.target.value));
            }}
            aria-label="回溯減速倍率"
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>1.0× (等速反轉)</span>
            <span>2.5× (Wang 2024 觀測範圍)</span>
            <span>3.5×</span>
          </div>
        </div>
      </div>

      {/* Model boundary note */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：本互動實驗採地球二維赤道／大圓切面示意投影（內核累積旋轉角於畫布上放大 25 倍以利肉眼辨識），並以帶限合成 PKIKP 直達波與內核非均質散射尾波模擬波形反轉重現機制，旨在重現 Wang 等人（2024）之波形對稱重現原理與 Yang &amp; Song（2023）多十年震盪概念，並非真實 YKA／ILAR 原始地震儀陣列資料檔案。
        </p>
      </div>
    </div>
  );
};
