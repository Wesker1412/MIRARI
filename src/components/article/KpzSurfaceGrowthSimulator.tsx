import React, { useState, useEffect, useRef } from 'react';

type DisplayFocus = 'compare' | 'ew_only' | 'kpz_only';

interface EnsembleState {
  L: number;
  M: number;
  sweeps: number;
  ewHeights: Int32Array[];
  kpzHeights: Int32Array[];
  customHeights: Int32Array[];
  history: { t: number; wEw: number; wKpz: number; wCustom: number }[];
}

function stepEwSweep(h: Int32Array, L: number): void {
  for (let n = 0; n < L; n++) {
    const i = (Math.random() * L) | 0;
    const left = (i - 1 + L) % L;
    const right = (i + 1) % L;
    const hC = h[i];
    const hL = h[left];
    const hR = h[right];
    const minH = hC < hL ? (hC < hR ? hC : hR) : hL < hR ? hL : hR;

    // Collect tied minima for unbiased local surface relaxation (Family 1986)
    let target = i;
    if (hL === minH && hR === minH && hC === minH) {
      const r = Math.random();
      target = r < 0.3333 ? left : r < 0.6667 ? i : right;
    } else if (hL === minH && hR === minH) {
      target = Math.random() < 0.5 ? left : right;
    } else if (hL === minH && hC === minH) {
      target = Math.random() < 0.5 ? left : i;
    } else if (hR === minH && hC === minH) {
      target = Math.random() < 0.5 ? right : i;
    } else if (hL === minH) {
      target = left;
    } else if (hR === minH) {
      target = right;
    }
    h[target] += 1;
  }
}

function stepKpzSweep(h: Int32Array, L: number, pLateral: number): void {
  for (let n = 0; n < L; n++) {
    const i = (Math.random() * L) | 0;
    const left = (i - 1 + L) % L;
    const right = (i + 1) % L;
    if (Math.random() < pLateral) {
      // Ballistic deposition with lateral sticking: h[i] = max(h[i]+1, h[i-1], h[i+1])
      const nextH = Math.max(h[i] + 1, h[left], h[right]);
      h[i] = nextH;
    } else {
      // Edwards-Wilkinson relaxation step
      const hC = h[i];
      const hL = h[left];
      const hR = h[right];
      let target = i;
      if (hL < hC && hL <= hR) target = left;
      else if (hR < hC && hR < hL) target = right;
      h[target] += 1;
    }
  }
}

function computeRmsWidth(ensemble: Int32Array[], L: number): number {
  let sumVar = 0;
  for (let m = 0; m < ensemble.length; m++) {
    const h = ensemble[m];
    let sum = 0;
    for (let i = 0; i < L; i++) sum += h[i];
    const mean = sum / L;
    let sq = 0;
    for (let i = 0; i < L; i++) {
      const d = h[i] - mean;
      sq += d * d;
    }
    sumVar += Math.sqrt(sq / L);
  }
  return sumVar / ensemble.length;
}

function fitPowerLawSlope(
  history: { t: number; wEw: number; wKpz: number; wCustom: number }[],
  getter: (pt: { t: number; wEw: number; wKpz: number; wCustom: number }) => number
): number | null {
  const pts = history.filter((pt) => pt.t >= 6 && getter(pt) > 0);
  if (pts.length < 4) return null;
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumXY = 0;
  for (let i = 0; i < pts.length; i++) {
    const x = Math.log(pts[i].t);
    const y = Math.log(getter(pts[i]));
    sumX += x;
    sumY += y;
    sumXX += x * x;
    sumXY += x * y;
  }
  const n = pts.length;
  const denom = n * sumXX - sumX * sumX;
  if (Math.abs(denom) < 1e-9) return null;
  return (n * sumXY - sumX * sumY) / denom;
}

function createInitialEnsemble(L: number, lambdaMix: number): EnsembleState {
  const M = 10;
  const ewHeights: Int32Array[] = [];
  const kpzHeights: Int32Array[] = [];
  const customHeights: Int32Array[] = [];
  for (let m = 0; m < M; m++) {
    ewHeights.push(new Int32Array(L));
    kpzHeights.push(new Int32Array(L));
    customHeights.push(new Int32Array(L));
  }

  const state: EnsembleState = {
    L,
    M,
    sweeps: 0,
    ewHeights,
    kpzHeights,
    customHeights,
    history: [],
  };

  // Pre-run 48 sweeps so frame 1 already displays developed interfaces & log-log slope
  for (let s = 1; s <= 48; s++) {
    for (let m = 0; m < M; m++) {
      stepEwSweep(state.ewHeights[m], L);
      stepKpzSweep(state.kpzHeights[m], L, 1.0);
      stepKpzSweep(state.customHeights[m], L, lambdaMix);
    }
    state.sweeps = s;
    if (s === 1 || s === 2 || s % 3 === 0) {
      state.history.push({
        t: s,
        wEw: computeRmsWidth(state.ewHeights, L),
        wKpz: computeRmsWidth(state.kpzHeights, L),
        wCustom: computeRmsWidth(state.customHeights, L),
      });
    }
  }
  return state;
}

export const KpzSurfaceGrowthSimulator: React.FC = () => {
  const [focus, setFocus] = useState<DisplayFocus>('compare');
  const [lambdaMix, setLambdaMix] = useState<number>(0.75);
  const [latticeSize, setLatticeSize] = useState<number>(256);
  const [sweepsPerSec, setSweepsPerSec] = useState<number>(36);
  const [isRunning, setIsRunning] = useState<boolean>(true);
  const [resetTick, setResetTick] = useState<number>(0);

  const [telemetry, setTelemetry] = useState<{
    sweeps: number;
    wEw: number;
    wKpz: number;
    wCustom: number;
    betaEw: number | null;
    betaKpz: number | null;
    betaCustom: number | null;
  }>({
    sweeps: 48,
    wEw: 1.5,
    wKpz: 3.1,
    wCustom: 2.5,
    betaEw: 0.25,
    betaKpz: 0.33,
    betaCustom: 0.3,
  });

  const interfaceCanvasRef = useRef<HTMLCanvasElement>(null);
  const loglogCanvasRef = useRef<HTMLCanvasElement>(null);
  const ensembleRef = useRef<EnsembleState>(createInitialEnsemble(256, 0.75));

  const handleReset = (newL = latticeSize, newMix = lambdaMix) => {
    ensembleRef.current = createInitialEnsemble(newL, newMix);
    const last = ensembleRef.current.history[ensembleRef.current.history.length - 1];
    setTelemetry({
      sweeps: ensembleRef.current.sweeps,
      wEw: last ? last.wEw : 0,
      wKpz: last ? last.wKpz : 0,
      wCustom: last ? last.wCustom : 0,
      betaEw: fitPowerLawSlope(ensembleRef.current.history, (p) => p.wEw),
      betaKpz: fitPowerLawSlope(ensembleRef.current.history, (p) => p.wKpz),
      betaCustom: fitPowerLawSlope(ensembleRef.current.history, (p) => p.wCustom),
    });
    setResetTick((t) => t + 1);
  };

  useEffect(() => {
    if (ensembleRef.current.L !== latticeSize) {
      handleReset(latticeSize, lambdaMix);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latticeSize]);

  useEffect(() => {
    let rafId = 0;
    let lastNow = performance.now();
    let sweepAccum = 0;
    let uiAccum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const ens = ensembleRef.current;

      if (isRunning && ens.sweeps < 2400) {
        sweepAccum += dt * sweepsPerSec;
        const stepsToRun = Math.min(12, Math.floor(sweepAccum));
        if (stepsToRun > 0) {
          sweepAccum -= stepsToRun;
          for (let s = 0; s < stepsToRun; s++) {
            for (let m = 0; m < ens.M; m++) {
              stepEwSweep(ens.ewHeights[m], ens.L);
              stepKpzSweep(ens.kpzHeights[m], ens.L, 1.0);
              stepKpzSweep(ens.customHeights[m], ens.L, lambdaMix);
            }
            ens.sweeps += 1;
            const shouldRecord =
              ens.sweeps < 100
                ? ens.sweeps % 4 === 0
                : ens.sweeps < 400
                ? ens.sweeps % 10 === 0
                : ens.sweeps % 24 === 0;
            if (shouldRecord) {
              ens.history.push({
                t: ens.sweeps,
                wEw: computeRmsWidth(ens.ewHeights, ens.L),
                wKpz: computeRmsWidth(ens.kpzHeights, ens.L),
                wCustom: computeRmsWidth(ens.customHeights, ens.L),
              });
              if (ens.history.length > 160) ens.history.shift();
            }
          }
        }
      }

      uiAccum += dt;
      if (uiAccum >= 0.14 || !isRunning) {
        uiAccum = 0;
        const last = ens.history[ens.history.length - 1];
        setTelemetry({
          sweeps: ens.sweeps,
          wEw: last ? last.wEw : computeRmsWidth(ens.ewHeights, ens.L),
          wKpz: last ? last.wKpz : computeRmsWidth(ens.kpzHeights, ens.L),
          wCustom: last ? last.wCustom : computeRmsWidth(ens.customHeights, ens.L),
          betaEw: fitPowerLawSlope(ens.history, (p) => p.wEw),
          betaKpz: fitPowerLawSlope(ens.history, (p) => p.wKpz),
          betaCustom: fitPowerLawSlope(ens.history, (p) => p.wCustom),
        });
      }

      // ─── 1. Draw 1D Stochastic Interface Profiles ──────────────────────────
      const ifaceCanvas = interfaceCanvasRef.current;
      if (ifaceCanvas) {
        const ctx = ifaceCanvas.getContext('2d');
        if (ctx) {
          const W = 480;
          const H = 300;
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = '#070b14';
          ctx.fillRect(0, 0, W, H);

          const padL = 16;
          const padR = 16;
          const plotW = W - padL - padR;

          const drawProfile = (
            hArr: Int32Array,
            baseY: number,
            scaleY: number,
            strokeColor: string,
            fillColor: string,
            label: string
          ) => {
            let sum = 0;
            for (let i = 0; i < ens.L; i++) sum += hArr[i];
            const mean = sum / ens.L;

            // Mean baseline
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(padL, baseY);
            ctx.lineTo(padL + plotW, baseY);
            ctx.stroke();
            ctx.setLineDash([]);

            // Shaded region under profile
            ctx.beginPath();
            ctx.moveTo(padL, baseY + 48);
            for (let i = 0; i < ens.L; i++) {
              const px = padL + (i / (ens.L - 1)) * plotW;
              const py = baseY - (hArr[i] - mean) * scaleY;
              ctx.lineTo(px, py);
            }
            ctx.lineTo(padL + plotW, baseY + 48);
            ctx.closePath();
            ctx.fillStyle = fillColor;
            ctx.fill();

            // Interface ridge
            ctx.beginPath();
            for (let i = 0; i < ens.L; i++) {
              const px = padL + (i / (ens.L - 1)) * plotW;
              const py = baseY - (hArr[i] - mean) * scaleY;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.fillStyle = strokeColor;
            ctx.font = 'bold 11px sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(label, padL + 4, baseY - 40);
          };

          ctx.fillStyle = '#e2e8f0';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText('一維隨機介面瞬時剖面 h(x, t) − h̄(t)', 16, 20);

          ctx.fillStyle = '#94a3b8';
          ctx.font = '10px monospace';
          ctx.textAlign = 'right';
          ctx.fillText(`t = ${ens.sweeps} sweeps | L = ${ens.L}`, W - 16, 20);

          if (focus === 'compare') {
            drawProfile(
              ens.kpzHeights[0],
              98,
              3.0,
              '#38bdf8',
              'rgba(56, 189, 248, 0.14)',
              '非線性 KPZ 彈道沉積 (λ ≠ 0, 側向黏附生長)'
            );
            drawProfile(
              ens.ewHeights[0],
              218,
              3.0,
              '#34d399',
              'rgba(52, 211, 153, 0.14)',
              '線性 Edwards–Wilkinson (λ = 0, 表面弛豫擴散)'
            );
          } else if (focus === 'ew_only') {
            drawProfile(
              ens.ewHeights[0],
              162,
              4.2,
              '#34d399',
              'rgba(52, 211, 153, 0.16)',
              '線性 EW 模型 (λ = 0)：無側向生長，起伏較溫和'
            );
          } else {
            drawProfile(
              ens.kpzHeights[0],
              162,
              4.2,
              '#38bdf8',
              'rgba(56, 189, 248, 0.16)',
              '非線性 KPZ 模型 (λ ≠ 0)：側向黏附放大局部突出'
            );
          }

          ctx.fillStyle = '#94a3b8';
          ctx.font = '10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(
            'KPZ 側向生長產生更劇烈的關聯丘陵與尖銳谷底 (β = 1/3 > β_EW = 1/4)',
            W / 2,
            286
          );
        }
      }

      // ─── 2. Draw Log-Log Roughness Width Scaling Plot ─────────────────────
      const logCanvas = loglogCanvasRef.current;
      if (logCanvas) {
        const ctx = logCanvas.getContext('2d');
        if (ctx) {
          const W = 480;
          const H = 300;
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = '#070b14';
          ctx.fillRect(0, 0, W, H);

          const padL = 52;
          const padR = 18;
          const padT = 34;
          const padB = 42;
          const plotW = W - padL - padR;
          const plotH = H - padT - padB;

          ctx.fillStyle = '#e2e8f0';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText('雙對數標度圖：介面粗糙度寬度 w(t) ∝ t^β', padL, 20);

          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1;
          ctx.strokeRect(padL, padT, plotW, plotH);

          // Log bounds: t in [1, 2500], w in [0.4, 30]
          const logTMin = Math.log10(1);
          const logTMax = Math.log10(Math.max(300, ens.sweeps * 1.25));
          const logWMin = Math.log10(0.35);
          const logWMax = Math.log10(28);

          const toX = (t: number) =>
            padL + ((Math.log10(Math.max(1, t)) - logTMin) / (logTMax - logTMin)) * plotW;
          const toY = (w: number) =>
            padT + plotH - ((Math.log10(Math.max(0.35, w)) - logWMin) / (logWMax - logWMin)) * plotH;

          // Grid lines
          ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
          for (const tTick of [1, 10, 100, 1000]) {
            if (Math.log10(tTick) <= logTMax) {
              const gx = toX(tTick);
              ctx.beginPath();
              ctx.moveTo(gx, padT);
              ctx.lineTo(gx, padT + plotH);
              ctx.stroke();
              ctx.fillStyle = '#94a3b8';
              ctx.font = '10px monospace';
              ctx.textAlign = 'center';
              ctx.fillText(`10^${Math.round(Math.log10(tTick))}`, gx, padT + plotH + 14);
            }
          }
          for (const wTick of [0.5, 1, 2, 5, 10, 20]) {
            const gy = toY(wTick);
            ctx.beginPath();
            ctx.moveTo(padL, gy);
            ctx.lineTo(padL + plotW, gy);
            ctx.stroke();
            ctx.fillStyle = '#94a3b8';
            ctx.font = '10px monospace';
            ctx.textAlign = 'right';
            ctx.fillText(String(wTick), padL - 6, gy + 3);
          }

          // Reference theoretical slopes: t^(1/3) and t^(1/4)
          const drawSlopeGuide = (beta: number, anchorW: number, color: string, label: string) => {
            ctx.save();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            const t1 = 6;
            const t2 = Math.pow(10, logTMax) * 0.9;
            ctx.moveTo(toX(t1), toY(anchorW * Math.pow(t1 / 10, beta)));
            ctx.lineTo(toX(t2), toY(anchorW * Math.pow(t2 / 10, beta)));
            ctx.stroke();
            ctx.restore();
            ctx.fillStyle = color;
            ctx.font = '10px monospace';
            ctx.textAlign = 'left';
            ctx.fillText(label, toX(t2) - 52, toY(anchorW * Math.pow(t2 / 10, beta)) - 6);
          };

          drawSlopeGuide(1 / 3, 2.2, 'rgba(56, 189, 248, 0.55)', '斜率 1/3');
          drawSlopeGuide(1 / 4, 1.05, 'rgba(52, 211, 153, 0.55)', '斜率 1/4');

          // Plot empirical trajectories
          const plotSeries = (
            getter: (pt: { t: number; wEw: number; wKpz: number; wCustom: number }) => number,
            color: string,
            width: number
          ) => {
            if (ens.history.length < 2) return;
            ctx.beginPath();
            for (let i = 0; i < ens.history.length; i++) {
              const pt = ens.history[i];
              const px = toX(pt.t);
              const py = toY(getter(pt));
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            ctx.stroke();
          };

          if (focus !== 'ew_only') {
            plotSeries((p) => p.wKpz, '#38bdf8', 2.4);
          }
          if (focus !== 'kpz_only') {
            plotSeries((p) => p.wEw, '#34d399', 2.4);
          }
          if (focus === 'compare') {
            plotSeries((p) => p.wCustom, '#fbbf24', 1.8);
          }

          // Axis captions
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('時間 t (對數尺度 Monte Carlo Sweeps)', padL + plotW / 2, H - 8);

          // Legend
          ctx.textAlign = 'left';
          ctx.font = '10px sans-serif';
          ctx.fillStyle = '#38bdf8';
          ctx.fillText('— KPZ (λ≠0)', padL + 8, padT + 14);
          ctx.fillStyle = '#34d399';
          ctx.fillText('— EW (λ=0)', padL + 8, padT + 28);
          if (focus === 'compare') {
            ctx.fillStyle = '#fbbf24';
            ctx.fillText(`— 測試混合 (λ_eff=${lambdaMix.toFixed(2)})`, padL + 8, padT + 42);
          }
        }
      }

      if (isRunning) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isRunning, lambdaMix, sweepsPerSec, focus, resetTick]);

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              1+1 維 KPZ vs Edwards–Wilkinson 隨機介面生長與標度律模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              即時演化多樣本系綜並於雙對數座標擬合粗糙度生長指數 β，驗證 λ = 0（t^1/4）與 λ ≠ 0（t^1/3）普適類分歧
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center self-start rounded-full border border-cyan-500/30 bg-cyan-950/60 px-2.5 py-1 font-mono text-[11px] font-semibold text-cyan-300">
            β_EW = 1/4 vs β_KPZ = 1/3
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['compare', '雙模型對照 (EW vs KPZ)'],
              ['kpz_only', '純 KPZ 彈道沉積'],
              ['ew_only', '純線性 EW 弛豫'],
            ] as [DisplayFocus, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFocus(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                focus === id
                  ? 'bg-cyan-600 text-white shadow-sm ring-1 ring-cyan-400/50'
                  : 'border border-slate-700/80 bg-slate-950/70 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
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
              onClick={() => handleReset(latticeSize, lambdaMix)}
              className="rounded-lg border border-amber-500/40 bg-amber-950/50 px-2.5 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-900/60"
            >
              重新平整基底
            </button>
          </div>
        </div>
      </div>

      {/* Dual canvases */}
      <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas
            ref={interfaceCanvasRef}
            width={480}
            height={300}
            className="block w-full h-auto rounded-lg"
            aria-label="一維隨機介面瞬時剖面比較圖"
          />
        </div>
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas
            ref={loglogCanvasRef}
            width={480}
            height={300}
            className="block w-full h-auto rounded-lg"
            aria-label="雙對數座標下介面粗糙度寬度與時間的標度斜率擬合圖"
          />
        </div>
      </div>

      {/* Readouts */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">KPZ 實測斜率 β_KPZ</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-400">
            {telemetry.betaKpz !== null ? telemetry.betaKpz.toFixed(3) : '計算中'}{' '}
            <span className="text-[11px] font-normal text-slate-400">(理論 0.333)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">EW 實測斜率 β_EW</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-400">
            {telemetry.betaEw !== null ? telemetry.betaEw.toFixed(3) : '計算中'}{' '}
            <span className="text-[11px] font-normal text-slate-400">(理論 0.250)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">混合介面斜率 β_mix</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {telemetry.betaCustom !== null ? telemetry.betaCustom.toFixed(3) : '計算中'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">當前寬度 w_KPZ / w_EW</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-slate-100">
            {telemetry.wKpz.toFixed(2)} / {telemetry.wEw.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">測試線側向黏附權重 λ_eff</span>
            <span className="font-mono font-bold text-amber-300">
              {lambdaMix.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min={0.0}
            max={1.0}
            step={0.05}
            value={lambdaMix}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              setLambdaMix(val);
              handleReset(latticeSize, val);
            }}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.00 純 EW</span>
            <span>1.00 純 KPZ</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">系統橫向格點數 L</span>
            <span className="font-mono font-bold text-cyan-300">{latticeSize}</span>
          </div>
          <input
            type="range"
            min={128}
            max={512}
            step={64}
            value={latticeSize}
            onChange={(e) => setLatticeSize(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-cyan-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>128 (早飽和)</span>
            <span>512 (長冪律區)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">沉積演化速率</span>
            <span className="font-mono font-bold text-emerald-300">
              {sweepsPerSec} sweeps/s
            </span>
          </div>
          <input
            type="range"
            min={10}
            max={80}
            step={5}
            value={sweepsPerSec}
            onChange={(e) => setSweepsPerSec(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>10 慢速</span>
            <span>80 快速</span>
          </div>
        </div>
      </div>

      {/* Model boundary note */}
      <div className="mt-4 space-y-2 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-300">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] text-slate-400">
          模型簡化邊界：本模擬器採用一維週期性邊界格點之 10 組獨立樣本系綜平均（Family 表面弛豫離散模型對應線性 EW 普適類，彈道側向黏附模型對應非線性 KPZ 普適類），用以呈現漸近時間段 t ≪ L^z 內的動態粗糙化指數 β 分歧；有限格點尺度於極早期受離散晶格交叉效應影響，於極晚期 t ≫ L^z 則進入有限尺寸飽和平台 w_sat ∝ L^(1/2)。
        </p>
      </div>
    </div>
  );
};
