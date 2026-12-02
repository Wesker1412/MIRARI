import React, { useState, useEffect, useRef, useMemo } from 'react';

type TargetLandscape = 'banana' | 'bimodal';

interface ChainStep {
  x: number;
  y: number;
  accepted: boolean;
  isBurnIn: boolean;
}

interface McmcSummary {
  steps: ChainStep[];
  acceptanceRate: number;
  postBurnInAcceptance: number;
  essApprox: number;
  meanX: number;
  meanY: number;
  burnInSteps: number;
}

// Deterministic PRNG (Mulberry32) so chain updates cleanly on parameter change
function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleGaussian(rng: () => number): [number, number] {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  const r = Math.sqrt(-2.0 * Math.log(u1));
  const th = 2.0 * Math.PI * u2;
  return [r * Math.cos(th), r * Math.sin(th)];
}

function logUnnormalizedTarget(x: number, y: number, landscape: TargetLandscape): number {
  if (landscape === 'banana') {
    // Classic Rosenbrock-like curved Bayesian banana posterior
    const u = x / 1.15;
    const v = y - 0.52 * (u * u - 1.2);
    return -0.5 * (u * u / 1.35 + v * v / 0.14);
  }
  // Bimodal separated Gaussian mixture: two islands separated by a deep probability valley
  const d1 = -0.5 * ((x + 1.35) * (x + 1.35) / 0.24 + (y + 0.55) * (y + 0.55) / 0.28);
  const d2 = -0.5 * ((x - 1.35) * (x - 1.35) / 0.24 + (y - 0.75) * (y - 0.75) / 0.24);
  const maxD = Math.max(d1, d2);
  return maxD + Math.log(0.55 * Math.exp(d1 - maxD) + 0.45 * Math.exp(d2 - maxD));
}

function runMetropolisHastings(
  landscape: TargetLandscape,
  sigmaProp: number,
  totalSteps: number,
  burnInSteps: number,
  seed: number
): McmcSummary {
  const rng = createRng(seed);
  // Start deliberately from a low-probability corner to reveal burn-in convergence
  let curX = landscape === 'banana' ? -2.75 : -2.65;
  let curY = landscape === 'banana' ? -1.85 : 2.15;
  let curLogP = logUnnormalizedTarget(curX, curY, landscape);

  const steps: ChainStep[] = [{ x: curX, y: curY, accepted: true, isBurnIn: true }];
  let totalAccepted = 0;
  let postAccepted = 0;
  let postCount = 0;

  for (let i = 1; i < totalSteps; i++) {
    const [z1, z2] = sampleGaussian(rng);
    const propX = curX + sigmaProp * z1;
    const propY = curY + sigmaProp * z2;
    const propLogP = logUnnormalizedTarget(propX, propY, landscape);

    const logAlpha = Math.min(0, propLogP - curLogP);
    const accept = Math.log(Math.max(1e-12, rng())) < logAlpha;

    if (accept) {
      curX = propX;
      curY = propY;
      curLogP = propLogP;
      totalAccepted++;
    }

    const isBurnIn = i < burnInSteps;
    if (!isBurnIn) {
      postCount++;
      if (accept) postAccepted++;
    }
    steps.push({ x: curX, y: curY, accepted: accept, isBurnIn });
  }

  const postSamples = steps.filter((s) => !s.isBurnIn);
  const nPost = Math.max(1, postSamples.length);
  const meanX = postSamples.reduce((acc, s) => acc + s.x, 0) / nPost;
  const meanY = postSamples.reduce((acc, s) => acc + s.y, 0) / nPost;

  // Estimate lag-1 autocorrelation for effective sample size (ESS) indicator
  let varX = 0;
  let cov1X = 0;
  for (let i = 0; i < postSamples.length; i++) {
    const dx = postSamples[i].x - meanX;
    varX += dx * dx;
    if (i > 0) {
      cov1X += dx * (postSamples[i - 1].x - meanX);
    }
  }
  const rho1 = varX > 1e-9 ? Math.max(-0.9, Math.min(0.995, cov1X / varX)) : 0.95;
  const essApprox = Math.max(1, Math.round(nPost * ((1 - Math.abs(rho1)) / (1 + Math.abs(rho1)))));

  return {
    steps,
    acceptanceRate: totalAccepted / Math.max(1, totalSteps - 1),
    postBurnInAcceptance: postAccepted / Math.max(1, postCount),
    essApprox,
    meanX,
    meanY,
    burnInSteps,
  };
}

export const McmcSamplingSimulator: React.FC = () => {
  const [landscape, setLandscape] = useState<TargetLandscape>('banana');
  const [sigmaProp, setSigmaProp] = useState<number>(0.55);
  const [totalSteps, setTotalSteps] = useState<number>(750);
  const [burnInSteps, setBurnInSteps] = useState<number>(80);
  const [seed, setSeed] = useState<number>(20261129);
  const [diagDim, setDiagDim] = useState<number>(50);

  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const traceCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const mcmc = useMemo(
    () => runMetropolisHastings(landscape, sigmaProp, totalSteps, burnInSteps, seed),
    [landscape, sigmaProp, totalSteps, burnInSteps, seed]
  );

  // Canvas 1: 2D Target Posterior Contour + Burn-In / Stationary Trajectory + Marginal Histograms
  useEffect(() => {
    const canvas = mapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    // Reserve top strip for theta_1 marginal histogram and right strip for theta_2 marginal histogram
    const padL = 46;
    const padB = 38;
    const histTopH = 54;
    const histRightW = 68;
    const padT = 30 + histTopH;
    const padR = 16 + histRightW;

    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const xMin = -3.4;
    const xMax = 3.4;
    const yMin = -2.4;
    const yMax = 2.8;

    const sx = (x: number) => padL + ((x - xMin) / (xMax - xMin)) * plotW;
    const sy = (y: number) => padT + plotH - ((y - yMin) / (yMax - yMin)) * plotH;

    // Header
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      landscape === 'banana'
        ? '二維彎曲香蕉形後驗地形與 Metropolis–Hastings 採樣軌跡（含邊際直方圖）'
        : '二維雙峰隔離後驗地形與 Metropolis–Hastings 採樣軌跡（含邊際直方圖）',
      14,
      20
    );

    // Render 2D posterior density heatmap inside plot area
    const cols = 120;
    const rows = 88;
    const cellW = plotW / cols;
    const cellH = plotH / rows;
    let maxDensity = 0;
    const gridVals = new Float32Array(cols * rows);

    for (let r = 0; r < rows; r++) {
      const y = yMax - ((r + 0.5) / rows) * (yMax - yMin);
      for (let c = 0; c < cols; c++) {
        const x = xMin + ((c + 0.5) / cols) * (xMax - xMin);
        const p = Math.exp(logUnnormalizedTarget(x, y, landscape));
        gridVals[r * cols + c] = p;
        if (p > maxDensity) maxDensity = p;
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const normP = gridVals[r * cols + c] / Math.max(1e-12, maxDensity);
        if (normP < 0.015) continue;
        const alpha = Math.min(0.85, Math.pow(normP, 0.55) * 0.72);
        // Deep indigo -> cyan contour shading
        const red = Math.round(14 + 45 * normP);
        const green = Math.round(65 + 145 * normP);
        const blue = Math.round(135 + 110 * normP);
        ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${alpha})`;
        ctx.fillRect(padL + c * cellW, padT + r * cellH, cellW + 0.6, cellH + 0.6);
      }
    }

    // Plot border
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, plotW, plotH);

    // Draw Burn-in trajectory (amber dashed/solid)
    const burnSteps = mcmc.steps.filter((s) => s.isBurnIn);
    if (burnSteps.length > 1) {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      burnSteps.forEach((s, idx) => {
        const px = Math.max(padL, Math.min(padL + plotW, sx(s.x)));
        const py = Math.max(padT, Math.min(padT + plotH, sy(s.y)));
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Draw Post-burn-in trajectory (cyan translucent walk)
    const postSteps = mcmc.steps.filter((s) => !s.isBurnIn);
    if (postSteps.length > 1) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      postSteps.forEach((s, idx) => {
        const px = Math.max(padL, Math.min(padL + plotW, sx(s.x)));
        const py = Math.max(padT, Math.min(padT + plotH, sy(s.y)));
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Draw post-burn-in sample points
    ctx.fillStyle = 'rgba(103, 232, 249, 0.78)';
    postSteps.forEach((s) => {
      const px = sx(s.x);
      const py = sy(s.y);
      if (px >= padL && px <= padL + plotW && py >= padT && py <= padT + plotH) {
        ctx.fillRect(px - 1.3, py - 1.3, 2.6, 2.6);
      }
    });

    // Mark start outlier & current head
    const startPt = mcmc.steps[0];
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.arc(sx(startPt.x), sy(startPt.y), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fda4af';
    ctx.font = '10px sans-serif';
    ctx.fillText('初始起點', sx(startPt.x) + 7, sy(startPt.y) + 3);

    const endPt = mcmc.steps[mcmc.steps.length - 1];
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(
      Math.max(padL, Math.min(padL + plotW, sx(endPt.x))),
      Math.max(padT, Math.min(padT + plotH, sy(endPt.y))),
      5,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.stroke();

    // Top Marginal Histogram (theta_1)
    const nBinsX = 32;
    const binsX = new Array(nBinsX).fill(0);
    postSteps.forEach((s) => {
      const b = Math.floor(((s.x - xMin) / (xMax - xMin)) * nBinsX);
      if (b >= 0 && b < nBinsX) binsX[b]++;
    });
    const maxBinX = Math.max(1, ...binsX);
    const binW = plotW / nBinsX;
    for (let b = 0; b < nBinsX; b++) {
      const bh = (binsX[b] / maxBinX) * (histTopH - 10);
      ctx.fillStyle = 'rgba(34, 211, 238, 0.55)';
      ctx.fillRect(padL + b * binW + 1, padT - 4 - bh, Math.max(1, binW - 2), bh);
    }

    // Right Marginal Histogram (theta_2)
    const nBinsY = 26;
    const binsY = new Array(nBinsY).fill(0);
    postSteps.forEach((s) => {
      const b = Math.floor(((s.y - yMin) / (yMax - yMin)) * nBinsY);
      if (b >= 0 && b < nBinsY) binsY[b]++;
    });
    const maxBinY = Math.max(1, ...binsY);
    const binH = plotH / nBinsY;
    for (let b = 0; b < nBinsY; b++) {
      const bw = (binsY[b] / maxBinY) * (histRightW - 12);
      const by = padT + plotH - (b + 1) * binH;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.55)';
      ctx.fillRect(padL + plotW + 4, by + 1, bw, Math.max(1, binH - 2));
    }

    // Legend inside plot
    ctx.fillStyle = '#fde68a';
    ctx.font = '10px sans-serif';
    ctx.fillText(`━━ 預燒期 Burn-in (前 ${burnInSteps} 步)`, padL + 8, padT + 15);
    ctx.fillStyle = '#67e8f9';
    ctx.fillText('● 平穩後驗樣本分佈與邊際直方圖', padL + 8, padT + 30);

    // Axis labels
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    for (const xt of [-3, -2, -1, 0, 1, 2, 3]) {
      ctx.fillText(`${xt}`, sx(xt), padT + plotH + 14);
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText('參數 θ₁', padL + plotW / 2, H - 8);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    for (const yt of [-2, -1, 0, 1, 2]) {
      ctx.fillText(`${yt}`, padL - 6, sy(yt) + 3);
    }
    ctx.save();
    ctx.translate(15, padT + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText('參數 θ₂', 0, 0);
    ctx.restore();
  }, [landscape, mcmc, burnInSteps]);

  // Canvas 2: Trace Plot (theta_1 convergence) + Curse of Dimensionality Comparison
  useEffect(() => {
    const canvas = traceCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    // Left 58%: Trace Plot of theta_1(t)
    const tPadL = 44;
    const tPadT = 34;
    const tPadB = 34;
    const tPlotW = W * 0.56 - tPadL;
    const tPlotH = H - tPadT - tPadB;

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('馬可夫鏈軌跡收斂圖 (θ₁ 隨步數 t 變化)', 14, 20);

    // Shade burn-in window
    const burnFrac = Math.min(1, burnInSteps / Math.max(1, mcmc.steps.length));
    ctx.fillStyle = 'rgba(251, 191, 36, 0.12)';
    ctx.fillRect(tPadL, tPadT, tPlotW * burnFrac, tPlotH);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.strokeRect(tPadL, tPadT, tPlotW, tPlotH);

    const tx = (i: number) => tPadL + (i / Math.max(1, mcmc.steps.length - 1)) * tPlotW;
    const ty = (val: number) => tPadT + tPlotH - ((val - -3.5) / 7.0) * tPlotH;

    // Zero line
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.beginPath();
    ctx.moveTo(tPadL, ty(0));
    ctx.lineTo(tPadL + tPlotW, ty(0));
    ctx.stroke();

    // Trace polyline
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    mcmc.steps.forEach((s, idx) => {
      const px = tx(idx);
      const py = Math.max(tPadT, Math.min(tPadT + tPlotH, ty(s.x)));
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    ctx.fillStyle = '#fbbf24';
    ctx.font = '10px sans-serif';
    ctx.fillText('預燒期', tPadL + 4, tPadT + 13);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('0', tPadL, H - 12);
    ctx.fillText(`${Math.round(mcmc.steps.length / 2)}`, tPadL + tPlotW / 2, H - 12);
    ctx.fillText(`${mcmc.steps.length}`, tPadL + tPlotW, H - 12);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText('採樣迭代步數 t', tPadL + tPlotW / 2, H - 2);

    // Right 40%: Curse of Dimensionality Comparison (Log10 evaluations)
    const rLeft = W * 0.61;
    const rW = W - rLeft - 18;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(`維度災難對照 (當前維度 d = ${diagDim})`, rLeft, 20);

    const dims = [2, 10, 50, diagDim];
    const uniqueDims = Array.from(new Set(dims)).sort((a, b) => a - b).slice(0, 4);

    // Grid points per axis = 20 -> log10(20^d) = d * log10(20) ~ 1.301 * d
    // Compare against MCMC ~ 10^4 evaluations
    const maxLog = Math.max(25, diagDim * 1.32);

    uniqueDims.forEach((d, idx) => {
      const rowY = 44 + idx * 36;
      const gridLog = d * Math.log10(20);
      const mcmcLog = Math.log10(Math.max(1000, d * 400));

      ctx.fillStyle = d === diagDim ? '#fde047' : '#94a3b8';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(`d=${d}`, rLeft, rowY + 10);

      const barStart = rLeft + 44;
      const barMaxW = rW - 50;

      // Grid brute force bar
      const gridW = Math.max(4, Math.min(barMaxW, (gridLog / maxLog) * barMaxW));
      ctx.fillStyle = 'rgba(244, 63, 94, 0.72)';
      ctx.fillRect(barStart, rowY, gridW, 10);
      ctx.fillStyle = '#fda4af';
      ctx.font = '9px monospace';
      ctx.fillText(`網格 20^${d} ≈ 10^${gridLog.toFixed(0)}`, barStart + 4, rowY + 9);

      // MCMC bar
      const mcmcW = Math.max(4, Math.min(barMaxW, (mcmcLog / maxLog) * barMaxW));
      ctx.fillStyle = 'rgba(52, 211, 153, 0.85)';
      ctx.fillRect(barStart, rowY + 14, mcmcW, 8);
      ctx.fillStyle = '#6ee7b7';
      ctx.fillText(`MCMC ~10^${mcmcLog.toFixed(1)}`, barStart + mcmcW + 4, rowY + 21);
    });
  }, [mcmc, burnInSteps, diagDim]);

  const ratePct = mcmc.postBurnInAcceptance * 100;
  const diagnosisText =
    ratePct > 65
      ? '接受率過高（建議步長太小）：鏈像螞蟻般原地小碎步慢爬，相鄰樣本高度自相關、難以探索整個分佈，雙峰模型幾乎會被困死在單一山頭。'
      : ratePct < 14
        ? '接受率過低（建議步長太大）：新提案頻繁跳進機率沙漠而遭拒絕，鏈長期卡在同一個座標重複抽樣，有效樣本數急遽縮水。'
        : '黃金調優區間（接受率約 20%–45%）：提議步伐兼顧跨越山脊的探索距離與合理接受機率，馬可夫鏈能有效率地繪出目標後驗輪廓。';

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              Metropolis–Hastings 馬可夫鏈蒙地卡羅二維採樣模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              在彎曲香蕉形與雙峰後驗地形上真實運行 MH 隨機漫步，觀察建議步長 σ_prop 如何決定接受率、預燒期收斂與維度災難突破
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              ratePct >= 18 && ratePct <= 50
                ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300'
                : 'border-amber-500/50 bg-amber-950/60 text-amber-300'
            }`}
          >
            接受率 {ratePct.toFixed(1)}% | ESS ≈ {mcmc.essApprox}
          </span>
        </div>

        {/* Presets & Landscape Switch */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setLandscape((l) => (l === 'banana' ? 'bimodal' : 'banana'))}
            className="rounded-lg border border-indigo-500/50 bg-indigo-950/50 px-2.5 py-1.5 font-medium text-indigo-300 hover:bg-indigo-900/50"
          >
            切換地形：{landscape === 'banana' ? '香蕉形彎曲後驗' : '雙峰隔離後驗'}
          </button>
          <button
            type="button"
            onClick={() => setSigmaProp(0.06)}
            className="rounded-lg border border-amber-500/45 bg-amber-950/40 px-2.5 py-1.5 font-medium text-amber-300 hover:bg-amber-900/50"
          >
            過小步長 (σ=0.06 慢爬)
          </button>
          <button
            type="button"
            onClick={() => setSigmaProp(0.55)}
            className="rounded-lg border border-emerald-500/45 bg-emerald-950/40 px-2.5 py-1.5 font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            黃金接受率 (σ=0.55)
          </button>
          <button
            type="button"
            onClick={() => setSigmaProp(2.4)}
            className="rounded-lg border border-rose-500/45 bg-rose-950/40 px-2.5 py-1.5 font-medium text-rose-300 hover:bg-rose-900/50"
          >
            過大步長 (σ=2.40 頻拒)
          </button>
          <button
            type="button"
            onClick={() => setSeed((s) => s + 17)}
            className="ml-auto rounded-lg border border-slate-600 bg-slate-800 px-2.5 py-1.5 font-medium text-slate-200 hover:bg-slate-700"
          >
            換隨機種子重抽
          </button>
        </div>
      </div>

      {/* Canvases */}
      <div className="mt-4 grid grid-cols-1 gap-4">
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas ref={mapCanvasRef} width={760} height={310} className="block h-auto w-full rounded-lg" />
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas ref={traceCanvasRef} width={760} height={195} className="block h-auto w-full rounded-lg" />
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">建議分佈步長 σ_prop</span>
            <span className="font-mono font-bold text-cyan-300">{sigmaProp.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.04}
            max={2.8}
            step={0.02}
            value={sigmaProp}
            onChange={(e) => setSigmaProp(parseFloat(e.target.value))}
            className="mt-2 w-full accent-cyan-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.04 黏滯慢爬</span>
            <span>0.55 平衡探索</span>
            <span>2.80 頻頻拒絕</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">馬可夫鏈總步數 N / 預燒期</span>
            <span className="font-mono font-bold text-emerald-300">
              {totalSteps} 步 (Burn-in {burnInSteps})
            </span>
          </div>
          <input
            type="range"
            min={200}
            max={2000}
            step={50}
            value={totalSteps}
            onChange={(e) => {
              const nextN = parseInt(e.target.value, 10);
              setTotalSteps(nextN);
              setBurnInSteps(Math.min(burnInSteps, Math.floor(nextN * 0.35)));
            }}
            className="mt-2 w-full accent-emerald-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>200 步</span>
            <span>1000 步</span>
            <span>2000 步</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">預燒期剔除長度 (Burn-in)</span>
            <span className="font-mono font-bold text-amber-300">{burnInSteps} 步</span>
          </div>
          <input
            type="range"
            min={10}
            max={Math.max(40, Math.floor(totalSteps * 0.35))}
            step={10}
            value={burnInSteps}
            onChange={(e) => setBurnInSteps(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-amber-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>10 步</span>
            <span>80 步</span>
            <span>捨棄起點暫態軌跡</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">參數空間維度比較 d (暴力網格 vs MCMC)</span>
            <span className="font-mono font-bold text-rose-300">d = {diagDim}</span>
          </div>
          <input
            type="range"
            min={2}
            max={120}
            step={2}
            value={diagDim}
            onChange={(e) => setDiagDim(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-rose-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>2 維</span>
            <span>50 維</span>
            <span>120 維天文模型</span>
          </div>
        </div>
      </div>

      {/* Live Readouts */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">平穩期提案接受率</div>
          <div className="mt-1 font-mono text-base font-bold text-emerald-300">{ratePct.toFixed(1)}%</div>
          <div className="text-[10px] text-slate-500">高維高斯建議最佳約 23.4%</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">近似有效獨立樣本 ESS</div>
          <div className="mt-1 font-mono text-base font-bold text-cyan-300">{mcmc.essApprox}</div>
          <div className="text-[10px] text-slate-500">平穩總步數 {totalSteps - burnInSteps}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">樣本估計重心 (θ₁, θ₂)</div>
          <div className="mt-1 font-mono text-base font-bold text-slate-200">
            ({mcmc.meanX.toFixed(2)}, {mcmc.meanY.toFixed(2)})
          </div>
          <div className="text-[10px] text-slate-500">已剔除前 {burnInSteps} 步預燒期</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">每軸 20 格暴力網格總點數</div>
          <div className="mt-1 font-mono text-base font-bold text-rose-300">
            10^{(diagDim * Math.log10(20)).toFixed(1)}
          </div>
          <div className="text-[10px] text-slate-500">遠超宇宙原子總數 (~10^80)</div>
        </div>
      </div>

      {/* Physical / Statistical Interpretation */}
      <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-400">
        <div>
          <strong className="text-slate-200">採樣診斷：</strong>
          {diagnosisText}
        </div>
        <div>
          <strong className="text-slate-300">模型簡化邊界：</strong>
          本模擬器使用各向同性二維高斯隨機漫步建議分佈，未引入梯度導引（如 Hamiltonian Monte Carlo / NUTS）或平行回火（Parallel Tempering）以跨越高度隔離之雙峰能障。
        </div>
      </div>
    </div>
  );
};
