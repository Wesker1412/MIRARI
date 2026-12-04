import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const R_DENSITY = 2.2;
const EPS_DIFF = 0.3;
const DT_RK4 = 0.02;
const MAX_HISTORY_POINTS = 260;
const MAX_TRAIL_POINTS = 140;

interface BifurcationPoint {
  fw: number;
  q: number;
  ys: number;
  fovs: number;
}

interface BifurcationGeometry {
  upperBranch: BifurcationPoint[];
  saddleBranch: Array<{ fw: number; q: number }>;
  lowerBranch: BifurcationPoint[];
  fovsCurve: Array<{ fw: number; fovs: number }>;
  fwTip: number;
  qTip: number;
  fwRec: number;
  fwFovsMin: number;
  fovsMin: number;
  fovsRef: number;
}

interface TimePoint {
  t: number;
  q: number;
  ys: number;
  fw: number;
  fovs: number;
}

interface TrailPoint {
  fw: number;
  q: number;
  fovs: number;
}

interface AmocSimState {
  yt: number;
  ys: number;
  q: number;
  time: number;
  phase: number;
  fw: number;
  delta: number;
  fovs: number;
  history: TimePoint[];
  trail: TrailPoint[];
}

interface AmocSnapshot {
  time: number;
  yt: number;
  ys: number;
  q: number;
  fw: number;
  delta: number;
  fovs: number;
}

function fwSteadyOfQ(q: number, delta: number): number {
  const r = EPS_DIFF + Math.abs(q);
  return r * ((R_DENSITY * delta) / (delta + r) - q);
}

function computeBifurcationGeometry(delta: number): BifurcationGeometry {
  const fwRec = (EPS_DIFF * R_DENSITY * delta) / (delta + EPS_DIFF);

  // Sweep q > 0 to locate saddle-node tipping peak and separate upper ON vs saddle branch
  const posPts: Array<{ fw: number; q: number }> = [];
  const qMax = R_DENSITY - 0.05;
  const nPos = 240;
  let fwTip = fwRec;
  let qTip = 0;
  let tipIdx = 0;

  for (let i = 0; i <= nPos; i++) {
    const q = (i / nPos) * qMax;
    const fw = fwSteadyOfQ(q, delta);
    posPts.push({ fw, q });
    if (fw > fwTip) {
      fwTip = fw;
      qTip = q;
      tipIdx = i;
    }
  }

  // Saddle branch: 0 <= q <= qTip (increasing fw from fwRec up to fwTip)
  const saddleBranch = posPts.slice(0, tipIdx + 1);

  // Find ON-branch q at fw = fwRec so F_ovS proxy crosses 0 right at bistability entry
  let qOnAtRec = qTip;
  for (let i = tipIdx; i < posPts.length - 1; i++) {
    if (posPts[i].fw >= fwRec && posPts[i + 1].fw <= fwRec) {
      const span = posPts[i].fw - posPts[i + 1].fw;
      const frac = span > 1e-9 ? (posPts[i].fw - fwRec) / span : 0;
      qOnAtRec = posPts[i].q + frac * (posPts[i + 1].q - posPts[i].q);
      break;
    }
  }
  const fovsRef = (qOnAtRec * fwRec) / (EPS_DIFF + qOnAtRec);

  const upperBranch: BifurcationPoint[] = [];
  const fovsCurve: Array<{ fw: number; fovs: number }> = [];
  let fwFovsMin = fwTip;
  let fovsMin = Infinity;

  // Order upperBranch from low F_W (high q) toward high F_W (qTip)
  for (let i = posPts.length - 1; i >= tipIdx; i--) {
    const { fw, q } = posPts[i];
    if (fw < 0.25 || fw > 1.45) continue;
    const ys = fw / (EPS_DIFF + q);
    const fovs = fovsRef - q * ys;
    upperBranch.push({ fw, q, ys, fovs });
    fovsCurve.push({ fw, fovs });
    if (fovs < fovsMin) {
      fovsMin = fovs;
      fwFovsMin = fw;
    }
  }

  const lowerBranch: BifurcationPoint[] = [];
  const nNeg = 120;
  for (let i = 0; i <= nNeg; i++) {
    const q = -(i / nNeg) * 0.65;
    const fw = fwSteadyOfQ(q, delta);
    if (fw > 1.45) break;
    const ys = fw / (EPS_DIFF + Math.abs(q));
    const fovs = fovsRef - q * ys;
    lowerBranch.push({ fw, q, ys, fovs });
  }

  return {
    upperBranch,
    saddleBranch,
    lowerBranch,
    fovsCurve,
    fwTip,
    qTip,
    fwRec,
    fwFovsMin,
    fovsMin: Number.isFinite(fovsMin) ? fovsMin : 0,
    fovsRef,
  };
}

function interpolateBranchState(
  branch: BifurcationPoint[],
  targetFw: number
): { yt: number; ys: number; q: number } | null {
  if (branch.length === 0) return null;
  let best = branch[0];
  let bestDist = Math.abs(branch[0].fw - targetFw);
  for (let i = 1; i < branch.length; i++) {
    const d = Math.abs(branch[i].fw - targetFw);
    if (d < bestDist) {
      bestDist = d;
      best = branch[i];
    }
  }
  const yt = (best.q + best.ys) / R_DENSITY;
  return { yt, ys: best.ys, q: best.q };
}

function createInitialSimState(
  fw: number,
  delta: number,
  branchMode: 'on' | 'off',
  geom: BifurcationGeometry
): AmocSimState {
  const targetBranch =
    branchMode === 'on' && fw <= geom.fwTip ? geom.upperBranch : geom.lowerBranch;
  const init = interpolateBranchState(targetBranch, fw) ?? {
    yt: 0.78,
    ys: 0.62,
    q: R_DENSITY * 0.78 - 0.62,
  };
  const fovs = geom.fovsRef - init.q * init.ys;

  return {
    yt: init.yt,
    ys: init.ys,
    q: init.q,
    time: 0,
    phase: 0,
    fw,
    delta,
    fovs,
    history: [{ t: 0, q: init.q, ys: init.ys, fw, fovs }],
    trail: [{ fw, q: init.q, fovs }],
  };
}

function stommelDerivatives(
  yt: number,
  ys: number,
  fw: number,
  delta: number
): { dyt: number; dys: number; q: number } {
  const q = R_DENSITY * yt - ys;
  const ex = EPS_DIFF + Math.abs(q);
  const dyt = delta * (1 - yt) - ex * yt;
  const dys = fw - ex * ys;
  return { dyt, dys, q };
}

function advanceRk4Steps(
  st: AmocSimState,
  steps: number,
  fw: number,
  delta: number,
  fovsRef: number
): void {
  st.fw = fw;
  st.delta = delta;

  for (let i = 0; i < steps; i++) {
    const k1 = stommelDerivatives(st.yt, st.ys, fw, delta);
    const k2 = stommelDerivatives(
      st.yt + 0.5 * DT_RK4 * k1.dyt,
      st.ys + 0.5 * DT_RK4 * k1.dys,
      fw,
      delta
    );
    const k3 = stommelDerivatives(
      st.yt + 0.5 * DT_RK4 * k2.dyt,
      st.ys + 0.5 * DT_RK4 * k2.dys,
      fw,
      delta
    );
    const k4 = stommelDerivatives(
      st.yt + DT_RK4 * k3.dyt,
      st.ys + DT_RK4 * k3.dys,
      fw,
      delta
    );

    st.yt += (DT_RK4 / 6) * (k1.dyt + 2 * k2.dyt + 2 * k3.dyt + k4.dyt);
    st.ys += (DT_RK4 / 6) * (k1.dys + 2 * k2.dys + 2 * k3.dys + k4.dys);
    st.time += DT_RK4;
  }

  st.q = R_DENSITY * st.yt - st.ys;
  st.fovs = fovsRef - st.q * st.ys;
  st.phase = (st.phase + st.q * 0.045) % 1;
  if (st.phase < 0) st.phase += 1;

  const lastHist = st.history[st.history.length - 1];
  if (!lastHist || st.time - lastHist.t >= 0.14) {
    st.history.push({ t: st.time, q: st.q, ys: st.ys, fw, fovs: st.fovs });
    if (st.history.length > MAX_HISTORY_POINTS) {
      st.history.shift();
    }
  }

  const lastTrail = st.trail[st.trail.length - 1];
  if (
    !lastTrail ||
    Math.abs(lastTrail.fw - fw) > 0.008 ||
    Math.abs(lastTrail.q - st.q) > 0.012
  ) {
    st.trail.push({ fw, q: st.q, fovs: st.fovs });
    if (st.trail.length > MAX_TRAIL_POINTS) {
      st.trail.shift();
    }
  }
}

function makeSnapshot(st: AmocSimState): AmocSnapshot {
  return {
    time: st.time,
    yt: st.yt,
    ys: st.ys,
    q: st.q,
    fw: st.fw,
    delta: st.delta,
    fovs: st.fovs,
  };
}

export const AmocThermohalineSimulator: React.FC = () => {
  const [fw, setFw] = useState<number>(0.85);
  const [delta, setDelta] = useState<number>(4.5);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [rampActive, setRampActive] = useState<boolean>(false);

  const geometry = useMemo(() => computeBifurcationGeometry(delta), [delta]);

  const initialSim = useMemo(
    () => createInitialSimState(0.85, 4.5, 'on', computeBifurcationGeometry(4.5)),
    []
  );
  const simRef = useRef<AmocSimState>(initialSim);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fwRef = useRef<number>(fw);
  const rampDirRef = useRef<1 | -1>(1);

  const [snapshot, setSnapshot] = useState<AmocSnapshot>(() => ({
    time: 0,
    yt: initialSim.yt,
    ys: initialSim.ys,
    q: initialSim.q,
    fw: initialSim.fw,
    delta: initialSim.delta,
    fovs: initialSim.fovs,
  }));

  const applyPreset = useCallback(
    (nextFw: number, nextDelta: number, branchMode: 'on' | 'off', startRamp = false) => {
      const nextGeom = computeBifurcationGeometry(nextDelta);
      let fresh: AmocSimState;
      if (branchMode === 'on' && nextFw > nextGeom.fwTip) {
        // Start right near the tipping saddle-node so the user observes the collapse live
        fresh = createInitialSimState(nextGeom.fwTip - 0.02, nextDelta, 'on', nextGeom);
        fresh.fw = nextFw;
      } else {
        fresh = createInitialSimState(nextFw, nextDelta, branchMode, nextGeom);
      }
      simRef.current = fresh;
      fwRef.current = nextFw;
      rampDirRef.current = 1;
      setFw(nextFw);
      setDelta(nextDelta);
      setRampActive(startRamp);
      setIsPlaying(true);
      setSnapshot(makeSnapshot(fresh));
    },
    []
  );

  // Main RK4 integration loop
  useEffect(() => {
    fwRef.current = fw;
  }, [fw]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;

    const tick = () => {
      let currentFw = fwRef.current;
      if (rampActive) {
        currentFw += rampDirRef.current * 0.0022;
        if (currentFw >= 1.24) {
          currentFw = 1.24;
          rampDirRef.current = -1;
        } else if (currentFw <= 0.55) {
          currentFw = 0.55;
          rampDirRef.current = 1;
        }
        fwRef.current = currentFw;
        setFw(Number(currentFw.toFixed(3)));
      }

      advanceRk4Steps(simRef.current, 6, currentFw, delta, geometry.fovsRef);
      setSnapshot(makeSnapshot(simRef.current));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, rampActive, delta, geometry.fovsRef]);

  // Draw Canvas immediately on mount and on every state/parameter update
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

    const fwMin = 0.45;
    const fwMax = 1.35;
    const mapFwX = (val: number, x0: number, w: number) =>
      x0 + ((Math.max(fwMin, Math.min(fwMax, val)) - fwMin) / (fwMax - fwMin)) * w;

    // ─── Panel A1 (Top Left): Bifurcation & Hysteresis Diagram q(F_W) ───
    const ax = 54;
    const ay = 34;
    const aw = 438;
    const ah = 212;
    const qMin = -0.45;
    const qMax = 1.6;
    const mapQ = (qVal: number) =>
      ay + ah - ((Math.max(qMin, Math.min(qMax, qVal)) - qMin) / (qMax - qMin)) * ah;

    // Bistable shading
    const xRec = mapFwX(geometry.fwRec, ax, aw);
    const xTip = mapFwX(geometry.fwTip, ax, aw);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.fillRect(xRec, ay, Math.max(0, xTip - xRec), ah);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ax, ay, aw, ah);

    // Zero overturning line
    const yZeroQ = mapQ(0);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(ax, yZeroQ);
    ctx.lineTo(ax + aw, yZeroQ);
    ctx.stroke();
    ctx.setLineDash([]);

    // Threshold vertical lines (F_rec, F_tip)
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(xRec, ay);
    ctx.lineTo(xRec, ay + ah);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
    ctx.beginPath();
    ctx.moveTo(xTip, ay);
    ctx.lineTo(xTip, ay + ah);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw upper ON branch
    const drawCurve = (
      pts: Array<{ fw: number; q: number }>,
      color: string,
      width: number,
      dashed = false
    ) => {
      if (pts.length < 2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dashed ? [5, 4] : []);
      ctx.beginPath();
      let started = false;
      for (const p of pts) {
        if (p.fw < fwMin || p.fw > fwMax) continue;
        const px = mapFwX(p.fw, ax, aw);
        const py = mapQ(p.q);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };

    drawCurve(geometry.upperBranch, '#34d399', 2.8, false);
    drawCurve(geometry.saddleBranch, '#fbbf24', 1.8, true);
    drawCurve(geometry.lowerBranch, '#fb7185', 2.6, false);

    // Saddle-node markers
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(xTip, mapQ(geometry.qTip), 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(xRec, mapQ(0), 4, 0, Math.PI * 2);
    ctx.fill();

    // Current F_W cursor line
    const xCurFw = mapFwX(fw, ax, aw);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(xCurFw, ay);
    ctx.lineTo(xCurFw, ay + ah);
    ctx.stroke();

    // Live trail on bifurcation diagram
    if (st.trail.length > 1) {
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      st.trail.forEach((tp, idx) => {
        const px = mapFwX(tp.fw, ax, aw);
        const py = mapQ(tp.q);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Live state marker
    const curPx = mapFwX(fw, ax, aw);
    const curPy = mapQ(st.q);
    ctx.fillStyle = st.q > 0.1 ? '#22d3ee' : '#fb7185';
    ctx.beginPath();
    ctx.arc(curPx, curPy, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Panel A1 labels
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('A1. Stommel 雙穩態分岔與遲滯迴線 q(F_W)', ax, 21);

    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText('雙穩態滯留區', (xRec + xTip) / 2 - 30, ay + 16);
    ctx.fillStyle = '#34d399';
    ctx.fillText('強環流 ON 穩態支', ax + 10, ay + 34);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('不穩定鞍點支 (虛線)', ax + 10, ay + 50);
    ctx.fillStyle = '#fb7185';
    ctx.fillText('崩塌 OFF 穩態支', ax + 10, ay + ah - 12);

    ctx.fillStyle = '#fda4af';
    ctx.textAlign = 'center';
    ctx.fillText(`F_tip=${geometry.fwTip.toFixed(2)}`, xTip, ay + ah - 26);
    ctx.fillStyle = '#6ee7b7';
    ctx.fillText(`F_rec=${geometry.fwRec.toFixed(2)}`, xRec, ay + ah - 10);

    // Y-axis labels A1
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText('1.5', ax - 6, mapQ(1.5) + 4);
    ctx.fillText('0.0', ax - 6, yZeroQ + 4);
    ctx.fillText('-0.4', ax - 6, mapQ(-0.4) + 4);

    // ─── Panel A2 (Bottom Left): F_ovS Early Warning Signal ───
    const fx = ax;
    const fy = 278;
    const fwW = aw;
    const fh = 144;
    const fovsMinAxis = -0.55;
    const fovsMaxAxis = 0.35;
    const mapFovsY = (val: number) =>
      fy +
      fh -
      ((Math.max(fovsMinAxis, Math.min(fovsMaxAxis, val)) - fovsMinAxis) /
        (fovsMaxAxis - fovsMinAxis)) *
        fh;

    const yZeroFovs = mapFovsY(0);
    // Shade negative F_ovS region (salt-advection bistability)
    ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
    ctx.fillRect(fx, yZeroFovs, fwW, fy + fh - yZeroFovs);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(fx, fy, fwW, fh);

    ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(fx, yZeroFovs);
    ctx.lineTo(fx + fwW, yZeroFovs);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw equilibrium F_ovS along ON branch
    if (geometry.fovsCurve.length > 1) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      let started = false;
      for (const pt of geometry.fovsCurve) {
        if (pt.fw < fwMin || pt.fw > fwMax) continue;
        const px = mapFwX(pt.fw, fx, fwW);
        const py = mapFovsY(pt.fovs);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
    }

    // Mark characteristic minimum before tipping
    const xFovsMin = mapFwX(geometry.fwFovsMin, fx, fwW);
    const yFovsMin = mapFovsY(geometry.fovsMin);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(xFovsMin, yFovsMin, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fcd34d';
    ctx.fillText(`F_ovS 極小值警示 (F_W≈${geometry.fwFovsMin.toFixed(2)})`, xFovsMin - 6, yFovsMin + 14);

    // Current F_W cursor & live F_ovS dot
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    ctx.beginPath();
    ctx.moveTo(xCurFw, fy);
    ctx.lineTo(xCurFw, fy + fh);
    ctx.stroke();

    ctx.fillStyle = st.fovs < 0 ? '#f59e0b' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(xCurFw, mapFovsY(st.fovs), 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('A2. 南大西洋邊界淡水輸運指標 F_ovS (預警極小值)', fx, 265);

    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText('+0.3', fx - 6, mapFovsY(0.3) + 4);
    ctx.fillText('0.0', fx - 6, yZeroFovs + 4);
    ctx.fillText('-0.5', fx - 6, mapFovsY(-0.5) + 4);

    ctx.textAlign = 'center';
    ctx.fillText('0.50', mapFwX(0.5, fx, fwW), fy + fh + 14);
    ctx.fillText('0.85', mapFwX(0.85, fx, fwW), fy + fh + 14);
    ctx.fillText('1.10', mapFwX(1.1, fx, fwW), fy + fh + 14);
    ctx.fillText('1.30', mapFwX(1.3, fx, fwW), fy + fh + 14);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('無因次淡水注水通量 F_W（控制參數）', fx + fwW / 2, H - 8);

    // ─── Panel B1 (Top Right): North-South Atlantic Ocean Box Schematic ───
    const bx = 524;
    const by = 34;
    const bw = W - bx - 20;
    const bh = 188;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.strokeRect(bx, by, bw, bh);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('B1. 南北大西洋經向翻轉環流剖面示意', bx, 21);

    // Ocean interior layers
    const surfH = 66;
    const deepY = by + surfH;
    const deepH = bh - surfH;

    // Equatorial / South vs Polar / North surface boxes
    const eqGrad = ctx.createLinearGradient(bx, by, bx + bw, by);
    const polarFreshAlpha = Math.min(0.65, Math.max(0.15, st.ys * 0.45));
    eqGrad.addColorStop(0, 'rgba(234, 88, 12, 0.34)'); // warm salty South/Equator
    eqGrad.addColorStop(0.55, 'rgba(14, 116, 144, 0.25)');
    eqGrad.addColorStop(
      1,
      st.q > 0.1
        ? 'rgba(56, 189, 248, 0.28)'
        : `rgba(186, 230, 253, ${polarFreshAlpha.toFixed(2)})`
    );
    ctx.fillStyle = eqGrad;
    ctx.fillRect(bx + 1, by + 1, bw - 2, surfH - 1);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(bx + 1, deepY, bw - 2, deepH - 1);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(bx, deepY);
    ctx.lineTo(bx + bw, deepY);
    ctx.stroke();

    // Freshwater hosing rain icon / flux bar at North Atlantic top
    const hosingDrops = Math.round(Math.min(12, Math.max(2, fw * 7)));
    ctx.fillStyle = '#7dd3fc';
    for (let d = 0; d < hosingDrops; d++) {
      const dx = bx + bw * 0.62 + (d / hosingDrops) * (bw * 0.32);
      const dy = by + 8 + ((d * 7) % 10);
      ctx.fillRect(dx, dy, 2, 7);
    }
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#bae6fd';
    ctx.fillText(`高緯淡水注水 F_W = ${fw.toFixed(2)}`, bx + bw - 8, by + 16);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#fdba74';
    ctx.fillText('南大西洋 / 低緯 (34°S)', bx + 10, by + 18);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText('北大西洋深對流區', bx + bw - 118, by + 32);

    // Animated circulation arrows around the overturning loop
    const loopLeft = bx + 44;
    const loopRight = bx + bw - 48;
    const loopTop = by + 44;
    const loopBot = by + bh - 28;
    const isCollapsed = st.q <= 0.05;

    ctx.strokeStyle = isCollapsed ? 'rgba(251, 113, 133, 0.65)' : 'rgba(52, 211, 153, 0.8)';
    ctx.lineWidth = isCollapsed ? 1.8 : Math.min(4.5, 1.5 + Math.abs(st.q) * 2.2);
    ctx.setLineDash(isCollapsed ? [5, 5] : []);
    ctx.strokeRect(loopLeft, loopTop, loopRight - loopLeft, loopBot - loopTop);
    ctx.setLineDash([]);

    // Moving tracer dots along the loop
    const drawLoopArrow = (progress: number) => {
      const p = ((progress % 1) + 1) % 1;
      const wL = loopRight - loopLeft;
      const hL = loopBot - loopTop;
      const perim = 2 * (wL + hL);
      const dist = p * perim;
      let px = loopLeft;
      let py = loopTop;
      let ang = 0;

      if (dist < wL) {
        px = loopLeft + dist;
        py = loopTop;
        ang = st.q >= 0 ? 0 : Math.PI;
      } else if (dist < wL + hL) {
        px = loopRight;
        py = loopTop + (dist - wL);
        ang = st.q >= 0 ? Math.PI / 2 : -Math.PI / 2;
      } else if (dist < 2 * wL + hL) {
        px = loopRight - (dist - wL - hL);
        py = loopBot;
        ang = st.q >= 0 ? Math.PI : 0;
      } else {
        px = loopLeft;
        py = loopBot - (dist - 2 * wL - hL);
        ang = st.q >= 0 ? -Math.PI / 2 : Math.PI / 2;
      }

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      ctx.fillStyle = isCollapsed ? '#fda4af' : '#34d399';
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(-4, -4);
      ctx.lineTo(-4, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    for (let k = 0; k < 6; k++) {
      drawLoopArrow(st.phase + k / 6);
    }

    ctx.textAlign = 'center';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = isCollapsed ? '#fda4af' : '#6ee7b7';
    ctx.fillText(
      isCollapsed
        ? '淡水蓋層鎖死高緯下沉 (AMOC 崩塌)'
        : `熱鹽驅動高緯深層水下沉 (q = ${st.q.toFixed(2)})`,
      (loopLeft + loopRight) / 2,
      (loopTop + loopBot) / 2 + 4
    );

    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(
      `34°S F_ovS = ${st.fovs >= 0 ? '+' : ''}${st.fovs.toFixed(3)} (${st.fovs < 0 ? '正反饋雙穩態' : '單穩態/崩塌'})`,
      (loopLeft + loopRight) / 2,
      by + bh - 8
    );

    // ─── Panel B2 (Bottom Right): Time Series q(t) and ΔS*(t) ───
    const tx = bx;
    const ty = 258;
    const tw = bw;
    const th = 164;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(tx, ty, tw, th);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('B2. 翻轉強度 q(t) 與鹽度差 y_S(t) 時間演化', tx, 245);

    const tsMin = -0.5;
    const tsMax = 2.4;
    const mapTsY = (val: number) =>
      ty +
      th -
      ((Math.max(tsMin, Math.min(tsMax, val)) - tsMin) / (tsMax - tsMin)) * th;

    const yZeroTs = mapTsY(0);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(tx, yZeroTs);
    ctx.lineTo(tx + tw, yZeroTs);
    ctx.stroke();
    ctx.setLineDash([]);

    const hist = st.history;
    const tStart = hist[0]?.t ?? 0;
    const tEnd = Math.max(tStart + 10, hist[hist.length - 1]?.t ?? 10);

    const drawTsLine = (getter: (pt: TimePoint) => number, color: string, width: number) => {
      if (hist.length < 2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      hist.forEach((pt, idx) => {
        const px = tx + ((pt.t - tStart) / (tEnd - tStart)) * tw;
        const py = mapTsY(getter(pt));
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    };

    drawTsLine((pt) => pt.ys, '#fbbf24', 2.0);
    drawTsLine((pt) => pt.q, '#22d3ee', 2.6);

    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#22d3ee';
    ctx.fillText('━ 翻轉強度 q(t)', tx + 10, ty + 16);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('━ 鹽度對比 y_S(t)', tx + 115, ty + 16);

    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText('2.0', tx - 5, mapTsY(2.0) + 4);
    ctx.fillText('0.0', tx - 5, yZeroTs + 4);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`無因次模型時間 t = ${st.time.toFixed(1)}`, tx + tw / 2, H - 8);
  }, [snapshot, fw, delta, geometry]);

  const regimeBadge =
    snapshot.q <= 0.05
      ? fw > geometry.fwRec && fw <= geometry.fwTip
        ? '遲滯陷阱：卡在崩塌 OFF 態（需退水至 F_rec 以下才可恢復）'
        : '鹽度平流勝出：AMOC 已崩塌（OFF 態）'
      : fw > geometry.fwTip
        ? '超越鞍結臨界點：正快速滑向崩塌！'
        : fw >= geometry.fwFovsMin - 0.04
          ? '逼近鞍結臨界點：F_ovS 進入警示極小值區'
          : snapshot.fovs < 0
            ? '雙穩態 ON 態（F_ovS < 0，具鹽度平流正反饋）'
            : '單穩態安全 ON 態（F_ovS ≥ 0）';

  const isCollapsed = snapshot.q <= 0.05;
  const isWarning = !isCollapsed && (fw > geometry.fwTip || fw >= geometry.fwFovsMin - 0.04);

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              Stommel 雙箱熱鹽環流與 AMOC 南大西洋預警（F_ovS）模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              以四階龍格－庫塔（RK4）積分熱弛豫與淡水注水微分方程，重現鞍結分岔、F_ovS 極小值警示與不可逆遲滯陷阱
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              isCollapsed
                ? 'border-rose-500/45 bg-rose-950/60 text-rose-300'
                : isWarning
                  ? 'border-amber-500/45 bg-amber-950/60 text-amber-300'
                  : 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
            }`}
          >
            {regimeBadge}
          </span>
        </div>

        {/* 預設情境按鈕列 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => applyPreset(0.85, 4.5, 'on', false)}
            className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1.5 font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            現今雙穩態強環流 (ON 態, F_W = 0.85)
          </button>
          <button
            type="button"
            onClick={() => applyPreset(Number(geometry.fwFovsMin.toFixed(2)), 4.5, 'on', false)}
            className="rounded-lg border border-amber-500/40 bg-amber-950/40 px-2.5 py-1.5 font-medium text-amber-300 hover:bg-amber-900/50"
          >
            逼近鞍結臨界點 (F_ovS 警示極小值)
          </button>
          <button
            type="button"
            onClick={() => applyPreset(1.18, 4.5, 'on', false)}
            className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-1.5 font-medium text-rose-300 hover:bg-rose-900/50"
          >
            鹽度平流正反饋崩塌 (OFF 態)
          </button>
          <button
            type="button"
            onClick={() => applyPreset(0.75, 4.5, 'off', false)}
            className="rounded-lg border border-purple-500/40 bg-purple-950/40 px-2.5 py-1.5 font-medium text-purple-300 hover:bg-purple-900/50"
          >
            遲滯效應測試：退水後仍卡在崩塌態
          </button>
          <button
            type="button"
            onClick={() => {
              if (!rampActive) {
                applyPreset(0.55, delta, 'on', true);
              } else {
                setRampActive(false);
              }
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium ${
              rampActive
                ? 'border-cyan-400 bg-cyan-900/60 text-cyan-200'
                : 'border-sky-500/40 bg-sky-950/40 text-sky-300 hover:bg-sky-900/50'
            }`}
          >
            {rampActive ? '⏹ 停止漸進注水掃描' : '📈 準平衡漸進注水掃描'}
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
            onClick={() => applyPreset(fw, delta, isCollapsed ? 'off' : 'on', false)}
            className="rounded-lg border border-slate-600 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
          >
            ↺ 重設目前態
          </button>
        </div>
      </div>

      {/* 主畫布 */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
        <canvas
          ref={canvasRef}
          width={920}
          height={460}
          className="block w-full h-auto rounded-lg"
        />
      </div>

      {/* 即時物理遙測指標卡 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">翻轉流強度 q = R·ΔT* − ΔS*</div>
          <div
            className={`mt-1 font-mono text-sm sm:text-base font-bold ${
              isCollapsed ? 'text-rose-300' : 'text-cyan-300'
            }`}
          >
            {snapshot.q.toFixed(3)} ({isCollapsed ? '崩塌/反轉' : '正常 ON'})
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">無因次溫差 / 鹽差 (ΔT* / ΔS*)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {snapshot.yt.toFixed(3)} / {snapshot.ys.toFixed(3)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">邊界淡水輸運代理指標 F_ovS</div>
          <div
            className={`mt-1 font-mono text-sm sm:text-base font-bold ${
              snapshot.fovs < 0 ? 'text-amber-300' : 'text-sky-300'
            }`}
          >
            {snapshot.fovs >= 0 ? '+' : ''}
            {snapshot.fovs.toFixed(3)} ({snapshot.fovs < 0 ? '負值：雙穩態' : '非負'})
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">距鞍結崩塌閾值餘裕 (F_tip − F_W)</div>
          <div
            className={`mt-1 font-mono text-sm sm:text-base font-bold ${
              geometry.fwTip - fw <= 0 ? 'text-rose-300' : 'text-emerald-300'
            }`}
          >
            {(geometry.fwTip - fw).toFixed(3)} (F_tip={geometry.fwTip.toFixed(2)})
          </div>
        </div>
      </div>

      {/* 滑桿控制 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="amoc-fw-slider" className="font-semibold text-slate-300">
              高緯淡水注水通量 F_W (Freshwater Hosing)
            </label>
            <span className="font-mono font-bold text-cyan-300">{fw.toFixed(2)}</span>
          </div>
          <input
            id="amoc-fw-slider"
            type="range"
            min={0.45}
            max={1.35}
            step={0.01}
            value={fw}
            onChange={(e) => {
              const nextFw = parseFloat(e.target.value);
              setRampActive(false);
              fwRef.current = nextFw;
              setFw(nextFw);
              advanceRk4Steps(simRef.current, 12, nextFw, delta, geometry.fovsRef);
              setSnapshot(makeSnapshot(simRef.current));
            }}
            className="mt-2 w-full accent-cyan-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.45 (低注水單穩態)</span>
            <span>F_rec={geometry.fwRec.toFixed(2)}</span>
            <span>F_tip={geometry.fwTip.toFixed(2)}</span>
            <span>1.35 (強淡水崩塌)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="amoc-delta-slider" className="font-semibold text-slate-300">
              大氣熱弛豫速率比 δ (Thermal Relaxation Rate)
            </label>
            <span className="font-mono font-bold text-amber-300">{delta.toFixed(1)}</span>
          </div>
          <input
            id="amoc-delta-slider"
            type="range"
            min={2.5}
            max={6.5}
            step={0.1}
            value={delta}
            onChange={(e) => {
              const nextDelta = parseFloat(e.target.value);
              const nextGeom = computeBifurcationGeometry(nextDelta);
              setDelta(nextDelta);
              advanceRk4Steps(simRef.current, 12, fw, nextDelta, nextGeom.fovsRef);
              setSnapshot(makeSnapshot(simRef.current));
            }}
            className="mt-2 w-full accent-amber-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>2.5 (較慢熱恢復)</span>
            <span>4.5 (基準)</span>
            <span>6.5 (極快熱弛豫)</span>
          </div>
        </div>
      </div>

      {/* 模型邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：本互動實驗採用 Stommel (1961) 經典兩箱熱鹽環流無因次微分方程（密度比 R=2.2、背景擴散 ε=0.30、RK4 步長 Δt=0.02），精確重現熱弛豫與鹽度平流正反饋交織出的鞍結分岔與不可逆遲滯迴線；圖中 F_ovS 代理指標反映兩箱系統進入雙穩態後的翻轉鹽輸運轉折與臨界前極小值物理機制，不等同於三維耦合環流模式（如 CESM）對具體日曆年份之預測。
        </p>
      </div>
    </div>
  );
};
