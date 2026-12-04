import React, { useEffect, useMemo, useRef, useState } from 'react';

// CODATA 2018/2022 exact SI physical constants
const PLANCK_H = 6.62607015e-34; // J·s
const SPEED_C = 2.99792458e8; // m/s
const BOLTZMANN_K = 1.380649e-23; // J/K
const STEFAN_BOLTZMANN = 5.670374419e-8; // W·m⁻²·K⁻⁴
const WIEN_B_NM_K = 2.897771955e6; // nm·K

const HC_OVER_KB_NM_K = (PLANCK_H * SPEED_C) / BOLTZMANN_K * 1e9; // ~1.438776877e7 nm·K
const TWO_HC2 = 2 * PLANCK_H * SPEED_C * SPEED_C; // W·m²·sr⁻¹
const TWO_C_KB = 2 * SPEED_C * BOLTZMANN_K; // W·m·sr⁻¹·K⁻¹

const LAMBDA_MIN_NM = 100;
const LAMBDA_MAX_NM = 3000;
const VIS_MIN_NM = 380;
const VIS_MAX_NM = 750;

interface BandTelemetry {
  lambdaMaxNm: number;
  peakRadianceKwNm: number; // kW / (m² · sr · nm)
  fluxMwM2: number; // MW / m²
  uvPct: number;
  visPct: number;
  irPct: number;
  glowCss: string;
  glowLabel: string;
}

/**
 * Planck spectral radiance B_λ(λ, T) in W / (m² · sr · m).
 */
function planckRadianceSi(lambdaNm: number, tempK: number): number {
  const lambdaM = lambdaNm * 1e-9;
  const x = HC_OVER_KB_NM_K / (lambdaNm * tempK);
  if (x > 700) return 0;
  const denom = Math.expm1(x);
  if (denom <= 0) return 0;
  return TWO_HC2 / (Math.pow(lambdaM, 5) * denom);
}

/**
 * Rayleigh–Jeans classical spectral radiance B_λ,RJ(λ, T) in W / (m² · sr · m).
 */
function rayleighJeansRadianceSi(lambdaNm: number, tempK: number): number {
  const lambdaM = lambdaNm * 1e-9;
  return (TWO_C_KB * tempK) / Math.pow(lambdaM, 4);
}

/**
 * Wien high-frequency approximation B_λ,Wien(λ, T) in W / (m² · sr · m).
 */
function wienRadianceSi(lambdaNm: number, tempK: number): number {
  const lambdaM = lambdaNm * 1e-9;
  const x = HC_OVER_KB_NM_K / (lambdaNm * tempK);
  if (x > 700) return 0;
  return (TWO_HC2 / Math.pow(lambdaM, 5)) * Math.exp(-x);
}

/**
 * Piecewise Gaussian analytic fits for CIE 1931 2-deg color matching functions
 * (Wyman, Sloan & Shirley, JCGT 2013).
 */
function cieXBar(lambdaNm: number): number {
  const t1 = (lambdaNm - 442.0) * (lambdaNm < 442.0 ? 0.0624 : 0.0374);
  const t2 = (lambdaNm - 599.8) * (lambdaNm < 599.8 ? 0.0264 : 0.0323);
  const t3 = (lambdaNm - 501.1) * (lambdaNm < 501.1 ? 0.049 : 0.0382);
  return (
    0.362 * Math.exp(-0.5 * t1 * t1) +
    1.056 * Math.exp(-0.5 * t2 * t2) -
    0.065 * Math.exp(-0.5 * t3 * t3)
  );
}

function cieYBar(lambdaNm: number): number {
  const t1 = (lambdaNm - 568.8) * (lambdaNm < 568.8 ? 0.0213 : 0.0247);
  const t2 = (lambdaNm - 530.9) * (lambdaNm < 530.9 ? 0.0613 : 0.0322);
  return 0.821 * Math.exp(-0.5 * t1 * t1) + 0.286 * Math.exp(-0.5 * t2 * t2);
}

function cieZBar(lambdaNm: number): number {
  const t1 = (lambdaNm - 437.0) * (lambdaNm < 437.0 ? 0.0845 : 0.0278);
  const t2 = (lambdaNm - 459.0) * (lambdaNm < 459.0 ? 0.0385 : 0.0725);
  return 1.217 * Math.exp(-0.5 * t1 * t1) + 0.681 * Math.exp(-0.5 * t2 * t2);
}

function srgbGamma(linear: number): number {
  const clamped = Math.max(0, Math.min(1, linear));
  return clamped <= 0.0031308
    ? 12.92 * clamped
    : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

/**
 * Integrates Planck B_λ over 380–780 nm against CIE 1931 CMFs to produce
 * an accurate perceived sRGB blackbody color swatch.
 */
function computeBlackbodySwatch(tempK: number): { css: string; label: string } {
  let X = 0;
  let Y = 0;
  let Z = 0;
  const step = 5;
  for (let lam = 380; lam <= 780; lam += step) {
    const b = planckRadianceSi(lam, tempK);
    X += b * cieXBar(lam) * step;
    Y += b * cieYBar(lam) * step;
    Z += b * cieZBar(lam) * step;
  }

  const sum = X + Y + Z;
  if (sum <= 0) {
    return { css: 'rgb(180, 30, 10)', label: '暗紅餘燼' };
  }

  const x = X / sum;
  const y = Y / sum;
  const z = 1 - x - y;

  // Normalize luminance Y = 1 for chromaticity display, then map XYZ -> linear sRGB
  const yn = 1.0;
  const xn = (yn / Math.max(1e-6, y)) * x;
  const zn = (yn / Math.max(1e-6, y)) * z;

  let r = 3.2406 * xn - 1.5372 * yn - 0.4986 * zn;
  let g = -0.9689 * xn + 1.8758 * yn + 0.0415 * zn;
  let b = 0.0557 * xn - 0.2040 * yn + 1.0570 * zn;

  r = Math.max(0, r);
  g = Math.max(0, g);
  b = Math.max(0, b);
  const maxC = Math.max(r, g, b, 1e-6);
  r /= maxC;
  g /= maxC;
  b /= maxC;

  const R = Math.round(srgbGamma(r) * 255);
  const G = Math.round(srgbGamma(g) * 255);
  const B = Math.round(srgbGamma(b) * 255);

  let label = '太陽光譜白';
  if (tempK < 1500) label = '暗紅灼光';
  else if (tempK < 2500) label = '熾橙火光';
  else if (tempK < 3600) label = '暖黃白熾';
  else if (tempK < 5200) label = '柔白日光';
  else if (tempK < 6800) label = '正午白光';
  else if (tempK < 8500) label = '冷調青白';
  else label = '天狼藍白';

  return { css: `rgb(${R}, ${G}, ${B})`, label };
}

/**
 * Maps visible wavelength (380-750 nm) to approximate RGB color for spectral background band.
 */
function wavelengthToVisibleRgb(nm: number): string {
  let r = 0;
  let g = 0;
  let b = 0;
  if (nm >= 380 && nm < 440) {
    r = -(nm - 440) / (440 - 380);
    g = 0;
    b = 1;
  } else if (nm >= 440 && nm < 490) {
    r = 0;
    g = (nm - 440) / (490 - 440);
    b = 1;
  } else if (nm >= 490 && nm < 510) {
    r = 0;
    g = 1;
    b = -(nm - 510) / (510 - 490);
  } else if (nm >= 510 && nm < 580) {
    r = (nm - 510) / (580 - 510);
    g = 1;
    b = 0;
  } else if (nm >= 580 && nm < 645) {
    r = 1;
    g = -(nm - 645) / (645 - 580);
    b = 0;
  } else if (nm >= 645 && nm <= 750) {
    r = 1;
    g = 0;
    b = 0;
  }

  let factor = 1.0;
  if (nm >= 380 && nm < 420) {
    factor = 0.35 + (0.65 * (nm - 380)) / (420 - 380);
  } else if (nm > 700 && nm <= 750) {
    factor = 0.35 + (0.65 * (750 - nm)) / (750 - 700);
  }

  return `rgba(${Math.round(r * factor * 255)}, ${Math.round(g * factor * 255)}, ${Math.round(b * factor * 255)}, 0.24)`;
}

function integrateBandFraction(tempK: number, lambdaStartNm: number, lambdaEndNm: number): number {
  const steps = 160;
  const dl = (lambdaEndNm - lambdaStartNm) / steps;
  let sum = 0;
  for (let i = 0; i <= steps; i++) {
    const lam = lambdaStartNm + i * dl;
    const w = i === 0 || i === steps ? 0.5 : 1.0;
    sum += w * planckRadianceSi(lam, tempK);
  }
  const radiantExitanceBand = Math.PI * sum * dl * 1e-9; // W / m²
  const totalExitance = STEFAN_BOLTZMANN * Math.pow(tempK, 4);
  return Math.max(0, Math.min(1, radiantExitanceBand / totalExitance));
}

function computeTelemetry(tempK: number): BandTelemetry {
  const lambdaMaxNm = WIEN_B_NM_K / tempK;
  const peakRadianceSi = planckRadianceSi(lambdaMaxNm, tempK);
  const peakRadianceKwNm = peakRadianceSi * 1e-12; // W/(m²·sr·m) -> kW/(m²·sr·nm)
  const fluxMwM2 = (STEFAN_BOLTZMANN * Math.pow(tempK, 4)) / 1e6;

  const uvFrac = integrateBandFraction(tempK, 10, VIS_MIN_NM);
  const visFrac = integrateBandFraction(tempK, VIS_MIN_NM, VIS_MAX_NM);
  const irFrac = Math.max(0, 1 - uvFrac - visFrac);

  const swatch = computeBlackbodySwatch(tempK);

  return {
    lambdaMaxNm,
    peakRadianceKwNm,
    fluxMwM2,
    uvPct: uvFrac * 100,
    visPct: visFrac * 100,
    irPct: irFrac * 100,
    glowCss: swatch.css,
    glowLabel: swatch.label,
  };
}

interface PresetOption {
  label: string;
  temp: number;
  toneClass: string;
}

const PRESETS: PresetOption[] = [
  {
    label: '早期工業煉鐵紅光 (1,200 K)',
    temp: 1200,
    toneClass: 'border-rose-500/40 bg-rose-950/40 text-rose-300 hover:bg-rose-900/50',
  },
  {
    label: '家用白熾燈絲 (2,800 K)',
    temp: 2800,
    toneClass: 'border-amber-500/40 bg-amber-950/40 text-amber-300 hover:bg-amber-900/50',
  },
  {
    label: '太陽光球層峰值 (5,778 K)',
    temp: 5778,
    toneClass: 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/50',
  },
  {
    label: '天狼星藍白高溫 (9,900 K)',
    temp: 9900,
    toneClass: 'border-sky-500/40 bg-sky-950/40 text-sky-300 hover:bg-sky-900/50',
  },
];

export const BlackbodyPlanckSimulator: React.FC = () => {
  const [temperature, setTemperature] = useState<number>(5778);
  const [showRayleighJeans, setShowRayleighJeans] = useState<boolean>(true);
  const [showWien, setShowWien] = useState<boolean>(true);
  const [showVisibleBand, setShowVisibleBand] = useState<boolean>(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const telemetry = useMemo(() => computeTelemetry(temperature), [temperature]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Background
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#020617');
    bg.addColorStop(1, '#091122');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // ───────────────────────────────────────────────────────────────
    // Panel A: Spectral Radiance B_λ(λ, T) [100 nm – 3000 nm]
    // ───────────────────────────────────────────────────────────────
    const ax = 60;
    const ay = 44;
    const aw = 492;
    const ah = H - ay - 52;

    const lamToX = (lamNm: number) =>
      ax + ((lamNm - LAMBDA_MIN_NM) / (LAMBDA_MAX_NM - LAMBDA_MIN_NM)) * aw;

    // Visible light rainbow strip background
    if (showVisibleBand) {
      const xVisStart = lamToX(VIS_MIN_NM);
      const xVisEnd = lamToX(VIS_MAX_NM);
      const strips = 60;
      const stripW = (xVisEnd - xVisStart) / strips;
      for (let i = 0; i < strips; i++) {
        const lam = VIS_MIN_NM + ((i + 0.5) / strips) * (VIS_MAX_NM - VIS_MIN_NM);
        ctx.fillStyle = wavelengthToVisibleRgb(lam);
        ctx.fillRect(xVisStart + i * stripW, ay, stripW + 0.6, ah);
      }
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(xVisStart, ay);
      ctx.lineTo(xVisStart, ay + ah);
      ctx.moveTo(xVisEnd, ay);
      ctx.lineTo(xVisEnd, ay + ah);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('UV', (ax + xVisStart) / 2, ay + 14);
      ctx.fillStyle = '#fef08a';
      ctx.fillText('可見光', (xVisStart + xVisEnd) / 2, ay + 14);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('紅外線 IR (750–3000 nm)', (xVisEnd + ax + aw) / 2, ay + 14);
    }

    // Horizontal grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let g = 1; g <= 4; g++) {
      const gy = ay + (g / 5) * ah;
      ctx.beginPath();
      ctx.moveTo(ax, gy);
      ctx.lineTo(ax + aw, gy);
      ctx.stroke();
    }

    const peakB = Math.max(1e-30, planckRadianceSi(telemetry.lambdaMaxNm, temperature));
    const yMax = peakB * 1.32;
    const valToY = (bVal: number) => ay + ah - (bVal / yMax) * ah;

    // Clipped curve region
    ctx.save();
    ctx.beginPath();
    ctx.rect(ax, ay, aw, ah);
    ctx.clip();

    const samples = 240;

    // Planck fill
    ctx.beginPath();
    ctx.moveTo(ax, ay + ah);
    for (let i = 0; i <= samples; i++) {
      const lam = LAMBDA_MIN_NM + (i / samples) * (LAMBDA_MAX_NM - LAMBDA_MIN_NM);
      const b = planckRadianceSi(lam, temperature);
      ctx.lineTo(lamToX(lam), valToY(b));
    }
    ctx.lineTo(ax + aw, ay + ah);
    ctx.closePath();
    const fillGrad = ctx.createLinearGradient(0, ay, 0, ay + ah);
    fillGrad.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
    fillGrad.addColorStop(1, 'rgba(56, 189, 248, 0.03)');
    ctx.fillStyle = fillGrad;
    ctx.fill();

    // Rayleigh–Jeans curve
    let rjClipLam = -1;
    if (showRayleighJeans) {
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 2.1;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= samples; i++) {
        const lam = LAMBDA_MIN_NM + (i / samples) * (LAMBDA_MAX_NM - LAMBDA_MIN_NM);
        const brj = rayleighJeansRadianceSi(lam, temperature);
        const py = valToY(brj);
        if (brj > yMax && rjClipLam < 0) {
          rjClipLam = lam;
        }
        const px = lamToX(lam);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Wien curve
    if (showWien) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.0;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const lam = LAMBDA_MIN_NM + (i / samples) * (LAMBDA_MAX_NM - LAMBDA_MIN_NM);
        const bw = wienRadianceSi(lam, temperature);
        const px = lamToX(lam);
        const py = valToY(bw);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Planck quantum curve
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
      const lam = LAMBDA_MIN_NM + (i / samples) * (LAMBDA_MAX_NM - LAMBDA_MIN_NM);
      const b = planckRadianceSi(lam, temperature);
      const px = lamToX(lam);
      const py = valToY(b);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Peak marker if inside plot range
    if (telemetry.lambdaMaxNm >= LAMBDA_MIN_NM && telemetry.lambdaMaxNm <= LAMBDA_MAX_NM) {
      const peakX = lamToX(telemetry.lambdaMaxNm);
      const peakY = valToY(peakB);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(peakX, peakY);
      ctx.lineTo(peakX, ay + ah);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = telemetry.glowCss;
      ctx.strokeStyle = '#ecfeff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(peakX, peakY, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = peakX > ax + aw - 115 ? 'right' : 'left';
      ctx.fillText(
        `λ_max = ${telemetry.lambdaMaxNm.toFixed(0)} nm`,
        peakX > ax + aw - 115 ? peakX - 8 : peakX + 8,
        peakY - 8
      );
    }

    // UV catastrophe annotation when Rayleigh-Jeans escapes top
    if (showRayleighJeans) {
      const badgeX = Math.max(ax + 78, Math.min(ax + aw - 90, lamToX(Math.max(220, rjClipLam))));
      ctx.fillStyle = '#fda4af';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('↑ RJ 紫外線發散 (∝ λ⁻⁴ → ∞)', badgeX, ay + 28);
    }

    ctx.restore();

    // Panel A Frame & Titles
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ax, ay, aw, ah);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('A. 光譜輻射亮度 B_λ(λ, T)：量子截斷 vs 古典紫外線發散', ax, ay - 14);

    // Panel A Y-axis ticks (relative to peak + physical peak note)
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('1.3×', ax - 6, ay + 8);
    ctx.fillText('1.0×', ax - 6, valToY(peakB) + 4);
    ctx.fillText('0.5×', ax - 6, valToY(peakB * 0.5) + 4);
    ctx.fillText('0', ax - 6, ay + ah + 4);

    ctx.save();
    ctx.translate(16, ay + ah / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    const peakStr =
      telemetry.peakRadianceKwNm >= 1
        ? `${telemetry.peakRadianceKwNm.toFixed(1)} kW/(m²·sr·nm)`
        : `${telemetry.peakRadianceKwNm.toFixed(3)} kW/(m²·sr·nm)`;
    ctx.fillText(`歸一化光譜輻射 (1.0× = ${peakStr})`, 0, 0);
    ctx.restore();

    // Panel A X-axis ticks
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    for (const tickLam of [100, 380, 750, 1500, 2250, 3000]) {
      const tx = lamToX(tickLam);
      ctx.fillText(`${tickLam}`, tx, ay + ah + 15);
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('波長 λ (nm)', ax + aw / 2, H - 12);

    // Panel A Legend (top-right inside Panel A)
    const legX = ax + aw - 156;
    const legY = ay + 36;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.fillRect(legX - 8, legY - 12, 154, 58);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.strokeRect(legX - 8, legY - 12, 154, 58);

    ctx.textAlign = 'left';
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('━━ 普朗克量子曲線', legX, legY);
    ctx.fillStyle = showRayleighJeans ? '#fb7185' : '#64748b';
    ctx.fillText('┅┅ 瑞利－金斯經典發散', legX, legY + 17);
    ctx.fillStyle = showWien ? '#fbbf24' : '#64748b';
    ctx.fillText('┈ ┈ 維恩短波近似', legX, legY + 34);

    // ───────────────────────────────────────────────────────────────
    // Panel B: Single-Mode Average Energy <E(ν)>/(k_B T) vs hν/(k_B T)
    // ───────────────────────────────────────────────────────────────
    const bx = 608;
    const by = 44;
    const bw = W - bx - 24;
    const bh = H - by - 52;

    const xMaxRatio = 8.0;
    const ratioToX = (r: number) => bx + (r / xMaxRatio) * bw;
    const energyToY = (eRatio: number) => by + bh - (eRatio / 1.2) * bh;

    // Grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    for (const ey of [0.25, 0.5, 0.75, 1.0]) {
      const py = energyToY(ey);
      ctx.beginPath();
      ctx.moveTo(bx, py);
      ctx.lineTo(bx + bw, py);
      ctx.stroke();
    }

    // Classical equipartition ceiling <E> = k_B T
    const yEquip = energyToY(1.0);
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.85)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(bx, yEquip);
    ctx.lineTo(bx + bw, yEquip);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#fda4af';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('經典均分上限 ⟨E⟩ = k_B T', bx + bw - 6, yEquip - 7);

    // Planck average energy curve: x / (e^x - 1)
    ctx.beginPath();
    ctx.moveTo(bx, energyToY(0));
    for (let i = 0; i <= 160; i++) {
      const r = (i / 160) * xMaxRatio;
      const avgE = r < 1e-4 ? 1 - 0.5 * r : r / Math.expm1(r);
      const px = ratioToX(r);
      const py = energyToY(avgE);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.lineTo(bx + bw, energyToY(0));
    ctx.closePath();
    ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
    ctx.fill();

    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i <= 160; i++) {
      const r = (i / 160) * xMaxRatio;
      const avgE = r < 1e-4 ? 1 - 0.5 * r : r / Math.expm1(r);
      const px = ratioToX(r);
      const py = energyToY(avgE);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Representative UV / Visible / IR markers for current temperature T
    const refWaves = [
      { label: 'IR 1500nm', lam: 1500, color: '#f59e0b' },
      { label: '綠光 530nm', lam: 530, color: '#38bdf8' },
      { label: 'UV 220nm', lam: 220, color: '#c084fc' },
    ];

    for (const rw of refWaves) {
      const ratio = HC_OVER_KB_NM_K / (rw.lam * temperature);
      if (ratio <= xMaxRatio) {
        const avgE = ratio / Math.expm1(ratio);
        const mx = ratioToX(ratio);
        const my = energyToY(avgE);
        ctx.fillStyle = rw.color;
        ctx.beginPath();
        ctx.arc(mx, my, 4.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.lineTo(mx, by + bh);
        ctx.stroke();
      }
    }

    // Discrete quantum energy ladder inset (comparing hν spacing vs k_B T)
    const insetX = bx + bw - 134;
    const insetY = by + 64;
    const insetW = 124;
    const insetH = 126;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(insetX, insetY, insetW, insetH);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
    ctx.strokeRect(insetX, insetY, insetW, insetH);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('量子階梯 Eₙ = n·hν', insetX + 7, insetY + 14);

    const xVisSample = HC_OVER_KB_NM_K / (530 * temperature);
    const ladderBaseY = insetY + insetH - 14;
    const maxStepPx = insetH - 36;
    const kbtBarPx = Math.min(maxStepPx, maxStepPx / Math.max(1.2, xVisSample * 1.15));

    // k_B T thermal budget bar
    ctx.fillStyle = 'rgba(251, 113, 133, 0.28)';
    ctx.fillRect(insetX + 10, ladderBaseY - kbtBarPx, 28, kbtBarPx);
    ctx.strokeStyle = '#fb7185';
    ctx.strokeRect(insetX + 10, ladderBaseY - kbtBarPx, 28, kbtBarPx);
    ctx.fillStyle = '#fda4af';
    ctx.font = '9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('k_B T', insetX + 24, ladderBaseY + 10);

    // Discrete rungs n=0,1,2,3 for 530nm photon
    const rungStepPx = kbtBarPx * xVisSample;
    for (let n = 0; n <= 3; n++) {
      const ry = ladderBaseY - n * rungStepPx;
      if (ry < insetY + 22) break;
      ctx.strokeStyle = n === 0 ? '#94a3b8' : '#38bdf8';
      ctx.lineWidth = n === 1 ? 2 : 1.3;
      ctx.beginPath();
      ctx.moveTo(insetX + 52, ry);
      ctx.lineTo(insetX + 114, ry);
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.textAlign = 'left';
      ctx.fillText(`n=${n}`, insetX + 54, ry - 3);
    }
    ctx.fillStyle = '#7dd3fc';
    ctx.textAlign = 'center';
    ctx.fillText(`530nm: ${xVisSample.toFixed(1)} k_BT`, insetX + 83, ladderBaseY + 10);

    // Panel B Frame & Titles
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, bw, bh);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('B. 單模態平均能量 ⟨E⟩/(k_B T) 凍結階梯', bx, by - 14);

    // Panel B Y-axis
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('1.0', bx - 6, yEquip + 4);
    ctx.fillText('0.5', bx - 6, energyToY(0.5) + 4);
    ctx.fillText('0', bx - 6, energyToY(0) + 4);

    // Panel B X-axis
    ctx.textAlign = 'center';
    for (const rTick of [0, 2, 4, 6, 8]) {
      ctx.fillText(`${rTick}`, ratioToX(rTick), by + bh + 15);
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('無因次量子能量比 hν / (k_B T)', bx + bw / 2, H - 12);

    ctx.fillStyle = '#34d399';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('高頻模態指數凍結 (∝ e⁻ʰᵛ/ᵏᵀ)', bx + 8, by + 18);
  }, [temperature, showRayleighJeans, showWien, showVisibleBand, telemetry]);

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* Header & Blackbody Color Swatch */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-sky-300">
              黑體輻射光譜與量子模態凍結模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              即時對比普朗克量子曲線、瑞利－金斯紫外線發散與單模態能量 ⟨E(ν)⟩ 的指數凍結機制
            </p>
          </div>
          <div className="inline-flex shrink-0 items-center gap-2.5 self-start rounded-xl border border-slate-700/90 bg-slate-950/90 px-3 py-1.5">
            <span
              className="inline-block h-5 w-5 rounded-full border border-white/30"
              style={{
                backgroundColor: telemetry.glowCss,
                boxShadow: `0 0 14px ${telemetry.glowCss}`,
              }}
              aria-label={`黑體熱輻射感知色澤：${telemetry.glowLabel}`}
            />
            <div className="text-left leading-tight">
              <div className="font-mono text-xs font-bold text-slate-100">
                T = {temperature.toLocaleString()} K
              </div>
              <div className="text-[10px] text-slate-400">CIE 感知輝光：{telemetry.glowLabel}</div>
            </div>
          </div>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {PRESETS.map((preset) => (
            <button
              key={preset.temp}
              type="button"
              onClick={() => setTemperature(preset.temp)}
              className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${preset.toneClass} ${
                temperature === preset.temp ? 'ring-1 ring-white/50' : ''
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Dual-Panel Canvas */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
        <canvas
          ref={canvasRef}
          width={920}
          height={430}
          className="block w-full h-auto rounded-lg"
        />
      </div>

      {/* Telemetry Cards */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">維恩峰值波長 λ_max</div>
          <div
            data-testid="telemetry-lambda-max"
            className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300"
          >
            {telemetry.lambdaMaxNm.toFixed(1)} nm
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">史蒂芬－波茲曼總通量 σT⁴</div>
          <div
            data-testid="telemetry-total-flux"
            className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300"
          >
            {telemetry.fluxMwM2 >= 1
              ? `${telemetry.fluxMwM2.toFixed(2)} MW/m²`
              : `${telemetry.fluxMwM2.toFixed(4)} MW/m²`}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">可見光波段能量佔比</div>
          <div
            data-testid="telemetry-visible-pct"
            className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300"
          >
            {telemetry.visPct.toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">UV / IR 輻射能量佔比</div>
          <div
            data-testid="telemetry-uv-ir-pct"
            className="mt-1 font-mono text-sm sm:text-base font-bold text-rose-300"
          >
            {telemetry.uvPct.toFixed(1)}% / {telemetry.irPct.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Controls: Temperature Slider & Overlay Toggles */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="blackbody-temp-slider" className="font-semibold text-slate-300">
              黑體絕對溫度 T (K)
            </label>
            <span className="font-mono font-bold text-sky-300">{temperature} K</span>
          </div>
          <input
            id="blackbody-temp-slider"
            type="range"
            min={800}
            max={12000}
            step={50}
            value={temperature}
            onChange={(e) => setTemperature(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-sky-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>800 K (暗紅)</span>
            <span>5,778 K (太陽)</span>
            <span>12,000 K (極高溫藍星)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="text-xs font-semibold text-slate-300">光譜疊加對照開關</div>
          <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              aria-pressed={showRayleighJeans}
              onClick={() => setShowRayleighJeans((v) => !v)}
              className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
                showRayleighJeans
                  ? 'border-rose-500/60 bg-rose-950/60 text-rose-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800'
              }`}
            >
              Rayleigh–Jeans 經典發散
            </button>
            <button
              type="button"
              aria-pressed={showWien}
              onClick={() => setShowWien((v) => !v)}
              className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
                showWien
                  ? 'border-amber-500/60 bg-amber-950/60 text-amber-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800'
              }`}
            >
              Wien 短波近似
            </button>
            <button
              type="button"
              aria-pressed={showVisibleBand}
              onClick={() => setShowVisibleBand((v) => !v)}
              className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
                showVisibleBand
                  ? 'border-emerald-500/60 bg-emerald-950/60 text-emerald-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800'
              }`}
            >
              可見光波段標記
            </button>
          </div>
        </div>
      </div>

      {/* Model Boundary Note */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：本模擬器採理想完美黑體（發射率 ε(λ)=1）與三維電磁空腔熱平衡連續模態近似，未計入真實金屬表面發射率色散、恆星大氣夫朗和斐吸收譜線及相對論高能正負電子對產生效應；CIE 感知輝光採 sRGB 歸一化色度呈現，僅反映相對色溫而非真實亮度對比。
        </p>
      </div>
    </div>
  );
};
