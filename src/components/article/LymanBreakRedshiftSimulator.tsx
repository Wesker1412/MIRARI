import React, { useEffect, useMemo, useRef, useState } from 'react';

type PresetId = 'z14_0' | 'z14_1' | 'pure_igm' | 'reionization_tail';

interface RedshiftPreset {
  id: PresetId;
  label: string;
  zSys: number;
  logNHI: number;
  betaUv: number;
  badgeClass: string;
  note: string;
}

// Planck 2018 flat ΛCDM cosmological parameters
const H0_KMS_MPC = 67.4;
const OMEGA_M = 0.315;
const OMEGA_LAMBDA = 0.685;
// 1 Mpc in km / (1 Myr in s)
const MPC_KM = 3.085677581491367e19;
const MYR_SEC = 3.15576e13;
const HUBBLE_TIME_MYR = MPC_KM / (H0_KMS_MPC * MYR_SEC); // ~14507.35 Myr

// Atomic & line rest-frame constants
const LY_ALPHA_REST_UM = 0.121567; // 121.567 nm
const C_LIGHT_UM_HZ = 2.99792458e14; // c in μm/s
// (π e^2 / (m_e c)) * f_12 * (Λ_α / (4 π^2)) for Lyα Lorentzian damping wing [cm^2 Hz^2]
const DAMPING_COEFF_CM2_HZ2 = 0.011046 * (6.265e8 / (4 * Math.PI * Math.PI));
const GAMMA_OVER_4PI_HZ = 6.265e8 / (4 * Math.PI);
const OIII_88_REST_GHZ = 3393.006; // [O III] 88.36 μm fine-structure line

const LAMBDA_OBS_MIN = 0.6; // μm (JWST NIRSpec PRISM blue limit)
const LAMBDA_OBS_MAX = 5.3; // μm (JWST NIRSpec PRISM red limit)

const PRESETS: RedshiftPreset[] = [
  {
    id: 'z14_0',
    label: 'JADES-GS-z14-0 (NIRSpec + DLA 擬合 z=14.18→表觀 14.32)',
    zSys: 14.18,
    logNHI: 21.32,
    betaUv: -2.2,
    badgeClass: 'border-emerald-500/45 bg-emerald-950/45 text-emerald-300 hover:bg-emerald-900/50',
    note: 'ALMA [O III] 88 μm 精準定錨 z = 14.1793；高柱密度 DLA 中性氫阻尼翼將 NIRSpec 表觀截斷推向 ~14.32',
  },
  {
    id: 'z14_1',
    label: 'JADES-GS-z14-1 (z=13.90)',
    zSys: 13.9,
    logNHI: 19.0,
    betaUv: -2.3,
    badgeClass: 'border-sky-500/45 bg-sky-950/45 text-sky-300 hover:bg-sky-900/50',
    note: 'Carniani et al. (2024) 同步確認之第二個 z≈14 星系，NIRSpec Lyman-break 紅移 z = 13.90 ± 0.17',
  },
  {
    id: 'pure_igm',
    label: '純 IGM 無 DLA 理想截斷對照 (z=14.18)',
    zSys: 14.18,
    logNHI: 18.5,
    betaUv: -2.2,
    badgeClass: 'border-amber-500/45 bg-amber-950/45 text-amber-300 hover:bg-amber-900/50',
    note: '移除星系內高密度 DLA 阻尼翼後，Gunn–Peterson 槽直接在 121.57 nm×(1+z) 形成銳利垂落',
  },
  {
    id: 'reionization_tail',
    label: '早期再電離尾聲對照 (z=7.5)',
    zSys: 7.5,
    logNHI: 20.0,
    betaUv: -2.0,
    badgeClass: 'border-violet-500/45 bg-violet-950/45 text-violet-300 hover:bg-violet-900/50',
    note: '宇宙約 7 億年處，Lyman-break 仍在 1.03 μm 近紅外波段，ALMA [O III] 落在 ~399 GHz',
  },
];

/**
 * Compute exact flat ΛCDM cosmic age t(z) in Myr via Simpson's numerical quadrature
 * with substitution u = sqrt(a) = 1/sqrt(1 + z') on [0, 1/sqrt(1 + z)].
 */
function computeCosmicAgeMyr(z: number): number {
  const uMax = 1 / Math.sqrt(1 + Math.max(0, z));
  const nSteps = 400; // even for Simpson's rule
  const du = uMax / nSteps;
  let sum = 0;

  for (let i = 0; i <= nSteps; i++) {
    const u = i * du;
    const u6 = u * u * u * u * u * u;
    const integrand = (2 * u * u) / Math.sqrt(OMEGA_M + OMEGA_LAMBDA * u6);
    const weight = i === 0 || i === nSteps ? 1 : i % 2 === 1 ? 4 : 2;
    sum += weight * integrand;
  }

  const dimensionlessAge = (du / 3) * sum;
  return HUBBLE_TIME_MYR * dimensionlessAge;
}

/**
 * Evaluate optical depth τ(λ_obs) combining:
 * 1. Gunn–Peterson neutral IGM trough blueward of λ_Lyα * (1 + z_sys)
 * 2. Host-galaxy Damped Lyman-α (DLA) Lorentzian wing parametrized by log10(N_HI / cm^-2)
 */
function computeOpticalDepth(lambdaObsUm: number, zSys: number, logNHI: number): {
  tauIgm: number;
  tauDla: number;
} {
  const lambdaRestUm = lambdaObsUm / (1 + zSys);
  if (lambdaRestUm <= LY_ALPHA_REST_UM) {
    return { tauIgm: 60, tauDla: 60 };
  }

  // Residual IGM damping wing redward of Lyα (weakly scales with neutral IGM at z > 6)
  const deltaLambda = lambdaRestUm - LY_ALPHA_REST_UM;
  const igmNeutralBoost = zSys > 6.5 ? 0.0012 * Math.min(1.0, (zSys - 6.0) / 8.0) : 0.0001;
  const tauIgm = igmNeutralBoost / Math.max(1e-5, deltaLambda);

  // Exact Lorentzian DLA wing: τ_DLA = N_HI * σ_α(Δν)
  const nHI = Math.pow(10, logNHI);
  const deltaNu = C_LIGHT_UM_HZ * (1 / LY_ALPHA_REST_UM - 1 / lambdaRestUm);
  const sigmaAlpha =
    DAMPING_COEFF_CM2_HZ2 / (deltaNu * deltaNu + GAMMA_OVER_4PI_HZ * GAMMA_OVER_4PI_HZ);
  const tauDla = nHI * sigmaAlpha;

  return { tauIgm, tauDla };
}

/**
 * Evaluate rest-frame UV continuum (normalized to 1.0 at λ_rest = 0.15 μm)
 */
function computeContinuumFlux(lambdaObsUm: number, zSys: number, betaUv: number): number {
  const lambdaRestUm = lambdaObsUm / (1 + zSys);
  const raw = Math.pow(Math.max(0.03, lambdaRestUm) / 0.15, betaUv);
  // Keep vertical plot bounded cleanly for very blue slopes at short wavelengths
  return Math.min(3.5, raw);
}

/**
 * Compute apparent Lyman-break redshift z_app where total transmission exp(-τ) crosses 0.5
 */
function computeApparentBreakRedshift(zSys: number, logNHI: number): number {
  const lambdaSysBreak = LY_ALPHA_REST_UM * (1 + zSys);
  // Binary search in [lambdaSysBreak, lambdaSysBreak + 0.35 μm]
  let lo = lambdaSysBreak;
  let hi = lambdaSysBreak + 0.35;
  for (let i = 0; i < 40; i++) {
    const mid = 0.5 * (lo + hi);
    const { tauIgm, tauDla } = computeOpticalDepth(mid, zSys, logNHI);
    const trans = Math.exp(-(tauIgm + tauDla));
    if (trans < 0.5) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const lambdaHalf = 0.5 * (lo + hi);
  return lambdaHalf / LY_ALPHA_REST_UM - 1;
}

export const LymanBreakRedshiftSimulator: React.FC = () => {
  const [zSys, setZSys] = useState<number>(14.18);
  const [logNHI, setLogNHI] = useState<number>(21.32);
  const [betaUv, setBetaUv] = useState<number>(-2.2);
  const [activePreset, setActivePreset] = useState<PresetId | null>('z14_0');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const metrics = useMemo(() => {
    const cosmicAgeMyr = computeCosmicAgeMyr(zSys);
    const presentAgeMyr = computeCosmicAgeMyr(0);
    const ageFractionPct = (cosmicAgeMyr / presentAgeMyr) * 100;
    const lambdaBreakUm = LY_ALPHA_REST_UM * (1 + zSys);
    const zApparent = computeApparentBreakRedshift(zSys, logNHI);
    const lambdaAppUm = LY_ALPHA_REST_UM * (1 + zApparent);
    const nuOiiiObsGHz = OIII_88_REST_GHZ / (1 + zSys);
    const deltaZ = zApparent - zSys;

    return {
      cosmicAgeMyr,
      presentAgeMyr,
      ageFractionPct,
      lambdaBreakUm,
      zApparent,
      lambdaAppUm,
      nuOiiiObsGHz,
      deltaZ,
    };
  }, [zSys, logNHI]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#020617');
    bg.addColorStop(1, '#091122');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // ─── Panel A (Left): Full JWST NIRSpec Observer-Frame Spectrum (0.6 - 5.3 μm) ───
    const ax = 54;
    const ay = 38;
    const aw = 490;
    const ah = H - ay - 50;
    const fluxMax = 2.6;

    // Subtle horizontal grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const gy = ay + (g / 4) * ah;
      ctx.beginPath();
      ctx.moveTo(ax, gy);
      ctx.lineTo(ax + aw, gy);
      ctx.stroke();
    }

    // Highlight NIRSpec Gunn–Peterson trough region (flux extinguished)
    const breakX =
      ax +
      Math.max(
        0,
        Math.min(1, (metrics.lambdaBreakUm - LAMBDA_OBS_MIN) / (LAMBDA_OBS_MAX - LAMBDA_OBS_MIN))
      ) *
        aw;
    ctx.fillStyle = 'rgba(244, 63, 94, 0.08)';
    ctx.fillRect(ax, ay, Math.max(0, breakX - ax), ah);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.strokeRect(ax, ay, aw, ah);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('A. JWST NIRSpec 觀測座標光譜 (λ_obs = 0.6 – 5.3 μm)', ax, ay - 14);

    const nSamples = 320;
    // 1. Unabsorbed rest-frame UV continuum (dashed slate)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i <= nSamples; i++) {
      const lam = LAMBDA_OBS_MIN + (i / nSamples) * (LAMBDA_OBS_MAX - LAMBDA_OBS_MIN);
      const cont = computeContinuumFlux(lam, zSys, betaUv);
      const px = ax + (i / nSamples) * aw;
      const py = ay + ah - (Math.min(fluxMax, cont) / fluxMax) * ah;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // 2. Transmitted spectrum (Gunn–Peterson + DLA wing) with shaded fill
    const pts: Array<{ px: number; py: number }> = [];
    for (let i = 0; i <= nSamples; i++) {
      const lam = LAMBDA_OBS_MIN + (i / nSamples) * (LAMBDA_OBS_MAX - LAMBDA_OBS_MIN);
      const cont = computeContinuumFlux(lam, zSys, betaUv);
      const { tauIgm, tauDla } = computeOpticalDepth(lam, zSys, logNHI);
      const trans = Math.exp(-(tauIgm + tauDla));
      const fObs = cont * trans;
      const px = ax + (i / nSamples) * aw;
      const py = ay + ah - (Math.min(fluxMax, fObs) / fluxMax) * ah;
      pts.push({ px, py });
    }

    ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
    ctx.beginPath();
    ctx.moveTo(pts[0].px, ay + ah);
    for (const p of pts) ctx.lineTo(p.px, p.py);
    ctx.lineTo(pts[pts.length - 1].px, ay + ah);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    pts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.px, p.py);
      else ctx.lineTo(p.px, p.py);
    });
    ctx.stroke();

    // Vertical marker for systemic Lyα edge
    ctx.strokeStyle = '#38bdf8';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(breakX, ay);
    ctx.lineTo(breakX, ay + ah);
    ctx.stroke();
    ctx.setLineDash([]);

    // Vertical marker for apparent DLA-shifted edge if Δz > 0.02
    const appX =
      ax +
      Math.max(
        0,
        Math.min(1, (metrics.lambdaAppUm - LAMBDA_OBS_MIN) / (LAMBDA_OBS_MAX - LAMBDA_OBS_MIN))
      ) *
        aw;
    if (metrics.deltaZ > 0.02) {
      ctx.strokeStyle = '#fbbf24';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(appX, ay);
      ctx.lineTo(appX, ay + ah);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Labels inside Panel A
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#fda4af';
    ctx.textAlign = 'center';
    if (breakX - ax > 72) {
      ctx.fillText('Gunn–Peterson 消光槽', (ax + breakX) / 2, ay + 24);
    }

    ctx.fillStyle = '#7dd3fc';
    ctx.textAlign = breakX > ax + aw - 120 ? 'right' : 'left';
    ctx.fillText(
      `Lyα(1+z_sys) = ${metrics.lambdaBreakUm.toFixed(3)} μm`,
      breakX + (breakX > ax + aw - 120 ? -6 : 6),
      ay + 16
    );

    if (metrics.deltaZ > 0.02) {
      ctx.fillStyle = '#fcd34d';
      ctx.fillText(
        `表觀截斷 z_app ≈ ${metrics.zApparent.toFixed(2)}`,
        appX + (appX > ax + aw - 120 ? -6 : 6),
        ay + 32
      );
    }

    // Legend in upper right of Panel A
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('┈┈ 未受吸收 UV 連續譜 (∝ λ^β_UV)', ax + aw - 10, ay + 18);
    ctx.fillStyle = '#34d399';
    ctx.fillText('━━ IGM + DLA 透射光譜', ax + aw - 10, ay + 34);

    // Axes ticks for Panel A
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText('2.6', ax - 6, ay + 8);
    ctx.fillText('1.3', ax - 6, ay + ah / 2 + 4);
    ctx.fillText('0.0', ax - 6, ay + ah + 4);

    ctx.textAlign = 'center';
    for (const lamTick of [1.0, 2.0, 3.0, 4.0, 5.0]) {
      const tx = ax + ((lamTick - LAMBDA_OBS_MIN) / (LAMBDA_OBS_MAX - LAMBDA_OBS_MIN)) * aw;
      ctx.fillText(`${lamTick.toFixed(1)}`, tx, ay + ah + 16);
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('觀測波長 λ_obs (μm)', ax + aw / 2, H - 14);

    // ─── Panel B (Top Right): Zoomed Lyman-Break & DLA Wing Edge ───
    const bx = 582;
    const by = 38;
    const bw = W - bx - 22;
    const bh = 166;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.strokeRect(bx, by, bw, bh);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('B. 截斷邊緣放大：IGM 銳截斷 vs DLA 阻尼翼', bx, by - 14);

    const zoomMin = Math.max(0.6, metrics.lambdaBreakUm - 0.08);
    const zoomMax = metrics.lambdaBreakUm + 0.24;

    // Ideal no-DLA sharp cutoff reference (dashed sky blue)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i <= 180; i++) {
      const lam = zoomMin + (i / 180) * (zoomMax - zoomMin);
      const { tauIgm } = computeOpticalDepth(lam, zSys, 18.0);
      const transNoDla = Math.exp(-tauIgm);
      const px = bx + (i / 180) * bw;
      const py = by + bh - transNoDla * bh;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Full transmission curve T(λ) = exp(-τ_IGM - τ_DLA)
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let i = 0; i <= 180; i++) {
      const lam = zoomMin + (i / 180) * (zoomMax - zoomMin);
      const { tauIgm, tauDla } = computeOpticalDepth(lam, zSys, logNHI);
      const trans = Math.exp(-(tauIgm + tauDla));
      const px = bx + (i / 180) * bw;
      const py = by + bh - trans * bh;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // 50% transmission dashed horizontal reference
    const halfY = by + bh * 0.5;
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.25)';
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(bx, halfY);
    ctx.lineTo(bx + bw, halfY);
    ctx.stroke();
    ctx.setLineDash([]);

    const appZoomX =
      bx + Math.max(0, Math.min(1, (metrics.lambdaAppUm - zoomMin) / (zoomMax - zoomMin))) * bw;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(appZoomX, halfY, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.textAlign = 'left';
    ctx.fillText('T=50% 判讀點', Math.min(bx + bw - 68, appZoomX + 6), halfY - 6);

    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText('100%', bx - 5, by + 10);
    ctx.fillText('50%', bx - 5, halfY + 3);
    ctx.fillText('0%', bx - 5, by + bh + 3);

    ctx.textAlign = 'center';
    ctx.fillText(`${zoomMin.toFixed(2)} μm`, bx + 20, by + bh + 14);
    ctx.fillText(`${((zoomMin + zoomMax) / 2).toFixed(2)} μm`, bx + bw / 2, by + bh + 14);
    ctx.fillText(`${zoomMax.toFixed(2)} μm`, bx + bw - 20, by + bh + 14);

    // ─── Panel C (Bottom Right): ALMA [O III] 88 μm Line & ΛCDM Age Gauge ───
    const cx = 582;
    const cy = 248;
    const cw = W - cx - 22;
    const ch = H - cy - 50;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.strokeRect(cx, cy, cw, ch);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('C. ALMA [O III] 88 μm 遠紅外光譜 & 宇宙年齡', cx, cy - 14);

    // Plot ALMA spectrum window around observed [O III] frequency (±2.0 GHz)
    const nuCenter = metrics.nuOiiiObsGHz;
    const nuHalfSpan = 1.8;
    const nuMin = nuCenter - nuHalfSpan;
    const nuMax = nuCenter + nuHalfSpan;
    const lineSigmaGHz = 0.11; // ~150 km/s velocity FWHM scaled smoothly

    const specBottom = cy + ch - 42;
    const specTop = cy + 14;
    const specH = specBottom - specTop;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(cx, specBottom);
    ctx.lineTo(cx + cw, specBottom);
    ctx.stroke();

    ctx.fillStyle = 'rgba(167, 139, 250, 0.22)';
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx, specBottom);
    for (let i = 0; i <= 140; i++) {
      const nu = nuMin + (i / 140) * (nuMax - nuMin);
      const d = (nu - nuCenter) / lineSigmaGHz;
      const gauss = Math.exp(-0.5 * d * d);
      const px = cx + (i / 140) * cw;
      const py = specBottom - gauss * (specH * 0.85);
      ctx.lineTo(px, py);
    }
    ctx.lineTo(cx + cw, specBottom);
    ctx.stroke();
    ctx.fill();

    ctx.fillStyle = '#e9d5ff';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`ν_obs = ${nuCenter.toFixed(2)} GHz`, cx + 8, cy + 20);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('3393.0 / (1+z)', cx + cw - 8, cy + 20);

    // Cosmic Age Progress Bar inside bottom strip of Panel C
    const barX = cx + 10;
    const barY = specBottom + 16;
    const barW = cw - 20;
    const barH = 12;

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(barX, barY, barW, barH);
    const ageFrac = Math.min(1, Math.max(0.015, metrics.cosmicAgeMyr / metrics.presentAgeMyr));
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(barX, barY, barW * ageFrac, barH);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
    ctx.strokeRect(barX, barY, barW, barH);

    ctx.fillStyle = '#bae6fd';
    ctx.font = '10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(
      `t(z) = ${metrics.cosmicAgeMyr.toFixed(1)} Myr (${metrics.ageFractionPct.toFixed(2)}% 當前宇宙年齡)`,
      barX,
      barY + 24
    );
  }, [zSys, logNHI, betaUv, metrics]);

  const activeNote =
    PRESETS.find((p) => p.id === activePreset)?.note ??
    '自由調節系統紅移 z 與宿主星系中性氫柱密度，即時觀測 Gunn–Peterson 槽、DLA 阻尼翼與 ALMA [O III] 譜線之物理連動。';

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-emerald-300">
              JWST NIRSpec Lyman-Break 與 ALMA [O III] 88 μm 宇宙黎明光譜模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              同步計算 ΛCDM 宇宙年齡積分、Gunn–Peterson 中性 IGM 吸收、DLA 阻尼翼表觀紅移偏移與遠紅外金屬線頻率
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center self-start rounded-full border border-sky-500/45 bg-sky-950/60 px-2.5 py-1 font-mono text-[11px] font-semibold text-sky-300">
            {metrics.deltaZ > 0.03
              ? `DLA 偏移：z_sys ${zSys.toFixed(2)} → z_app ${metrics.zApparent.toFixed(2)}`
              : `理想截斷：z_sys = ${zSys.toFixed(2)}`}
          </span>
        </div>

        {/* 預設情境按鈕列 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setZSys(preset.zSys);
                setLogNHI(preset.logNHI);
                setBetaUv(preset.betaUv);
                setActivePreset(preset.id);
              }}
              className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${preset.badgeClass} ${
                activePreset === preset.id ? 'ring-1 ring-white/40' : ''
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-300/90">{activeNote}</p>
      </div>

      {/* 主畫布 */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
        <canvas
          ref={canvasRef}
          width={920}
          height={440}
          className="block w-full h-auto rounded-lg"
        />
      </div>

      {/* 即時觀測讀數卡片 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">ΛCDM 宇宙年齡 t(z)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            {metrics.cosmicAgeMyr.toFixed(1)} Myr
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">系統截斷 λ_break</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {metrics.lambdaBreakUm.toFixed(3)} μm
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">ALMA [O III] 頻率 ν_OIII</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-violet-300">
            {metrics.nuOiiiObsGHz.toFixed(2)} GHz
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">DLA 表觀紅移 z_app</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {metrics.zApparent.toFixed(2)} (Δz=+{metrics.deltaZ.toFixed(2)})
          </div>
        </div>
      </div>

      {/* 滑桿控制 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="z-sys-slider" className="font-semibold text-slate-300">
              系統紅移 z_sys
            </label>
            <span className="font-mono font-bold text-sky-300">{zSys.toFixed(2)}</span>
          </div>
          <input
            id="z-sys-slider"
            type="range"
            min={5.0}
            max={16.0}
            step={0.01}
            value={zSys}
            onChange={(e) => {
              setZSys(parseFloat(e.target.value));
              setActivePreset(null);
            }}
            className="mt-2 w-full accent-sky-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>z = 5.0</span>
            <span>14.18 (JADES-GS-z14-0)</span>
            <span>16.0</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="log-nhi-slider" className="font-semibold text-slate-300">
              DLA 柱密度 log₁₀(N_HI / cm⁻²)
            </label>
            <span className="font-mono font-bold text-amber-300">{logNHI.toFixed(2)}</span>
          </div>
          <input
            id="log-nhi-slider"
            type="range"
            min={18.5}
            max={22.8}
            step={0.01}
            value={logNHI}
            onChange={(e) => {
              setLogNHI(parseFloat(e.target.value));
              setActivePreset(null);
            }}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>18.5 (無 DLA)</span>
            <span>21.3 (軟化翼)</span>
            <span>22.8 (極厚中性雲)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="beta-uv-slider" className="font-semibold text-slate-300">
              靜止系紫外斜率 β_UV
            </label>
            <span className="font-mono font-bold text-emerald-300">{betaUv.toFixed(1)}</span>
          </div>
          <input
            id="beta-uv-slider"
            type="range"
            min={-3.0}
            max={-1.0}
            step={0.1}
            value={betaUv}
            onChange={(e) => {
              setBetaUv(parseFloat(e.target.value));
              setActivePreset(null);
            }}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>-3.0 (極年輕無塵)</span>
            <span>-2.2</span>
            <span>-1.0 (較紅/含塵)</span>
          </div>
        </div>
      </div>

      {/* 模型邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：宇宙年齡採用 Planck 平坦 ΛCDM 參數（H₀ = 67.4 km s⁻¹ Mpc⁻¹、Ω_m = 0.315、Ω_Λ = 0.685）以 Simpson 數值積分求解；光譜以單一靜止系冪律紫外連續譜（F_λ ∝ λ_rest^β_UV）疊加 Gunn–Peterson 中性星系際介質消光槽及洛倫茲阻尼萊曼-α（DLA）線翼近似計算，未納入 JWST NIRSpec PRISM 波長相依儀器譜線擴展函數（LSF）、雙光子連續譜或星雲發射線疊加。
        </p>
      </div>
    </div>
  );
};
