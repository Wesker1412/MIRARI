import React, { useState, useEffect, useRef, useMemo } from 'react';

type SleepStatePreset = 'awake' | 'nrem_sleep' | 'silenced_sync';

interface PresetConfig {
  id: SleepStatePreset;
  label: string;
  shortLabel: string;
  synchrony: number; // 0.05 .. 1.00
  porosityPct: number; // 13 .. 24 (%)
  slowWaveHz: number; // 0.5 .. 4.0 Hz (or high-freq desync marker)
  badgeText: string;
  description: string;
}

const PRESETS: Record<SleepStatePreset, PresetConfig> = {
  awake: {
    id: 'awake',
    label: '清醒高頻非同步態 (Awake Desynchronized)',
    shortLabel: '清醒非同步態',
    synchrony: 0.15,
    porosityPct: 14,
    slowWaveHz: 1.0,
    badgeText: 'α ≈ 14% · 高阻擴散主導',
    description:
      '正腎上腺素維持細胞體積飽滿，組織間隙縮窄（α ≈ 14%），且神經元呈高頻卻互不協調的雜亂發火，局部離子梯度彼此抵銷，無法推動宏觀對流沖洗。',
  },
  nrem_sleep: {
    id: 'nrem_sleep',
    label: '深睡慢波同步態 (Deep NREM Sleep)',
    shortLabel: '深睡慢波同步',
    synchrony: 0.92,
    porosityPct: 23,
    slowWaveHz: 1.5,
    badgeText: 'α ≈ 23% (+60%) · 離子波對流幫浦',
    description:
      '組織間隙擴張約 60%（α ≈ 23%），Kozeny–Carman 水力滲透率大幅躍升；同時皮質神經元進入慢波同步放電，在組織間隙疊加出宏觀離子波，主動推運腦脊髓液與代謝廢物排出。',
  },
  silenced_sync: {
    id: 'silenced_sync',
    label: '同步抑制對照組 (Chemogenetic Silenced)',
    shortLabel: '抑制同步對照',
    synchrony: 0.08,
    porosityPct: 22,
    slowWaveHz: 1.5,
    badgeText: '高孔隙但無離子波驅動',
    description:
      '對應 Jiang-Xie 等人（2024）以化學遺傳學抑制皮質神經同步之對照情境：即便組織間隙維持寬敞，一旦失去同步慢波產生的宏觀離子波，對流清除速率仍大幅下降。',
  },
};

const PRESET_ORDER: SleepStatePreset[] = ['awake', 'nrem_sleep', 'silenced_sync'];

interface SoluteParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  cleared: boolean;
}

interface NeuronNode {
  x: number;
  y: number;
  phaseOffset: number;
}

const NEURON_NODES: NeuronNode[] = [
  { x: 96, y: 84, phaseOffset: 0.0 },
  { x: 162, y: 74, phaseOffset: 0.35 },
  { x: 234, y: 86, phaseOffset: 0.7 },
  { x: 306, y: 78, phaseOffset: 1.05 },
  { x: 374, y: 88, phaseOffset: 1.4 },
  { x: 112, y: 214, phaseOffset: 0.18 },
  { x: 186, y: 224, phaseOffset: 0.52 },
  { x: 258, y: 212, phaseOffset: 0.88 },
  { x: 332, y: 222, phaseOffset: 1.22 },
  { x: 392, y: 210, phaseOffset: 1.55 },
];

function createInitialSolutes(): SoluteParticle[] {
  const list: SoluteParticle[] = [];
  for (let i = 0; i < 42; i++) {
    // Deterministic seeded-like spread across parenchymal channel
    const fx = ((i * 37) % 100) / 100;
    const fy = ((i * 61 + 17) % 100) / 100;
    list.push({
      x: 78 + fx * 305,
      y: 116 + fy * 68,
      vx: 0,
      vy: 0,
      radius: 2.6 + (i % 3) * 0.65,
      cleared: false,
    });
  }
  return list;
}

/**
 * 計算 Kozeny-Carman 等效水力滲透率相對倍數（以 α = 14% 清醒態為基準 1.0）
 */
function computePermeabilityRatio(porosityPct: number): number {
  const alpha = porosityPct / 100;
  const alphaRef = 0.14;
  const kc = Math.pow(alpha, 3) / Math.pow(1 - alpha, 2);
  const kcRef = Math.pow(alphaRef, 3) / Math.pow(1 - alphaRef, 2);
  return kc / kcRef;
}

export const GlymphaticWaveSimulator: React.FC = () => {
  const [preset, setPreset] = useState<SleepStatePreset>('nrem_sleep');
  const [synchrony, setSynchrony] = useState<number>(PRESETS.nrem_sleep.synchrony);
  const [porosityPct, setPorosityPct] = useState<number>(PRESETS.nrem_sleep.porosityPct);
  const [slowWaveHz, setSlowWaveHz] = useState<number>(PRESETS.nrem_sleep.slowWaveHz);
  const [isRunning, setIsRunning] = useState<boolean>(true);
  const [resetCounter, setResetCounter] = useState<number>(0);

  // Live telemetry displayed in readout cards
  const [residualPct, setResidualPct] = useState<number>(100);
  const [elapsedMin, setElapsedMin] = useState<number>(0);

  const tissueCanvasRef = useRef<HTMLCanvasElement>(null);
  const chartCanvasRef = useRef<HTMLCanvasElement>(null);

  const simStateRef = useRef<{
    timeSec: number;
    simMinutes: number;
    concentration: number;
    solutes: SoluteParticle[];
    waveHistory: number[];
    concHistory: { t: number; c: number }[];
  }>({
    timeSec: 0,
    simMinutes: 0,
    concentration: 100,
    solutes: createInitialSolutes(),
    waveHistory: new Array(110).fill(0),
    concHistory: [{ t: 0, c: 100 }],
  });

  // Physical derived metrics
  const permeabilityRatio = useMemo(
    () => computePermeabilityRatio(porosityPct),
    [porosityPct]
  );

  // Effective clearance rate constant k_clear (min^-1) in normalized teaching model
  // Combines baseline slow diffusion + convective ionic-wave pumping modulated by hydraulic permeability
  const clearanceRatePerMin = useMemo(() => {
    const diffusionTerm = 0.008 * (porosityPct / 14);
    const freqEfficiency = Math.exp(-Math.pow((slowWaveHz - 1.6) / 2.2, 2));
    const convectiveTerm =
      0.036 * Math.pow(synchrony, 1.6) * Math.min(6.0, permeabilityRatio) * 0.35 * freqEfficiency;
    return diffusionTerm + convectiveTerm;
  }, [porosityPct, synchrony, slowWaveHz, permeabilityRatio]);

  const convectiveVelocityUmS = useMemo(() => {
    const freqEfficiency = Math.exp(-Math.pow((slowWaveHz - 1.6) / 2.2, 2));
    return (
      0.35 * (porosityPct / 14) +
      4.8 * Math.pow(synchrony, 1.5) * (permeabilityRatio / 5.5) * freqEfficiency
    );
  }, [porosityPct, synchrony, slowWaveHz, permeabilityRatio]);

  const applyPreset = (id: SleepStatePreset) => {
    const cfg = PRESETS[id];
    setPreset(id);
    setSynchrony(cfg.synchrony);
    setPorosityPct(cfg.porosityPct);
    setSlowWaveHz(cfg.slowWaveHz);
  };

  const resetTracer = () => {
    simStateRef.current = {
      timeSec: 0,
      simMinutes: 0,
      concentration: 100,
      solutes: createInitialSolutes(),
      waveHistory: new Array(110).fill(0),
      concHistory: [{ t: 0, c: 100 }],
    };
    setResidualPct(100);
    setElapsedMin(0);
    setResetCounter((c) => c + 1);
  };

  // Main animation and physics loop
  useEffect(() => {
    let rafId = 0;
    let lastTimestamp = performance.now();
    let uiSyncAccum = 0;

    const stepAndDraw = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTimestamp) / 1000));
      lastTimestamp = now;

      const state = simStateRef.current;
      const dt = isRunning ? rawDt : 0;

      if (dt > 0) {
        state.timeSec += dt;
        // 1 real second corresponds to ~2.5 simulated physiological minutes
        const dMin = dt * 2.5;
        state.simMinutes = Math.min(60, state.simMinutes + dMin);
        if (state.simMinutes < 60) {
          state.concentration = Math.max(
            2,
            state.concentration * Math.exp(-clearanceRatePerMin * dMin)
          );
        }

        // Macroscopic ionic wave signal (coherent slow wave vs desynchronized jitter)
        const coherentWave =
          synchrony * Math.sin(2 * Math.PI * slowWaveHz * state.timeSec);
        const incoherentNoise =
          (1 - synchrony) *
          0.32 *
          (Math.sin(state.timeSec * 31.7) +
            0.7 * Math.cos(state.timeSec * 47.3) +
            0.5 * Math.sin(state.timeSec * 61.1));
        const lfpSignal = coherentWave + incoherentNoise;

        state.waveHistory.push(lfpSignal);
        if (state.waveHistory.length > 110) state.waveHistory.shift();

        const lastRecord = state.concHistory[state.concHistory.length - 1];
        if (!lastRecord || state.simMinutes - lastRecord.t >= 0.6) {
          state.concHistory.push({ t: state.simMinutes, c: state.concentration });
          if (state.concHistory.length > 120) state.concHistory.shift();
        }

        // Update solute particles inside interstitial corridor
        const halfGap = 24 + ((porosityPct - 13) / 11) * 24; // 24 px (narrow) .. 48 px (expanded)
        const midY = 150;
        const advectiveBase = (convectiveVelocityUmS / 5.0) * 34; // px/s rightward

        for (let i = 0; i < state.solutes.length; i++) {
          const p = state.solutes[i];
          if (p.cleared) {
            // Respawn near arteriole side proportional to remaining concentration fraction
            if (Math.random() < (state.concentration / 100) * 0.04) {
              p.x = 68 + Math.random() * 45;
              p.y = midY + (Math.random() * 2 - 1) * (halfGap - 5);
              p.cleared = false;
            }
            continue;
          }

          // Traveling ionic wave crest boosts local forward push
          const wavePhase =
            2 * Math.PI * slowWaveHz * state.timeSec - (p.x - 60) * 0.022;
          const wavePush = Math.max(0, Math.cos(wavePhase)) * synchrony * 28;
          const thermalJitterX = ((Math.sin(state.timeSec * 19 + i * 2.3) + Math.cos(i * 5.1)) * 7);
          const thermalJitterY = ((Math.cos(state.timeSec * 23 + i * 3.7)) * 11);

          p.x += (advectiveBase + wavePush + thermalJitterX) * dt;
          p.y += thermalJitterY * dt;

          // Keep particles confined within current interstitial space width
          const yMin = midY - halfGap + 4;
          const yMax = midY + halfGap - 4;
          if (p.y < yMin) p.y = yMin + 1;
          if (p.y > yMax) p.y = yMax - 1;

          if (p.x > 418) {
            p.cleared = true;
          }
        }

        uiSyncAccum += dt;
        if (uiSyncAccum >= 0.12) {
          uiSyncAccum = 0;
          setResidualPct(Math.round(state.concentration * 10) / 10);
          setElapsedMin(Math.round(state.simMinutes * 10) / 10);
        }
      }

      // ─── 1. Draw Parenchymal Interstitial Space Canvas ─────────────────────
      const tissueCanvas = tissueCanvasRef.current;
      if (tissueCanvas) {
        const ctx = tissueCanvas.getContext('2d');
        if (ctx) {
          const W = 480;
          const H = 300;
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = '#070b14';
          ctx.fillRect(0, 0, W, H);

          const midY = 150;
          const halfGap = 24 + ((porosityPct - 13) / 11) * 24;

          // Upper & Lower cortical cellular blocks (astrocyte / soma boundaries)
          ctx.fillStyle = '#111827';
          ctx.fillRect(54, 42, 372, midY - halfGap - 42);
          ctx.fillRect(54, midY + halfGap, 372, 258 - (midY + halfGap));

          // Cell boundary lines (AQP4 astrocyte endfeet border)
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(54, midY - halfGap);
          ctx.lineTo(426, midY - halfGap);
          ctx.moveTo(54, midY + halfGap);
          ctx.lineTo(426, midY + halfGap);
          ctx.stroke();

          // Interstitial channel background
          const channelGrad = ctx.createLinearGradient(54, 0, 426, 0);
          channelGrad.addColorStop(0, 'rgba(14, 116, 144, 0.22)');
          channelGrad.addColorStop(0.5, 'rgba(15, 23, 42, 0.45)');
          channelGrad.addColorStop(1, 'rgba(16, 185, 129, 0.18)');
          ctx.fillStyle = channelGrad;
          ctx.fillRect(54, midY - halfGap, 372, halfGap * 2);

          // Traveling macroscopic ionic wave bands inside ISF
          if (synchrony > 0.08) {
            for (let gx = 60; gx < 420; gx += 6) {
              const phase =
                2 * Math.PI * slowWaveHz * state.timeSec - (gx - 60) * 0.022;
              const amp = Math.max(0, Math.cos(phase)) * synchrony;
              if (amp > 0.04) {
                ctx.fillStyle = `rgba(56, 189, 248, ${(amp * 0.34).toFixed(3)})`;
                ctx.fillRect(gx, midY - halfGap + 1, 6, halfGap * 2 - 2);
              }
            }
          }

          // Perivascular Arteriole (Influx, Left) & Venule (Efflux, Right)
          ctx.fillStyle = 'rgba(225, 29, 72, 0.25)';
          ctx.fillRect(10, 42, 44, 216);
          ctx.strokeStyle = '#fb7185';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(10, 42, 44, 216);

          ctx.fillStyle = 'rgba(14, 165, 233, 0.22)';
          ctx.fillRect(426, 42, 44, 216);
          ctx.strokeStyle = '#38bdf8';
          ctx.strokeRect(426, 42, 44, 216);

          // Vessel labels
          ctx.save();
          ctx.fillStyle = '#fda4af';
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('小動脈', 32, 136);
          ctx.fillText('CSF流入', 32, 152);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillText('小靜脈', 448, 136);
          ctx.fillText('溶質匯出', 448, 152);
          ctx.restore();

          // Draw cortical neurons & synchronous vs desynchronous firing glow
          for (let i = 0; i < NEURON_NODES.length; i++) {
            const n = NEURON_NODES[i];
            const syncPulse =
              0.5 +
              0.5 *
                Math.sin(
                  2 * Math.PI * slowWaveHz * state.timeSec - n.x * 0.012
                );
            const desyncPulse =
              0.5 +
              0.5 *
                Math.sin(
                  state.timeSec * (16 + i * 3.1) + n.phaseOffset * 9.0
                );
            const firing = synchrony * syncPulse + (1 - synchrony) * desyncPulse;

            // Soma halo
            const radius = 8 + firing * 5;
            ctx.beginPath();
            ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
            ctx.fillStyle =
              synchrony > 0.55
                ? `rgba(56, 189, 248, ${(0.12 + firing * 0.35).toFixed(2)})`
                : `rgba(251, 191, 36, ${(0.1 + firing * 0.3).toFixed(2)})`;
            ctx.fill();

            // Soma core
            ctx.beginPath();
            ctx.arc(n.x, n.y, 4.5, 0, Math.PI * 2);
            ctx.fillStyle =
              synchrony > 0.55
                ? firing > 0.65
                  ? '#38bdf8'
                  : '#0284c7'
                : firing > 0.65
                ? '#fbbf24'
                : '#b45309';
            ctx.fill();
          }

          // Draw flow velocity vector chevrons in channel
          const arrowAlpha = Math.min(0.9, 0.15 + (convectiveVelocityUmS / 5.5) * 0.75);
          ctx.strokeStyle = `rgba(125, 211, 252, ${arrowAlpha.toFixed(2)})`;
          ctx.lineWidth = 1.6;
          const shift = (state.timeSec * (12 + convectiveVelocityUmS * 14)) % 68;
          for (let ax = 82 + shift; ax < 404; ax += 68) {
            ctx.beginPath();
            ctx.moveTo(ax - 7, midY - 6);
            ctx.lineTo(ax, midY);
            ctx.lineTo(ax - 7, midY + 6);
            ctx.stroke();
          }

          // Draw solute / metabolic waste particles (e.g. Aβ tracers)
          for (let i = 0; i < state.solutes.length; i++) {
            const p = state.solutes[i];
            if (p.cleared) continue;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.fillStyle = '#fbbf24';
            ctx.fill();
            ctx.strokeStyle = 'rgba(254, 243, 199, 0.7)';
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }

          // Top HUD bar inside canvas
          ctx.fillStyle = '#e2e8f0';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText('腦實質細胞間隙與離子波推進示意 (ISF)', 12, 22);

          ctx.fillStyle = '#94a3b8';
          ctx.font = '10px monospace';
          ctx.textAlign = 'right';
          ctx.fillText(
            `α = ${porosityPct}% | 滲透率 ×${permeabilityRatio.toFixed(1)}`,
            W - 12,
            22
          );

          // Bottom interstitial gap indicator
          ctx.textAlign = 'center';
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '10px sans-serif';
          ctx.fillText(
            synchrony >= 0.6
              ? '神經元慢波同步放電 → 組織間隙產生同向推進之宏觀離子波'
              : '神經元非同步發火 → 局部離子脈衝相消，僅剩緩慢擴散',
            W / 2,
            284
          );
        }
      }

      // ─── 2. Draw Dual Live Chart Canvas (Ionic Wave + Solute Decay) ─────────
      const chartCanvas = chartCanvasRef.current;
      if (chartCanvas) {
        const ctx = chartCanvas.getContext('2d');
        if (ctx) {
          const W = 480;
          const H = 300;
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = '#070b14';
          ctx.fillRect(0, 0, W, H);

          const padL = 48;
          const padR = 16;
          const plotW = W - padL - padR;

          // Top panel: Macroscopic Ionic Wave / LFP (y: 26 .. 122)
          const topY0 = 28;
          const topH = 92;
          const topMid = topY0 + topH / 2;

          ctx.fillStyle = '#e2e8f0';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText('組織間隙宏觀離子波 / 場電位振盪', padL, 18);

          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1;
          ctx.strokeRect(padL, topY0, plotW, topH);
          ctx.beginPath();
          ctx.moveTo(padL, topMid);
          ctx.lineTo(padL + plotW, topMid);
          ctx.stroke();

          ctx.beginPath();
          const hist = state.waveHistory;
          for (let i = 0; i < hist.length; i++) {
            const px = padL + (i / (hist.length - 1)) * plotW;
            const py = topMid - Math.max(-1.15, Math.min(1.15, hist[i])) * (topH * 0.4);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = synchrony >= 0.5 ? '#38bdf8' : '#fbbf24';
          ctx.lineWidth = 2;
          ctx.stroke();

          // Bottom panel: Solute Concentration Decay C(t)/C0 (y: 158 .. 268)
          const botY0 = 158;
          const botH = 112;
          ctx.fillStyle = '#e2e8f0';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText('殘留代謝物濃度衰減曲線 C(t) / C₀', padL, 148);

          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1;
          ctx.strokeRect(padL, botY0, plotW, botH);

          // Reference baseline curves: Awake (k=0.009) & Deep Sleep (k=0.056)
          const drawRefCurve = (kRef: number, color: string) => {
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            for (let m = 0; m <= 60; m += 2) {
              const px = padL + (m / 60) * plotW;
              const cVal = 100 * Math.exp(-kRef * m);
              const py = botY0 + botH - (cVal / 100) * botH;
              if (m === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
            ctx.restore();
          };

          drawRefCurve(0.009, 'rgba(251, 191, 36, 0.55)'); // Awake reference
          drawRefCurve(0.056, 'rgba(52, 211, 153, 0.55)'); // Deep sleep reference

          // Live trajectory
          ctx.beginPath();
          for (let i = 0; i < state.concHistory.length; i++) {
            const pt = state.concHistory[i];
            const px = padL + (pt.t / 60) * plotW;
            const py = botY0 + botH - (pt.c / 100) * botH;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.6;
          ctx.stroke();

          // Current dot
          const lastPt = state.concHistory[state.concHistory.length - 1];
          if (lastPt) {
            const dotX = padL + (lastPt.t / 60) * plotW;
            const dotY = botY0 + botH - (lastPt.c / 100) * botH;
            ctx.beginPath();
            ctx.arc(dotX, dotY, 4, 0, Math.PI * 2);
            ctx.fillStyle = '#38bdf8';
            ctx.fill();
          }

          // Axis labels
          ctx.fillStyle = '#94a3b8';
          ctx.font = '10px monospace';
          ctx.textAlign = 'right';
          ctx.fillText('100%', padL - 5, botY0 + 8);
          ctx.fillText('50%', padL - 5, botY0 + botH / 2 + 3);
          ctx.fillText('0%', padL - 5, botY0 + botH + 2);

          ctx.textAlign = 'center';
          ctx.fillText('0 min', padL, 286);
          ctx.fillText('30 min', padL + plotW / 2, 286);
          ctx.fillText('60 min', padL + plotW, 286);

          // Legend on bottom panel
          ctx.textAlign = 'right';
          ctx.font = '10px sans-serif';
          ctx.fillStyle = '#34d399';
          ctx.fillText('--- 深睡基準', W - padR - 6, botY0 + 16);
          ctx.fillStyle = '#fbbf24';
          ctx.fillText('--- 清醒基準', W - padR - 6, botY0 + 30);
        }
      }

      if (isRunning) {
        rafId = requestAnimationFrame(stepAndDraw);
      }
    };

    rafId = requestAnimationFrame(stepAndDraw);
    return () => cancelAnimationFrame(rafId);
  }, [isRunning, synchrony, porosityPct, slowWaveHz, clearanceRatePerMin, convectiveVelocityUmS, permeabilityRatio, resetCounter]);

  const activeMeta = PRESETS[preset];

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              睡眠膠淋巴系統：神經離子波幫浦與組織間隙清除模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              比較清醒高頻非同步放電與深睡慢波同步下，腦組織間隙孔隙度擴張與離子波對溶質清除速率的影響
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center self-start rounded-full border border-cyan-500/30 bg-cyan-950/60 px-2.5 py-1 font-mono text-[11px] font-semibold text-cyan-300">
            {activeMeta.badgeText}
          </span>
        </div>

        {/* Preset buttons + playback */}
        <div className="flex flex-wrap items-center gap-2">
          {PRESET_ORDER.map((id) => {
            const cfg = PRESETS[id];
            const active = preset === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => applyPreset(id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-cyan-600 text-white shadow-sm ring-1 ring-cyan-400/50'
                    : 'border border-slate-700/80 bg-slate-950/70 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {cfg.shortLabel}
              </button>
            );
          })}
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsRunning((r) => !r)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              {isRunning ? '暫停' : '繼續'}
            </button>
            <button
              type="button"
              onClick={resetTracer}
              className="rounded-lg border border-amber-500/40 bg-amber-950/50 px-2.5 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-900/60"
            >
              重新注入示蹤劑
            </button>
          </div>
        </div>
      </div>

      {/* Dual Canvases */}
      <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas
            ref={tissueCanvasRef}
            width={480}
            height={300}
            className="block w-full h-auto rounded-lg"
            aria-label="腦組織間隙孔隙度與離子波對流流場動畫"
          />
        </div>
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas
            ref={chartCanvasRef}
            width={480}
            height={300}
            className="block w-full h-auto rounded-lg"
            aria-label="組織間隙離子波振盪與殘留代謝物濃度衰減曲線"
          />
        </div>
      </div>

      {/* Telemetry Readouts */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">殘留代謝物濃度 C(t)/C₀</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {residualPct.toFixed(1)}%{' '}
            <span className="text-[11px] font-normal text-slate-400">
              (@ {elapsedMin.toFixed(0)}m)
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">組織間隙體積分率 α</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-cyan-300">
            {porosityPct}%{' '}
            <span className="text-[11px] font-normal text-slate-400">
              (滲透率 ×{permeabilityRatio.toFixed(1)})
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">等效對流流速 v_ISF</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-400">
            {convectiveVelocityUmS.toFixed(2)} μm/s
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">有效清除常數 k_clear</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-slate-100">
            {clearanceRatePerMin.toFixed(3)} min⁻¹
          </div>
        </div>
      </div>

      {/* Interactive Sliders */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">神經放電同步度 S</span>
            <span className="font-mono font-bold text-cyan-300">
              {(synchrony * 100).toFixed(0)}%
            </span>
          </div>
          <input
            type="range"
            min={0.05}
            max={1.0}
            step={0.05}
            value={synchrony}
            onChange={(e) => setSynchrony(parseFloat(e.target.value))}
            className="mt-2 w-full accent-cyan-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>5% 雜亂相消</span>
            <span>100% 慢波同步</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">組織間隙孔隙度 α</span>
            <span className="font-mono font-bold text-emerald-300">{porosityPct}%</span>
          </div>
          <input
            type="range"
            min={13}
            max={24}
            step={1}
            value={porosityPct}
            onChange={(e) => setPorosityPct(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>14% 清醒緊縮</span>
            <span>23% 深睡擴張</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">慢波主導頻率 f</span>
            <span className="font-mono font-bold text-amber-300">
              {slowWaveHz.toFixed(1)} Hz
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={4.0}
            step={0.1}
            value={slowWaveHz}
            onChange={(e) => setSlowWaveHz(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.5 Hz δ 波</span>
            <span>4.0 Hz</span>
          </div>
        </div>
      </div>

      {/* Mechanism note & simplification boundary */}
      <div className="mt-4 space-y-2 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-300">
        <p>
          <strong className="text-cyan-300">{activeMeta.label}：</strong>
          {activeMeta.description}
        </p>
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] text-slate-400">
          模型簡化邊界：本模擬器為一維有效對流–擴散機制教學模型，結合 Kozeny–Carman 孔隙滲透率標度與同步神經慢波驅動之等效推進速率，用以重現 Xie (2013) 與 Jiang-Xie (2024) 小鼠模型中「孔隙擴張 × 離子波幫浦」之核心物理邏輯；真實腦組織包含三維血管周隙網路、動脈脈動與呼吸週期耦合，人類活體內的精確定量比例尚待進一步驗證。
        </p>
      </div>
    </div>
  );
};
