import React, { useEffect, useRef, useState } from 'react';

const N_MASSES = 32;
const M_MODES = N_MASSES + 1; // 33
const DT_VERLET = 0.04;
const MAX_HISTORY_POINTS = 320;

interface ModeHistoryPoint {
  t: number;
  e1: number;
  e2: number;
  e3: number;
  e4: number;
}

interface ChainSimState {
  x: Float64Array; // 長度 N_MASSES + 2 (x[0] = x[N+1] = 0 固定端)
  v: Float64Array;
  a: Float64Array;
  time: number;
  initialEnergy: number;
  totalEnergy: number;
  modeFractions: Float64Array; // k = 1..N_MASSES 佔總能量比例
  peakRecurrenceE1: number;
  peakRecurrenceTime: number;
  minE1Seen: number;
  history: ModeHistoryPoint[];
}

function computeAccelerations(
  x: Float64Array,
  a: Float64Array,
  alpha: number,
  beta: number
): void {
  for (let j = 1; j <= N_MASSES; j++) {
    const dr = x[j + 1] - x[j];
    const dl = x[j] - x[j - 1];
    a[j] =
      dr -
      dl +
      alpha * (dr * dr - dl * dl) +
      beta * (dr * dr * dr - dl * dl * dl);
  }
}

function measureModesAndEnergy(
  x: Float64Array,
  v: Float64Array,
  alpha: number,
  beta: number
): { totalEnergy: number; modeFractions: Float64Array } {
  let totalEnergy = 0;
  for (let j = 1; j <= N_MASSES + 1; j++) {
    const d = x[j] - x[j - 1];
    totalEnergy += 0.5 * d * d + (alpha / 3) * d * d * d + (beta / 4) * d * d * d * d;
  }
  for (let j = 1; j <= N_MASSES; j++) {
    totalEnergy += 0.5 * v[j] * v[j];
  }

  const modeFractions = new Float64Array(N_MASSES);
  const norm = Math.sqrt(2 / M_MODES);
  const denom = Math.max(1e-12, totalEnergy);

  for (let k = 1; k <= N_MASSES; k++) {
    let q = 0;
    let qd = 0;
    const factor = (Math.PI * k) / M_MODES;
    for (let j = 1; j <= N_MASSES; j++) {
      const s = Math.sin(factor * j);
      q += x[j] * s;
      qd += v[j] * s;
    }
    q *= norm;
    qd *= norm;
    const omega = 2 * Math.sin((Math.PI * k) / (2 * M_MODES));
    const ek = 0.5 * (qd * qd + omega * omega * q * q);
    modeFractions[k - 1] = ek / denom;
  }

  return { totalEnergy, modeFractions };
}

function createInitialChain(alpha: number, beta: number, amp: number): ChainSimState {
  const x = new Float64Array(N_MASSES + 2);
  const v = new Float64Array(N_MASSES + 2);
  const a = new Float64Array(N_MASSES + 2);

  for (let j = 1; j <= N_MASSES; j++) {
    x[j] = amp * Math.sin((Math.PI * j) / M_MODES);
  }
  computeAccelerations(x, a, alpha, beta);
  const { totalEnergy, modeFractions } = measureModesAndEnergy(x, v, alpha, beta);

  return {
    x,
    v,
    a,
    time: 0,
    initialEnergy: totalEnergy,
    totalEnergy,
    modeFractions,
    peakRecurrenceE1: 0,
    peakRecurrenceTime: 0,
    minE1Seen: modeFractions[0],
    history: [
      {
        t: 0,
        e1: modeFractions[0],
        e2: modeFractions[1],
        e3: modeFractions[2],
        e4: modeFractions[3],
      },
    ],
  };
}

function advanceVerletSteps(
  st: ChainSimState,
  steps: number,
  alpha: number,
  beta: number
): void {
  const halfDt = 0.5 * DT_VERLET;
  for (let s = 0; s < steps; s++) {
    for (let j = 1; j <= N_MASSES; j++) {
      st.v[j] += halfDt * st.a[j];
      st.x[j] += DT_VERLET * st.v[j];
    }
    computeAccelerations(st.x, st.a, alpha, beta);
    for (let j = 1; j <= N_MASSES; j++) {
      st.v[j] += halfDt * st.a[j];
    }
    st.time += DT_VERLET;
  }

  const { totalEnergy, modeFractions } = measureModesAndEnergy(st.x, st.v, alpha, beta);
  st.totalEnergy = totalEnergy;
  st.modeFractions = modeFractions;

  const e1 = modeFractions[0];
  if (e1 < st.minE1Seen) st.minE1Seen = e1;
  if (st.time > 400 && st.minE1Seen < 0.35 && e1 > st.peakRecurrenceE1) {
    st.peakRecurrenceE1 = e1;
    st.peakRecurrenceTime = st.time;
  }

  const lastHist = st.history[st.history.length - 1];
  if (!lastHist || st.time - lastHist.t >= 38) {
    st.history.push({
      t: st.time,
      e1: modeFractions[0],
      e2: modeFractions[1],
      e3: modeFractions[2],
      e4: modeFractions[3],
    });
    if (st.history.length > MAX_HISTORY_POINTS) {
      st.history.shift();
    }
  }
}

interface ChainSnapshot {
  time: number;
  e1Pct: number;
  e2Pct: number;
  e3Pct: number;
  e4Pct: number;
  peakE1Pct: number;
  peakTime: number;
  energyDrift: number;
  highModesPct: number;
}

function computeChainSnapshot(st: ChainSimState): ChainSnapshot {
  const energyDrift =
    Math.abs(st.totalEnergy - st.initialEnergy) / Math.max(1e-12, st.initialEnergy);
  let highModesPct = 0;
  for (let k = 16; k < N_MASSES; k++) {
    highModesPct += st.modeFractions[k] * 100;
  }
  return {
    time: st.time,
    e1Pct: st.modeFractions[0] * 100,
    e2Pct: st.modeFractions[1] * 100,
    e3Pct: st.modeFractions[2] * 100,
    e4Pct: st.modeFractions[3] * 100,
    peakE1Pct: st.peakRecurrenceE1 * 100,
    peakTime: st.peakRecurrenceTime,
    energyDrift,
    highModesPct,
  };
}

export const FputRecurrenceSimulator: React.FC = () => {
  const [alpha, setAlpha] = useState<number>(0.25);
  const [beta, setBeta] = useState<number>(0.0);
  const [amp, setAmp] = useState<number>(1.0);
  const [speedMult, setSpeedMult] = useState<number>(2); // 1: 正常, 2: 中速, 4: 極速掃描回歸
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [snapshot, setSnapshot] = useState<ChainSnapshot>(() => ({
    time: 0,
    e1Pct: 100,
    e2Pct: 0,
    e3Pct: 0,
    e4Pct: 0,
    peakE1Pct: 0,
    peakTime: 0,
    energyDrift: 0,
    highModesPct: 0,
  }));

  const simRef = useRef<ChainSimState>(createInitialChain(0.25, 0.0, 1.0));
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const resetChain = (nextAlpha = alpha, nextBeta = beta, nextAmp = amp) => {
    const fresh = createInitialChain(nextAlpha, nextBeta, nextAmp);
    simRef.current = fresh;
    setSnapshot(computeChainSnapshot(fresh));
  };

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      const stepsPerFrame = speedMult === 1 ? 250 : speedMult === 2 ? 600 : 1200;
      advanceVerletSteps(simRef.current, stepsPerFrame, alpha, beta);
      setSnapshot(computeChainSnapshot(simRef.current));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, alpha, beta, speedMult]);

  useEffect(() => {
    void snapshot.time;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const st = simRef.current;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#020617');
    bg.addColorStop(1, '#091122');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // ─── 頂部區域：32 質點彈簧鏈即時實空間波形 x_j(t) ───
    const topX = 48;
    const topY = 34;
    const topW = W - 74;
    const topH = 98;
    const topMidY = topY + topH / 2;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.strokeRect(topX, topY, topW, topH);

    // 平衡基準線
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.beginPath();
    ctx.moveTo(topX, topMidY);
    ctx.lineTo(topX + topW, topMidY);
    ctx.stroke();

    // 繪製初始 k=1 正弦波虛線參考
    const yScale = (topH * 0.4) / Math.max(0.8, amp * 1.15);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let j = 0; j <= M_MODES; j++) {
      const px = topX + (j / M_MODES) * topW;
      const py = topMidY - amp * Math.sin((Math.PI * j) / M_MODES) * yScale;
      if (j === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // 繪製即時質點連線與 32 顆珠子
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let j = 0; j <= M_MODES; j++) {
      const px = topX + (j / M_MODES) * topW;
      const py = topMidY - st.x[j] * yScale;
      if (j === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    for (let j = 1; j <= N_MASSES; j++) {
      const px = topX + (j / M_MODES) * topW;
      const py = topMidY - st.x[j] * yScale;
      ctx.fillStyle = j % 4 === 0 ? '#34d399' : '#7dd3fc';
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('A. 32 質點非線性彈簧鏈即時位移波形 x_j(t)（虛線為初始 k=1 正弦波）', topX, topY - 12);

    // ─── 左下圖：前四階簡正模能量佔比時間演化 E_k(t) / E_tot ───
    const lx = 48;
    const ly = 166;
    const lw = 486;
    const lh = H - ly - 44;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const gy = ly + (g / 4) * lh;
      ctx.beginPath();
      ctx.moveTo(lx, gy);
      ctx.lineTo(lx + lw, gy);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.strokeRect(lx, ly, lw, lh);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('B. 前四階簡正模態能量演化 E_k(t) / E_tot', lx, ly - 12);

    const tStart = st.history[0]?.t ?? 0;
    const tEnd = Math.max(tStart + 4000, st.time);
    const tSpan = tEnd - tStart;

    const drawModeCurve = (key: 'e1' | 'e2' | 'e3' | 'e4', color: string, width: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      st.history.forEach((pt, idx) => {
        const px = lx + ((pt.t - tStart) / tSpan) * lw;
        const py = ly + lh - Math.max(0, Math.min(1, pt[key])) * lh;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    };

    drawModeCurve('e4', '#c084fc', 1.6);
    drawModeCurve('e3', '#fb7185', 1.9);
    drawModeCurve('e2', '#fbbf24', 2.2);
    drawModeCurve('e1', '#34d399', 2.8);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('100%', lx - 5, ly + 8);
    ctx.fillText('50%', lx - 5, ly + lh / 2 + 4);
    ctx.fillText('0%', lx - 5, ly + lh + 4);

    ctx.textAlign = 'center';
    ctx.fillText(`${tStart.toFixed(0)}`, lx, ly + lh + 16);
    ctx.fillText(`${((tStart + tEnd) / 2).toFixed(0)}`, lx + lw / 2, ly + lh + 16);
    ctx.fillText(`${tEnd.toFixed(0)}`, lx + lw, ly + lh + 16);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`無因次時間 t (當前 t = ${st.time.toFixed(0)})`, lx + lw / 2, H - 12);

    // 圖例
    ctx.textAlign = 'left';
    ctx.fillStyle = '#34d399';
    ctx.fillText('━ E₁', lx + 10, ly + 16);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('━ E₂', lx + 50, ly + 16);
    ctx.fillStyle = '#fb7185';
    ctx.fillText('━ E₃', lx + 90, ly + 16);
    ctx.fillStyle = '#c084fc';
    ctx.fillText('━ E₄', lx + 130, ly + 16);

    // ─── 右下圖：32 階模態能量分布條圖 vs 熱平衡均分線 (1/32) ───
    const rx = 576;
    const ry = 166;
    const rw = W - rx - 24;
    const rh = H - ry - 44;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.strokeRect(rx, ry, rw, rh);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('C. 全部 32 階模態瞬時分佈', rx, ry - 12);

    // 1/32 熱平衡能量均分線 (3.125%)
    const equipFrac = 1 / N_MASSES;
    const eqY = ry + rh - Math.sqrt(equipFrac) * rh;
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.75)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(rx, eqY);
    ctx.lineTo(rx + rw, eqY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#fda4af';
    ctx.font = '10px sans-serif';
    ctx.fillText('均分熱平衡線 1/32 (3.1%)', rx + 8, eqY - 5);

    const barW = rw / N_MASSES;
    for (let k = 0; k < N_MASSES; k++) {
      // 以平方根尺度凸顯高階小能量模態是否被激發
      const frac = Math.max(0, Math.min(1, st.modeFractions[k]));
      const barH = Math.sqrt(frac) * rh;
      ctx.fillStyle = k === 0 ? '#34d399' : k < 5 ? '#38bdf8' : '#f59e0b';
      ctx.fillRect(rx + k * barW + 1, ry + rh - barH, Math.max(2, barW - 2), barH);
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('k = 1', rx + barW * 1.5, ry + rh + 16);
    ctx.fillText('k = 16', rx + rw / 2, ry + rh + 16);
    ctx.fillText('k = 32', rx + rw - barW * 1.5, ry + rh + 16);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('簡正模態階數 k（縱軸採 √E 尺度）', rx + rw / 2, H - 12);
  }, [snapshot.time, amp]);

  const regimeBadge =
    alpha < 0.03 && beta < 0.03
      ? '線性簡諧鏈：模態完全獨立'
      : snapshot.highModesPct < 3.0
        ? 'FPUT 準週期回歸區：能量拒絕均分熱化'
        : '超越隨機性門檻：邁向 KAM 混沌均分熱化';

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-emerald-300">
              費米－烏拉姆－帕斯塔－清戈（FPUT）非線性彈簧鏈模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Velocity Verlet 辛積分器實時求解 32 質點鏈，重現 MANIAC I 上的能量回歸奇蹟與熱化門檻
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              snapshot.highModesPct < 3.0
                ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
                : 'border-rose-500/45 bg-rose-950/60 text-rose-300'
            }`}
          >
            {regimeBadge}
          </span>
        </div>

        {/* 預設按鈕列 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setAlpha(0.25);
              setBeta(0.0);
              setAmp(1.0);
              setSpeedMult(4);
              resetChain(0.25, 0.0, 1.0);
              setIsPlaying(true);
            }}
            className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1.5 font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            經典 1955 α-FPUT (α=0.25)
          </button>
          <button
            type="button"
            onClick={() => {
              setAlpha(0.45);
              setBeta(0.0);
              setAmp(1.0);
              setSpeedMult(2);
              resetChain(0.45, 0.0, 1.0);
              setIsPlaying(true);
            }}
            className="rounded-lg border border-sky-500/40 bg-sky-950/40 px-2.5 py-1.5 font-medium text-sky-300 hover:bg-sky-900/50"
          >
            加速回歸觀測 (α=0.45)
          </button>
          <button
            type="button"
            onClick={() => {
              setAlpha(1.8);
              setBeta(1.5);
              setAmp(2.6);
              setSpeedMult(2);
              resetChain(1.8, 1.5, 2.6);
              setIsPlaying(true);
            }}
            className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-1.5 font-medium text-rose-300 hover:bg-rose-900/50"
          >
            強非線性混沌熱化 (均分極限)
          </button>
          <button
            type="button"
            onClick={() => {
              setAlpha(0.0);
              setBeta(0.0);
              setAmp(1.0);
              setSpeedMult(1);
              resetChain(0.0, 0.0, 1.0);
              setIsPlaying(true);
            }}
            className="rounded-lg border border-slate-600 bg-slate-950 px-2.5 py-1.5 font-medium text-slate-300 hover:bg-slate-800"
          >
            純線性簡諧鏈 (α=0)
          </button>
          <button
            type="button"
            onClick={() => {
              advanceVerletSteps(simRef.current, 60000, alpha, beta);
              setSnapshot(computeChainSnapshot(simRef.current));
            }}
            className="rounded-lg border border-amber-500/40 bg-amber-950/40 px-2.5 py-1.5 font-medium text-amber-300 hover:bg-amber-900/50"
          >
            ⏩ 快進 +2400 時間單位
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="rounded-lg border border-cyan-500/50 bg-cyan-950/50 px-2.5 py-1.5 font-semibold text-cyan-300 hover:bg-cyan-900/50"
          >
            {isPlaying ? '⏸ 暫停積分' : '▶ 繼續積分'}
          </button>
          <button
            type="button"
            onClick={() => resetChain(alpha, beta, amp)}
            className="rounded-lg border border-slate-600 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
          >
            ↺ 重設 t = 0
          </button>
        </div>
      </div>

      {/* 主畫布 */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
        <canvas
          ref={canvasRef}
          width={920}
          height={430}
          className="block w-full h-auto rounded-lg"
        />
      </div>

      {/* 指標卡 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">第一模態 E₁ / E_tot</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {snapshot.e1Pct.toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">已觀測回歸峰值 E₁</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {snapshot.peakE1Pct > 0
              ? `${snapshot.peakE1Pct.toFixed(1)}% @ t=${snapshot.peakTime.toFixed(0)}`
              : '等待回歸中…'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">高階模態 (k≥17) 佔比</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-rose-300">
            {snapshot.highModesPct.toFixed(2)}%
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">辛積分總能量相對飄移</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            {(snapshot.energyDrift * 100).toFixed(4)}%
          </div>
        </div>
      </div>

      {/* 滑桿控制 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">二次非線性係數 α</span>
            <span className="font-mono font-bold text-emerald-300">{alpha.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.0}
            max={1.8}
            step={0.05}
            value={alpha}
            onChange={(e) => {
              const nextA = parseFloat(e.target.value);
              const safeBeta = nextA > 1.0 && beta < 0.8 ? 0.8 : beta;
              setAlpha(nextA);
              if (safeBeta !== beta) setBeta(safeBeta);
              resetChain(nextA, safeBeta, amp);
            }}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.00 (線性)</span>
            <span>0.25 (FPUT 原設定)</span>
            <span>1.80</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">初始 k=1 波幅 A</span>
            <span className="font-mono font-bold text-sky-300">{amp.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.6}
            step={0.1}
            value={amp}
            onChange={(e) => {
              const nextAmp = parseFloat(e.target.value);
              const safeBeta = alpha > 1.0 && nextAmp > 1.6 && beta < 1.0 ? 1.0 : beta;
              setAmp(nextAmp);
              if (safeBeta !== beta) setBeta(safeBeta);
              resetChain(alpha, safeBeta, nextAmp);
            }}
            className="mt-2 w-full accent-sky-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.50 (低能量)</span>
            <span>1.00</span>
            <span>2.60 (高能量)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">四次穩定項 β ／ 模擬倍速</span>
            <span className="font-mono font-bold text-amber-300">
              β={beta.toFixed(1)} · {speedMult}×
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="range"
              min={0.0}
              max={2.0}
              step={0.1}
              value={beta}
              onChange={(e) => {
                const nextB = parseFloat(e.target.value);
                setBeta(nextB);
                resetChain(alpha, nextB, amp);
              }}
              className="w-full accent-amber-500"
            />
            <button
              type="button"
              onClick={() => setSpeedMult((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
              className="shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-amber-300 hover:bg-slate-800"
            >
              {speedMult}×
            </button>
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>β=0 (純 α-FPUT)</span>
            <span>β&gt;0 (防止三次位勢逃逸)</span>
          </div>
        </div>
      </div>

      {/* 模型邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：本模擬器採 32 顆等質量質點、兩端固定邊界條件（x₀=x₃₃=0）與時間步長 Δt=0.04 之二階 Velocity Verlet 辛積分法；純三次項 α-FPUT 位勢在極大振幅下無下界，故高能量熱化預設與強非線性滑桿會自動搭配四次穩定項 β 確保位勢有界。
        </p>
      </div>
    </div>
  );
};
