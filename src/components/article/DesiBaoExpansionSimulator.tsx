import React, { useState, useEffect, useRef, useMemo } from 'react';

type CosmologyPreset = 'lcdm' | 'pantheon' | 'union3' | 'desy5';
type RightPlotMode = 'hz' | 'rho';

interface PresetConfig {
  id: CosmologyPreset;
  label: string;
  w0: number;
  wa: number;
  sigmaNote: string;
}

const PRESETS: PresetConfig[] = [
  {
    id: 'lcdm',
    label: 'ΛCDM 基準 (0σ)',
    w0: -1.0,
    wa: 0.0,
    sigmaNote: '愛因斯坦宇宙常數基準（w₀ = -1, wₐ = 0）',
  },
  {
    id: 'pantheon',
    label: 'DESI+CMB+Pantheon+ (~2.5σ)',
    w0: -0.827,
    wa: -0.75,
    sigmaNote: 'DESI 2024 VI 結合 Pantheon+（約 2.5σ 偏差）',
  },
  {
    id: 'union3',
    label: 'DESI+CMB+Union3 (~3.5σ)',
    w0: -0.65,
    wa: -1.27,
    sigmaNote: 'DESI 2024 VI 結合 Union3（約 3.5σ 偏差）',
  },
  {
    id: 'desy5',
    label: 'DESI+CMB+DES Y5 (~3.9σ)',
    w0: -0.727,
    wa: -1.05,
    sigmaNote: 'DESI 2024 VI 結合 DES Y5（約 3.9σ 偏差）',
  },
];

// Flat cosmology baseline parameters (Planck / DESI fiducial scale)
const H0 = 67.4; // km/s/Mpc
const OMEGA_M = 0.315;
const OMEGA_R = 9.0e-5;
const OMEGA_DE = 1.0 - OMEGA_M - OMEGA_R;
const RD_MPC = 147.09; // Sound horizon at baryon drag epoch (Mpc)
const C_LIGHT_KMS = 299792.458;

// Representative DESI DR1 BAO redshift bin tracers (0.1 < z < 4.2)
const DESI_BINS = [
  { z: 0.30, label: 'BGS' },
  { z: 0.51, label: 'LRG1' },
  { z: 0.71, label: 'LRG2' },
  { z: 0.93, label: 'LRG3+ELG1' },
  { z: 1.32, label: 'ELG2' },
  { z: 1.49, label: 'QSO' },
  { z: 2.33, label: 'Lyα' },
];

function computeDarkEnergyRatio(z: number, w0: number, wa: number): number {
  const a = 1 / (1 + z);
  const exponent = 3 * (1 + w0 + wa);
  return Math.pow(1 + z, exponent) * Math.exp(-3 * wa * (1 - a));
}

function computeHz(z: number, w0: number, wa: number): number {
  const zp1 = 1 + z;
  const rhoRatio = computeDarkEnergyRatio(z, w0, wa);
  const e2 =
    OMEGA_M * Math.pow(zp1, 3) +
    OMEGA_R * Math.pow(zp1, 4) +
    OMEGA_DE * rhoRatio;
  return H0 * Math.sqrt(Math.max(1e-6, e2));
}

function computeComovingDistanceMpc(zTarget: number, w0: number, wa: number): number {
  const steps = 80;
  const dz = zTarget / steps;
  let integral = 0;
  for (let i = 0; i <= steps; i++) {
    const z = i * dz;
    const weight = i === 0 || i === steps ? 0.5 : i % 2 === 1 ? 2 : 1;
    // Trapezoidal rule if we just do simple trapezoid:
    const h = computeHz(z, w0, wa);
    if (i === 0 || i === steps) {
      integral += 0.5 * (C_LIGHT_KMS / h);
    } else {
      integral += C_LIGHT_KMS / h;
    }
    void weight;
  }
  return integral * dz;
}

function computeDvMpc(z: number, w0: number, wa: number): number {
  if (z <= 0) return 0;
  const dm = computeComovingDistanceMpc(z, w0, wa);
  const dh = C_LIGHT_KMS / computeHz(z, w0, wa);
  return Math.cbrt(z * dm * dm * dh);
}

// Toy phenomenological galaxy two-point correlation function s^2 * xi(s)
// Showing smooth clustering baseline + frozen BAO acoustic bump centered at s_peak
function evalCorrelationS2Xi(sMpc: number, sPeakMpc: number, includeBao: boolean): number {
  const smooth = 38 * Math.exp(-sMpc / 110) - 8 * Math.exp(-sMpc / 45);
  if (!includeBao) return smooth;
  const sigma = 11.5;
  const baoAmp = 24.5;
  const bao = baoAmp * Math.exp(-0.5 * Math.pow((sMpc - sPeakMpc) / sigma, 2));
  return smooth + bao;
}

export const DesiBaoExpansionSimulator: React.FC = () => {
  const [w0, setW0] = useState<number>(-0.727);
  const [wa, setWa] = useState<number>(-1.05);
  const [probeZ, setProbeZ] = useState<number>(0.71);
  const [rightPlotMode, setRightPlotMode] = useState<RightPlotMode>('hz');
  const [showNoBaoRef, setShowNoBaoRef] = useState<boolean>(true);

  const leftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rightCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const metrics = useMemo(() => {
    const wz = w0 + wa * (probeZ / (1 + probeZ));
    const rhoRatio = computeDarkEnergyRatio(probeZ, w0, wa);
    const hz = computeHz(probeZ, w0, wa);
    const hzLcdm = computeHz(probeZ, -1.0, 0.0);
    const expansionVel = hz / (1 + probeZ);
    const expansionVelLcdm = hzLcdm / (1 + probeZ);

    // Distance ratio relative to LCDM at probeZ
    const dvModel = computeDvMpc(probeZ, w0, wa);
    const dvLcdm = computeDvMpc(probeZ, -1.0, 0.0);
    const apparentScaleFactor = dvLcdm > 0 ? dvModel / dvLcdm : 1.0;
    const apparentPeakMpc = RD_MPC * apparentScaleFactor;

    // Deceleration parameter q(z): q = -1 - d(ln H)/d(ln a) = -1 + (1+z)/H * dH/dz
    const eps = 0.002;
    const dHdz = (computeHz(probeZ + eps, w0, wa) - computeHz(Math.max(0, probeZ - eps), w0, wa)) / (probeZ >= eps ? 2 * eps : eps);
    const qz = -1 + ((1 + probeZ) / hz) * dHdz;

    // Find active preset if close
    const activePreset = PRESETS.find(
      (p) => Math.abs(p.w0 - w0) < 0.015 && Math.abs(p.wa - wa) < 0.03
    );

    return {
      wz,
      rhoRatio,
      hz,
      hzLcdm,
      expansionVel,
      expansionVelLcdm,
      apparentScaleFactor,
      apparentPeakMpc,
      qz,
      activePreset,
    };
  }, [w0, wa, probeZ]);

  // Left Canvas: Standard Ruler r_d ≈ 147 Mpc in Two-Point Correlation Function s^2 ξ(s)
  useEffect(() => {
    const canvas = leftCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, w, h);

    const padL = 50;
    const padR = 20;
    const padT = 38;
    const padB = 42;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const sMin = 50;
    const sMax = 210;
    const yMin = -2;
    const yMax = 40;

    const xForS = (s: number) => padL + ((s - sMin) / (sMax - sMin)) * plotW;
    const yForVal = (v: number) => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

    // Subtle grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    [0, 10, 20, 30, 40].forEach((tick) => {
      const py = yForVal(tick);
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(w - padR, py);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${tick}`, padL - 6, py + 3);
    });

    [60, 90, 120, 147, 180, 200].forEach((sTick) => {
      const px = xForS(sTick);
      ctx.strokeStyle = sTick === 147 ? 'rgba(56, 189, 248, 0.35)' : 'rgba(148, 163, 184, 0.12)';
      ctx.beginPath();
      ctx.moveTo(px, padT);
      ctx.lineTo(px, h - padB);
      ctx.stroke();

      ctx.fillStyle = sTick === 147 ? '#38bdf8' : '#94a3b8';
      ctx.font = sTick === 147 ? 'bold 10px monospace' : '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(sTick === 147 ? 'r_d≈147' : `${sTick}`, px, h - padB + 15);
    });
    ctx.textAlign = 'left';

    // Axes
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, h - padB);
    ctx.lineTo(w - padR, h - padB);
    ctx.stroke();

    // No-BAO smooth baseline
    if (showNoBaoRef) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const s = sMin + (i / 120) * (sMax - sMin);
        const val = evalCorrelationS2Xi(s, RD_MPC, false);
        const px = xForS(s);
        const py = yForVal(val);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // ΛCDM fiducial BAO curve (peaking at true r_d = 147.09 Mpc)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    for (let i = 0; i <= 140; i++) {
      const s = sMin + (i / 140) * (sMax - sMin);
      const val = evalCorrelationS2Xi(s, RD_MPC, true);
      const px = xForS(s);
      const py = yForVal(val);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Active (w0, wa) apparent BAO correlation profile if projected via ΛCDM distance ruler
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i <= 140; i++) {
      const s = sMin + (i / 140) * (sMax - sMin);
      const val = evalCorrelationS2Xi(s, metrics.apparentPeakMpc, true);
      const px = xForS(s);
      const py = yForVal(val);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Vertical marker at apparent BAO peak
    const peakX = xForS(Math.max(sMin + 5, Math.min(sMax - 5, metrics.apparentPeakMpc)));
    const peakVal = evalCorrelationS2Xi(metrics.apparentPeakMpc, metrics.apparentPeakMpc, true);
    const peakY = yForVal(peakVal);

    ctx.strokeStyle = 'rgba(251, 191, 36, 0.5)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(peakX, padT + 18);
    ctx.lineTo(peakX, h - padB);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(peakX, peakY, 5, 0, Math.PI * 2);
    ctx.fill();

    // Inset schematic: Frozen spherical acoustic shell (standard ruler r_d)
    const cx = w - 68;
    const cy = padT + 44;
    const rVis = 26;
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, rVis + 6);
    grad.addColorStop(0, 'rgba(251, 191, 36, 0.85)');
    grad.addColorStop(0.25, 'rgba(56, 189, 248, 0.12)');
    grad.addColorStop(0.75, 'rgba(56, 189, 248, 0.42)');
    grad.addColorStop(1, 'rgba(7, 11, 20, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rVis + 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, rVis * 0.78, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#bae6fd';
    ctx.font = '9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('凍結聲波殼層 r_d', cx, cy + rVis + 11);

    // Titles & Legend
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(`星系兩點相關函數 s²ξ(s) · 紅移 z = ${probeZ.toFixed(2)} 標準尺峰值`, 14, 20);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '10px monospace';
    ctx.fillText('--- ΛCDM (r_d = 147.1 Mpc)', padL + 6, padT + 14);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(
      `— (w₀,wₐ) 視尺度峰值: ${metrics.apparentPeakMpc.toFixed(1)} Mpc`,
      padL + 6,
      padT + 28
    );

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('共動星系對間距 s (Mpc)', padL + plotW / 2, h - 8);
    ctx.textAlign = 'left';
  }, [probeZ, metrics.apparentPeakMpc, showNoBaoRef]);

  // Right Canvas: Cosmic Expansion Rate H(z)/(1+z) or Dark Energy Density rho_DE(z)/rho_DE,0
  useEffect(() => {
    const canvas = rightCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, w, h);

    const padL = 54;
    const padR = 20;
    const padT = 38;
    const padB = 42;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const zMin = 0;
    const zMax = 2.5;
    const xForZ = (z: number) => padL + ((z - zMin) / (zMax - zMin)) * plotW;

    if (rightPlotMode === 'hz') {
      const yMin = 50;
      const yMax = 115;
      const yForV = (v: number) => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

      // Grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1;
      [60, 75, 90, 105].forEach((tick) => {
        const py = yForV(tick);
        ctx.beginPath();
        ctx.moveTo(padL, py);
        ctx.lineTo(w - padR, py);
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = '10px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${tick}`, padL - 6, py + 3);
      });

      [0, 0.5, 1.0, 1.5, 2.0, 2.5].forEach((zTick) => {
        const px = xForZ(zTick);
        ctx.beginPath();
        ctx.moveTo(px, padT);
        ctx.lineTo(px, h - padB);
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${zTick.toFixed(1)}`, px, h - padB + 15);
      });
      ctx.textAlign = 'left';

      // Axes
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(padL, padT);
      ctx.lineTo(padL, h - padB);
      ctx.lineTo(w - padR, h - padB);
      ctx.stroke();

      // LCDM reference curve H(z)/(1+z)
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 2.0;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const z = zMin + (i / 120) * (zMax - zMin);
        const val = computeHz(z, -1.0, 0.0) / (1 + z);
        const px = xForZ(z);
        const py = yForV(val);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Active (w0, wa) curve
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const z = zMin + (i / 120) * (zMax - zMin);
        const val = computeHz(z, w0, wa) / (1 + z);
        const px = xForZ(z);
        const py = yForV(Math.max(yMin, Math.min(yMax, val)));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // DESI DR1 BAO tracer redshift markers on bottom strip
      DESI_BINS.forEach((bin) => {
        const bx = xForZ(bin.z);
        const by = yForV(computeHz(bin.z, w0, wa) / (1 + bin.z));
        ctx.fillStyle = 'rgba(16, 185, 129, 0.85)';
        ctx.beginPath();
        ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
        ctx.fill();
      });

      // Probe marker
      const curX = xForZ(probeZ);
      const curY = yForV(Math.max(yMin, Math.min(yMax, metrics.expansionVel)));
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(curX, padT);
      ctx.lineTo(curX, h - padB);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(curX, curY, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('宇宙膨脹速率演化 H(z)/(1+z) [km/s/Mpc]', 14, 20);

      ctx.fillStyle = '#38bdf8';
      ctx.font = '10px monospace';
      ctx.fillText('--- ΛCDM (z≈0.64 轉向加速膨脹)', padL + 6, padT + 14);
      ctx.fillStyle = '#34d399';
      ctx.fillText('● DESI DR1 BAO 巡天紅移分箱', padL + 6, padT + 28);
    } else {
      // Dark energy density ratio rho_DE(z) / rho_DE,0
      const yMin = 0.2;
      const yMax = 2.0;
      const yForR = (v: number) => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1;
      [0.5, 1.0, 1.5, 2.0].forEach((tick) => {
        const py = yForR(tick);
        ctx.beginPath();
        ctx.moveTo(padL, py);
        ctx.lineTo(w - padR, py);
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = '10px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${tick.toFixed(1)}`, padL - 6, py + 3);
      });

      [0, 0.5, 1.0, 1.5, 2.0, 2.5].forEach((zTick) => {
        const px = xForZ(zTick);
        ctx.beginPath();
        ctx.moveTo(px, padT);
        ctx.lineTo(px, h - padB);
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${zTick.toFixed(1)}`, px, h - padB + 15);
      });
      ctx.textAlign = 'left';

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(padL, padT);
      ctx.lineTo(padL, h - padB);
      ctx.lineTo(w - padR, h - padB);
      ctx.stroke();

      // LCDM constant density = 1.0
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 2.0;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(xForZ(zMin), yForR(1.0));
      ctx.lineTo(xForZ(zMax), yForR(1.0));
      ctx.stroke();
      ctx.setLineDash([]);

      // CPL rho_DE(z)
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const z = zMin + (i / 120) * (zMax - zMin);
        const rho = computeDarkEnergyRatio(z, w0, wa);
        const px = xForZ(z);
        const py = yForR(Math.max(yMin, Math.min(yMax, rho)));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      const curX = xForZ(probeZ);
      const curY = yForR(Math.max(yMin, Math.min(yMax, metrics.rhoRatio)));
      ctx.fillStyle = '#c084fc';
      ctx.beginPath();
      ctx.arc(curX, curY, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('暗能量相對密度演化 ρ_DE(z) / ρ_DE,0', 14, 20);

      ctx.fillStyle = '#38bdf8';
      ctx.font = '10px monospace';
      ctx.fillText('--- ΛCDM 宇宙常數 (密度恆為 1.0)', padL + 6, padT + 14);
      ctx.fillStyle = '#c084fc';
      ctx.fillText('— CPL 動態暗能量 (w₀, wₐ)', padL + 6, padT + 28);
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('宇宙紅移 z (0 = 今日，往右回溯早期宇宙)', padL + plotW / 2, h - 8);
    ctx.textAlign = 'left';
  }, [w0, wa, probeZ, rightPlotMode, metrics.expansionVel, metrics.rhoRatio]);

  return (
    <div className="my-8 w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3 sm:p-5 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-400 animate-pulse" />
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-amber-300">
              DESI DR1 BAO · 標準尺與動態暗能量試煉
            </span>
          </div>
          <h3 className="mt-1 font-serif text-base sm:text-lg font-bold text-slate-100">
            重子聲學振盪標準尺 r_d 與 w₀–wₐ 動態狀態方程模擬器
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            切換 DESI 2024 結合不同超新星資料集的擬合參數，對比標準 ΛCDM（w₀ = -1, wₐ = 0）與動態暗能量之演化差異
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRightPlotMode((m) => (m === 'hz' ? 'rho' : 'hz'))}
          className="shrink-0 rounded-lg border border-purple-500/40 bg-purple-500/15 px-3 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-500/25 cursor-pointer"
        >
          {rightPlotMode === 'hz' ? '右圖：膨脹速率 H(z)/(1+z)' : '右圖：暗能量密度 ρ_DE(z)'}（點擊切換）
        </button>
      </div>

      {/* Presets */}
      <div className="mt-3 flex flex-wrap gap-2">
        {PRESETS.map((preset) => {
          const isActive = metrics.activePreset?.id === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setW0(preset.w0);
                setWa(preset.wa);
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                isActive
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'border border-slate-700 bg-slate-950/70 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Dual Canvas */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={leftCanvasRef} width={540} height={310} className="w-full h-auto block rounded-lg" />
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={rightCanvasRef} width={540} height={310} className="w-full h-auto block rounded-lg" />
        </div>
      </div>

      {/* Controls */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">現今狀態方程參數 w₀</span>
            <span className="font-mono font-bold text-amber-400 shrink-0">{w0.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={-1.4}
            max={-0.4}
            step={0.01}
            value={w0}
            onChange={(e) => setW0(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>-1.40 (魅影)</span>
            <span className="text-sky-400">-1.00 (ΛCDM)</span>
            <span>-0.40 (減弱)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">演化斜率參數 wₐ</span>
            <span className="font-mono font-bold text-purple-400 shrink-0">{wa.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={-1.8}
            max={0.8}
            step={0.02}
            value={wa}
            onChange={(e) => setWa(parseFloat(e.target.value))}
            className="mt-2 w-full accent-purple-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>-1.80</span>
            <span className="text-sky-400">0.00 (恆定)</span>
            <span>+0.80</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">觀測紅移切面 z</span>
            <span className="font-mono font-bold text-emerald-400 shrink-0">
              z = {probeZ.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min={0.1}
            max={2.4}
            step={0.05}
            value={probeZ}
            onChange={(e) => setProbeZ(parseFloat(e.target.value))}
            className="mt-2 w-full accent-emerald-500 cursor-pointer"
          />
          <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
            <span>z = 0.1 (近域)</span>
            <button
              type="button"
              onClick={() => setShowNoBaoRef((v) => !v)}
              className="text-sky-400 hover:underline cursor-pointer"
            >
              {showNoBaoRef ? '隱藏無聲波基準線' : '顯示無聲波基準線'}
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">紅移處狀態方程 w(z)</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-amber-300">
            {metrics.wz.toFixed(3)}
          </div>
          <div className="text-[10px] text-slate-500">
            {metrics.wz < -1 ? '小於 -1（早期魅影態區間）' : '大於 -1（暗能量正在稀釋）'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">暗能量密度比 ρ_DE(z)/ρ₀</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-purple-300">
            {metrics.rhoRatio.toFixed(3)}×
          </div>
          <div className="text-[10px] text-slate-500">ΛCDM 宇宙常數恆為 1.000×</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">膨脹速率 H(z)/(1+z)</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-sky-400">
            {metrics.expansionVel.toFixed(1)}
          </div>
          <div className="text-[10px] text-slate-500">
            ΛCDM 對照：{metrics.expansionVelLcdm.toFixed(1)} km/s/Mpc
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">宇宙減速參數 q(z)</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-emerald-400">
            {metrics.qz >= 0 ? `+${metrics.qz.toFixed(3)}` : metrics.qz.toFixed(3)}
          </div>
          <div className="text-[10px] text-slate-500">
            {metrics.qz < 0 ? 'q < 0：正處於加速膨脹階段' : 'q > 0：處於早期引力減速階段'}
          </div>
        </div>
      </div>

      {/* Scientific Caveat Box */}
      <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200/90 space-y-1">
        <div className="font-bold text-amber-300">
          宇宙學模型邊界與統計顯著性說明
        </div>
        <p className="leading-relaxed">
          本模擬採用平坦宇宙 CPL 雙參數狀態方程 w(a) = w₀ + wₐ(1 - a)，並固定早期重子拖拽聲學視界 r_d ≈ 147.09 Mpc 與基準物質密度 Ω_m = 0.315。DESI DR1（2024）單獨測量與 ΛCDM 仍屬相容；僅在聯合 CMB 與不同超新星資料集（Pantheon+、Union3、DES Y5）時，呈現約 2.5σ 至 3.9σ 的動態暗能量偏好，尚未跨越物理學 5σ 發現門檻，結果亦對超新星系統誤差校正與參數化假設高度敏感。
        </p>
      </div>
    </div>
  );
};
