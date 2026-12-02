import React, { useState, useEffect, useRef, useMemo } from 'react';

type EndpointViewMode = 'differential' | 'mace_integral';

interface MassPreset {
  id: string;
  label: string;
  massEv: number;
  bgCps: number;
  note: string;
}

const PRESETS: MassPreset[] = [
  {
    id: 'massless',
    label: '無質量基準 (0.00 eV)',
    massEv: 0.0,
    bgCps: 0.13,
    note: '假設微中子靜止質量為零，Kurie 能譜線性延伸至終點 E₀',
  },
  {
    id: 'katrin2025',
    label: 'KATRIN 2025 上限 (0.45 eV)',
    massEv: 0.45,
    bgCps: 0.13,
    note: '2025 年 Science 259 天觀測（3,600 萬顆電子）給出 90% CL 上限 m_ν < 0.45 eV',
  },
  {
    id: 'katrin2022',
    label: 'KATRIN 早期上限 (0.80 eV)',
    massEv: 0.8,
    bgCps: 0.22,
    note: '2022 年第一波亞電子伏特上限（0.8 eV），背景雜訊較高',
  },
  {
    id: 'exaggerated',
    label: '顯著截斷對照 (1.35 eV)',
    massEv: 1.35,
    bgCps: 0.08,
    note: '放大質量效應以清晰觀察終點能量 E₀ - m_ν 處的急劇彎折截斷',
  },
];

// Tritium beta-decay constants
const E0_EV = 18574.0; // Tritium Q-value / endpoint kinetic energy (eV)
const ME_EV = 510998.95; // Electron rest mass energy (eV)
const ALPHA_EM = 1 / 137.035999;
const Z_DAUGHTER = 2; // 3He+

function evalFullTritiumSpectrum(eEv: number, mNuEv: number): number {
  if (eEv <= 0 || eEv >= E0_EV - mNuEv) return 0;
  const p = Math.sqrt(eEv * (eEv + 2 * ME_EV));
  const totalE = eEv + ME_EV;
  const eta = (ALPHA_EM * Z_DAUGHTER * totalE) / Math.max(1e-6, p);
  const twoPiEta = 2 * Math.PI * eta;
  const fermi = twoPiEta > 1e-4 ? twoPiEta / (1 - Math.exp(-twoPiEta)) : 1.0;
  const delta = E0_EV - eEv;
  const phaseRadical = Math.sqrt(Math.max(0, delta * delta - mNuEv * mNuEv));
  return fermi * p * totalE * delta * phaseRadical;
}

// Analytical normalized differential rate near endpoint: delta = E - E0 in [-30, +3] eV
function evalEndpointDifferential(deltaEv: number, mNuEv: number): number {
  if (deltaEv >= -mNuEv) return 0;
  const u = -deltaEv; // E0 - E > 0
  return (u * Math.sqrt(Math.max(0, u * u - mNuEv * mNuEv))) / (30 * 30);
}

// Analytical MAC-E filter integral rate R(qU) in cps for delta = qU - E0 in [-30, +3] eV
// Scaled so signal at -30 eV (mNu=0) is 40.0 cps (representative KATRIN endpoint window rate)
const SIGNAL_SCALE_AT_30EV = 40.0;

function evalMaceIntegralRate(deltaEv: number, mNuEv: number, bgCps: number): number {
  if (deltaEv >= -mNuEv) return bgCps;
  const u = -deltaEv;
  const sig = SIGNAL_SCALE_AT_30EV * Math.pow((u * u - mNuEv * mNuEv) / (30 * 30), 1.5);
  return sig + bgCps;
}

export const KatrinNeutrinoMassSimulator: React.FC = () => {
  const [mNu, setMNu] = useState<number>(0.45);
  const [bgCps, setBgCps] = useState<number>(0.13);
  const [viewMode, setViewMode] = useState<EndpointViewMode>('differential');

  const leftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rightCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const metrics = useMemo(() => {
    // Compute full spectrum normalization & tiny endpoint fraction (last 30 eV)
    const stepsFull = 400;
    const dE = E0_EV / stepsFull;
    let totalArea = 0;
    let maxSpec = 0;
    for (let i = 0; i <= stepsFull; i++) {
      const e = i * dE;
      const val = evalFullTritiumSpectrum(e, mNu);
      if (val > maxSpec) maxSpec = val;
      const w = i === 0 || i === stepsFull ? 0.5 : 1.0;
      totalArea += w * val;
    }
    totalArea *= dE;

    // Fine integral over last 30 eV
    const stepsEnd = 120;
    const dEnd = 30 / stepsEnd;
    let tailArea = 0;
    for (let i = 0; i <= stepsEnd; i++) {
      const e = E0_EV - 30 + i * dEnd;
      const val = evalFullTritiumSpectrum(e, mNu);
      const w = i === 0 || i === stepsEnd ? 0.5 : 1.0;
      tailArea += w * val;
    }
    tailArea *= dEnd;
    const tailFraction = totalArea > 0 ? tailArea / totalArea : 0;

    // Signal at 5 eV below E0 vs background
    const rateAtMinus5 = evalMaceIntegralRate(-5.0, mNu, 0);
    const rateZeroAtMinus5 = evalMaceIntegralRate(-5.0, 0, 0);
    const deficitAtMinus5Pct =
      rateZeroAtMinus5 > 0 ? ((rateZeroAtMinus5 - rateAtMinus5) / rateZeroAtMinus5) * 100 : 0;

    // Where does signal drop equal to background noise?
    // SIGNAL_SCALE_AT_30EV * (u/30)^3 = bgCps => u_cross = 30 * (bgCps / 40)^(1/3)
    const uCrossEv = bgCps > 0 ? 30 * Math.pow(bgCps / SIGNAL_SCALE_AT_30EV, 1 / 3) : 0;

    const activePreset = PRESETS.find(
      (p) => Math.abs(p.massEv - mNu) < 0.015 && Math.abs(p.bgCps - bgCps) < 0.015
    );

    return {
      maxSpec,
      tailFraction,
      mNuSquared: mNu * mNu,
      eMaxEv: E0_EV - mNu,
      rateAtMinus5,
      deficitAtMinus5Pct,
      uCrossEv,
      activePreset,
    };
  }, [mNu, bgCps]);

  // Left canvas: Full Tritium beta-decay spectrum (0 to 18.6 keV)
  useEffect(() => {
    const canvas = leftCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);

    const padL = 52;
    const padR = 20;
    const padT = 38;
    const padB = 42;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const xForE = (eKev: number) => padL + (eKev / 19.2) * plotW;
    const yForNorm = (val: number) => padT + (1 - val / 1.12) * plotH;

    // Grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    [0, 0.25, 0.5, 0.75, 1.0].forEach((tick) => {
      const py = yForNorm(tick);
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(w - padR, py);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(tick.toFixed(2), padL - 6, py + 3);
    });

    [0, 3, 6, 9, 12, 15, 18.57].forEach((kev) => {
      const px = xForE(kev);
      ctx.beginPath();
      ctx.moveTo(px, padT);
      ctx.lineTo(px, h - padB);
      ctx.stroke();

      ctx.fillStyle = kev > 18 ? '#fbbf24' : '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(kev > 18 ? '18.57' : `${kev}`, px, h - padB + 14);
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

    // Spectrum fill and curve
    const maxS = Math.max(1e-12, metrics.maxSpec);
    ctx.beginPath();
    ctx.moveTo(xForE(0), yForNorm(0));
    const samples = 220;
    for (let i = 0; i <= samples; i++) {
      const eEv = (i / samples) * E0_EV;
      const val = evalFullTritiumSpectrum(eEv, mNu) / maxS;
      ctx.lineTo(xForE(eEv / 1000), yForNorm(val));
    }
    ctx.lineTo(xForE(E0_EV / 1000), yForNorm(0));
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, padT, 0, h - padB);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0.03)');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
      const eEv = (i / samples) * E0_EV;
      const val = evalFullTritiumSpectrum(eEv, mNu) / maxS;
      const px = xForE(eEv / 1000);
      const py = yForNorm(val);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Highlight endpoint zoom box near 18.574 keV
    const xEnd = xForE(E0_EV / 1000);
    const boxW = 24;
    const boxH = 58;
    ctx.fillStyle = 'rgba(251, 191, 36, 0.16)';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.6;
    ctx.fillRect(xEnd - boxW + 4, yForNorm(0) - boxH, boxW, boxH);
    ctx.strokeRect(xEnd - boxW + 4, yForNorm(0) - boxH, boxW, boxH);

    // Callout annotation
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'right';
    ctx.fillText('末段 30 eV 放大區 →', xEnd - boxW - 4, yForNorm(0) - 34);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText(`僅佔總衰變 ${(metrics.tailFraction * 1e12).toFixed(2)}×10⁻¹²`, xEnd - boxW - 4, yForNorm(0) - 18);
    ctx.textAlign = 'left';

    // Titles
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('氚 ³H β 衰變完整電子能譜 (0 – 18.574 keV)', 14, 20);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('電子動能 E (keV)', padL + plotW / 2, h - 8);
    ctx.textAlign = 'left';
  }, [mNu, metrics.maxSpec, metrics.tailFraction]);

  // Right canvas: Zoomed Endpoint Region [E0 - 30 eV, E0 + 3 eV]
  useEffect(() => {
    const canvas = rightCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);

    const padL = 54;
    const padR = 20;
    const padT = 38;
    const padB = 42;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    // Zoom window: -10 eV to +1.5 eV or -30 to +2 eV?
    // Prompt specifies E0 - 30 eV to E0! Let's show [-12, +1.5] vs [-30, +2] — let's use [-30, +2] eV and draw an inset callout for [-4, +1.5] or clear visual separation!
    // Wait: at [-30, +2] eV, a 0.45 eV shift is 0.45/32 * 466 px = 6.5 px. Let's check: in [-12, +1.5] eV, 0.45 eV is 15.5 px; in [-30, +2], 0.45 eV is 6.5 px, still visible, OR we can plot E0 - 30 eV to E0 + 2 eV and highlight the [-3, +1] region, OR let's plot [-15, +1.5] eV? Wait: prompt explicitly says:
    // "「末端放大數十億倍終點區（$E_0 - 30\text{ eV}$ 至 $E_0$）」，讓讀者調節假定微中子質量 $m_\nu \in [0, 1.5]\text{ eV}$ 與背景雜訊水平，清楚看見電子計數曲線如何在最後幾電子伏特向下彎折截斷。"
    // Let's use [-30, +2] eV AND make the Y-axis normalized nicely, plus a vertical zoomed guide line at -mNu and E0! Even better: on differential mode, we can plot normalized to [-30, +2] eV, OR use a non-linear / square-root or standard [-30, +2] eV with an auto-annotated zoom marker at E0 - mNu! Let's check: at [-30, +2], for mNu = 1.5 eV, 1.5/32 * 466 = 22 px (very clear!), and for mNu = 0.45 eV, 6.6 px + shaded gap between mNu=0 and mNu=0.45! Even better: let's add a zoomed corner inset box inside the right canvas showing [-3.0, +0.5] eV magnified 6× horizontally & vertically so even mNu = 0.45 eV shows a dramatic vertical drop and gap! That makes BOTH the full E0 - 30 eV range AND the last 3 eV bend crystal clear!

    const dMin = -30.0;
    const dMax = 2.0;
    const xForDelta = (d: number) => padL + ((d - dMin) / (dMax - dMin)) * plotW;

    if (viewMode === 'differential') {
      const yMax = 1.15;
      const yForVal = (v: number) => padT + (1 - v / yMax) * plotH;
      const bgRel = bgCps * 0.25; // Visualized background floor on normalized endpoint scale

      // Grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      [0, 0.25, 0.5, 0.75, 1.0].forEach((tick) => {
        const py = yForVal(tick);
        ctx.beginPath();
        ctx.moveTo(padL, py);
        ctx.lineTo(w - padR, py);
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = '10px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(tick.toFixed(2), padL - 6, py + 3);
      });

      [-30, -24, -18, -12, -6, 0].forEach((dt) => {
        const px = xForDelta(dt);
        ctx.beginPath();
        ctx.moveTo(px, padT);
        ctx.lineTo(px, h - padB);
        ctx.stroke();

        ctx.fillStyle = dt === 0 ? '#fbbf24' : '#94a3b8';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(dt === 0 ? 'E₀' : `${dt}`, px, h - padB + 14);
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

      // Background noise band
      if (bgRel > 0) {
        const pyBg = yForVal(Math.min(yMax, bgRel));
        ctx.fillStyle = 'rgba(244, 63, 94, 0.12)';
        ctx.fillRect(padL, pyBg, plotW, yForVal(0) - pyBg);
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(padL, pyBg);
        ctx.lineTo(w - padR, pyBg);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Massless m_nu = 0 reference (dashed sky)
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      for (let i = 0; i <= 240; i++) {
        const d = dMin + (i / 240) * (dMax - dMin);
        const val = Math.min(yMax, evalEndpointDifferential(d, 0) + bgRel);
        const px = xForDelta(d);
        const py = yForVal(val);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Active m_nu curve (amber)
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i <= 240; i++) {
        const d = dMin + (i / 240) * (dMax - dMin);
        const val = Math.min(yMax, evalEndpointDifferential(d, mNu) + bgRel);
        const px = xForDelta(d);
        const py = yForVal(val);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Cutoff marker at E0 - mNu
      const xCutoff = xForDelta(-mNu);
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(xCutoff, padT + 20);
      ctx.lineTo(xCutoff, h - padB);
      ctx.stroke();
      ctx.setLineDash([]);

      // Magnified inset for last 3 eV: [-3.2, +0.4] eV!
      const inX = padL + plotW * 0.50;
      const inY = padT + 14;
      const inW = plotW * 0.47;
      const inH = plotH * 0.46;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.fillRect(inX, inY, inW, inH);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(inX, inY, inW, inH);

      const inDMin = -3.2;
      const inDMax = 0.4;
      const inYMax = 0.032; // magnified vertical scale for last 3 eV
      const ix = (d: number) => inX + 8 + ((d - inDMin) / (inDMax - inDMin)) * (inW - 16);
      const iy = (v: number) => inY + inH - 18 - (Math.min(inYMax, v) / inYMax) * (inH - 36);

      // Massless inset curve (pure signal without bg so endpoint shape is obvious)
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 2]);
      ctx.beginPath();
      for (let i = 0; i <= 100; i++) {
        const d = inDMin + (i / 100) * (inDMax - inDMin);
        const v = evalEndpointDifferential(d, 0);
        const px = ix(d);
        const py = iy(v);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Active m_nu inset curve + shaded deficit area
      ctx.fillStyle = 'rgba(251, 191, 36, 0.18)';
      ctx.beginPath();
      for (let i = 0; i <= 100; i++) {
        const d = inDMin + (i / 100) * (inDMax - inDMin);
        const px = ix(d);
        const py = iy(evalEndpointDifferential(d, 0));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      for (let i = 100; i >= 0; i--) {
        const d = inDMin + (i / 100) * (inDMax - inDMin);
        ctx.lineTo(ix(d), iy(evalEndpointDifferential(d, mNu)));
      }
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i <= 100; i++) {
        const d = inDMin + (i / 100) * (inDMax - inDMin);
        const px = ix(d);
        const py = iy(evalEndpointDifferential(d, mNu));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Inset labels
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 9px monospace';
      ctx.fillText('末段 [-3.2, +0.4] eV 顯微特寫 (純訊號)', inX + 8, inY + 13);
      ctx.fillStyle = '#34d399';
      ctx.font = '9px monospace';
      ctx.fillText(`截斷: -${mNu.toFixed(2)} eV`, inX + 8, inY + inH - 5);
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'right';
      ctx.fillText('E₀', ix(0), inY + inH - 5);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('末段 30 eV 微分能譜與截斷彎折 (E₀ - 30 eV 至 E₀)', 14, 20);
    } else {
      // MAC-E integral count rate R(qU)
      const yMax = Math.max(46, 42 + bgCps);
      const yForRate = (r: number) => padT + (1 - r / yMax) * plotH;

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      [0, 10, 20, 30, 40].forEach((tick) => {
        const py = yForRate(tick);
        ctx.beginPath();
        ctx.moveTo(padL, py);
        ctx.lineTo(w - padR, py);
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = '10px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${tick}`, padL - 6, py + 3);
      });

      [-30, -24, -18, -12, -6, 0].forEach((dt) => {
        const px = xForDelta(dt);
        ctx.beginPath();
        ctx.moveTo(px, padT);
        ctx.lineTo(px, h - padB);
        ctx.stroke();

        ctx.fillStyle = dt === 0 ? '#fbbf24' : '#94a3b8';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(dt === 0 ? 'E₀' : `${dt}`, px, h - padB + 14);
      });
      ctx.textAlign = 'left';

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(padL, padT);
      ctx.lineTo(padL, h - padB);
      ctx.lineTo(w - padR, h - padB);
      ctx.stroke();

      // Background noise floor
      const pyBg = yForRate(bgCps);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.14)';
      ctx.fillRect(padL, pyBg, plotW, yForRate(0) - pyBg);
      ctx.strokeStyle = '#fb7185';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(padL, pyBg);
      ctx.lineTo(w - padR, pyBg);
      ctx.stroke();
      ctx.setLineDash([]);

      // Massless reference
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      for (let i = 0; i <= 220; i++) {
        const d = dMin + (i / 220) * (dMax - dMin);
        const r = evalMaceIntegralRate(d, 0, bgCps);
        const px = xForDelta(d);
        const py = yForRate(r);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Active m_nu curve
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i <= 220; i++) {
        const d = dMin + (i / 220) * (dMax - dMin);
        const r = evalMaceIntegralRate(d, mNu, bgCps);
        const px = xForDelta(d);
        const py = yForRate(r);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Legend
      ctx.fillStyle = '#38bdf8';
      ctx.font = '10px monospace';
      ctx.fillText('--- m_ν = 0 無質量基準', padL + plotW * 0.44, padT + 16);
      ctx.fillStyle = '#c084fc';
      ctx.fillText(`— 當前模型 (m_ν = ${mNu.toFixed(2)} eV)`, padL + plotW * 0.44, padT + 31);
      ctx.fillStyle = '#fb7185';
      ctx.fillText(`--- 背景雜訊底線 (${bgCps.toFixed(2)} cps)`, padL + plotW * 0.44, padT + 46);

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('MAC-E 延遲光譜儀積分計數率 R(qU) [cps]', 14, 20);
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('相對於終點能量之偏移 E - E₀ (eV)', padL + plotW / 2, h - 8);
    ctx.textAlign = 'left';
  }, [mNu, bgCps, viewMode]);

  return (
    <div className="my-8 w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3 sm:p-5 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-400 animate-pulse" />
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-amber-300">
              KATRIN 2025 · 氚 β 衰變終點精密光譜
            </span>
          </div>
          <h3 className="mt-1 font-serif text-base sm:text-lg font-bold text-slate-100">
            微中子質量對 18.57 keV 終點彎折與 MAC-E 積分計數模擬器
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            比較完整 ³H 能譜與末段 30 eV 數十億倍放大區，檢視 m_ν 如何截斷電子最高動能並與背景雜訊競逐
          </p>
        </div>

        <button
          type="button"
          onClick={() => setViewMode((v) => (v === 'differential' ? 'mace_integral' : 'differential'))}
          className="shrink-0 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 cursor-pointer"
        >
          {viewMode === 'differential' ? '右圖：微分能譜截斷 dN/dE' : '右圖：MAC-E 積分計數率 R(qU)'}（點擊切換）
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
                setMNu(preset.massEv);
                setBgCps(preset.bgCps);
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
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={leftCanvasRef} width={540} height={310} className="w-full h-auto block rounded-lg" />
        </div>
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={rightCanvasRef} width={540} height={310} className="w-full h-auto block rounded-lg" />
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">假定有效電子反微中子質量 m_ν</span>
            <span className="font-mono font-bold text-amber-400 shrink-0">{mNu.toFixed(2)} eV/c²</span>
          </div>
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.01}
            value={mNu}
            onChange={(e) => setMNu(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>0.00 eV (無質量極限)</span>
            <span className="text-emerald-400">0.45 eV (2025 上限)</span>
            <span>1.50 eV</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">光譜儀殘餘背景雜訊水平 R_bg</span>
            <span className="font-mono font-bold text-rose-400 shrink-0">{bgCps.toFixed(2)} cps</span>
          </div>
          <input
            type="range"
            min={0.0}
            max={0.5}
            step={0.01}
            value={bgCps}
            onChange={(e) => setBgCps(parseFloat(e.target.value))}
            className="mt-2 w-full accent-rose-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>0.00 cps (理想零背景)</span>
            <span className="text-sky-400">0.13 cps (KATRIN 2025)</span>
            <span>0.50 cps</span>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">直接觀測擬合量 m_ν²</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-amber-300">
            {metrics.mNuSquared.toFixed(3)} eV²
          </div>
          <div className="text-[10px] text-slate-500">
            能譜形變正比於 m_ν²（KATRIN 實測 -0.14 eV²）
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">電子最高動能截斷 E_max</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-emerald-400">
            {metrics.eMaxEv.toFixed(2)} eV
          </div>
          <div className="text-[10px] text-slate-500">
            較 E₀ = 18574 eV 左移 -{mNu.toFixed(2)} eV
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">E₀ - 5 eV 處計數虧損</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-sky-400">
            -{metrics.deficitAtMinus5Pct.toFixed(2)}%
          </div>
          <div className="text-[10px] text-slate-500">
            訊號率 {metrics.rateAtMinus5.toFixed(3)} cps
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">訊號沒入背景臨界</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-rose-300">
            E₀ - {metrics.uCrossEv.toFixed(2)} eV
          </div>
          <div className="text-[10px] text-slate-500">
            {mNu <= 0.45 ? '位於 KATRIN 2025 允許區內' : '已遭 KATRIN 2025 數據排除'}
          </div>
        </div>
      </div>

      {/* Scientific Boundary Box */}
      <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200/90 space-y-1">
        <div className="font-bold text-amber-300">
          光譜物理假設與宇宙學模型邊界說明
        </div>
        <p className="leading-relaxed">
          本模擬採用單一有效電子反微中子質量參數 m_ν（準簡併近似 m_β = √(∑|U_ei|² m_i²)）與理想氚核 β 衰變相空間公式，未納入氣態分子源 T₂ → (³HeT)⁺ 激發轉動振動終態分佈（FSD）與約 0.93 eV MAC-E 傳輸寬度摺積。KATRIN（Science 2025）給出不依賴宇宙學模型的直接運動學上限 m_ν &lt; 0.45 eV/c²（90% CL），相當於三世代簡併下總和 ∑m_ν &lt; 1.35 eV，仍高於 DESI + CMB 所偏好之緊縮總和上限，亦尚無法區分正常或倒置質量排序。
        </p>
      </div>
    </div>
  );
};
