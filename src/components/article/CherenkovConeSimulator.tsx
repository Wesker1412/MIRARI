import React, { useState, useEffect, useRef, useMemo } from 'react';

type MediumPresetId = 'water' | 'acrylic' | 'sapphire' | 'aerogel';

interface MediumPreset {
  id: MediumPresetId;
  name: string;
  n: number;
  note: string;
}

const MEDIUM_PRESETS: MediumPreset[] = [
  { id: 'water', name: '純水 (n = 1.333)', n: 1.333, note: '核反應爐冷卻池與超級神岡探測器' },
  { id: 'acrylic', name: '壓克力 (n = 1.49)', n: 1.49, note: '透明固體切倫科夫計數器' },
  { id: 'sapphire', name: '藍寶石/高折晶體 (n = 1.77)', n: 1.77, note: '極低粒子速度門檻' },
  { id: 'aerogel', name: '二氧化矽氣凝膠 (n = 1.05)', n: 1.05, note: '高能粒子物理動量鑑別器' },
];

// Fine-structure constant alpha ≈ 1/137.036
const ALPHA_FINE = 1 / 137.035999;

// Wavelength (nm) to approximate RGB color for Frank-Tamm spectrum fill
function wavelengthToCssRgb(lambdaNm: number): string {
  let r = 0;
  let g = 0;
  let b = 0;
  if (lambdaNm < 380) {
    r = 0.45;
    g = 0.0;
    b = 0.85;
  } else if (lambdaNm < 440) {
    r = -(lambdaNm - 440) / (440 - 380);
    g = 0.0;
    b = 1.0;
  } else if (lambdaNm < 490) {
    r = 0.0;
    g = (lambdaNm - 440) / (490 - 440);
    b = 1.0;
  } else if (lambdaNm < 510) {
    r = 0.0;
    g = 1.0;
    b = -(lambdaNm - 510) / (510 - 490);
  } else if (lambdaNm < 580) {
    r = (lambdaNm - 510) / (580 - 510);
    g = 1.0;
    b = 0.0;
  } else if (lambdaNm < 645) {
    r = 1.0;
    g = -(lambdaNm - 645) / (645 - 580);
    b = 0.0;
  } else {
    r = 1.0;
    g = 0.0;
    b = 0.0;
  }
  return `rgb(${Math.round(r * 245)}, ${Math.round(g * 245)}, ${Math.round(b * 255)})`;
}

// Frank-Tamm photon yield per cm per nm: d^2N / (dx dlambda) = (2*pi*alpha / lambda^2) * (1 - 1/(beta^2 * n(lambda)^2))
// Including weak Cauchy normal dispersion around base index n0 for realism
function frankTammYieldPerCmNm(lambdaNm: number, beta: number, nBase: number): number {
  const cauchyOffset = nBase > 1.08 ? 2900 / (lambdaNm * lambdaNm) - 2900 / (589 * 589) : 0;
  const nEff = Math.max(1.0001, nBase + cauchyOffset);
  const sin2Theta = 1 - 1 / (beta * beta * nEff * nEff);
  if (sin2Theta <= 0) return 0;
  const lambdaCm = lambdaNm * 1e-7;
  // Convert per-cm per-cm to per-cm per-nm (multiply by 1e-7 cm/nm)
  return ((2 * Math.PI * ALPHA_FINE) / (lambdaCm * lambdaCm)) * sin2Theta * 1e-7;
}

export const CherenkovConeSimulator: React.FC = () => {
  const [refractiveIndex, setRefractiveIndex] = useState<number>(1.333);
  const [beta, setBeta] = useState<number>(0.92); // v / c (< 1 always!)
  const [showDipoles, setShowDipoles] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);

  const coneCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const specCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const simTimeRef = useRef<number>(0);

  const physics = useMemo(() => {
    const betaThreshold = 1 / refractiveIndex;
    const isAboveThreshold = beta > betaThreshold;
    const cosTheta = isAboveThreshold ? 1 / (refractiveIndex * beta) : 1;
    const thetaRad = isAboveThreshold ? Math.acos(Math.min(1, cosTheta)) : 0;
    const thetaDeg = (thetaRad * 180) / Math.PI;
    const phaseSpeedRatio = 1 / refractiveIndex; // c_phase / c

    // Integrate visible photons per cm across 400..700 nm
    let visiblePhotonsPerCm = 0;
    const dLam = 5;
    for (let lam = 400; lam < 700; lam += dLam) {
      visiblePhotonsPerCm +=
        0.5 *
        (frankTammYieldPerCmNm(lam, beta, refractiveIndex) +
          frankTammYieldPerCmNm(lam + dLam, beta, refractiveIndex)) *
        dLam;
    }

    // Blue-to-Red photon density ratio (400 nm vs 680 nm)
    const blueVal = frankTammYieldPerCmNm(400, beta, refractiveIndex);
    const redVal = frankTammYieldPerCmNm(680, beta, refractiveIndex);
    const blueRedRatio = redVal > 0 ? blueVal / redVal : 0;

    return {
      betaThreshold,
      isAboveThreshold,
      thetaRad,
      thetaDeg,
      phaseSpeedRatio,
      visiblePhotonsPerCm,
      blueRedRatio,
    };
  }, [refractiveIndex, beta]);

  // Left Canvas: Huygens Wavelets, Mach Shock Cone, and Dipole Polarization
  useEffect(() => {
    let rafId = 0;
    let lastNow = performance.now();

    const renderCone = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      if (isPlaying) {
        simTimeRef.current = (simTimeRef.current + dt) % 3.6;
      }

      const canvas = coneCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          // Deep Cherenkov pool backdrop
          ctx.fillStyle = '#050a14';
          ctx.fillRect(0, 0, w, h);

          const trackY = h * 0.52;
          const startX = 48;
          const cPxPerSec = 145; // Visual scale for vacuum c
          const vParticle = beta * cPxPerSec;
          const vPhase = (1 / refractiveIndex) * cPxPerSec;

          // Loop particle across width cleanly
          const spanX = w - 110;
          const cycleTime = spanX / vParticle;
          const localT = simTimeRef.current % cycleTime;
          const particleX = startX + vParticle * localT;

          // Emit wavelets at fixed spatial intervals behind particle
          const numWavelets = 10;
          const emitSpacing = Math.max(24, spanX / numWavelets);

          // Optional transient dielectric dipole polarization arrows around track
          if (showDipoles) {
            for (let gx = startX; gx <= w - 40; gx += 26) {
              const distBehind = particleX - gx;
              const isPerturbed = distBehind > -18 && distBehind < 90;
              [-22, 22].forEach((dy) => {
                const py = trackY + dy;
                ctx.save();
                ctx.translate(gx, py);
                // Dipoles tilt toward particle when passing, symmetric if beta < 1/n, asymmetric trail if beta > 1/n
                const tilt = isPerturbed
                  ? Math.atan2(-dy, Math.max(-18, Math.min(35, distBehind)))
                  : 0;
                ctx.rotate(tilt);
                ctx.strokeStyle = isPerturbed
                  ? 'rgba(56, 189, 248, 0.72)'
                  : 'rgba(71, 85, 105, 0.35)';
                ctx.lineWidth = isPerturbed ? 1.5 : 1;
                ctx.beginPath();
                ctx.moveTo(-5, 0);
                ctx.lineTo(5, 0);
                ctx.stroke();
                ctx.fillStyle = isPerturbed ? '#38bdf8' : '#475569';
                ctx.beginPath();
                ctx.arc(5, 0, 1.8, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
              });
            }
          }

          // Track center line
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(20, trackY);
          ctx.lineTo(w - 20, trackY);
          ctx.stroke();
          ctx.setLineDash([]);

          // Draw expanding Huygens spherical wavelets at phase velocity c/n
          for (let xEmit = startX; xEmit < particleX; xEmit += emitSpacing) {
            const age = (particleX - xEmit) / vParticle;
            const radius = vPhase * age;
            if (radius <= 2) continue;

            const alphaFade = Math.max(0.12, 0.65 - radius / 260);
            ctx.strokeStyle = physics.isAboveThreshold
              ? `rgba(56, 189, 248, ${alphaFade})`
              : `rgba(148, 163, 184, ${alphaFade * 0.7})`;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(xEmit, trackY, radius, 0, Math.PI * 2);
            ctx.stroke();
          }

          // If above threshold, draw constructive Cherenkov Mach cone wavefronts & normal photon rays
          if (physics.isAboveThreshold) {
            // Wavefront angle wrt track: sin(alpha) = (c/n) / v = 1 / (n*beta) = cos(theta_C)
            const sinAlpha = 1 / (refractiveIndex * beta);
            const alphaAngle = Math.asin(Math.min(1, sinAlpha));
            const coneLen = Math.min(260, (particleX - startX) / Math.cos(alphaAngle) + 30);

            const drawBranch = (sign: -1 | 1) => {
              const endX = particleX - coneLen * Math.cos(alphaAngle);
              const endY = trackY + sign * coneLen * Math.sin(alphaAngle);

              // Glowing blue Cherenkov shock cone envelope
              ctx.save();
              ctx.strokeStyle = '#38bdf8';
              ctx.shadowColor = '#0ea5e9';
              ctx.shadowBlur = 14;
              ctx.lineWidth = 3.0;
              ctx.beginPath();
              ctx.moveTo(particleX, trackY);
              ctx.lineTo(endX, endY);
              ctx.stroke();
              ctx.restore();

              // Draw photon propagation wavevector k perpendicular to wavefront (angle theta_C from track!)
              const midX = particleX - coneLen * 0.45 * Math.cos(alphaAngle);
              const midY = trackY + sign * coneLen * 0.45 * Math.sin(alphaAngle);
              const rayLen = 46;
              const kEndX = midX + rayLen * Math.cos(physics.thetaRad);
              const kEndY = midY + sign * rayLen * Math.sin(physics.thetaRad);

              ctx.strokeStyle = '#fde047';
              ctx.lineWidth = 1.8;
              ctx.beginPath();
              ctx.moveTo(midX, midY);
              ctx.lineTo(kEndX, kEndY);
              ctx.stroke();

              // Arrowhead on k vector
              const ang = Math.atan2(kEndY - midY, kEndX - midX);
              ctx.fillStyle = '#fde047';
              ctx.beginPath();
              ctx.moveTo(kEndX, kEndY);
              ctx.lineTo(kEndX - 7 * Math.cos(ang - 0.4), kEndY - 7 * Math.sin(ang - 0.4));
              ctx.lineTo(kEndX - 7 * Math.cos(ang + 0.4), kEndY - 7 * Math.sin(ang + 0.4));
              ctx.closePath();
              ctx.fill();
            };

            drawBranch(-1);
            drawBranch(1);

            ctx.fillStyle = '#fde047';
            ctx.font = 'bold 10px monospace';
            ctx.fillText(
              `光子出射角 θ_C = ${physics.thetaDeg.toFixed(1)}° (cos θ_C = 1/nβ)`,
              14,
              h - 14
            );
          } else {
            ctx.fillStyle = '#f87171';
            ctx.font = 'bold 10px monospace';
            ctx.fillText(
              `粒子速度 v/c = ${beta.toFixed(3)} ≤ 1/n = ${physics.betaThreshold.toFixed(3)}：波前未交叉，無相干輻射`,
              14,
              h - 14
            );
          }

          // Charged particle marker
          ctx.save();
          ctx.fillStyle = '#fbbf24';
          ctx.shadowColor = '#fbbf24';
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(particleX, trackY, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          ctx.fillStyle = '#f8fafc';
          ctx.font = 'bold 11px monospace';
          ctx.fillText(
            `惠更斯球面波包絡 · v = ${beta.toFixed(3)}c (波速 c/n = ${physics.phaseSpeedRatio.toFixed(3)}c)`,
            14,
            20
          );
        }
      }

      rafId = requestAnimationFrame(renderCone);
    };

    rafId = requestAnimationFrame(renderCone);
    return () => cancelAnimationFrame(rafId);
  }, [beta, refractiveIndex, showDipoles, isPlaying, physics]);

  // Right Canvas: Frank-Tamm Spectrum d^2N / (dx dlambda) vs Wavelength
  useEffect(() => {
    const canvas = specCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, w, h);

    const padL = 50;
    const padR = 18;
    const padT = 36;
    const padB = 42;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const lamMin = 280;
    const lamMax = 720;
    const xForLam = (lam: number) => padL + ((lam - lamMin) / (lamMax - lamMin)) * plotW;

    // Max possible scale for nice normalized axis
    const maxYield = Math.max(
      2.5,
      frankTammYieldPerCmNm(280, Math.max(beta, 0.95), Math.max(refractiveIndex, 1.33)) * 1.1
    );
    const yForYield = (y: number) =>
      padT + plotH - (Math.min(maxYield, y) / maxYield) * plotH;

    // Highlight visible range 400..700 nm
    const visL = xForLam(400);
    const visR = xForLam(700);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
    ctx.fillRect(visL, padT, visR - visL, plotH);

    // Grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    [0.25, 0.5, 0.75, 1.0].forEach((frac) => {
      const val = frac * maxYield;
      const py = yForYield(val);
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(w - padR, py);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(val.toFixed(1), padL - 6, py + 3);
    });

    [300, 400, 500, 600, 700].forEach((lam) => {
      const px = xForLam(lam);
      ctx.beginPath();
      ctx.moveTo(px, padT);
      ctx.lineTo(px, h - padB);
      ctx.stroke();

      ctx.fillStyle = lam === 400 ? '#a78bfa' : '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${lam}`, px, h - padB + 15);
    });
    ctx.textAlign = 'left';

    // Colored vertical spectrum bars under Frank-Tamm curve
    const steps = 88;
    const dLam = (lamMax - lamMin) / steps;
    const barW = plotW / steps + 0.8;
    for (let i = 0; i < steps; i++) {
      const lam = lamMin + (i + 0.5) * dLam;
      const yieldVal = frankTammYieldPerCmNm(lam, beta, refractiveIndex);
      if (yieldVal <= 0) continue;
      const px = xForLam(lamMin + i * dLam);
      const py = yForYield(yieldVal);
      const barH = padT + plotH - py;
      ctx.fillStyle = wavelengthToCssRgb(lam);
      ctx.globalAlpha = lam < 400 ? 0.35 : 0.72;
      ctx.fillRect(px, py, barW, barH);
    }
    ctx.globalAlpha = 1;

    // Curve outline
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    for (let i = 0; i <= 110; i++) {
      const lam = lamMin + (i / 110) * (lamMax - lamMin);
      const val = frankTammYieldPerCmNm(lam, beta, refractiveIndex);
      const px = xForLam(lam);
      const py = yForYield(val);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Axes
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, h - padB);
    ctx.lineTo(w - padR, h - padB);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('Frank–Tamm 光子產額頻譜 d²N/(dx dλ) ∝ λ⁻²', 14, 20);

    ctx.fillStyle = '#c4b5fd';
    ctx.font = '10px monospace';
    ctx.fillText('紫藍波段 (400nm) 產額遠高於紅光', visL + 8, padT + 15);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('光子波長 λ (nm · 400–700 nm 為可見光)', padL + plotW / 2, h - 8);
    ctx.textAlign = 'left';
  }, [beta, refractiveIndex]);

  return (
    <div className="my-8 w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3 sm:p-5 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-sky-400 animate-pulse" />
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-sky-300">
              電動力學光學衝擊波 · 契倫科夫輻射與 Frank–Tamm 頻譜
            </span>
          </div>
          <h3 className="mt-1 font-serif text-base sm:text-lg font-bold text-slate-100">
            介質相速度超越條件 (1/n &lt; β &lt; 1) 與藍光錐形波前模擬器
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            粒子速度始終低於真空光速 c，一旦超越介質相速度 c/n，偶極極化波列便相干疊加為錐形藍光
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsPlaying((p) => !p)}
          className="shrink-0 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer"
        >
          {isPlaying ? '暫停波前動畫' : '繼續波前動畫'}
        </button>
      </div>

      {/* Medium Presets */}
      <div className="mt-3 flex flex-wrap gap-2">
        {MEDIUM_PRESETS.map((preset) => {
          const isActive = Math.abs(refractiveIndex - preset.n) < 0.005;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setRefractiveIndex(preset.n)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                isActive
                  ? 'bg-sky-500 text-slate-950 shadow'
                  : 'border border-slate-700 bg-slate-950/70 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {preset.name}
            </button>
          );
        })}
      </div>

      {/* Dual Canvas */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={coneCanvasRef} width={540} height={300} className="w-full h-auto block rounded-lg" />
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={specCanvasRef} width={540} height={300} className="w-full h-auto block rounded-lg" />
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">粒子速度比 β = v/c</span>
            <span className="font-mono font-bold text-amber-400 shrink-0">
              {beta.toFixed(3)} c
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={0.995}
            step={0.005}
            value={beta}
            onChange={(e) => setBeta(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>門檻 β_th = {physics.betaThreshold.toFixed(3)}</span>
            <span className="text-emerald-400">永遠 v &lt; c</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">介質折射率 n</span>
            <span className="font-mono font-bold text-sky-400 shrink-0">
              n = {refractiveIndex.toFixed(3)}
            </span>
          </div>
          <input
            type="range"
            min={1.03}
            max={1.85}
            step={0.005}
            value={refractiveIndex}
            onChange={(e) => setRefractiveIndex(parseFloat(e.target.value))}
            className="mt-2 w-full accent-sky-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>介質相速度 c/n = {physics.phaseSpeedRatio.toFixed(3)}c</span>
            <span>高 n 降門檻</span>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">顯示介質電偶極極化箭頭</span>
            <span className="font-mono text-sky-300">{showDipoles ? '顯示' : '隱藏'}</span>
          </div>
          <button
            type="button"
            onClick={() => setShowDipoles((v) => !v)}
            className={`mt-2 w-full rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
              showDipoles
                ? 'bg-sky-600/80 text-white hover:bg-sky-500'
                : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {showDipoles ? '隱藏分子偶極極化場' : '顯示分子偶極極化場'}
          </button>
          <div className="mt-1 text-[10px] text-slate-500">
            粒子通過時擾動分子電子雲產生偶極輻射
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">契倫科夫輻射角 θ_C</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-sky-400">
            {physics.isAboveThreshold ? `${physics.thetaDeg.toFixed(1)}°` : '未觸發'}
          </div>
          <div className="text-[10px] text-slate-500">
            cos θ_C = 1/(nβ)
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">介質相速度 c/n</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-emerald-400">
            {physics.phaseSpeedRatio.toFixed(3)} c
          </div>
          <div className="text-[10px] text-slate-500">
            {physics.isAboveThreshold ? '粒子已超越介質相速度' : '粒子尚未超越相速度'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">可見光光子產額 (400–700nm)</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-amber-300">
            {physics.visiblePhotonsPerCm.toFixed(0)} /cm
          </div>
          <div className="text-[10px] text-slate-500">每公分徑跡輻射可見光子數</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">藍光 / 紅光產額比 (400/680nm)</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-purple-300">
            {physics.isAboveThreshold ? `${physics.blueRedRatio.toFixed(2)}×` : '0.00×'}
          </div>
          <div className="text-[10px] text-slate-500">λ⁻² 律解釋為何呈現電藍色輝光</div>
        </div>
      </div>

      {/* Scientific Caveat Box */}
      <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200/90 space-y-1">
        <div className="font-bold text-amber-300">
          相速度、色散截止與光學邊界說明
        </div>
        <p className="leading-relaxed">
          契倫科夫輻射觸發門檻 β &gt; 1/n(ω) 取決於電磁波在介質中的「相速度」c/n(ω)，粒子真實速度 v 永遠嚴格小於真空光速 c。Frank–Tamm 頻譜中的 λ⁻² 趨勢不會在極短波長發散至無窮大：當頻率進入遠紫外與 X 光波段時，真實介質折射率 n(ω) → 1 且滿足 n(ω)β &lt; 1，輻射便會自然截止。
        </p>
      </div>
    </div>
  );
};
