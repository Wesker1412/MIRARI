import React, { useEffect, useRef, useState } from 'react';

type EcoModel = 'lv' | 'rm';

interface PhasePoint {
  t: number;
  x: number;
  y: number;
}

interface SimState {
  model: EcoModel;
  x: number;
  y: number;
  time: number;
  v0: number;
  vCurrent: number;
  sumX: number;
  sumY: number;
  sampleCount: number;
  minXRecent: number;
  minYRecent: number;
  history: PhasePoint[];
}

interface EcoParams {
  model: EcoModel;
  r: number; // 獵物內稟增長率 α (LV) 或 r (RM)
  h: number; // 均勻捕撈 / 廣譜殺蟲劑死亡率 h
  K: number; // 環境承載力 K (僅 RM 使用)
}

interface EquilibriumInfo {
  xStar: number | null;
  yStar: number | null;
  xPeak: number | null;
  kHopf: number | null;
  kEffective: number;
  isHopfUnstable: boolean;
  predatorExtinct: boolean;
  traceSign: number;
}

interface SimSnapshot {
  time: number;
  x: number;
  y: number;
  meanX: number;
  meanY: number;
  vDriftPct: number;
  minXRecent: number;
  minYRecent: number;
  eq: EquilibriumInfo;
}

// 經典 Lotka-Volterra 固定互動參數
const LV_BETA = 0.025;
const LV_DELTA = 0.015;
const LV_GAMMA = 0.6;

// Rosenzweig-MacArthur 固定生物物理參數
const RM_A = 0.045;
const RM_TH = 0.45;
const RM_E = 0.6;
const RM_GAMMA = 0.45;

const DT_RK4 = 0.04;
const PREWARM_STEPS = 450; // 預先積分 18 時間單位，確保掛載首幀即有完整相圖與時間序列
const MAX_HISTORY_POINTS = 520;

function computeEquilibrium(params: EcoParams): EquilibriumInfo {
  const { model, r, h, K } = params;

  if (model === 'lv') {
    const alphaEff = r - h;
    const gammaEff = LV_GAMMA + h;
    if (alphaEff <= 0) {
      return {
        xStar: 0,
        yStar: 0,
        xPeak: null,
        kHopf: null,
        kEffective: Infinity,
        isHopfUnstable: false,
        predatorExtinct: true,
        traceSign: 0,
      };
    }
    const xStar = gammaEff / LV_DELTA;
    const yStar = alphaEff / LV_BETA;
    return {
      xStar,
      yStar,
      xPeak: null,
      kHopf: null,
      kEffective: Infinity,
      isHopfUnstable: false,
      predatorExtinct: false,
      traceSign: 0,
    };
  }

  // Rosenzweig-MacArthur 解析零生長線與霍普夫分岔判準
  const gammaEff = RM_GAMMA + h;
  const kEffective = r > h ? K * (1 - h / r) : 0;
  const invATh = 1 / (RM_A * RM_TH);
  const xPeak = kEffective > invATh ? 0.5 * (kEffective - invATh) : 0;
  const denom = RM_E - gammaEff * RM_TH;

  if (denom <= 1e-6 || kEffective <= 0) {
    return {
      xStar: Math.max(0, kEffective),
      yStar: 0,
      xPeak,
      kHopf: null,
      kEffective,
      isHopfUnstable: false,
      predatorExtinct: true,
      traceSign: -1,
    };
  }

  const xStar = gammaEff / (RM_A * denom);
  const kHopf = 2 * xStar + invATh;

  if (xStar >= kEffective) {
    return {
      xStar: kEffective,
      yStar: 0,
      xPeak,
      kHopf,
      kEffective,
      isHopfUnstable: false,
      predatorExtinct: true,
      traceSign: -1,
    };
  }

  const yStar = (r / (RM_A * K)) * (kEffective - xStar) * (1 + RM_A * RM_TH * xStar);
  const isHopfUnstable = xStar < xPeak;
  // Jacobian dF/dx at (x*, y*) 決定跡正負號：r(1 - 2x*/K) - h - a y* / (1 + a Th x*)^2
  const denomFunc = 1 + RM_A * RM_TH * xStar;
  const traceSign =
    r * (1 - (2 * xStar) / K) - h - (RM_A * yStar) / (denomFunc * denomFunc);

  return {
    xStar,
    yStar,
    xPeak,
    kHopf,
    kEffective,
    isHopfUnstable,
    predatorExtinct: false,
    traceSign,
  };
}

function evalDerivatives(x: number, y: number, params: EcoParams): [number, number] {
  const { model, r, h, K } = params;
  if (model === 'lv') {
    const dx = (r - h) * x - LV_BETA * x * y;
    const dy = LV_DELTA * x * y - (LV_GAMMA + h) * y;
    return [dx, dy];
  }
  const pred = (RM_A * x * y) / (1 + RM_A * RM_TH * x);
  const dx = r * x * (1 - x / K) - pred - h * x;
  const dy = RM_E * pred - (RM_GAMMA + h) * y;
  return [dx, dy];
}

function computeLvInvariant(x: number, y: number, r: number, h: number): number {
  const safeX = Math.max(1e-6, x);
  const safeY = Math.max(1e-6, y);
  return (
    LV_DELTA * safeX -
    (LV_GAMMA + h) * Math.log(safeX) +
    LV_BETA * safeY -
    (r - h) * Math.log(safeY)
  );
}

function rk4Step(x: number, y: number, dt: number, params: EcoParams): [number, number] {
  const [k1x, k1y] = evalDerivatives(x, y, params);
  const [k2x, k2y] = evalDerivatives(
    Math.max(1e-6, x + 0.5 * dt * k1x),
    Math.max(1e-6, y + 0.5 * dt * k1y),
    params
  );
  const [k3x, k3y] = evalDerivatives(
    Math.max(1e-6, x + 0.5 * dt * k2x),
    Math.max(1e-6, y + 0.5 * dt * k2y),
    params
  );
  const [k4x, k4y] = evalDerivatives(
    Math.max(1e-6, x + dt * k3x),
    Math.max(1e-6, y + dt * k3y),
    params
  );
  const nextX = Math.max(1e-5, x + (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x));
  const nextY = Math.max(1e-5, y + (dt / 6) * (k1y + 2 * k2y + 2 * k3y + k4y));
  return [nextX, nextY];
}

function advanceSim(st: SimState, steps: number, params: EcoParams): void {
  for (let i = 0; i < steps; i++) {
    const [nx, ny] = rk4Step(st.x, st.y, DT_RK4, params);
    st.x = nx;
    st.y = ny;
    st.time += DT_RK4;
    st.sumX += nx;
    st.sumY += ny;
    st.sampleCount += 1;

    if (i % 3 === 0) {
      st.history.push({ t: st.time, x: nx, y: ny });
      if (st.history.length > MAX_HISTORY_POINTS) {
        st.history.shift();
      }
    }
  }

  st.vCurrent =
    params.model === 'lv' ? computeLvInvariant(st.x, st.y, params.r, params.h) : st.v0;

  let minX = Infinity;
  let minY = Infinity;
  const tailStart = Math.max(0, st.history.length - 260);
  for (let i = tailStart; i < st.history.length; i++) {
    if (st.history[i].x < minX) minX = st.history[i].x;
    if (st.history[i].y < minY) minY = st.history[i].y;
  }
  st.minXRecent = Number.isFinite(minX) ? minX : st.x;
  st.minYRecent = Number.isFinite(minY) ? minY : st.y;
}

function createInitialSim(params: EcoParams): SimState {
  const initX = params.model === 'lv' ? 68 : 42;
  const initY = params.model === 'lv' ? 24 : 18;
  const v0 = params.model === 'lv' ? computeLvInvariant(initX, initY, params.r, params.h) : 0;

  const st: SimState = {
    model: params.model,
    x: initX,
    y: initY,
    time: 0,
    v0,
    vCurrent: v0,
    sumX: initX,
    sumY: initY,
    sampleCount: 1,
    minXRecent: initX,
    minYRecent: initY,
    history: [{ t: 0, x: initX, y: initY }],
  };

  advanceSim(st, PREWARM_STEPS, params);
  return st;
}

function createSnapshot(st: SimState, params: EcoParams): SimSnapshot {
  const eq = computeEquilibrium(params);
  const vDriftPct =
    params.model === 'lv'
      ? (Math.abs(st.vCurrent - st.v0) / Math.max(1e-6, Math.abs(st.v0))) * 100
      : 0;
  return {
    time: st.time,
    x: st.x,
    y: st.y,
    meanX: st.sumX / Math.max(1, st.sampleCount),
    meanY: st.sumY / Math.max(1, st.sampleCount),
    vDriftPct,
    minXRecent: st.minXRecent,
    minYRecent: st.minYRecent,
    eq,
  };
}

export const LotkaVolterraPhaseSimulator: React.FC = () => {
  const [model, setModel] = useState<EcoModel>('lv');
  const [h, setH] = useState<number>(0.0);
  const [r, setR] = useState<number>(1.0);
  const [K, setK] = useState<number>(190);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [speedMult, setSpeedMult] = useState<number>(1);

  const initialParams: EcoParams = { model: 'lv', r: 1.0, h: 0.0, K: 190 };
  const simRef = useRef<SimState>(createInitialSim(initialParams));
  const [snapshot, setSnapshot] = useState<SimSnapshot>(() =>
    createSnapshot(createInitialSim(initialParams), initialParams)
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const applyAndReset = (nextModel: EcoModel, nextH: number, nextR: number, nextK: number) => {
    const params: EcoParams = { model: nextModel, h: nextH, r: nextR, K: nextK };
    const fresh = createInitialSim(params);
    simRef.current = fresh;
    setSnapshot(createSnapshot(fresh, params));
  };

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const params: EcoParams = { model, h, r, K };
    const tick = () => {
      const stepsPerFrame = speedMult === 1 ? 3 : speedMult === 2 ? 6 : 12;
      advanceSim(simRef.current, stepsPerFrame, params);
      setSnapshot(createSnapshot(simRef.current, params));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, model, h, r, K, speedMult]);

  useEffect(() => {
    void snapshot.time;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const st = simRef.current;
    const params: EcoParams = { model, h, r, K };
    const eq = snapshot.eq;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#020617');
    bg.addColorStop(1, '#0b1326');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // ─── 左側 Panel A：相平面 (x, y) ───
    const px0 = 54;
    const py0 = 36;
    const pw = 392;
    const ph = H - py0 - 48;

    let maxXPlot = model === 'lv' ? 120 : Math.max(95, K * 1.05);
    let maxYPlot = model === 'lv' ? 88 : Math.max(70, K * 0.56);
    for (const pt of st.history) {
      if (pt.x * 1.12 > maxXPlot) maxXPlot = pt.x * 1.12;
      if (pt.y * 1.12 > maxYPlot) maxYPlot = pt.y * 1.12;
    }

    const toPx = (xv: number) => px0 + (xv / maxXPlot) * pw;
    const toPy = (yv: number) => py0 + ph - (yv / maxYPlot) * ph;

    // 格線
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    for (let g = 1; g < 4; g++) {
      const gx = px0 + (g / 4) * pw;
      const gy = py0 + (g / 4) * ph;
      ctx.beginPath();
      ctx.moveTo(gx, py0);
      ctx.lineTo(gx, py0 + ph);
      ctx.moveTo(px0, gy);
      ctx.lineTo(px0 + pw, gy);
      ctx.stroke();
    }

    // 方向場向量箭頭
    const gridN = 9;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1;
    for (let ix = 1; ix <= gridN; ix++) {
      for (let iy = 1; iy <= gridN; iy++) {
        const vx = (ix / (gridN + 0.5)) * maxXPlot;
        const vy = (iy / (gridN + 0.5)) * maxYPlot;
        const [dx, dy] = evalDerivatives(vx, vy, params);
        const sx = dx / maxXPlot;
        const sy = dy / maxYPlot;
        const mag = Math.hypot(sx, sy);
        if (mag < 1e-8) continue;
        const ux = (sx / mag) * 11;
        const uy = -(sy / mag) * 11;
        const cx = toPx(vx);
        const cy = toPy(vy);
        ctx.beginPath();
        ctx.moveTo(cx - ux * 0.45, cy - uy * 0.45);
        ctx.lineTo(cx + ux * 0.55, cy + uy * 0.55);
        ctx.stroke();

        const ang = Math.atan2(uy, ux);
        ctx.beginPath();
        ctx.moveTo(cx + ux * 0.55, cy + uy * 0.55);
        ctx.lineTo(
          cx + ux * 0.55 - 4 * Math.cos(ang - 0.5),
          cy + uy * 0.55 - 4 * Math.sin(ang - 0.5)
        );
        ctx.lineTo(
          cx + ux * 0.55 - 4 * Math.cos(ang + 0.5),
          cy + uy * 0.55 - 4 * Math.sin(ang + 0.5)
        );
        ctx.closePath();
        ctx.fill();
      }
    }

    // 零生長線 Nullclines
    ctx.save();
    ctx.beginPath();
    ctx.rect(px0, py0, pw, ph);
    ctx.clip();

    // 1. 獵物零生長線 dx/dt = 0 (翠綠色虛線)
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    if (model === 'lv') {
      const yNull = Math.max(0, (r - h) / LV_BETA);
      const ny = toPy(yNull);
      ctx.moveTo(px0, ny);
      ctx.lineTo(px0 + pw, ny);
    } else if (eq.kEffective > 0) {
      const samples = 90;
      let started = false;
      for (let i = 0; i <= samples; i++) {
        const xv = (i / samples) * eq.kEffective;
        const yv = (r / (RM_A * K)) * (eq.kEffective - xv) * (1 + RM_A * RM_TH * xv);
        if (yv < 0) continue;
        const px = toPx(xv);
        const py = toPy(yv);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
    }
    ctx.stroke();

    // 2. 捕食者零生長線 dy/dt = 0 (琥珀色垂直虛線)
    if (eq.xStar !== null && !eq.predatorExtinct) {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.beginPath();
      const nx = toPx(eq.xStar);
      ctx.moveTo(nx, py0);
      ctx.lineTo(nx, py0 + ph);
      ctx.stroke();
    }

    // LV h>0 時標示未捕撈基準平衡點 (x*_0, y*_0) 以視覺呈現 Volterra 捕獲位移
    if (model === 'lv' && h > 0.005) {
      const x0 = LV_GAMMA / LV_DELTA;
      const y0 = r / LV_BETA;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.setLineDash([2, 3]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(toPx(x0), toPy(y0), 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('h=0 原點', toPx(x0) + 7, toPy(y0) - 4);
    }

    // RM 模式標示駝峰峰值 x_peak
    if (model === 'rm' && eq.xPeak !== null && eq.xPeak > 0) {
      const yPeak = (r / (RM_A * K)) * (eq.kEffective - eq.xPeak) * (1 + RM_A * RM_TH * eq.xPeak);
      if (yPeak > 0) {
        ctx.setLineDash([]);
        ctx.fillStyle = '#34d399';
        ctx.beginPath();
        ctx.arc(toPx(eq.xPeak), toPy(yPeak), 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('駝峰頂點', toPx(eq.xPeak), toPy(yPeak) - 8);
      }
    }

    ctx.setLineDash([]);

    // 相軌跡線
    if (st.history.length > 1) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      st.history.forEach((pt, idx) => {
        const px = toPx(pt.x);
        const py = toPy(pt.y);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // 平衡點標記 (x*, y*)
    if (eq.xStar !== null && eq.yStar !== null) {
      const ex = toPx(eq.xStar);
      const ey = toPy(eq.yStar);
      ctx.strokeStyle = eq.isHopfUnstable ? '#fb7185' : '#22d3ee';
      ctx.fillStyle = eq.isHopfUnstable ? 'rgba(251, 113, 133, 0.22)' : 'rgba(34, 211, 238, 0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ex, ey, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 當前狀態點 (x(t), y(t))
    const curPx = toPx(st.x);
    const curPy = toPy(st.y);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(curPx, curPy, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();

    // Panel A 外框與標題
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px0, py0, pw, ph);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('A. 相平面軌跡 (x, y) 與零生長線 Nullclines', px0, py0 - 12);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(maxYPlot.toFixed(0), px0 - 6, py0 + 8);
    ctx.fillText((maxYPlot / 2).toFixed(0), px0 - 6, py0 + ph / 2 + 4);
    ctx.fillText('0', px0 - 6, py0 + ph + 4);

    ctx.textAlign = 'center';
    ctx.fillText('0', px0, py0 + ph + 15);
    ctx.fillText((maxXPlot / 2).toFixed(0), px0 + pw / 2, py0 + ph + 15);
    ctx.fillText(maxXPlot.toFixed(0), px0 + pw, py0 + ph + 15);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('獵物族群密度 x（綠虛線 dx/dt=0 · 黃虛線 dy/dt=0）', px0 + pw / 2, H - 12);

    // Y 軸旋轉標籤
    ctx.save();
    ctx.translate(15, py0 + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '11px sans-serif';
    ctx.fillText('捕食者密度 y', 0, 0);
    ctx.restore();

    // ─── 右側 Panel B：時間序列 x(t), y(t) ───
    const tx0 = 492;
    const ty0 = 36;
    const tw = W - tx0 - 22;
    const th = ph;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    for (let g = 1; g < 4; g++) {
      const gy = ty0 + (g / 4) * th;
      ctx.beginPath();
      ctx.moveTo(tx0, gy);
      ctx.lineTo(tx0 + tw, gy);
      ctx.stroke();
    }

    let maxPopT = Math.max(maxXPlot, maxYPlot, 80);
    for (const pt of st.history) {
      if (pt.x * 1.1 > maxPopT) maxPopT = pt.x * 1.1;
      if (pt.y * 1.1 > maxPopT) maxPopT = pt.y * 1.1;
    }

    const tStart = st.history[0]?.t ?? 0;
    const tEnd = Math.max(tStart + 18, st.time);
    const tSpan = Math.max(1e-4, tEnd - tStart);

    ctx.save();
    ctx.beginPath();
    ctx.rect(tx0, ty0, tw, th);
    ctx.clip();

    // 平衡均值虛線 (Volterra Principle)
    if (eq.xStar !== null && eq.yStar !== null) {
      const yBarX = ty0 + th - (eq.xStar / maxPopT) * th;
      const yBarY = ty0 + th - (eq.yStar / maxPopT) * th;

      ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(tx0, yBarX);
      ctx.lineTo(tx0 + tw, yBarX);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.beginPath();
      ctx.moveTo(tx0, yBarY);
      ctx.lineTo(tx0 + tw, yBarY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 繪製 x(t) 曲線
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    st.history.forEach((pt, idx) => {
      const px = tx0 + ((pt.t - tStart) / tSpan) * tw;
      const py = ty0 + th - (pt.x / maxPopT) * th;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // 繪製 y(t) 曲線
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    st.history.forEach((pt, idx) => {
      const px = tx0 + ((pt.t - tStart) / tSpan) * tw;
      const py = ty0 + th - (pt.y / maxPopT) * th;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    ctx.restore();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(tx0, ty0, tw, th);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('B. 族群時間演化 x(t)、y(t) 與理論均值線', tx0, ty0 - 12);

    ctx.fillStyle = '#34d399';
    ctx.font = '11px sans-serif';
    ctx.fillText('━ 獵物 x(t)  --- x*', tx0 + 10, ty0 + 18);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('━ 捕食者 y(t)  --- y*', tx0 + 135, ty0 + 18);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(maxPopT.toFixed(0), tx0 - 6, ty0 + 8);
    ctx.fillText((maxPopT / 2).toFixed(0), tx0 - 6, ty0 + th / 2 + 4);
    ctx.fillText('0', tx0 - 6, ty0 + th + 4);

    ctx.textAlign = 'center';
    ctx.fillText(tStart.toFixed(1), tx0, ty0 + th + 15);
    ctx.fillText(((tStart + tEnd) / 2).toFixed(1), tx0 + tw / 2, ty0 + th + 15);
    ctx.fillText(tEnd.toFixed(1), tx0 + tw, ty0 + th + 15);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`無因次生態時間 t（當前 t = ${st.time.toFixed(1)}）`, tx0 + tw / 2, H - 12);
  }, [snapshot.time, snapshot.eq, model, h, r, K]);

  const eq = snapshot.eq;
  const predatorSharePct =
    eq.xStar !== null && eq.yStar !== null && eq.xStar + eq.yStar > 0
      ? (eq.yStar / (eq.xStar + eq.yStar)) * 100
      : 0;

  let regimeBadge = '經典保守中性閉軌（結構脆弱）';
  let badgeClass = 'border-sky-500/45 bg-sky-950/60 text-sky-300';

  if (eq.predatorExtinct) {
    regimeBadge = '捕獲或死亡率過高：捕食者滅絕';
    badgeClass = 'border-rose-500/45 bg-rose-950/60 text-rose-300';
  } else if (model === 'lv' && h > 0.005) {
    regimeBadge = `Volterra 捕獲效應：獵物均值↑ 捕食者佔比↓ (${predatorSharePct.toFixed(1)}%)`;
    badgeClass = 'border-amber-500/45 bg-amber-950/60 text-amber-300';
  } else if (model === 'rm' && eq.isHopfUnstable) {
    regimeBadge = `富集悖論霍普夫極限環 (K=${K} > K_H=${eq.kHopf?.toFixed(0)})`;
    badgeClass = 'border-rose-500/45 bg-rose-950/60 text-rose-300';
  } else if (model === 'rm') {
    regimeBadge = `R–M 穩定螺旋匯聚共存 (K=${K} < K_H=${eq.kHopf?.toFixed(0)})`;
    badgeClass = 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300';
  }

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* 頂部標題與狀態徽章 */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-emerald-300">
              Lotka–Volterra 與富集悖論相平面模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              四階龍格－庫塔（RK4）實時求解捕食者－獵物動力學、Volterra 捕獲偏移與 Rosenzweig–MacArthur 霍普夫分岔
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${badgeClass}`}
          >
            {regimeBadge}
          </span>
        </div>

        {/* 預設情境與控制列 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setModel('lv');
              setH(0.0);
              setR(1.0);
              applyAndReset('lv', 0.0, 1.0, K);
              setIsPlaying(true);
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
              model === 'lv' && h === 0
                ? 'border-sky-400 bg-sky-950/70 text-sky-200'
                : 'border-sky-500/40 bg-sky-950/35 text-sky-300 hover:bg-sky-900/50'
            }`}
          >
            經典沃爾泰拉守恆環 (中性閉軌)
          </button>

          <button
            type="button"
            onClick={() => {
              const nextH = model === 'lv' && Math.abs(h - 0.3) < 0.01 ? 0.0 : 0.3;
              setModel('lv');
              setH(nextH);
              setR(1.0);
              applyAndReset('lv', nextH, 1.0, K);
              setIsPlaying(true);
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
              model === 'lv' && h > 0.05
                ? 'border-amber-400 bg-amber-950/70 text-amber-200'
                : 'border-amber-500/40 bg-amber-950/35 text-amber-300 hover:bg-amber-900/50'
            }`}
          >
            大戰停漁 vs 廣譜殺蟲劑 (Volterra 捕獲效應對照)
          </button>

          <button
            type="button"
            onClick={() => {
              setModel('rm');
              setH(0.0);
              setR(1.0);
              setK(75);
              applyAndReset('rm', 0.0, 1.0, 75);
              setIsPlaying(true);
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
              model === 'rm' && K <= 95
                ? 'border-emerald-400 bg-emerald-950/70 text-emerald-200'
                : 'border-emerald-500/40 bg-emerald-950/35 text-emerald-300 hover:bg-emerald-900/50'
            }`}
          >
            Rosenzweig–MacArthur 穩定共存 (K=75)
          </button>

          <button
            type="button"
            onClick={() => {
              setModel('rm');
              setH(0.0);
              setR(1.0);
              setK(190);
              applyAndReset('rm', 0.0, 1.0, 190);
              setIsPlaying(true);
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
              model === 'rm' && K > 120
                ? 'border-rose-400 bg-rose-950/70 text-rose-200'
                : 'border-rose-500/40 bg-rose-950/35 text-rose-300 hover:bg-rose-900/50'
            }`}
          >
            富集悖論霍普夫極限環 (高 K 暴起暴落)
          </button>

          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="rounded-lg border border-cyan-500/50 bg-cyan-950/50 px-2.5 py-1.5 font-semibold text-cyan-300 hover:bg-cyan-900/50"
          >
            {isPlaying ? '⏸ 暫停' : '▶ 繼續'}
          </button>

          <button
            type="button"
            onClick={() => applyAndReset(model, h, r, K)}
            className="rounded-lg border border-slate-600 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
          >
            ↺ 重設起點
          </button>
        </div>
      </div>

      {/* 主畫布 */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
        <canvas
          ref={canvasRef}
          width={920}
          height={440}
          className="block w-full h-auto rounded-lg"
        />
      </div>

      {/* 遙測指標卡 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">獵物平衡 x* / 實測均值 x̄</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {eq.xStar !== null ? eq.xStar.toFixed(1) : '—'} · x̄={snapshot.meanX.toFixed(1)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">捕食者平衡 y* / 捕食者佔比</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {eq.yStar !== null ? eq.yStar.toFixed(1) : '0.0'} ({predatorSharePct.toFixed(1)}%)
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">
            {model === 'lv' ? '保守不變量 V(x,y) 飄移' : '近期低谷極小值 (x_min, y_min)'}
          </div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            {model === 'lv'
              ? `${snapshot.vDriftPct.toFixed(4)}%`
              : `(${snapshot.minXRecent.toFixed(2)}, ${snapshot.minYRecent.toFixed(2)})`}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">瞬時族群狀態 (x(t), y(t))</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-slate-200">
            ({snapshot.x.toFixed(1)}, {snapshot.y.toFixed(1)})
          </div>
        </div>
      </div>

      {/* 控制滑桿列 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">捕撈／廣譜殺蟲率 h</span>
            <span className="font-mono font-bold text-amber-300">{h.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.0}
            max={0.5}
            step={0.02}
            value={h}
            onChange={(e) => {
              const nextH = parseFloat(e.target.value);
              setH(nextH);
              applyAndReset(model, nextH, r, K);
            }}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.00 (大戰停漁)</span>
            <span>0.30 (均勻捕獲)</span>
            <span>0.50</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">獵物內稟增長率 α (r)</span>
            <span className="font-mono font-bold text-emerald-300">{r.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.7}
            max={1.6}
            step={0.05}
            value={r}
            onChange={(e) => {
              const nextR = parseFloat(e.target.value);
              setR(nextR);
              applyAndReset(model, h, nextR, K);
            }}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.70 (慢繁殖)</span>
            <span>1.00</span>
            <span>1.60 (高繁殖)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">環境承載力 K ／ 倍速</span>
            <span className="font-mono font-bold text-rose-300">
              {model === 'lv' ? '∞ (LV)' : `K=${K.toFixed(0)}`} · {speedMult}×
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="range"
              min={45}
              max={240}
              step={5}
              value={K}
              onChange={(e) => {
                const nextK = parseFloat(e.target.value);
                setModel('rm');
                setK(nextK);
                applyAndReset('rm', h, r, nextK);
              }}
              className="w-full accent-rose-500"
            />
            <button
              type="button"
              onClick={() => setSpeedMult((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
              className="shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-sky-300 hover:bg-slate-800"
            >
              {speedMult}×
            </button>
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>45 (貧瘠穩定)</span>
            <span>K_H≈100</span>
            <span>240 (富集暴衝)</span>
          </div>
        </div>
      </div>

      {/* 模型邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：本模擬器採 Δt=0.04 之四階龍格－庫塔（RK4）連續確定性常微分方程求解（固定參數 β=0.025, δ=0.015, γ_LV=0.6；R–M 模式 a=0.045, T_h=0.45, e=0.6, γ_RM=0.45）。確定性方程在族群極低谷（如富集極限環出現 x_min&lt;1）時不會自動歸零，但在真實有限個體與隨機環境擾動下，低谷貼近座標軸即代表極高的局部隨機滅絕風險。
        </p>
      </div>
    </div>
  );
};
