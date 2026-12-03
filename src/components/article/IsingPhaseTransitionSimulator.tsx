import React, { useEffect, useRef, useState } from 'react';

const LATTICE_SIZE = 48;
const NUM_SPINS = LATTICE_SIZE * LATTICE_SIZE;
const TC_EXACT = 2 / Math.log(1 + Math.SQRT2); // ~2.26918531421
const INITIAL_SEED = 19440215;

export type IsingDimension = '2d' | '1d';

interface PhasePoint {
  temp: number;
  absMag: number;
  dim: IsingDimension;
}

interface IsingSimState {
  spins: Int8Array;
  dim: IsingDimension;
  temp: number;
  field: number;
  sweeps: number;
  mag: number;
  absMag: number;
  energyPerSpin: number;
  susceptibility: number;
  mWindow: number[];
  curvePoints: PhasePoint[];
  rngState: number;
}

interface IsingSnapshot {
  temp: number;
  field: number;
  dim: IsingDimension;
  sweeps: number;
  mag: number;
  absMag: number;
  energyPerSpin: number;
  susceptibility: number;
  onsagerExact: number;
  tick: number;
}

function nextRandom(state: number): [number, number] {
  let t = (state + 0x6d2b79f5) | 0;
  let r = Math.imul(t ^ (t >>> 15), t | 1);
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
  const val = ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  return [t >>> 0, val];
}

function onsagerMagnetization(temp: number): number {
  if (temp >= TC_EXACT || temp <= 0) return 0;
  const s = Math.sinh(2 / temp);
  const inner = 1 - Math.pow(s, -4);
  return inner > 0 ? Math.pow(inner, 0.125) : 0;
}

function measureLattice(st: IsingSimState): {
  mag: number;
  energyPerSpin: number;
} {
  const { spins, dim, field } = st;
  let sumM = 0;
  let sumBond = 0;

  if (dim === '2d') {
    for (let r = 0; r < LATTICE_SIZE; r++) {
      const rNext = r + 1 === LATTICE_SIZE ? 0 : r + 1;
      const rowOffset = r * LATTICE_SIZE;
      const nextRowOffset = rNext * LATTICE_SIZE;
      for (let c = 0; c < LATTICE_SIZE; c++) {
        const cNext = c + 1 === LATTICE_SIZE ? 0 : c + 1;
        const s = spins[rowOffset + c];
        sumM += s;
        sumBond += s * (spins[rowOffset + cNext] + spins[nextRowOffset + c]);
      }
    }
  } else {
    for (let r = 0; r < LATTICE_SIZE; r++) {
      const rowOffset = r * LATTICE_SIZE;
      for (let c = 0; c < LATTICE_SIZE; c++) {
        const cNext = c + 1 === LATTICE_SIZE ? 0 : c + 1;
        const s = spins[rowOffset + c];
        sumM += s;
        sumBond += s * spins[rowOffset + cNext];
      }
    }
  }

  const mag = sumM / NUM_SPINS;
  const energyPerSpin = (-sumBond - field * sumM) / NUM_SPINS;
  return { mag, energyPerSpin };
}

function runMetropolisSweeps(
  st: IsingSimState,
  sweepCount: number,
  recordFromSweep: number
): void {
  const { spins, dim, temp, field } = st;
  const invT = 1 / Math.max(0.05, temp);
  let rng = st.rngState >>> 0;

  // Precompute acceptance probabilities:
  // 2D neighbor sums in {-4, -2, 0, +2, +4} -> index (nnSum + 4) >> 1 in {0..4}
  // 1D neighbor sums in {-2, 0, +2} -> index (nnSum + 2) >> 1 in {0..2}
  const probPos = new Float64Array(5);
  const probNeg = new Float64Array(5);
  if (dim === '2d') {
    for (let k = 0; k < 5; k++) {
      const nnSum = k * 2 - 4;
      const dEPos = 2 * (nnSum + field);
      const dENeg = -2 * (nnSum + field);
      probPos[k] = dEPos <= 0 ? 1 : Math.exp(-dEPos * invT);
      probNeg[k] = dENeg <= 0 ? 1 : Math.exp(-dENeg * invT);
    }
  } else {
    for (let k = 0; k < 3; k++) {
      const nnSum = k * 2 - 2;
      const dEPos = 2 * (nnSum + field);
      const dENeg = -2 * (nnSum + field);
      probPos[k] = dEPos <= 0 ? 1 : Math.exp(-dEPos * invT);
      probNeg[k] = dENeg <= 0 ? 1 : Math.exp(-dENeg * invT);
    }
  }

  for (let sweep = 0; sweep < sweepCount; sweep++) {
    if (dim === '2d') {
      for (let parity = 0; parity < 2; parity++) {
        for (let r = 0; r < LATTICE_SIZE; r++) {
          const rUp = r === 0 ? LATTICE_SIZE - 1 : r - 1;
          const rDn = r + 1 === LATTICE_SIZE ? 0 : r + 1;
          const rowOff = r * LATTICE_SIZE;
          const upOff = rUp * LATTICE_SIZE;
          const dnOff = rDn * LATTICE_SIZE;
          const cStart = (r + parity) & 1;
          for (let c = cStart; c < LATTICE_SIZE; c += 2) {
            const cLt = c === 0 ? LATTICE_SIZE - 1 : c - 1;
            const cRt = c + 1 === LATTICE_SIZE ? 0 : c + 1;
            const idx = rowOff + c;
            const s = spins[idx];
            const nn =
              spins[upOff + c] + spins[dnOff + c] + spins[rowOff + cLt] + spins[rowOff + cRt];
            const p = s === 1 ? probPos[(nn + 4) >> 1] : probNeg[(nn + 4) >> 1];
            if (p >= 1) {
              spins[idx] = -s;
            } else {
              const [nextRng, u] = nextRandom(rng);
              rng = nextRng;
              if (u < p) spins[idx] = -s;
            }
          }
        }
      }
    } else {
      for (let parity = 0; parity < 2; parity++) {
        for (let r = 0; r < LATTICE_SIZE; r++) {
          const rowOff = r * LATTICE_SIZE;
          for (let c = parity; c < LATTICE_SIZE; c += 2) {
            const cLt = c === 0 ? LATTICE_SIZE - 1 : c - 1;
            const cRt = c + 1 === LATTICE_SIZE ? 0 : c + 1;
            const idx = rowOff + c;
            const s = spins[idx];
            const nn = spins[rowOff + cLt] + spins[rowOff + cRt];
            const p = s === 1 ? probPos[(nn + 2) >> 1] : probNeg[(nn + 2) >> 1];
            if (p >= 1) {
              spins[idx] = -s;
            } else {
              const [nextRng, u] = nextRandom(rng);
              rng = nextRng;
              if (u < p) spins[idx] = -s;
            }
          }
        }
      }
    }

    st.sweeps += 1;

    if (sweep >= recordFromSweep) {
      let sumM = 0;
      for (let i = 0; i < NUM_SPINS; i++) sumM += spins[i];
      const m = sumM / NUM_SPINS;
      st.mWindow.push(m);
      if (st.mWindow.length > 64) {
        st.mWindow.shift();
      }
    }
  }

  st.rngState = rng;
  const { mag, energyPerSpin } = measureLattice(st);
  st.mag = mag;
  st.absMag = Math.abs(mag);
  st.energyPerSpin = energyPerSpin;

  if (st.mWindow.length > 1) {
    let meanAbs = 0;
    let meanSq = 0;
    for (let i = 0; i < st.mWindow.length; i++) {
      const m = st.mWindow[i];
      meanAbs += Math.abs(m);
      meanSq += m * m;
    }
    meanAbs /= st.mWindow.length;
    meanSq /= st.mWindow.length;
    const variance = Math.max(0, meanSq - meanAbs * meanAbs);
    st.susceptibility = (NUM_SPINS * variance) / Math.max(0.05, temp);
  } else {
    st.susceptibility = 0;
  }

  const qTemp = Math.round(temp * 20) / 20;
  const existingIdx = st.curvePoints.findIndex(
    (pt) => Math.abs(pt.temp - qTemp) < 0.01 && pt.dim === dim
  );
  const point: PhasePoint = { temp: qTemp, absMag: st.absMag, dim };
  if (existingIdx >= 0) {
    st.curvePoints[existingIdx] = point;
  } else {
    st.curvePoints.push(point);
    if (st.curvePoints.length > 72) {
      st.curvePoints.shift();
    }
  }
}

function createPrewarmedSim(
  temp: number,
  field: number,
  dim: IsingDimension,
  initMode: 'ordered' | 'random',
  prewarmSweeps: number,
  seed: number
): IsingSimState {
  const spins = new Int8Array(NUM_SPINS);
  let rng = seed >>> 0;

  if (initMode === 'ordered') {
    const val = field < 0 ? -1 : 1;
    spins.fill(val);
  } else {
    for (let i = 0; i < NUM_SPINS; i++) {
      const [nextRng, u] = nextRandom(rng);
      rng = nextRng;
      spins[i] = u < 0.5 ? 1 : -1;
    }
  }

  const st: IsingSimState = {
    spins,
    dim,
    temp,
    field,
    sweeps: 0,
    mag: 0,
    absMag: 0,
    energyPerSpin: 0,
    susceptibility: 0,
    mWindow: [],
    curvePoints: [],
    rngState: rng,
  };

  runMetropolisSweeps(st, prewarmSweeps, Math.max(0, prewarmSweeps - 36));
  return st;
}

function buildSnapshot(st: IsingSimState, tick: number): IsingSnapshot {
  return {
    temp: st.temp,
    field: st.field,
    dim: st.dim,
    sweeps: st.sweeps,
    mag: st.mag,
    absMag: st.absMag,
    energyPerSpin: st.energyPerSpin,
    susceptibility: st.susceptibility,
    onsagerExact: st.dim === '2d' ? onsagerMagnetization(st.temp) : 0,
    tick,
  };
}

function getInitialSnapshot(): IsingSnapshot {
  const initialSim = createPrewarmedSim(2.27, 0.0, '2d', 'random', 240, INITIAL_SEED);
  return buildSnapshot(initialSim, 0);
}

function drawSimulatorCanvas(canvas: HTMLCanvasElement, st: IsingSimState): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#020617');
  bg.addColorStop(1, '#0b1326');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // ─── Panel A (左)：48x48 自旋晶格即時熱圖 ───
  const ax = 26;
  const ay = 40;
  const aSize = 360;
  const cell = aSize / LATTICE_SIZE;

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 12.5px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    st.dim === '2d'
      ? 'A. 2D 48×48 方晶格自旋構型（σ = +1 琥珀／-1 深岩灰）'
      : 'A. 48 條獨立 1D 週期自旋環（零垂直耦合對照）',
    ax,
    ay - 14
  );

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(ax, ay, aSize, aSize);

  for (let r = 0; r < LATTICE_SIZE; r++) {
    const rowOff = r * LATTICE_SIZE;
    const py = ay + r * cell;
    for (let c = 0; c < LATTICE_SIZE; c++) {
      const s = st.spins[rowOff + c];
      ctx.fillStyle = s === 1 ? '#f59e0b' : '#162238';
      ctx.fillRect(ax + c * cell, py, cell + 0.35, cell + 0.35);
    }
  }

  if (st.dim === '1d') {
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.72)';
    ctx.lineWidth = 1;
    for (let r = 1; r < LATTICE_SIZE; r++) {
      const lineY = ay + r * cell;
      ctx.beginPath();
      ctx.moveTo(ax, lineY);
      ctx.lineTo(ax + aSize, lineY);
      ctx.stroke();
    }
  }

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(ax, ay, aSize, aSize);

  // Panel A 底部圖例
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(ax, ay + aSize + 12, 11, 11);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '11px sans-serif';
  ctx.fillText('σ = +1 (朝上)', ax + 16, ay + aSize + 22);

  ctx.fillStyle = '#162238';
  ctx.fillRect(ax + 108, ay + aSize + 12, 11, 11);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)';
  ctx.strokeRect(ax + 108, ay + aSize + 12, 11, 11);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('σ = -1 (朝下)', ax + 124, ay + aSize + 22);

  ctx.fillStyle = st.dim === '2d' ? '#34d399' : '#fb7185';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(
    st.dim === '2d' ? '2D 週期晶格 (z=4)' : '1D 獨立環鏈 (z=2)',
    ax + aSize,
    ay + aSize + 22
  );

  // ─── Panel B (右)：磁化強度相圖 |⟨M⟩| vs k_B T / J ───
  const bx = 446;
  const by = 40;
  const bw = W - bx - 24;
  const bh = 360;

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 12.5px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('B. 即時相圖：|⟨M⟩| 與 Onsager 2D 精確磁化曲線 (h = 0)', bx, by - 14);

  // 網格線
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  for (let g = 0; g <= 4; g++) {
    const gy = by + (g / 4) * bh;
    ctx.beginPath();
    ctx.moveTo(bx, gy);
    ctx.lineTo(bx + bw, gy);
    ctx.stroke();
  }
  const tMin = 0.5;
  const tMax = 4.5;
  for (let tTick = 1.0; tTick <= 4.0; tTick += 0.5) {
    const tx = bx + ((tTick - tMin) / (tMax - tMin)) * bw;
    ctx.beginPath();
    ctx.moveTo(tx, by);
    ctx.lineTo(tx, by + bh);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.strokeRect(bx, by, bw, bh);

  const toX = (t: number) => bx + ((t - tMin) / (tMax - tMin)) * bw;
  const toY = (m: number) => by + bh - Math.max(0, Math.min(1, m)) * bh;

  // 繪製 Onsager Tc 垂直虛線
  const tcX = toX(TC_EXACT);
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.8)';
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(tcX, by);
  ctx.lineTo(tcX, by + bh);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#fda4af';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`Tc ≈ ${TC_EXACT.toFixed(3)}`, tcX + 6, by + 18);

  // 繪製 1D 理論極限 M_1D = 0 基準線（於 1D 模式特別高亮）
  ctx.strokeStyle = st.dim === '1d' ? 'rgba(251, 113, 133, 0.85)' : 'rgba(148, 163, 184, 0.35)';
  ctx.setLineDash([3, 3]);
  ctx.lineWidth = st.dim === '1d' ? 2 : 1;
  ctx.beginPath();
  ctx.moveTo(bx, toY(0));
  ctx.lineTo(bx + bw, toY(0));
  ctx.stroke();
  ctx.setLineDash([]);

  // 繪製 Onsager 1944 / Yang 1952 精確自發磁化曲線
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  const steps = 180;
  for (let i = 0; i <= steps; i++) {
    const t = tMin + (i / steps) * (tMax - tMin);
    const mExact = onsagerMagnetization(t);
    const px = toX(t);
    const py = toY(mExact);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // 繪製已量測之蒙地卡羅相圖軌跡散點
  for (const pt of st.curvePoints) {
    const px = toX(pt.temp);
    const py = toY(pt.absMag);
    ctx.fillStyle = pt.dim === '2d' ? 'rgba(56, 189, 248, 0.72)' : 'rgba(251, 113, 133, 0.85)';
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 繪製當前即時模擬座標點與準星
  const curX = toX(st.temp);
  const curY = toY(st.absMag);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(curX, by);
  ctx.lineTo(curX, by + bh);
  ctx.moveTo(bx, curY);
  ctx.lineTo(bx + bw, curY);
  ctx.stroke();

  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(curX, curY, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 坐標軸刻度與標籤
  ctx.fillStyle = '#94a3b8';
  ctx.font = '10.5px monospace';
  ctx.textAlign = 'right';
  ctx.fillText('1.00', bx - 6, by + 9);
  ctx.fillText('0.50', bx - 6, by + bh / 2 + 4);
  ctx.fillText('0.00', bx - 6, by + bh + 4);

  ctx.textAlign = 'center';
  for (let tTick = 0.5; tTick <= 4.5; tTick += 1.0) {
    ctx.fillText(tTick.toFixed(1), toX(tTick), by + bh + 16);
  }
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '11px sans-serif';
  ctx.fillText('無因次溫度 k_B T / J', bx + bw / 2, by + bh + 32);

  // Panel B 右上角圖例
  ctx.textAlign = 'right';
  ctx.font = '10.5px sans-serif';
  ctx.fillStyle = '#34d399';
  ctx.fillText('━━ Onsager 2D 精確解 (h=0)', bx + bw - 8, by + 18);
  ctx.fillStyle = '#fbbf24';
  ctx.fillText('● 當前晶格即時 |⟨M⟩|', bx + bw - 8, by + 35);
  ctx.fillStyle = st.dim === '1d' ? '#fb7185' : '#38bdf8';
  ctx.fillText(
    st.dim === '1d' ? '● 1D 環鏈零磁化實測' : '● 已採樣 MC 溫度點',
    bx + bw - 8,
    by + 52
  );
}

export const IsingPhaseTransitionSimulator: React.FC = () => {
  const [temp, setTemp] = useState<number>(2.27);
  const [field, setField] = useState<number>(0.0);
  const [dim, setDim] = useState<IsingDimension>('2d');
  const [isPlaying, setIsPlaying] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return true;
  });
  const [snapshot, setSnapshot] = useState<IsingSnapshot>(() => getInitialSnapshot());

  const simRef = useRef<IsingSimState | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const syncFromSim = () => {
    if (!simRef.current) return;
    setSnapshot((prev) => buildSnapshot(simRef.current as IsingSimState, prev.tick + 1));
  };

  const applyPreset = (
    nextTemp: number,
    nextField: number,
    nextDim: IsingDimension,
    initMode: 'ordered' | 'random',
    sweeps: number
  ) => {
    const seed = Math.round(nextTemp * 1000) * 977 + (nextDim === '1d' ? 101 : 202);
    const fresh = createPrewarmedSim(nextTemp, nextField, nextDim, initMode, sweeps, seed);
    simRef.current = fresh;
    setTemp(nextTemp);
    setField(nextField);
    setDim(nextDim);
    setSnapshot((prev) => buildSnapshot(fresh, prev.tick + 1));
  };

  const handleParamChange = (
    nextTemp: number,
    nextField: number,
    nextDim: IsingDimension = dim
  ) => {
    if (!simRef.current) {
      simRef.current = createPrewarmedSim(nextTemp, nextField, nextDim, 'random', 180, INITIAL_SEED);
    }
    const st = simRef.current;
    const tempJump = Math.abs(st.temp - nextTemp) > 0.25 || st.dim !== nextDim;
    st.temp = nextTemp;
    st.field = nextField;
    st.dim = nextDim;
    if (tempJump) {
      st.mWindow = [];
    }
    runMetropolisSweeps(st, 32, 16);
    setTemp(nextTemp);
    setField(nextField);
    setDim(nextDim);
    syncFromSim();
  };

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const stepFrame = () => {
      if (simRef.current) {
        runMetropolisSweeps(simRef.current, 4, 0);
        setSnapshot((prev) => buildSnapshot(simRef.current as IsingSimState, prev.tick + 1));
      }
      rafId = requestAnimationFrame(stepFrame);
    };
    rafId = requestAnimationFrame(stepFrame);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  useEffect(() => {
    if (!simRef.current) {
      simRef.current = createPrewarmedSim(2.27, 0.0, '2d', 'random', 240, INITIAL_SEED);
    }
    if (canvasRef.current) {
      drawSimulatorCanvas(canvasRef.current, simRef.current);
    }
  }, [snapshot.tick]);

  const regimeBadge =
    dim === '1d'
      ? '1D 環鏈：熱漲落疇壁破壞長程序（無相變）'
      : temp < TC_EXACT - 0.12
        ? '低溫鐵磁有序相 (T < Tc)：自發對稱性破缺'
        : temp <= TC_EXACT + 0.12
          ? '昂薩格臨界點附近 (T ≈ Tc)：分形群聚與關聯發散'
          : '高溫順磁失序相 (T > Tc)：熱混亂主導';

  const badgeStyle =
    dim === '1d'
      ? 'border-rose-500/45 bg-rose-950/60 text-rose-300'
      : temp < TC_EXACT - 0.12
        ? 'border-amber-500/45 bg-amber-950/60 text-amber-300'
        : temp <= TC_EXACT + 0.12
          ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
          : 'border-sky-500/45 bg-sky-950/60 text-sky-300';

  const reducedTemp = (snapshot.temp - TC_EXACT) / TC_EXACT;

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-amber-300">
              二維伊辛模型與昂薩格臨界相變蒙地卡羅模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Metropolis 棋盤格蒙地卡羅演算法即時求解 48×48 週期自旋晶格，並支援 1D 環鏈零相變維度對照
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${badgeStyle}`}
          >
            {regimeBadge}
          </span>
        </div>

        {/* 預設按鈕列 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => applyPreset(1.4, 0.0, '2d', 'ordered', 140)}
            className="rounded-lg border border-amber-500/40 bg-amber-950/40 px-2.5 py-1.5 font-medium text-amber-300 hover:bg-amber-900/50"
          >
            強鐵磁低溫有序 (T = 1.40)
          </button>
          <button
            type="button"
            onClick={() => applyPreset(2.27, 0.0, '2d', 'random', 240)}
            className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1.5 font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            昂薩格臨界點分形領域 (T = 2.27 ≈ Tc)
          </button>
          <button
            type="button"
            onClick={() => applyPreset(3.6, 0.0, '2d', 'random', 140)}
            className="rounded-lg border border-sky-500/40 bg-sky-950/40 px-2.5 py-1.5 font-medium text-sky-300 hover:bg-sky-900/50"
          >
            高溫順磁失序相 (T = 3.60)
          </button>
          <button
            type="button"
            onClick={() => applyPreset(1.4, 0.0, '1d', 'ordered', 160)}
            className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-1.5 font-medium text-rose-300 hover:bg-rose-900/50"
          >
            一維伊辛鏈零相變對照 (1D, T = 1.40)
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="rounded-lg border border-cyan-500/50 bg-cyan-950/50 px-2.5 py-1.5 font-semibold text-cyan-300 hover:bg-cyan-900/50"
          >
            {isPlaying ? '⏸ 暫停演進' : '▶ 繼續演進'}
          </button>
          <button
            type="button"
            onClick={() => {
              const flipped = Math.abs(field) < 1e-6 ? -0.25 : Number((-field).toFixed(2));
              handleParamChange(temp, flipped, dim);
            }}
            className="rounded-lg border border-purple-500/40 bg-purple-950/40 px-2.5 py-1.5 font-medium text-purple-300 hover:bg-purple-900/50"
          >
            ⇄ 反轉外磁場 (h → {Math.abs(field) < 1e-6 ? '-0.25' : (-field).toFixed(2)})
          </button>
          <button
            type="button"
            onClick={() => handleParamChange(temp, field, dim === '2d' ? '1d' : '2d')}
            className="rounded-lg border border-slate-600 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
          >
            切換至 {dim === '2d' ? '1D 環鏈對照' : '2D 方晶格'}
          </button>
        </div>
      </div>

      {/* 主畫布：Panel A + Panel B */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
        <canvas
          ref={canvasRef}
          width={920}
          height={446}
          className="block w-full h-auto rounded-lg"
        />
      </div>

      {/* 指標卡 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">瞬時磁化強度 |⟨M⟩|</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {snapshot.absMag.toFixed(3)}
            <span className="ml-1.5 text-[11px] font-normal text-slate-400">
              ({snapshot.mag >= 0 ? '+' : ''}
              {snapshot.mag.toFixed(2)})
            </span>
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-emerald-400/90">
            {snapshot.dim === '2d'
              ? `Onsager(h=0): ${snapshot.onsagerExact.toFixed(3)}`
              : '1D 精確解(T>0): 0.000'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">單自旋平均能量 E / NJ</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            {snapshot.energyPerSpin.toFixed(3)}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-400">
            {snapshot.dim === '2d' ? '2D 基態極限: -2.000' : '1D 基態極限: -1.000'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">漲落估計磁化率 χ</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {snapshot.susceptibility.toFixed(2)}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-400">
            累計 MC 掃描: {snapshot.sweeps} MCS
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">約化溫度 (T − Tc) / Tc</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-rose-300">
            {reducedTemp >= 0 ? '+' : ''}
            {(reducedTemp * 100).toFixed(1)}%
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-400">
            當前 T*={snapshot.temp.toFixed(2)} · h*={snapshot.field.toFixed(2)}
          </div>
        </div>
      </div>

      {/* 滑桿控制 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="ising-temp-slider" className="font-semibold text-slate-300">
              無因次溫度 k_B T / J
            </label>
            <span className="font-mono font-bold text-amber-300">{temp.toFixed(2)}</span>
          </div>
          <input
            id="ising-temp-slider"
            type="range"
            min={0.5}
            max={4.5}
            step={0.05}
            value={temp}
            onChange={(e) => {
              const nextT = parseFloat(e.target.value);
              handleParamChange(nextT, field, dim);
            }}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.50 (深冷有序)</span>
            <span>Tc ≈ 2.27 (臨界點)</span>
            <span>4.50 (高溫順磁)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="ising-field-slider" className="font-semibold text-slate-300">
              外加磁場強度 h / J
            </label>
            <span className="font-mono font-bold text-sky-300">
              {field >= 0 ? '+' : ''}
              {field.toFixed(2)}
            </span>
          </div>
          <input
            id="ising-field-slider"
            type="range"
            min={-0.5}
            max={0.5}
            step={0.05}
            value={field}
            onChange={(e) => {
              const nextH = parseFloat(e.target.value);
              handleParamChange(temp, nextH, dim);
            }}
            className="mt-2 w-full accent-sky-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>-0.50 (強制朝下)</span>
            <span>0.00 (自發對稱破缺)</span>
            <span>+0.50 (強制朝上)</span>
          </div>
        </div>
      </div>

      {/* 模型邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：本模擬器採 N = 48×48 = 2,304 個自旋與週期性邊界條件，並以單自旋翻轉紅黑棋盤格 Metropolis 動力學演進；接近臨界點 T ≈ Tc 時因關聯長度受限於晶格尺寸 L = 48 且單翻轉存在臨界慢化（Critical Slowing Down），有限尺寸下的樣本 |⟨M⟩| 曲線會在 Tc 附近呈現平滑化圓角，並略高於無限晶格熱力學極限之 Onsager 精確解。
        </p>
      </div>
    </div>
  );
};
