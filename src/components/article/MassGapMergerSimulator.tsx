import React, { useState, useEffect, useRef, useMemo } from 'react';

const CHIRP_MASS_SOLAR = 1.94; // GW230529 source-frame chirp mass (M_sun)
const G_M_SUN_OVER_C3 = 4.92549e-6; // seconds
const ISCO_FREQ_1_MSUN = 1 / (Math.pow(6, 1.5) * Math.PI * G_M_SUN_OVER_C3); // ~4397.1 Hz

// Illustrative binned population counts (Galactic NS + X-ray binary BH) across 1.0 - 9.0 M_sun (bin width 0.25 M_sun)
const MASS_BINS: { center: number; ns: number; bh: number }[] = [
  { center: 1.125, ns: 5, bh: 0 },
  { center: 1.375, ns: 26, bh: 0 },
  { center: 1.625, ns: 14, bh: 0 },
  { center: 1.875, ns: 7, bh: 0 },
  { center: 2.125, ns: 3, bh: 0 },
  { center: 2.375, ns: 0.4, bh: 0 },
  { center: 2.625, ns: 0, bh: 0 },
  { center: 2.875, ns: 0, bh: 0 },
  { center: 3.125, ns: 0, bh: 0 },
  { center: 3.375, ns: 0, bh: 0 },
  { center: 3.625, ns: 0, bh: 0 },
  { center: 3.875, ns: 0, bh: 0 },
  { center: 4.125, ns: 0, bh: 0 },
  { center: 4.375, ns: 0, bh: 0 },
  { center: 4.625, ns: 0, bh: 0.5 },
  { center: 4.875, ns: 0, bh: 1 },
  { center: 5.125, ns: 0, bh: 2 },
  { center: 5.375, ns: 0, bh: 3 },
  { center: 5.625, ns: 0, bh: 4 },
  { center: 5.875, ns: 0, bh: 5 },
  { center: 6.125, ns: 0, bh: 6.5 },
  { center: 6.375, ns: 0, bh: 8 },
  { center: 6.625, ns: 0, bh: 9.5 },
  { center: 6.875, ns: 0, bh: 10 },
  { center: 7.125, ns: 0, bh: 11 },
  { center: 7.375, ns: 0, bh: 10 },
  { center: 7.625, ns: 0, bh: 9 },
  { center: 7.875, ns: 0, bh: 7.5 },
  { center: 8.125, ns: 0, bh: 6 },
  { center: 8.375, ns: 0, bh: 4.5 },
  { center: 8.625, ns: 0, bh: 3.5 },
  { center: 8.875, ns: 0, bh: 2.5 },
];

interface WaveformSample {
  tau: number; // time relative to merger (seconds, negative before merger)
  h: number; // active waveform strain (normalized)
  hRef: number; // point-particle reference strain (Lambda = 0)
  freq: number; // instantaneous GW frequency (Hz)
}

function generateChirpWaveform(
  mTot: number,
  eta: number,
  lambdaTilde: number,
  zoomMerger: boolean
): {
  samples: WaveformSample[];
  fIsco: number;
  fCutoff: number;
  tidalPhaseRad: number;
} {
  const fIsco = ISCO_FREQ_1_MSUN / mTot;
  // Phenomenological tidal disruption cutoff frequency (higher Lambda -> earlier tapering)
  const disruptionScale = 1 + 0.00058 * lambdaTilde;
  const fCutoff = fIsco / disruptionScale;

  // Time window before/after coalescence (seconds)
  const tStart = zoomMerger ? -0.045 : -0.18;
  const tEnd = zoomMerger ? 0.008 : 0.015;
  const nPts = 520;
  const dt = (tEnd - tStart) / (nPts - 1);

  // Leading quadrupole time-to-coalescence coefficient:
  // f(tau) = (1/(8*pi)) * (5 / (256 * tau))^(3/8) * (G M_c / c^3)^(-5/8)
  const mcSec = CHIRP_MASS_SOLAR * G_M_SUN_OVER_C3;
  const kChirp = Math.pow(5 / 256, 3 / 8) / (8 * Math.PI * Math.pow(mcSec, 5 / 8));
  // Reference floor tau_c where f reaches fIsco
  const tauAtIsco = Math.pow(kChirp / fIsco, 8 / 3);

  const samples: WaveformSample[] = [];
  let phaseActive = 0;
  let phaseRef = 0;

  // Compute v at fCutoff for summary tidal phase shift
  const vCut = Math.pow(Math.PI * mTot * G_M_SUN_OVER_C3 * fCutoff, 1 / 3);
  const tidalPhaseRad = -(117 / (256 * eta)) * lambdaTilde * Math.pow(vCut, 5);

  for (let i = 0; i < nPts; i++) {
    const tau = tStart + i * dt;
    // Smooth effective time to coalescence so post-merger transitions cleanly
    const tauEff = Math.max(tauAtIsco * 0.65, -tau + tauAtIsco);
    const fRaw = kChirp * Math.pow(tauEff, -3 / 8);
    const freq = Math.min(fIsco * 1.35, fRaw);

    // Orbital velocity parameter v = (pi G M_tot f / c^3)^(1/3)
    const v = Math.pow(Math.PI * mTot * G_M_SUN_OVER_C3 * freq, 1 / 3);
    // 5PN tidal phase correction advances phase rate when Lambda > 0
    const tidalRateFactor = 1 + (117 / (512 * eta)) * lambdaTilde * Math.pow(v, 5) * 0.35;

    if (i > 0) {
      phaseRef += 2 * Math.PI * freq * dt;
      phaseActive += 2 * Math.PI * freq * tidalRateFactor * dt;
    }

    // Quadrupole amplitude scales as f^(2/3) before merger
    const baseAmp = Math.pow(freq / fIsco, 2 / 3);

    // Reference vacuum point-particle envelope (sharp BH plunge + quick ringdown after tau=0)
    let envRef = baseAmp;
    if (tau > 0) {
      envRef = baseAmp * Math.exp(-tau / 0.0022);
    }

    // Active tidal envelope: if Lambda is large, tidal disruption tapers amplitude earlier near fCutoff
    let envActive = baseAmp;
    if (lambdaTilde > 40) {
      const fRatio = freq / fCutoff;
      if (fRatio > 0.78) {
        const taper = Math.exp(-Math.pow((fRatio - 0.78) / 0.32, 2) * (0.4 + lambdaTilde / 900));
        envActive *= taper;
      }
    }
    if (tau > 0) {
      const decayTime = lambdaTilde > 400 ? 0.0012 : 0.0024;
      envActive *= Math.exp(-tau / decayTime);
    }

    // Normalize amplitude to fit nicely inside [-1, 1]
    const normFactor = 0.88;
    const hRef = Math.max(-1, Math.min(1, envRef * Math.cos(phaseRef) * normFactor));
    const h = Math.max(-1, Math.min(1, envActive * Math.cos(phaseActive) * normFactor));

    samples.push({ tau, h, hRef, freq });
  }

  return { samples, fIsco, fCutoff, tidalPhaseRad };
}

export const MassGapMergerSimulator: React.FC = () => {
  const [massRatioQ, setMassRatioQ] = useState<number>(0.39);
  const [lambdaTilde, setLambdaTilde] = useState<number>(250);
  const [zoomMerger, setZoomMerger] = useState<boolean>(false);

  const histCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const physics = useMemo(() => {
    const q = Math.max(0.22, Math.min(0.98, massRatioQ));
    const m1 = (CHIRP_MASS_SOLAR * Math.pow(1 + q, 0.2)) / Math.pow(q, 0.6);
    const m2 = q * m1;
    const mTot = m1 + m2;
    const eta = q / ((1 + q) * (1 + q));
    const wave = generateChirpWaveform(mTot, eta, lambdaTilde, zoomMerger);
    return { q, m1, m2, mTot, eta, ...wave };
  }, [massRatioQ, lambdaTilde, zoomMerger]);

  // Draw Mass Gap Population Histogram Canvas
  useEffect(() => {
    const canvas = histCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    const padL = 48;
    const padR = 24;
    const padT = 40;
    const padB = 42;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const minM = 1.0;
    const maxM = 9.0;
    const maxCount = 28;
    const mx = (m: number) => padL + ((m - minM) / (maxM - minM)) * plotW;
    const cy = (c: number) => padT + plotH - (c / maxCount) * plotH;

    // Header
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('致密星觀測質量分佈與下質量間隙 (1.0 – 9.0 M☉)', 16, 22);

    // TOV Limit uncertainty band (~2.1 - 2.3 M_sun)
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fillRect(mx(2.05), padT, mx(2.35) - mx(2.05), plotH);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(mx(2.2), padT);
    ctx.lineTo(mx(2.2), padT + plotH);
    ctx.stroke();
    ctx.setLineDash([]);

    // Lower Mass Gap shaded region (2.5 - 5.0 M_sun)
    ctx.fillStyle = 'rgba(245, 158, 11, 0.10)';
    ctx.fillRect(mx(2.5), padT, mx(5.0) - mx(2.5), plotH);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.strokeRect(mx(2.5), padT, mx(5.0) - mx(2.5), plotH);

    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('傳統下質量間隙 (2.5–5.0 M☉)', mx(3.75), padT + 16);

    // GW230529 90% credible region for primary m1 (2.5 - 4.5 M_sun)
    ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
    ctx.fillRect(mx(2.5), padT + 26, mx(4.5) - mx(2.5), plotH - 26);
    ctx.fillStyle = '#6ee7b7';
    ctx.font = '10px sans-serif';
    ctx.fillText('GW230529 主星 90% 信賴帶', mx(3.5), padT + 38);

    // Draw population histogram bars
    const barW = (0.25 / (maxM - minM)) * plotW - 2;
    MASS_BINS.forEach((bin) => {
      const x = mx(bin.center) - barW / 2;
      if (bin.ns > 0) {
        const y = cy(bin.ns);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.72)';
        ctx.fillRect(x, y, barW, padT + plotH - y);
      }
      if (bin.bh > 0) {
        const y = cy(bin.bh);
        ctx.fillStyle = 'rgba(168, 85, 247, 0.68)';
        ctx.fillRect(x, y, barW, padT + plotH - y);
      }
    });

    // Plot active m2 (companion) and m1 (primary) markers
    const drawMarker = (mass: number, label: string, color: string, labelOffsetY: number) => {
      const x = mx(Math.max(minM, Math.min(maxM, mass)));
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x, padT + 46);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, padT + 50 + labelOffsetY, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = 'bold 11px monospace';
      ctx.textAlign = mass > 7.4 ? 'right' : 'center';
      ctx.fillText(label, x, padT + 42 + labelOffsetY);
    };

    drawMarker(physics.m2, `伴星 m₂=${physics.m2.toFixed(2)} M☉`, '#38bdf8', 24);
    drawMarker(physics.m1, `主星 m₁=${physics.m1.toFixed(2)} M☉`, '#34d399', 6);

    // Axes & ticks
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, padT + plotH);
    ctx.lineTo(padL + plotW, padT + plotH);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    for (let m = 1; m <= 9; m++) {
      const x = mx(m);
      ctx.fillText(`${m}.0`, x, padT + plotH + 15);
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText('天體質量 (太陽質量 M☉)   |   藍柱：已知脈衝星／中子星   紫柱：已知 X 射線雙星黑洞', padL + plotW / 2, H - 10);

    // Y-axis label
    ctx.fillStyle = '#64748b';
    ctx.font = '10px monospace';
    ctx.textAlign = 'right';
    ctx.fillText('28', padL - 6, padT + 8);
    ctx.fillText('14', padL - 6, cy(14) + 3);
    ctx.fillText('0', padL - 6, padT + plotH);
  }, [physics.m1, physics.m2]);

  // Draw Chirp Gravitational Waveform Canvas
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    const padL = 48;
    const padR = 24;
    const padT = 40;
    const padB = 40;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const { samples, fIsco, fCutoff } = physics;
    const tauMin = samples[0].tau;
    const tauMax = samples[samples.length - 1].tau;
    const tx = (tau: number) => padL + ((tau - tauMin) / (tauMax - tauMin)) * plotW;
    const hy = (val: number) => padT + plotH * 0.5 - val * (plotH * 0.44);

    // Title
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      zoomMerger
        ? '併合末期高頻啁啾放大：潮汐撕裂截斷 vs. 點粒子黑洞鈴振'
        : '啁啾重力波時域應變 h(t)（鎖定啁啾質量 M_c = 1.94 M☉）',
      16,
      22
    );

    // Gridlines
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    [-0.5, 0, 0.5].forEach((v) => {
      const y = hy(v);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
    });

    // Coalescence line tau = 0
    const xMerger = tx(0);
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.5)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(xMerger, padT);
    ctx.lineTo(xMerger, padT + plotH);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#fda4af';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('併合點 t_c', xMerger - 5, padT + 12);

    // Reference vacuum point-particle chirp (Lambda = 0)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.48)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    samples.forEach((s, idx) => {
      const x = tx(s.tau);
      const y = hy(s.hRef);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // Active waveform with tidal deformability Lambda_tilde
    ctx.strokeStyle = lambdaTilde > 450 ? '#fbbf24' : '#22d3ee';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    samples.forEach((s, idx) => {
      const x = tx(s.tau);
      const y = hy(s.h);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Legend
    ctx.textAlign = 'left';
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('--- 點粒子黑洞極限參考 (Λ̃ = 0)', padL + 8, padT + 14);
    ctx.fillStyle = lambdaTilde > 450 ? '#fbbf24' : '#22d3ee';
    ctx.fillText(
      `━━ 當前潮汐參數波形 (Λ̃ = ${lambdaTilde}, f_ISCO ≈ ${fIsco.toFixed(0)} Hz, f_cut ≈ ${fCutoff.toFixed(0)} Hz)`,
      padL + 8,
      padT + 29
    );

    // X-axis labels
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    const tickCount = 5;
    for (let i = 0; i < tickCount; i++) {
      const tau = tauMin + (i / (tickCount - 1)) * (tauMax - tauMin);
      ctx.fillText(`${(tau * 1000).toFixed(0)} ms`, tx(tau), padT + plotH + 14);
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText('距離併合時刻的相對時間 t − t_c (毫秒)', padL + plotW / 2, H - 10);
  }, [physics, lambdaTilde, zoomMerger]);

  const regimeBadge =
    physics.m1 >= 2.5 && physics.m1 <= 4.5
      ? '主星位於 2.5–4.5 M☉ 傳統下質量間隙（GW230529 區間）'
      : physics.m1 < 2.5
        ? '低質量比接近對稱（雙中子星／邊界重中子星假設）'
        : '極端不對稱質量比（主星跨越至 X 射線黑洞下緣）';

  const mergerPhysicsText =
    lambdaTilde < 120
      ? '極低潮汐變形：軌道能量主要耗散於緊實雙體重力輻射，波形持續掃頻至 ISCO 並呈黑洞直接吞沒截斷。'
      : lambdaTilde < 450
        ? '中等潮汐效應：伴星產生輕微潮汐相移（領先點粒子參考波形），但低頻旋近波形與純黑洞極難區分。'
        : '強潮汐變形（大 Λ̃）：中子星在抵達 ISCO 前即遭潮汐拉扯變形，產生顯著相位超前與高頻振幅提前衰減。';

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              GW230529 質量間隙與啁啾重力波潮汐模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              鎖定觀測啁啾質量 M_c = 1.94 M☉，探索質量比 q 與潮汐極化度 Λ̃ 如何重塑成分質量與併合截斷波形
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center self-start rounded-full border border-emerald-500/45 bg-emerald-950/60 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-300">
            {regimeBadge}
          </span>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setMassRatioQ(0.39);
              setLambdaTilde(250);
            }}
            className="rounded-lg border border-emerald-600/45 bg-emerald-950/40 px-2.5 py-1.5 font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            GW230529 中位解 (q=0.39)
          </button>
          <button
            type="button"
            onClick={() => {
              setMassRatioQ(0.28);
              setLambdaTilde(60);
            }}
            className="rounded-lg border border-cyan-600/45 bg-cyan-950/40 px-2.5 py-1.5 font-medium text-cyan-300 hover:bg-cyan-900/50"
          >
            最輕黑洞模型 (Λ̃=60)
          </button>
          <button
            type="button"
            onClick={() => {
              setMassRatioQ(0.86);
              setLambdaTilde(820);
            }}
            className="rounded-lg border border-amber-600/45 bg-amber-950/40 px-2.5 py-1.5 font-medium text-amber-300 hover:bg-amber-900/50"
          >
            重雙中子星假設 (Λ̃=820)
          </button>
          <button
            type="button"
            onClick={() => setZoomMerger((prev) => !prev)}
            className="ml-auto rounded-lg border border-slate-600 bg-slate-800 px-2.5 py-1.5 font-medium text-slate-200 hover:bg-slate-700"
          >
            {zoomMerger ? '檢視完整旋近啁啾' : '放大高頻併合末期'}
          </button>
        </div>
      </div>

      {/* Canvases */}
      <div className="mt-4 grid grid-cols-1 gap-4">
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas ref={histCanvasRef} width={760} height={245} className="block h-auto w-full rounded-lg" />
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas ref={waveCanvasRef} width={760} height={235} className="block h-auto w-full rounded-lg" />
        </div>
      </div>

      {/* Controls */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">雙星質量比 q = m₂ / m₁</span>
            <span className="font-mono font-bold text-emerald-300">q = {physics.q.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.24}
            max={0.95}
            step={0.01}
            value={massRatioQ}
            onChange={(e) => setMassRatioQ(parseFloat(e.target.value))}
            className="mt-2 w-full accent-emerald-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>極端不對稱 0.24</span>
            <span>GW230529 中位 0.39</span>
            <span>近等質量 0.95</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">等效無因次潮汐極化度 Λ̃</span>
            <span className="font-mono font-bold text-amber-300">Λ̃ = {lambdaTilde}</span>
          </div>
          <input
            type="range"
            min={0}
            max={1200}
            step={20}
            value={lambdaTilde}
            onChange={(e) => setLambdaTilde(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-amber-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0 (純雙黑洞剛體)</span>
            <span>250 (混合雙星)</span>
            <span>1200 (鬆軟中子星)</span>
          </div>
        </div>
      </div>

      {/* Live Readouts */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">推算主星質量 m₁</div>
          <div className="mt-1 font-mono text-base font-bold text-emerald-300">
            {physics.m1.toFixed(2)} M☉
          </div>
          <div className="text-[10px] text-slate-500">m₂ = {physics.m2.toFixed(2)} M☉</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">總質量 M_tot / 啁啾質量</div>
          <div className="mt-1 font-mono text-base font-bold text-cyan-300">
            {physics.mTot.toFixed(2)} M☉
          </div>
          <div className="text-[10px] text-slate-500">固定 M_c = 1.94 M☉</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">ISCO / 潮汐截斷頻率</div>
          <div className="mt-1 font-mono text-base font-bold text-slate-200">
            {physics.fCutoff.toFixed(0)} Hz
          </div>
          <div className="text-[10px] text-slate-500">f_ISCO = {physics.fIsco.toFixed(0)} Hz</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">末期 5PN 潮汐相移 ΔΨ</div>
          <div className="mt-1 font-mono text-base font-bold text-amber-300">
            {physics.tidalPhaseRad.toFixed(2)} rad
          </div>
          <div className="text-[10px] text-slate-500">負號表示相位加速超前</div>
        </div>
      </div>

      {/* Physical interpretation & model boundaries */}
      <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-400">
        <div>
          <strong className="text-slate-200">物理判讀：</strong>
          {mergerPhysicsText}
        </div>
        <div>
          <strong className="text-slate-300">模型簡化邊界：</strong>
          本模擬器採用領先階四極啁啾頻率演化搭配唯象 5PN 潮汐相位與高頻振幅包絡截斷，且假設零自旋對齊；真實 LIGO/Virgo/KAGRA 參數估計尚須在貝氏馬可夫鏈中聯合邊緣化軌道自旋 χ_eff、傾角與單探測器雜訊功率譜。
        </div>
      </div>
    </div>
  );
};
