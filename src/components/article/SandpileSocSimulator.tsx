import React, { useState, useEffect, useRef, useCallback } from 'react';

interface SandpileState {
  size: number;
  grid: Uint16Array;
  lastAvalancheMask: Uint8Array;
  totalDrops: number;
  lastAvalancheSize: number;
  lastAvalancheArea: number;
  maxAvalancheSize: number;
  // Histogram indexed by avalanche size s (1..MAX_HIST_S)
  histogram: Uint32Array;
  overflowCount: number;
  avalancheCount: number;
}

const MAX_HIST_S = 20000;

function runSingleDrop(
  grid: Uint16Array,
  size: number,
  dropX: number,
  dropY: number,
  maskOut: Uint8Array
): { topplings: number; area: number } {
  maskOut.fill(0);
  const idx0 = dropY * size + dropX;
  grid[idx0] += 1;
  if (grid[idx0] < 4) {
    return { topplings: 0, area: 0 };
  }

  // Abelian BTW stack for fast O(topplings) exact avalanche resolution
  const stack: number[] = [idx0];
  let topplings = 0;
  let area = 0;
  const safetyLimit = size * size * 80;

  while (stack.length > 0 && topplings < safetyLimit) {
    const idx = stack.pop()!;
    if (grid[idx] < 4) continue;

    const spills = Math.floor(grid[idx] / 4);
    grid[idx] -= spills * 4;
    topplings += spills;
    if (maskOut[idx] === 0) {
      maskOut[idx] = 1;
      area += 1;
    }

    const r = Math.floor(idx / size);
    const c = idx % size;

    // 4-neighbor transfer; open boundary absorbs grains falling outside [0, size-1]
    if (r > 0) {
      const nIdx = idx - size;
      grid[nIdx] += spills;
      if (grid[nIdx] >= 4) stack.push(nIdx);
    }
    if (r < size - 1) {
      const nIdx = idx + size;
      grid[nIdx] += spills;
      if (grid[nIdx] >= 4) stack.push(nIdx);
    }
    if (c > 0) {
      const nIdx = idx - 1;
      grid[nIdx] += spills;
      if (grid[nIdx] >= 4) stack.push(nIdx);
    }
    if (c < size - 1) {
      const nIdx = idx + 1;
      grid[nIdx] += spills;
      if (grid[nIdx] >= 4) stack.push(nIdx);
    }
  }

  return { topplings, area };
}

function createInitialSandpile(size: number, warmUpDrops: number): SandpileState {
  const grid = new Uint16Array(size * size);
  const mask = new Uint8Array(size * size);
  const histogram = new Uint32Array(MAX_HIST_S + 1);

  // Start near critical slope (2 or 3 grains) to reach SOC faster, then evolve genuinely
  for (let i = 0; i < grid.length; i++) {
    grid[i] = (i * 7 + Math.floor(i / size) * 3) % 3 + 1;
  }

  let lastSize = 0;
  let lastArea = 0;
  let maxSize = 0;
  let avalancheCount = 0;
  let overflowCount = 0;

  // Deterministic LCG for initial warm-up so initial render is reproducible
  let seed = 19870727;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let k = 0; k < warmUpDrops; k++) {
    const rx = Math.floor(nextRand() * size);
    const ry = Math.floor(nextRand() * size);
    const res = runSingleDrop(grid, size, rx, ry, mask);
    if (res.topplings > 0) {
      avalancheCount++;
      lastSize = res.topplings;
      lastArea = res.area;
      if (res.topplings > maxSize) maxSize = res.topplings;
      // Record statistics after first 200 settling drops
      if (k >= 200) {
        if (res.topplings <= MAX_HIST_S) histogram[res.topplings] += 1;
        else overflowCount += 1;
      }
    }
  }

  return {
    size,
    grid,
    lastAvalancheMask: mask,
    totalDrops: warmUpDrops,
    lastAvalancheSize: lastSize,
    lastAvalancheArea: lastArea,
    maxAvalancheSize: maxSize,
    histogram,
    overflowCount,
    avalancheCount,
  };
}

export const SandpileSocSimulator: React.FC = () => {
  const [gridSize, setGridSize] = useState<29 | 41 | 55>(41);
  const [dropsPerFrame, setDropsPerFrame] = useState<number>(8);
  const [dropMode, setDropMode] = useState<'random' | 'center'>('random');
  const [isRunning, setIsRunning] = useState<boolean>(true);
  const [statsVersion, setStatsVersion] = useState<number>(0);
  const [kpi, setKpi] = useState<{
    totalDrops: number;
    avalancheCount: number;
    avgHeight: number;
    lastAvalancheSize: number;
    lastAvalancheArea: number;
    maxAvalancheSize: number;
    tau: number;
  }>({
    totalDrops: 1400,
    avalancheCount: 0,
    avgHeight: 2.125,
    lastAvalancheSize: 0,
    lastAvalancheArea: 0,
    maxAvalancheSize: 0,
    tau: 1.22,
  });

  const stateRef = useRef<SandpileState>(createInitialSandpile(41, 1400));
  const gridCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const logPlotCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const resetSandpile = useCallback((newSize: 29 | 41 | 55, warmUp: number) => {
    stateRef.current = createInitialSandpile(newSize, warmUp);
    setStatsVersion((v) => v + 1);
  }, []);

  const handleSizeChange = (newSize: 29 | 41 | 55) => {
    setGridSize(newSize);
    resetSandpile(newSize, 1200);
  };

  const triggerManualDrops = (count: number) => {
    const st = stateRef.current;
    for (let i = 0; i < count; i++) {
      const dx = dropMode === 'center' ? Math.floor(st.size / 2) : Math.floor(Math.random() * st.size);
      const dy = dropMode === 'center' ? Math.floor(st.size / 2) : Math.floor(Math.random() * st.size);
      const res = runSingleDrop(st.grid, st.size, dx, dy, st.lastAvalancheMask);
      st.totalDrops += 1;
      if (res.topplings > 0) {
        st.avalancheCount += 1;
        st.lastAvalancheSize = res.topplings;
        st.lastAvalancheArea = res.area;
        if (res.topplings > st.maxAvalancheSize) st.maxAvalancheSize = res.topplings;
        if (res.topplings <= MAX_HIST_S) st.histogram[res.topplings] += 1;
        else st.overflowCount += 1;
      }
    }
    setStatsVersion((v) => v + 1);
  };

  // Compute empirical log-binned power-law points & fitted slope tau
  const computeLogBins = (histogram: Uint32Array) => {
    const bins: Array<{ sCenter: number; probDensity: number; count: number }> = [];
    let start = 1;
    while (start <= MAX_HIST_S) {
      const end = Math.min(MAX_HIST_S, Math.max(start, Math.floor(start * 1.38)));
      const width = end - start + 1;
      let sum = 0;
      for (let s = start; s <= end; s++) {
        sum += histogram[s];
      }
      if (sum > 0) {
        const sCenter = Math.sqrt(start * end);
        bins.push({ sCenter, probDensity: sum / width, count: sum });
      }
      start = end + 1;
    }

    const totalRecorded = bins.reduce((acc, b) => acc + b.count, 0);
    if (totalRecorded > 0) {
      bins.forEach((b) => {
        b.probDensity /= totalRecorded;
      });
    }

    // Least-squares fit of log10(P(s)) = a - tau * log10(s) across s in [2, 500]
    const fitPts = bins.filter((b) => b.sCenter >= 2 && b.sCenter <= 600 && b.count >= 2);
    let tau = 1.22;
    let intercept = 0;
    if (fitPts.length >= 3) {
      let sx = 0;
      let sy = 0;
      let sxx = 0;
      let sxy = 0;
      for (const p of fitPts) {
        const lx = Math.log10(p.sCenter);
        const ly = Math.log10(p.probDensity);
        sx += lx;
        sy += ly;
        sxx += lx * lx;
        sxy += lx * ly;
      }
      const n = fitPts.length;
      const denom = n * sxx - sx * sx;
      if (Math.abs(denom) > 1e-9) {
        const slope = (n * sxy - sx * sy) / denom;
        tau = -slope;
        intercept = (sy - slope * sx) / n;
      }
    }

    return { bins, tau, intercept, totalRecorded };
  };

  // Continuous simulation loop
  useEffect(() => {
    if (!isRunning) return;
    let rafId = 0;
    let frameTick = 0;

    const stepLoop = () => {
      const st = stateRef.current;
      for (let i = 0; i < dropsPerFrame; i++) {
        const dx = dropMode === 'center' ? Math.floor(st.size / 2) : Math.floor(Math.random() * st.size);
        const dy = dropMode === 'center' ? Math.floor(st.size / 2) : Math.floor(Math.random() * st.size);
        const res = runSingleDrop(st.grid, st.size, dx, dy, st.lastAvalancheMask);
        st.totalDrops += 1;
        if (res.topplings > 0) {
          st.avalancheCount += 1;
          st.lastAvalancheSize = res.topplings;
          st.lastAvalancheArea = res.area;
          if (res.topplings > st.maxAvalancheSize) st.maxAvalancheSize = res.topplings;
          if (res.topplings <= MAX_HIST_S) st.histogram[res.topplings] += 1;
          else st.overflowCount += 1;
        }
      }
      frameTick++;
      if (frameTick % 4 === 0) {
        setStatsVersion((v) => v + 1);
      }
      rafId = requestAnimationFrame(stepLoop);
    };

    rafId = requestAnimationFrame(stepLoop);
    return () => cancelAnimationFrame(rafId);
  }, [isRunning, dropsPerFrame, dropMode]);

  // Render Grid Canvas & Log-Log Power-Law Canvas whenever statsVersion updates
  useEffect(() => {
    const st = stateRef.current;
    const gridCanvas = gridCanvasRef.current;
    if (gridCanvas) {
      const ctx = gridCanvas.getContext('2d');
      if (ctx) {
        const w = gridCanvas.width;
        const h = gridCanvas.height;
        ctx.fillStyle = '#070b14';
        ctx.fillRect(0, 0, w, h);

        const pad = 28;
        const boardSize = Math.min(w - pad * 2, h - 46);
        const originX = (w - boardSize) / 2;
        const originY = 28;
        const cell = boardSize / st.size;

        // Color palette for z = 0, 1, 2, 3 (and critical z >= 4 highlight)
        const colors = ['#0f172a', '#1e3a8a', '#0ea5e9', '#fbbf24'];

        for (let r = 0; r < st.size; r++) {
          for (let c = 0; c < st.size; c++) {
            const idx = r * st.size + c;
            const z = st.grid[idx];
            const inLastAvalanche = st.lastAvalancheMask[idx] === 1;

            ctx.fillStyle = z >= 4 ? '#f43f5e' : colors[z];
            const x = originX + c * cell;
            const y = originY + r * cell;
            ctx.fillRect(x, y, Math.ceil(cell), Math.ceil(cell));

            if (inLastAvalanche && st.lastAvalancheSize > 4) {
              ctx.fillStyle = 'rgba(244, 63, 94, 0.42)';
              ctx.fillRect(x, y, Math.ceil(cell), Math.ceil(cell));
            }
          }
        }

        // Open absorbing boundary outline
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.2;
        ctx.strokeRect(originX - 1, originY - 1, boardSize + 2, boardSize + 2);
        ctx.setLineDash([]);

        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 11px monospace';
        ctx.fillText(`2D BTW 沙堆 (${st.size}×${st.size} 格 · z_c = 4 · 開放邊界吸沙)`, originX, 18);

        // Legend bar at bottom
        const ly = originY + boardSize + 14;
        const legendItems = [
          { label: 'z=0', color: '#0f172a' },
          { label: 'z=1', color: '#1e3a8a' },
          { label: 'z=2', color: '#0ea5e9' },
          { label: 'z=3 (臨界)', color: '#fbbf24' },
          { label: '近期雪崩軌跡', color: '#f43f5e' },
        ];
        let lx = originX;
        ctx.font = '10px monospace';
        legendItems.forEach((item) => {
          ctx.fillStyle = item.color;
          ctx.fillRect(lx, ly - 8, 9, 9);
          ctx.strokeStyle = '#475569';
          ctx.strokeRect(lx, ly - 8, 9, 9);
          ctx.fillStyle = '#94a3b8';
          ctx.fillText(item.label, lx + 13, ly);
          lx += item.label.length * 8 + 26;
        });
      }
    }

    const plotCanvas = logPlotCanvasRef.current;
    if (plotCanvas) {
      const ctx = plotCanvas.getContext('2d');
      if (ctx) {
        const w = plotCanvas.width;
        const h = plotCanvas.height;
        ctx.fillStyle = '#070b14';
        ctx.fillRect(0, 0, w, h);

        const padL = 54;
        const padR = 20;
        const padT = 32;
        const padB = 42;
        const plotW = w - padL - padR;
        const plotH = h - padT - padB;

        const { bins, tau, intercept, totalRecorded } = computeLogBins(st.histogram);

        const xMinLog = 0; // s = 1
        const xMaxLog = 4.2; // s ~ 15,800
        const yMinLog = -6.0;
        const yMaxLog = 0.0;

        const xForS = (s: number) =>
          padL + ((Math.log10(Math.max(1, s)) - xMinLog) / (xMaxLog - xMinLog)) * plotW;
        const yForP = (p: number) => {
          const lg = Math.max(yMinLog, Math.min(yMaxLog, Math.log10(Math.max(1e-7, p))));
          return padT + plotH - ((lg - yMinLog) / (yMaxLog - yMinLog)) * plotH;
        };

        // Grid
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.lineWidth = 1;
        [-5, -4, -3, -2, -1, 0].forEach((exp) => {
          const py = yForP(Math.pow(10, exp));
          ctx.beginPath();
          ctx.moveTo(padL, py);
          ctx.lineTo(w - padR, py);
          ctx.stroke();

          ctx.fillStyle = '#64748b';
          ctx.font = '10px monospace';
          ctx.textAlign = 'right';
          ctx.fillText(`10^${exp}`, padL - 6, py + 3);
        });
        [0, 1, 2, 3, 4].forEach((exp) => {
          const px = xForS(Math.pow(10, exp));
          ctx.beginPath();
          ctx.moveTo(px, padT);
          ctx.lineTo(px, h - padB);
          ctx.stroke();

          ctx.fillStyle = '#94a3b8';
          ctx.font = '10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`10^${exp}`, px, h - padB + 15);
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

        // Fitted Power-Law Line P(s) ~ s^-tau
        if (bins.length >= 3) {
          ctx.save();
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
          ctx.setLineDash([5, 4]);
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          const s1 = 1.5;
          const s2 = Math.min(st.size * st.size * 1.2, 4000);
          const p1 = Math.pow(10, intercept - tau * Math.log10(s1));
          const p2 = Math.pow(10, intercept - tau * Math.log10(s2));
          ctx.moveTo(xForS(s1), yForP(p1));
          ctx.lineTo(xForS(s2), yForP(p2));
          ctx.stroke();
          ctx.restore();
        }

        // Empirical log-binned curve & scatter points
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        bins.forEach((b, idx) => {
          const px = xForS(b.sCenter);
          const py = yForP(b.probDensity);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();

        bins.forEach((b) => {
          const px = xForS(b.sCenter);
          const py = yForP(b.probDensity);
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(px, py, 3.2, 0, Math.PI * 2);
          ctx.fill();
        });

        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 11px monospace';
        ctx.fillText(
          `即時雪崩冪律分佈 P(s) ∝ s⁻τ（實測 τ ≈ ${tau.toFixed(2)} · 樣本 ${totalRecorded.toLocaleString()}）`,
          padL + 4,
          18
        );

        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('雪崩總崩塌次數 s (log₁₀ s)', padL + plotW / 2, h - 8);
        ctx.textAlign = 'left';

        let totalGrains = 0;
        for (let i = 0; i < st.grid.length; i++) totalGrains += st.grid[i];
        setKpi({
          totalDrops: st.totalDrops,
          avalancheCount: st.avalancheCount,
          avgHeight: totalGrains / st.grid.length,
          lastAvalancheSize: st.lastAvalancheSize,
          lastAvalancheArea: st.lastAvalancheArea,
          maxAvalancheSize: st.maxAvalancheSize,
          tau,
        });
      }
    }
  }, [statsVersion, gridSize]);

  return (
    <div className="my-8 w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3 sm:p-5 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-400 animate-pulse" />
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-amber-300">
              統計物理細胞自動機 · BTW 自組織臨界性 (SOC)
            </span>
          </div>
          <h3 className="mt-1 font-serif text-base sm:text-lg font-bold text-slate-100">
            二維 Abelian 沙堆崩塌與即時冪律分佈 P(s) ∝ s⁻τ 模擬器
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            無需手動微調任何外部旋鈕，僅憑「累積 ≥ 4 即向四鄰居崩塌、開放邊界流失」規則，系統即自動鎖定臨界態
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsRunning((v) => !v)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              isRunning
                ? 'bg-amber-600 text-white hover:bg-amber-500'
                : 'bg-emerald-600 text-white hover:bg-emerald-500'
            }`}
          >
            {isRunning ? '⏸ 暫停撒沙' : '▶ 繼續撒沙'}
          </button>
          <button
            type="button"
            onClick={() => triggerManualDrops(1)}
            className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
          >
            ＋1 粒沙
          </button>
          <button
            type="button"
            onClick={() => resetSandpile(gridSize, 300)}
            className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
          >
            ↺ 重置沙堆
          </button>
        </div>
      </div>

      {/* Dual Canvases */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={gridCanvasRef} width={480} height={360} className="w-full h-auto block rounded-lg" />
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={logPlotCanvasRef} width={520} height={360} className="w-full h-auto block rounded-lg" />
        </div>
      </div>

      {/* Controls */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Slider 1: Drops per frame */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">每幀撒沙速率</span>
            <span className="font-mono font-bold text-amber-400 shrink-0">
              {dropsPerFrame} 粒/幀
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={40}
            step={1}
            value={dropsPerFrame}
            onChange={(e) => setDropsPerFrame(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-amber-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>1 粒 (細看雪崩)</span>
            <span>40 粒 (快速累積冪律)</span>
          </div>
        </div>

        {/* Drop mode selector */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">落沙位置策略</span>
            <span className="font-mono text-sky-300">{dropMode === 'random' ? '全域隨機' : '中心定點'}</span>
          </div>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => setDropMode('random')}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
                dropMode === 'random'
                  ? 'bg-sky-600 text-white'
                  : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              隨機灑落
            </button>
            <button
              type="button"
              onClick={() => setDropMode('center')}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
                dropMode === 'center'
                  ? 'bg-sky-600 text-white'
                  : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              正中央滴落
            </button>
          </div>
          <div className="mt-1 text-[10px] text-slate-500">
            隨機灑落呈現真實統計分佈；中心滴落突顯分形幾何
          </div>
        </div>

        {/* Lattice size selector */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">晶格尺度 L×L</span>
            <span className="font-mono text-emerald-300">{gridSize}×{gridSize}</span>
          </div>
          <div className="mt-2 flex gap-2">
            {([29, 41, 55] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => handleSizeChange(sz)}
                className={`flex-1 rounded-lg py-1.5 text-xs font-mono font-bold transition cursor-pointer ${
                  gridSize === sz
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {sz}×{sz}
              </button>
            ))}
          </div>
          <div className="mt-1 text-[10px] text-slate-500">
            更大晶格可延後有限尺度截斷（Cutoff）
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">累積撒沙總粒數</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-amber-300">
            {kpi.totalDrops.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-500">
            已觸發 {kpi.avalancheCount.toLocaleString()} 次雪崩
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">平均沙堆高度 z̄</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-sky-400">
            {kpi.avgHeight.toFixed(3)}
          </div>
          <div className="text-[10px] text-slate-500">
            2D BTW 臨界穩態理論值 ≈ 2.125
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">最近／最大雪崩 s</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-rose-400">
            {kpi.lastAvalancheSize} / {kpi.maxAvalancheSize.toLocaleString()}
          </div>
          <div className="text-[10px] text-slate-500">
            最近影響面積：{kpi.lastAvalancheArea} 格
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">實測冪律指數 τ</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-emerald-400">
            τ ≈ {kpi.tau.toFixed(2)}
          </div>
          <div className="text-[10px] text-slate-500">
            2D BTW 有限尺度有效指數約 1.2–1.3
          </div>
        </div>
      </div>

      {/* Scientific Caveat Box */}
      <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200/90 space-y-1">
        <div className="font-bold text-amber-300">
          模型簡化與統計尺度邊界說明
        </div>
        <p className="leading-relaxed">
          本模擬器執行真正的離散二維 Abelian Bak–Tang–Wiesenfeld（BTW）細胞自動機（門檻 z_c = 4，開放邊界吸收沙粒）。需特別說明：有限晶格（29×29 至 55×55）在極大雪崩處會出現受系統邊長 L 限制的指數截斷（Finite-size Cutoff）；此外，真實天然砂礫堆因摩擦慣性與滾動角滯後往往表現為準週期大崩塌而非純粹 BTW 冪律，BTW 模型的真正價值在於揭示「緩慢驅動、快速耗散、門檻觸發」系統如何無需調參便湧現無尺度統計律。
        </p>
      </div>
    </div>
  );
};
