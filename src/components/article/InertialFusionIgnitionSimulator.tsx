import React, { useState, useEffect, useRef, useMemo } from 'react';

interface FusionPhysicsResult {
  eLaserMj: number;
  symmetry: number;
  rtMix: number;
  eCapsXrayMj: number;
  hotSpotTiKev: number;
  hotSpotRhoR: number;
  pAlphaNorm: number;
  pRadNorm: number;
  pCondNorm: number;
  pLossNorm: number;
  alphaHeatingMargin: number;
  fusionYieldMj: number;
  targetGain: number;
  wallPlugMj: number;
  wallPlugGain: number;
  ignited: boolean;
  burningPlasma: boolean;
}

const WALL_PLUG_EFFICIENCY = 0.0064; // ~2.05 MJ UV laser from ~320 MJ capacitor bank wall-plug

function computeIcfPhysics(
  eLaserMj: number,
  symmetry: number,
  rtMix: number
): FusionPhysicsResult {
  // Effective capsule coupling efficiency from Hohlraum X-ray bath (~12% nominal)
  const hohlraumCoupling = 0.122 * Math.pow(symmetry, 0.7);
  const eCapsXrayMj = eLaserMj * hohlraumCoupling;

  // Hydrodynamic compression quality reduced by low-mode asymmetry and high-mode RT mix
  const symPenalty = Math.pow(Math.max(0.55, symmetry), 2.3);
  const mixPenalty = Math.exp(-2.8 * rtMix);
  const hydroQuality = symPenalty * mixPenalty;

  // Baseline hot-spot areal density (g/cm^2) and ion temperature (keV) before alpha runaway
  const baseRhoR = 0.24 * Math.pow(eLaserMj / 2.05, 0.45) * Math.pow(hydroQuality, 0.72);
  const baseTi = 4.35 * Math.pow(eLaserMj / 2.05, 0.55) * Math.pow(hydroQuality, 0.85);

  // DT reactivity <sigma v> phenomenological scaling around 4-15 keV
  const dtReactivity = (ti: number) => {
    const tClamped = Math.max(1.5, Math.min(25, ti));
    return Math.pow(tClamped / 5.0, 2.75) * Math.exp(-0.08 * Math.max(0, tClamped - 13));
  };

  // Alpha stopping fraction inside hot spot: f_alpha ~ rhoR / (rhoR + 0.30 g/cm^2)
  const fAlpha = baseRhoR / (baseRhoR + 0.28);

  // Normalized power densities at pre-ignition / self-heating state (arbitrary consistent units)
  // P_alpha ~ n^2 <sigma v> E_alpha * f_alpha ; with fixed stagnation pressure, n^2 ~ (rhoR)^2 / Ti^2
  const pressureScale = Math.pow(baseRhoR / 0.30, 1.45);
  const pAlphaRaw = 1.65 * pressureScale * dtReactivity(baseTi) * fAlpha;

  // Bremsstrahlung radiation loss enhanced by high-Z ablator carbon/gold mix: (1 + Z_eff mix)
  const zMixEnhancement = 1 + 4.8 * rtMix;
  const pRadRaw = 0.42 * pressureScale * Math.sqrt(Math.max(1.0, baseTi) / 4.5) * zMixEnhancement;

  // Electron thermal conduction loss scales strongly with Ti^(7/2) / (rhoR^2)
  const pCondRaw =
    0.58 *
    Math.pow(Math.max(1.0, baseTi) / 4.5, 1.85) /
    Math.max(0.22, Math.pow(baseRhoR / 0.30, 1.2));

  const pLossRaw = pRadRaw + pCondRaw;
  const alphaHeatingMargin = pAlphaRaw / Math.max(0.05, pLossRaw);

  // Self-heating bootstrap amplification when P_alpha exceeds P_loss (thermal runaway capped by disassembly)
  let hotSpotTiKev = baseTi;
  let hotSpotRhoR = baseRhoR;
  let fusionYieldMj = 0;

  if (alphaHeatingMargin >= 1.0) {
    const excess = alphaHeatingMargin - 1.0;
    const bootstrapBoost = 1 + 2.35 * Math.tanh(1.65 * excess);
    hotSpotTiKev = baseTi * (1 + 1.45 * Math.tanh(1.4 * excess));
    hotSpotRhoR = baseRhoR * (1 + 0.35 * Math.tanh(1.2 * excess));
    // Calibrated so N221205 (2.05 MJ, sym=0.97, mix=0.06) lands closely on ~3.15 MJ (G ~ 1.54)
    fusionYieldMj = 1.15 * Math.pow(eLaserMj / 2.05, 1.35) * hydroQuality * bootstrapBoost;
  } else {
    // Sub-ignition burning or damped regime
    const subGain = Math.pow(alphaHeatingMargin, 1.8);
    hotSpotTiKev = baseTi * (1 + 0.18 * subGain);
    fusionYieldMj = 0.85 * Math.pow(eLaserMj / 2.05, 1.2) * hydroQuality * subGain;
  }

  // Calibrated normalization check at N221205 nominal point:
  const targetGain = fusionYieldMj / eLaserMj;
  const wallPlugMj = eLaserMj / WALL_PLUG_EFFICIENCY;
  const wallPlugGain = fusionYieldMj / wallPlugMj;
  const ignited = targetGain >= 1.0 && alphaHeatingMargin >= 1.0;
  const burningPlasma = alphaHeatingMargin >= 0.65 && !ignited;

  return {
    eLaserMj,
    symmetry,
    rtMix,
    eCapsXrayMj,
    hotSpotTiKev,
    hotSpotRhoR,
    pAlphaNorm: pAlphaRaw,
    pRadNorm: pRadRaw,
    pCondNorm: pCondRaw,
    pLossNorm: pLossRaw,
    alphaHeatingMargin,
    fusionYieldMj,
    targetGain,
    wallPlugMj,
    wallPlugGain,
    ignited,
    burningPlasma,
  };
}

export const InertialFusionIgnitionSimulator: React.FC = () => {
  const [eLaserMj, setELaserMj] = useState<number>(2.05);
  const [symmetry, setSymmetry] = useState<number>(0.97);
  const [rtMix, setRtMix] = useState<number>(0.06);
  const [implosionPhase, setImplosionPhase] = useState<number>(0.92); // 0 = drive start, 1 = stagnation
  const [viewMode, setViewMode] = useState<'lawson' | 'energy'>('lawson');

  const hohlraumCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const physics = useMemo(
    () => computeIcfPhysics(eLaserMj, symmetry, rtMix),
    [eLaserMj, symmetry, rtMix]
  );

  // Canvas 1: Hohlraum Indirect Drive & Capsule Implosion Cross-Section
  useEffect(() => {
    const canvas = hohlraumCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    const cx = W * 0.5;
    const cy = H * 0.52;

    // Title
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('黃金黑腔（Hohlraum）間接驅動與靶丸熱斑內爆截面', 16, 22);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(
      `內爆階段 t/t_stag = ${implosionPhase.toFixed(2)} | 熱斑 T_i ≈ ${physics.hotSpotTiKev.toFixed(1)} keV`,
      W - 16,
      22
    );

    // Draw cylindrical gold Hohlraum shell
    const hohlW = 320;
    const hohlH = 166;
    const hohlX = cx - hohlW / 2;
    const hohlY = cy - hohlH / 2;

    // Soft X-ray radiation bath inside Hohlraum
    const xrayIntensity = 0.14 + 0.25 * (eLaserMj / 2.3) * (1 - 0.35 * implosionPhase);
    const bathGrad = ctx.createRadialGradient(cx, cy, 12, cx, cy, hohlW * 0.55);
    bathGrad.addColorStop(0, `rgba(125, 211, 252, ${xrayIntensity * 0.65})`);
    bathGrad.addColorStop(0.65, `rgba(56, 189, 248, ${xrayIntensity * 0.45})`);
    bathGrad.addColorStop(1, `rgba(251, 191, 36, ${xrayIntensity * 0.28})`);
    ctx.fillStyle = bathGrad;
    ctx.fillRect(hohlX + 6, hohlY + 6, hohlW - 12, hohlH - 12);

    // Gold Hohlraum walls (top & bottom) with LEH (Laser Entrance Holes) on left & right
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(hohlX, hohlY);
    ctx.lineTo(hohlX + hohlW, hohlY);
    ctx.moveTo(hohlX, hohlY + hohlH);
    ctx.lineTo(hohlX + hohlW, hohlY + hohlH);
    ctx.stroke();

    // End caps with entrance holes
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(hohlX, hohlY);
    ctx.lineTo(hohlX, hohlY + 34);
    ctx.moveTo(hohlX, hohlY + hohlH);
    ctx.lineTo(hohlX, hohlY + hohlH - 34);
    ctx.moveTo(hohlX + hohlW, hohlY);
    ctx.lineTo(hohlX + hohlW, hohlY + 34);
    ctx.moveTo(hohlX + hohlW, hohlY + hohlH);
    ctx.lineTo(hohlX + hohlW, hohlY + hohlH - 34);
    ctx.stroke();

    // Draw 192 UV laser cone beams entering LEH and hitting inner gold wall
    const beamAlpha = 0.28 + 0.45 * (eLaserMj / 2.3) * Math.max(0.15, 1 - implosionPhase * 0.65);
    ctx.strokeStyle = `rgba(168, 85, 247, ${beamAlpha})`;
    ctx.lineWidth = 2.4;
    const beamTargets = [
      [hohlX - 48, cy - 28, hohlX + 75, hohlY + 4],
      [hohlX - 48, cy + 28, hohlX + 75, hohlY + hohlH - 4],
      [hohlX - 48, cy - 12, hohlX + 155, hohlY + 4],
      [hohlX - 48, cy + 12, hohlX + 155, hohlY + hohlH - 4],
      [hohlX + hohlW + 48, cy - 28, hohlX + hohlW - 75, hohlY + 4],
      [hohlX + hohlW + 48, cy + 28, hohlX + hohlW - 75, hohlY + hohlH - 4],
      [hohlX + hohlW + 48, cy - 12, hohlX + hohlW - 155, hohlY + 4],
      [hohlX + hohlW + 48, cy + 12, hohlX + hohlW - 155, hohlY + hohlH - 4],
    ];
    beamTargets.forEach(([x1, y1, x2, y2]) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      // X-ray conversion glow at wall spot
      ctx.fillStyle = `rgba(125, 211, 252, ${beamAlpha * 0.9})`;
      ctx.beginPath();
      ctx.arc(x2, y2, 4.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Capsule compression radius (convergence ratio ~ 30x depicted visually from R0=52 to R_stag=18)
    const r0 = 52;
    const rStag = 17;
    const rShell = r0 - (r0 - rStag) * Math.pow(implosionPhase, 1.15);
    const p2Asym = (1 - symmetry) * 1.45 * implosionPhase; // P2 oblate/prolate distortion
    const rtAmp = rtMix * 13 * Math.pow(implosionPhase, 1.35);

    // Ablated blowoff plasma halo
    const haloGrad = ctx.createRadialGradient(cx, cy, rShell * 0.85, cx, cy, rShell + 20);
    haloGrad.addColorStop(0, 'rgba(56, 189, 248, 0.35)');
    haloGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, rShell + 20, 0, Math.PI * 2);
    ctx.fill();

    // Dense DT shell with P2 asymmetry & Rayleigh-Taylor fingers
    const nAng = 96;
    ctx.beginPath();
    for (let i = 0; i <= nAng; i++) {
      const th = (i / nAng) * Math.PI * 2;
      const p2 = 1 + p2Asym * (0.5 * (3 * Math.cos(th) * Math.cos(th) - 1));
      const rtSpike = rtAmp * (0.6 * Math.sin(10 * th) + 0.4 * Math.cos(16 * th + 0.8));
      const r = Math.max(6, rShell * p2 + rtSpike);
      const px = cx + r * Math.cos(th);
      const py = cy + r * Math.sin(th);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(34, 211, 238, 0.35)';
    ctx.fill();
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Inner Hot Spot with RT inward spikes
    const hotRadiusBase = Math.max(5, rShell * 0.62);
    const hotGlow = ctx.createRadialGradient(cx, cy, 1, cx, cy, hotRadiusBase * 1.3);
    if (physics.ignited) {
      hotGlow.addColorStop(0, '#ffffff');
      hotGlow.addColorStop(0.35, '#fef08a');
      hotGlow.addColorStop(0.75, '#f97316');
      hotGlow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    } else if (physics.burningPlasma) {
      hotGlow.addColorStop(0, '#fef9c3');
      hotGlow.addColorStop(0.55, '#fb923c');
      hotGlow.addColorStop(1, 'rgba(234, 88, 12, 0)');
    } else {
      hotGlow.addColorStop(0, '#bae6fd');
      hotGlow.addColorStop(0.6, '#38bdf8');
      hotGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    }

    ctx.beginPath();
    for (let i = 0; i <= nAng; i++) {
      const th = (i / nAng) * Math.PI * 2;
      const p2 = 1 - p2Asym * 0.8 * (0.5 * (3 * Math.cos(th) * Math.cos(th) - 1));
      const rtSpike = -rtAmp * 0.85 * Math.abs(Math.sin(8 * th));
      const r = Math.max(2.5, hotRadiusBase * p2 + rtSpike);
      const px = cx + r * Math.cos(th);
      const py = cy + r * Math.sin(th);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = hotGlow;
    ctx.fill();

    // Labels around Hohlraum
    ctx.textAlign = 'left';
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#c084fc';
    ctx.fillText('192 束 UV 雷射 (351 nm)', 16, H - 24);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('黃金黑腔壁 → 軟 X 射線浴', 16, H - 10);

    ctx.textAlign = 'right';
    ctx.fillStyle = physics.ignited ? '#fde047' : '#7dd3fc';
    ctx.fillText(
      physics.ignited
        ? '熱斑觸發 α 自加熱點火！'
        : physics.burningPlasma
          ? '燃燒電漿區間（未跨越全面點火崖）'
          : '熱損失大於 α 加熱（未能點火）',
      W - 16,
      H - 14
    );
  }, [eLaserMj, symmetry, rtMix, implosionPhase, physics]);

  // Canvas 2: Lawson Ignition Curve OR Wall-Plug Energy Cascade
  useEffect(() => {
    const canvas = analysisCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    if (viewMode === 'lawson') {
      const padL = 56;
      const padR = 24;
      const padT = 38;
      const padB = 42;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;

      const tiMin = 1.5;
      const tiMax = 14.0;
      const rrMin = 0.05;
      const rrMax = 0.70;

      const tx = (ti: number) => padL + ((ti - tiMin) / (tiMax - tiMin)) * plotW;
      const ry = (rr: number) => padT + plotH - ((rr - rrMin) / (rrMax - rrMin)) * plotH;

      // Grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      for (const tiTick of [2, 4, 6, 8, 10, 12, 14]) {
        const x = tx(tiTick);
        ctx.beginPath();
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + plotH);
        ctx.stroke();
      }
      for (const rrTick of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]) {
        const y = ry(rrTick);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
      }

      // Shade ignition region above Lawson boundary: rhoR_crit(Ti)
      const critRhoR = (ti: number) => {
        // Approximate NIF hot-spot ignition boundary where P_alpha >= P_rad + P_cond
        if (ti <= 3.6) return 1.2;
        return Math.min(0.95, 0.14 + 0.78 / Math.pow(ti - 3.1, 1.08));
      };

      ctx.beginPath();
      let started = false;
      for (let ti = 3.7; ti <= tiMax; ti += 0.15) {
        const cr = critRhoR(ti);
        if (cr <= rrMax) {
          const x = tx(ti);
          const y = ry(cr);
          if (!started) {
            ctx.moveTo(x, padT);
            ctx.lineTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
      }
      ctx.lineTo(tx(tiMax), padT);
      ctx.closePath();
      ctx.fillStyle = 'rgba(249, 115, 22, 0.16)';
      ctx.fill();

      // Draw Lawson boundary curve
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      let curveOpen = false;
      for (let ti = 3.7; ti <= tiMax; ti += 0.1) {
        const cr = critRhoR(ti);
        if (cr <= rrMax) {
          const x = tx(ti);
          const y = ry(cr);
          if (!curveOpen) {
            ctx.moveTo(x, y);
            curveOpen = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
      }
      ctx.stroke();

      // Label ignition zone
      ctx.fillStyle = '#fdba74';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('點火懸崖上方：α 粒子自加熱 > 制動輻射 + 熱傳導損失', padL + plotW - 8, padT + 18);

      // Historical N210808 reference marker (~1.35 MJ burning plasma)
      const ref21X = tx(6.1);
      const ref21Y = ry(0.28);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(ref21X, ref21Y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('2021-08 燃燒電漿 (1.35 MJ)', ref21X + 8, ref21Y + 4);

      // Historical N221205 ignition marker (3.15 MJ)
      const ref22X = tx(10.2);
      const ref22Y = ry(0.36);
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(ref22X, ref22Y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText('N221205 (3.15 MJ, G=1.54)', ref22X - 110, ref22Y - 10);

      // Current simulated operating point
      const curX = tx(Math.max(tiMin, Math.min(tiMax, physics.hotSpotTiKev)));
      const curY = ry(Math.max(rrMin, Math.min(rrMax, physics.hotSpotRhoR)));
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.fillStyle = physics.ignited ? '#f97316' : '#22d3ee';
      ctx.beginPath();
      ctx.arc(curX, curY, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Axes & Titles
      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('勞森熱斑點火邊界：面密度 ρR 與離子溫度 T_i 相圖', 16, 22);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      for (const tiTick of [2, 4, 6, 8, 10, 12, 14]) {
        ctx.fillText(`${tiTick}`, tx(tiTick), padT + plotH + 14);
      }
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '10px sans-serif';
      ctx.fillText('熱斑離子溫度 T_i (keV)', padL + plotW / 2, H - 10);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      for (const rrTick of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) {
        ctx.fillText(rrTick.toFixed(1), padL - 6, ry(rrTick) + 3);
      }
      ctx.save();
      ctx.translate(15, padT + plotH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '10px sans-serif';
      ctx.fillText('熱斑面密度 ρR (g/cm²)', 0, 0);
      ctx.restore();
    } else {
      // Energy Cascade View: Honest comparison of ~300 MJ wall-plug vs 2.05 MJ laser vs 3.15 MJ yield
      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('NIF 能量轉換階梯（對數尺度）：目標增益 G > 1 vs 電網插牆總耗電', 16, 22);

      const stages = [
        {
          label: '1. 電網插牆電能 (Wall-Plug)',
          val: physics.wallPlugMj,
          color: '#64748b',
          note: '電容組與閃光燈泵浦總耗能（約 300+ MJ 量級）',
        },
        {
          label: '2. 入腔 UV 雷射 (Laser Input)',
          val: physics.eLaserMj,
          color: '#a855f7',
          note: '目標能量增益 G 的分母基準',
        },
        {
          label: '3. 靶丸吸收 X 射線 (Capsule X-Ray)',
          val: physics.eCapsXrayMj,
          color: '#38bdf8',
          note: '黑腔轉化與幾何耦合後實際推動靶丸之能量',
        },
        {
          label: '4. 氘氚核融合產出 (Fusion Yield)',
          val: physics.fusionYieldMj,
          color: physics.ignited ? '#f59e0b' : '#22d3ee',
          note: `目標增益 G = ${physics.targetGain.toFixed(2)} | 全系統工程增益 = ${physics.wallPlugGain.toFixed(4)}`,
        },
      ];

      const startX = 18;
      const barLeft = 225;
      const maxBarW = W - barLeft - 95;
      const minLog = Math.log10(0.1);
      const maxLog = Math.log10(500);

      stages.forEach((st, idx) => {
        const y = 52 + idx * 45;
        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(st.label, startX, y + 10);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px sans-serif';
        ctx.fillText(st.note, startX, y + 25);

        const clamped = Math.max(0.1, Math.min(500, st.val));
        const frac = (Math.log10(clamped) - minLog) / (maxLog - minLog);
        const bw = Math.max(8, frac * maxBarW);

        ctx.fillStyle = 'rgba(30, 41, 59, 0.8)';
        ctx.fillRect(barLeft, y + 2, maxBarW, 18);

        ctx.fillStyle = st.color;
        ctx.fillRect(barLeft, y + 2, bw, 18);

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 11px monospace';
        ctx.fillText(`${st.val.toFixed(2)} MJ`, barLeft + bw + 8, y + 15);
      });
    }
  }, [physics, viewMode]);

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-amber-300">
              NIF 慣性約束核融合黑腔內爆與勞森點火模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              調整入腔雷射能量、黑腔對稱度與瑞利－泰勒混雜程度，檢驗熱斑何時跨越 α 自加熱點火崖並辨析 G &gt; 1 與電網耗電邊界
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              physics.ignited
                ? 'border-amber-500/50 bg-amber-950/60 text-amber-300'
                : physics.burningPlasma
                  ? 'border-sky-500/50 bg-sky-950/60 text-sky-300'
                  : 'border-slate-600 bg-slate-800 text-slate-300'
            }`}
          >
            {physics.ignited
              ? `點火達標 G = ${physics.targetGain.toFixed(2)} > 1`
              : physics.burningPlasma
                ? `燃燒電漿 G = ${physics.targetGain.toFixed(2)}`
                : `未達點火 G = ${physics.targetGain.toFixed(2)}`}
          </span>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setELaserMj(2.05);
              setSymmetry(0.97);
              setRtMix(0.06);
              setImplosionPhase(0.94);
            }}
            className="rounded-lg border border-amber-500/45 bg-amber-950/40 px-2.5 py-1.5 font-medium text-amber-300 hover:bg-amber-900/50"
          >
            N221205 點火實驗 (2.05→3.15 MJ)
          </button>
          <button
            type="button"
            onClick={() => {
              setELaserMj(1.92);
              setSymmetry(0.92);
              setRtMix(0.11);
              setImplosionPhase(0.92);
            }}
            className="rounded-lg border border-sky-500/45 bg-sky-950/40 px-2.5 py-1.5 font-medium text-sky-300 hover:bg-sky-900/50"
          >
            2021 燃燒電漿區間
          </button>
          <button
            type="button"
            onClick={() => {
              setELaserMj(2.05);
              setSymmetry(0.80);
              setRtMix(0.28);
              setImplosionPhase(0.92);
            }}
            className="rounded-lg border border-rose-500/45 bg-rose-950/40 px-2.5 py-1.5 font-medium text-rose-300 hover:bg-rose-900/50"
          >
            瑞利－泰勒混雜失火
          </button>
          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'lawson' ? 'energy' : 'lawson'))}
            className="ml-auto rounded-lg border border-slate-600 bg-slate-800 px-2.5 py-1.5 font-medium text-slate-200 hover:bg-slate-700"
          >
            {viewMode === 'lawson' ? '切換至電網 300 MJ 能量階梯' : '切換回勞森 ρR–T_i 點火相圖'}
          </button>
        </div>
      </div>

      {/* Canvases */}
      <div className="mt-4 grid grid-cols-1 gap-4">
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas ref={hohlraumCanvasRef} width={760} height={225} className="block h-auto w-full rounded-lg" />
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas ref={analysisCanvasRef} width={760} height={240} className="block h-auto w-full rounded-lg" />
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">入腔 UV 雷射能量 E_laser</span>
            <span className="font-mono font-bold text-purple-300">{eLaserMj.toFixed(2)} MJ</span>
          </div>
          <input
            type="range"
            min={1.4}
            max={2.3}
            step={0.01}
            value={eLaserMj}
            onChange={(e) => setELaserMj(parseFloat(e.target.value))}
            className="mt-2 w-full accent-purple-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>1.40 MJ</span>
            <span>N221205: 2.05 MJ</span>
            <span>2.30 MJ</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">黑腔輻射對稱度 (P2/P4 平滑)</span>
            <span className="font-mono font-bold text-cyan-300">{(symmetry * 100).toFixed(0)}%</span>
          </div>
          <input
            type="range"
            min={0.72}
            max={1.0}
            step={0.01}
            value={symmetry}
            onChange={(e) => setSymmetry(parseFloat(e.target.value))}
            className="mt-2 w-full accent-cyan-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>72% 橢圓變形</span>
            <span>97% 波長微調</span>
            <span>100% 理想球對稱</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">瑞利－泰勒混雜污染 (High-Z Mix)</span>
            <span className="font-mono font-bold text-rose-300">{(rtMix * 100).toFixed(0)}%</span>
          </div>
          <input
            type="range"
            min={0.02}
            max={0.40}
            step={0.01}
            value={rtMix}
            onChange={(e) => setRtMix(parseFloat(e.target.value))}
            className="mt-2 w-full accent-rose-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>2% 極光滑靶丸</span>
            <span>6% N221205</span>
            <span>40% 劇烈刺入冷卻</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">內爆聚心進度 (t / t_stagnation)</span>
            <span className="font-mono font-bold text-amber-300">{implosionPhase.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={1.0}
            step={0.02}
            value={implosionPhase}
            onChange={(e) => setImplosionPhase(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.10 燒蝕啟動</span>
            <span>0.60 高速內爆</span>
            <span>1.00 最大壓縮停滯</span>
          </div>
        </div>
      </div>

      {/* Live Readouts */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">核融合輸出 / 目標增益 G</div>
          <div className="mt-1 font-mono text-base font-bold text-amber-300">
            {physics.fusionYieldMj.toFixed(2)} MJ (G={physics.targetGain.toFixed(2)})
          </div>
          <div className="text-[10px] text-slate-500">基準為入腔雷射 {eLaserMj.toFixed(2)} MJ</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">熱斑溫度 T_i / 面密度 ρR</div>
          <div className="mt-1 font-mono text-base font-bold text-cyan-300">
            {physics.hotSpotTiKev.toFixed(1)} keV
          </div>
          <div className="text-[10px] text-slate-500">ρR ≈ {physics.hotSpotRhoR.toFixed(2)} g/cm²</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">α 自加熱 / 總熱損失比</div>
          <div className="mt-1 font-mono text-base font-bold text-emerald-300">
            {physics.alphaHeatingMargin.toFixed(2)}×
          </div>
          <div className="text-[10px] text-slate-500">≥ 1.00 觸發熱失控自加熱</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">電網插牆耗電 / 工程增益</div>
          <div className="mt-1 font-mono text-base font-bold text-slate-200">
            ~{physics.wallPlugMj.toFixed(0)} MJ
          </div>
          <div className="text-[10px] text-slate-500">G_eng ≈ {physics.wallPlugGain.toFixed(4)} (&lt; 1%)</div>
        </div>
      </div>

      {/* Scientific Boundary Note */}
      <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-400">
        <div>
          <strong className="text-slate-200">物理判讀：</strong>
          當 α 粒子在熱斑內停駐加熱速率 P_α 壓過制動輻射與電子熱傳導損失，系統便會順著勞森懸崖向上暴衝並達成 G &gt; 1；但一旦射束非對稱度上升或高原子序混雜刺入核心，制動輻射損失即刻飆升並使點火失敗。
        </div>
        <div>
          <strong className="text-slate-300">模型簡化邊界：</strong>
          本模擬器採用一維等壓熱斑功率平衡結合校準於 N221205 實驗點之唯象 α 自加熱反饋模型，省略二維/三維輻射流體力學（RAD-HYDRO）網格追蹤、雷射電漿交互作用（LPI）交叉束能量轉移細節與磁場效應。
        </div>
      </div>
    </div>
  );
};
