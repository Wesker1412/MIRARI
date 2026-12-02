import React, { useEffect, useMemo, useRef, useState } from 'react';

type OrbitPresetId = 'tadpole' | 'horseshoe' | 'l2_saddle' | 'routh_unstable';

interface LagrangePositions {
  l1: number;
  l2: number;
  l3: number;
  l4x: number;
  l4y: number;
  l5x: number;
  l5y: number;
  cjL1: number;
  cjL2: number;
  cjL3: number;
  cjL4: number;
}

interface L4EigenInfo {
  isStable: boolean;
  omegaLong: number;
  omegaShort: number;
  realGrowth: number;
  imagPart: number;
  roots: Array<{ re: number; im: number }>;
}

interface ProbeSimState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  cJ0: number;
  cJ: number;
  maxDrift: number;
  stoppedReason: string | null;
  trail: Array<{ x: number; y: number }>;
}

interface SimSnapshot {
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  cJ0: number;
  cJ: number;
  drift: number;
  maxDrift: number;
  distToL4: number;
  stoppedReason: string | null;
}

const ROUTH_CRIT_MU = (1 - Math.sqrt(23 / 27)) / 2; // ≈ 0.0385208965
const DT_RK4 = 0.004;
const MAX_TRAIL_POINTS = 1800;

function computeEffectiveU(x: number, y: number, mu: number): number {
  const r1 = Math.max(1e-5, Math.hypot(x + mu, y));
  const r2 = Math.max(1e-5, Math.hypot(x - 1 + mu, y));
  return 0.5 * (x * x + y * y) + (1 - mu) / r1 + mu / r2;
}

function computeEffectiveGradU(x: number, y: number, mu: number): [number, number] {
  const dx1 = x + mu;
  const dx2 = x - 1 + mu;
  const r1 = Math.max(1e-4, Math.hypot(dx1, y));
  const r2 = Math.max(1e-4, Math.hypot(dx2, y));
  const r1_3 = r1 * r1 * r1;
  const r2_3 = r2 * r2 * r2;
  const ux = x - ((1 - mu) * dx1) / r1_3 - (mu * dx2) / r2_3;
  const uy = y - ((1 - mu) * y) / r1_3 - (mu * y) / r2_3;
  return [ux, uy];
}

function computeAccel(x: number, y: number, vx: number, vy: number, mu: number): [number, number] {
  const [ux, uy] = computeEffectiveGradU(x, y, mu);
  return [ux + 2 * vy, uy - 2 * vx];
}

function computeJacobi(x: number, y: number, vx: number, vy: number, mu: number): number {
  return 2 * computeEffectiveU(x, y, mu) - (vx * vx + vy * vy);
}

function solveCollinearX(f: (x: number) => number, low: number, high: number): number {
  let a = low;
  let b = high;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (a + b);
    if (f(mid) < 0) a = mid;
    else b = mid;
  }
  return 0.5 * (a + b);
}

function computeLagrangePoints(mu: number): LagrangePositions {
  const f = (x: number) => {
    const dx1 = x + mu;
    const dx2 = x - 1 + mu;
    const r1 = Math.abs(dx1);
    const r2 = Math.abs(dx2);
    return x - ((1 - mu) * dx1) / (r1 * r1 * r1) - (mu * dx2) / (r2 * r2 * r2);
  };

  const l1 = solveCollinearX(f, -mu + 1e-4, 1 - mu - 1e-4);
  const l2 = solveCollinearX(f, 1 - mu + 1e-4, 2.2);
  const l3 = solveCollinearX(f, -2.2, -mu - 1e-4);
  const l4x = 0.5 - mu;
  const l4y = Math.sqrt(3) / 2;

  return {
    l1,
    l2,
    l3,
    l4x,
    l4y,
    l5x: l4x,
    l5y: -l4y,
    cjL1: 2 * computeEffectiveU(l1, 0, mu),
    cjL2: 2 * computeEffectiveU(l2, 0, mu),
    cjL3: 2 * computeEffectiveU(l3, 0, mu),
    cjL4: 3 - mu + mu * mu,
  };
}

function computeL4Eigenvalues(mu: number): L4EigenInfo {
  const disc = 1 - 27 * mu * (1 - mu);
  if (disc >= 0) {
    const s = Math.sqrt(disc);
    const omegaLong = Math.sqrt(Math.max(0, (1 - s) / 2));
    const omegaShort = Math.sqrt(Math.max(0, (1 + s) / 2));
    return {
      isStable: true,
      omegaLong,
      omegaShort,
      realGrowth: 0,
      imagPart: omegaLong,
      roots: [
        { re: 0, im: omegaShort },
        { re: 0, im: -omegaShort },
        { re: 0, im: omegaLong },
        { re: 0, im: -omegaLong },
      ],
    };
  }
  const beta = Math.sqrt(-disc);
  // lambda^2 = (-1 +/- i * beta) / 2 = r * exp(i * (pi -/+ phi))
  const mag = Math.sqrt(0.25 + 0.25 * beta * beta);
  const alpha = Math.sqrt(Math.max(0, (mag - 0.5) / 2));
  const gamma = Math.sqrt(Math.max(0, (mag + 0.5) / 2));
  return {
    isStable: false,
    omegaLong: 0,
    omegaShort: 0,
    realGrowth: alpha,
    imagPart: gamma,
    roots: [
      { re: alpha, im: gamma },
      { re: alpha, im: -gamma },
      { re: -alpha, im: gamma },
      { re: -alpha, im: -gamma },
    ],
  };
}

function buildInitialState(
  preset: OrbitPresetId,
  mu: number,
  deltaR0: number,
  lp: LagrangePositions
): ProbeSimState {
  let x = 0;
  let y = 0;
  let vx = 0;
  let vy = 0;

  if (preset === 'horseshoe') {
    // Co-orbital horseshoe launch near L3 with matched relative drift
    x = -1.0 - deltaR0 * 0.93;
    y = 0;
    vx = 0;
    vy = 1.73 * deltaR0;
  } else if (preset === 'l2_saddle') {
    // Linearized Lyapunov initial tangential velocity around L2 saddle
    const r1 = lp.l2 + mu;
    const r2 = lp.l2 - 1 + mu;
    const b2 = (1 - mu) / (r1 * r1 * r1) + mu / (r2 * r2 * r2);
    const uxx = 1 + 2 * b2;
    const uyy = 1 - b2;
    const b = 4 - uxx - uyy;
    const c = uxx * uyy;
    const lam2 = (-b - Math.sqrt(b * b - 4 * c)) / 2;
    const w = Math.sqrt(Math.max(0.01, -lam2));
    x = lp.l2 + deltaR0;
    y = 0;
    vx = 0;
    vy = -0.5 * (w * w + uxx) * deltaR0;
  } else {
    // Tadpole or Routh-unstable launch near L4 with Keplerian shear velocity to isolate slow mode
    const r = 1 + deltaR0;
    const cos60 = 0.5;
    const sin60 = Math.sqrt(3) / 2;
    x = -mu + r * cos60;
    y = r * sin60;
    const vTheta = -1.5 * deltaR0;
    vx = -vTheta * sin60;
    vy = vTheta * cos60;
  }

  const cJ0 = computeJacobi(x, y, vx, vy, mu);
  return {
    x,
    y,
    vx,
    vy,
    t: 0,
    cJ0,
    cJ: cJ0,
    maxDrift: 0,
    stoppedReason: null,
    trail: [{ x, y }],
  };
}

function rk4Step(st: ProbeSimState, dt: number, mu: number): void {
  const { x, y, vx, vy } = st;
  const [ax1, ay1] = computeAccel(x, y, vx, vy, mu);
  const k1x = vx;
  const k1y = vy;
  const k1vx = ax1;
  const k1vy = ay1;

  const [ax2, ay2] = computeAccel(
    x + 0.5 * dt * k1x,
    y + 0.5 * dt * k1y,
    vx + 0.5 * dt * k1vx,
    vy + 0.5 * dt * k1vy,
    mu
  );
  const k2x = vx + 0.5 * dt * k1vx;
  const k2y = vy + 0.5 * dt * k1vy;
  const k2vx = ax2;
  const k2vy = ay2;

  const [ax3, ay3] = computeAccel(
    x + 0.5 * dt * k2x,
    y + 0.5 * dt * k2y,
    vx + 0.5 * dt * k2vx,
    vy + 0.5 * dt * k2vy,
    mu
  );
  const k3x = vx + 0.5 * dt * k2vx;
  const k3y = vy + 0.5 * dt * k2vy;
  const k3vx = ax3;
  const k3vy = ay3;

  const [ax4, ay4] = computeAccel(
    x + dt * k3x,
    y + dt * k3y,
    vx + dt * k3vx,
    vy + dt * k3vy,
    mu
  );
  const k4x = vx + dt * k3vx;
  const k4y = vy + dt * k3vy;
  const k4vx = ax4;
  const k4vy = ay4;

  st.x += (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
  st.y += (dt / 6) * (k1y + 2 * k2y + 2 * k3y + k4y);
  st.vx += (dt / 6) * (k1vx + 2 * k2vx + 2 * k3vx + k4vx);
  st.vy += (dt / 6) * (k1vy + 2 * k2vy + 2 * k3vy + k4vy);
  st.t += dt;
}

function advanceProbeSteps(st: ProbeSimState, steps: number, mu: number): void {
  if (st.stoppedReason) return;
  for (let i = 0; i < steps; i++) {
    rk4Step(st, DT_RK4, mu);
    const r1 = Math.hypot(st.x + mu, st.y);
    const r2 = Math.hypot(st.x - 1 + mu, st.y);
    const rOrigin = Math.hypot(st.x, st.y);

    if (r1 < 0.045 || r2 < 0.028) {
      st.stoppedReason = '探測器接近主天體重力奇異區已自動暫停';
      break;
    }
    if (rOrigin > 2.3) {
      st.stoppedReason = '探測器已脫離共轉系統可視區域 (r > 2.3)';
      break;
    }
    if (i % 4 === 0) {
      st.trail.push({ x: st.x, y: st.y });
      if (st.trail.length > MAX_TRAIL_POINTS) {
        st.trail.shift();
      }
    }
  }
  st.cJ = computeJacobi(st.x, st.y, st.vx, st.vy, mu);
  const drift = Math.abs(st.cJ - st.cJ0);
  if (drift > st.maxDrift) st.maxDrift = drift;
}

function makeSnapshot(st: ProbeSimState, lp: LagrangePositions): SimSnapshot {
  const drift = Math.abs(st.cJ - st.cJ0);
  return {
    t: st.t,
    x: st.x,
    y: st.y,
    vx: st.vx,
    vy: st.vy,
    cJ0: st.cJ0,
    cJ: st.cJ,
    drift,
    maxDrift: Math.max(st.maxDrift, drift),
    distToL4: Math.hypot(st.x - lp.l4x, st.y - lp.l4y),
    stoppedReason: st.stoppedReason,
  };
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  dx: number,
  dy: number,
  color: string,
  dashed = false
): void {
  const len = Math.hypot(dx, dy);
  if (len < 3) return;
  const maxLen = 48;
  const scale = len > maxLen ? maxLen / len : 1;
  const ex = x1 + dx * scale;
  const ey = y1 + dy * scale;
  const angle = Math.atan2(ey - y1, ex - x1);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  if (dashed) ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  ctx.setLineDash([]);

  const head = 6.5;
  ctx.beginPath();
  ctx.moveTo(ex, ey);
  ctx.lineTo(ex - head * Math.cos(angle - Math.PI / 6), ey - head * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(ex - head * Math.cos(angle + Math.PI / 6), ey - head * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export const LagrangePointsOrbitSimulator: React.FC = () => {
  const [preset, setPreset] = useState<OrbitPresetId>('tadpole');
  const [mu, setMu] = useState<number>(0.01215);
  const [deltaR0, setDeltaR0] = useState<number>(0.02);
  const [speedMult, setSpeedMult] = useState<number>(2);
  const [showVectors, setShowVectors] = useState<boolean>(true);
  const [showZvc, setShowZvc] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);

  const lp = useMemo(() => computeLagrangePoints(mu), [mu]);
  const eigen = useMemo(() => computeL4Eigenvalues(mu), [mu]);

  const simRef = useRef<ProbeSimState>(buildInitialState('tadpole', 0.01215, 0.02, lp));
  const [snapshot, setSnapshot] = useState<SimSnapshot>(() => makeSnapshot(simRef.current, lp));

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const zvcOffscreenRef = useRef<{
    mu: number;
    cJ: number;
    canvas: HTMLCanvasElement;
  } | null>(null);

  const resetSimulation = (
    nextPreset: OrbitPresetId = preset,
    nextMu: number = mu,
    nextDeltaR0: number = deltaR0,
    autoPlay?: boolean
  ) => {
    const nextLp = computeLagrangePoints(nextMu);
    const fresh = buildInitialState(nextPreset, nextMu, nextDeltaR0, nextLp);
    simRef.current = fresh;
    setSnapshot(makeSnapshot(fresh, nextLp));
    if (typeof autoPlay === 'boolean') {
      setIsPlaying(autoPlay);
    }
  };

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      const stepsPerFrame = speedMult === 1 ? 6 : speedMult === 2 ? 14 : 28;
      advanceProbeSteps(simRef.current, stepsPerFrame, mu);
      setSnapshot(makeSnapshot(simRef.current, lp));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, mu, speedMult, lp]);

  useEffect(() => {
    void snapshot.t;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const st = simRef.current;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#020617');
    bg.addColorStop(1, '#091122');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // ─── Left Panel: Rotating Synodic Frame ───
    const mapX = 16;
    const mapY = 30;
    const mapW = 532;
    const mapH = H - 46;
    const worldSpan = 3.05; // [-1.525, +1.525] vertically/horizontally
    const scalePx = mapH / worldSpan;
    const cx = mapX + mapW / 2;
    const cy = mapY + mapH / 2;

    const toPx = (wx: number, wy: number): [number, number] => [
      cx + wx * scalePx,
      cy - wy * scalePx,
    ];

    ctx.save();
    ctx.beginPath();
    ctx.rect(mapX, mapY, mapW, mapH);
    ctx.clip();

    // ZVC & Forbidden Region + Elevation Contours via cached offscreen grid
    if (showZvc) {
      const cache = zvcOffscreenRef.current;
      const cJTarget = st.cJ0;
      if (
        !cache ||
        Math.abs(cache.mu - mu) > 1e-9 ||
        Math.abs(cache.cJ - cJTarget) > 1e-6
      ) {
        const gw = 160;
        const gh = Math.round((gw * mapH) / mapW);
        const off = document.createElement('canvas');
        off.width = gw;
        off.height = gh;
        const octx = off.getContext('2d');
        if (octx) {
          const img = octx.createImageData(gw, gh);
          const vals = new Float32Array(gw * gh);
          for (let j = 0; j < gh; j++) {
            const py = ((j + 0.5) / gh) * mapH + mapY;
            const wy = (cy - py) / scalePx;
            for (let i = 0; i < gw; i++) {
              const px = ((i + 0.5) / gw) * mapW + mapX;
              const wx = (px - cx) / scalePx;
              vals[j * gw + i] = 2 * computeEffectiveU(wx, wy, mu);
            }
          }
          for (let j = 0; j < gh; j++) {
            for (let i = 0; i < gw; i++) {
              const idx = j * gw + i;
              const v = vals[idx];
              const p = idx * 4;
              const isForbidden = v < cJTarget;

              let onZvcEdge = false;
              let onPotContour = false;
              if (i > 0 && j > 0) {
                const vL = vals[idx - 1];
                const vU = vals[idx - gw];
                if ((v < cJTarget) !== (vL < cJTarget) || (v < cJTarget) !== (vU < cJTarget)) {
                  onZvcEdge = true;
                }
                const step = 0.08;
                const b0 = Math.floor(v / step);
                if (Math.floor(vL / step) !== b0 || Math.floor(vU / step) !== b0) {
                  onPotContour = true;
                }
              }

              if (onZvcEdge) {
                img.data[p] = 251;
                img.data[p + 1] = 113;
                img.data[p + 2] = 133;
                img.data[p + 3] = 220;
              } else if (isForbidden) {
                const hatch = (i + j) % 6 === 0 ? 18 : 0;
                img.data[p] = 136 + hatch;
                img.data[p + 1] = 19;
                img.data[p + 2] = 55;
                img.data[p + 3] = 58 + hatch;
              } else if (onPotContour) {
                img.data[p] = 56;
                img.data[p + 1] = 189;
                img.data[p + 2] = 248;
                img.data[p + 3] = 48;
              } else {
                img.data[p] = 0;
                img.data[p + 1] = 0;
                img.data[p + 2] = 0;
                img.data[p + 3] = 0;
              }
            }
          }
          octx.putImageData(img, 0, 0);
        }
        zvcOffscreenRef.current = { mu, cJ: cJTarget, canvas: off };
      }
      if (zvcOffscreenRef.current) {
        ctx.drawImage(zvcOffscreenRef.current.canvas, mapX, mapY, mapW, mapH);
      }
    }

    // Subtle axes & unit circle
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mapX, cy);
    ctx.lineTo(mapX + mapW, cy);
    ctx.moveTo(cx, mapY);
    ctx.lineTo(cx, mapY + mapH);
    ctx.stroke();

    const [m1px, m1py] = toPx(-mu, 0);
    const [m2px, m2py] = toPx(1 - mu, 0);
    const [l4px, l4py] = toPx(lp.l4x, lp.l4y);

    // Co-orbital unit circle around m1
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(m1px, m1py, scalePx, 0, Math.PI * 2);
    ctx.stroke();

    // Equilateral triangle m1-m2-L4
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.22)';
    ctx.beginPath();
    ctx.moveTo(m1px, m1py);
    ctx.lineTo(l4px, l4py);
    ctx.lineTo(m2px, m2py);
    ctx.stroke();
    ctx.setLineDash([]);

    // L2 JWST reference halo ring when in L2 mode
    const [l2px, l2py] = toPx(lp.l2, 0);
    if (preset === 'l2_saddle') {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(l2px, l2py, Math.max(8, deltaR0 * scalePx), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Trajectory trail
    if (st.trail.length > 1) {
      const segs = 12;
      const chunk = Math.max(1, Math.floor(st.trail.length / segs));
      for (let s = 0; s < st.trail.length - 1; s += chunk) {
        const endIdx = Math.min(st.trail.length - 1, s + chunk);
        const alpha = 0.22 + 0.78 * (s / st.trail.length);
        ctx.strokeStyle =
          preset === 'routh_unstable' || !eigen.isStable
            ? `rgba(251, 113, 133, ${alpha.toFixed(2)})`
            : preset === 'l2_saddle'
              ? `rgba(251, 191, 36, ${alpha.toFixed(2)})`
              : `rgba(56, 189, 248, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        for (let i = s; i <= endIdx; i++) {
          const [tx, ty] = toPx(st.trail[i].x, st.trail[i].y);
          if (i === s) ctx.moveTo(tx, ty);
          else ctx.lineTo(tx, ty);
        }
        ctx.stroke();
      }
    }

    // Lagrange Points L1-L5
    const drawSaddleMarker = (wx: number, wy: number, label: string, offsetY = -10) => {
      const [px, py] = toPx(wx, wy);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(px - 4, py - 4);
      ctx.lineTo(px + 4, py + 4);
      ctx.moveTo(px + 4, py - 4);
      ctx.lineTo(px - 4, py + 4);
      ctx.stroke();
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, px, py + offsetY);
    };

    const drawHilltopMarker = (wx: number, wy: number, label: string, offsetY = -10) => {
      const [px, py] = toPx(wx, wy);
      const col = eigen.isStable ? '#34d399' : '#fb7185';
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(px, py - 5.5);
      ctx.lineTo(px + 5, py + 4);
      ctx.lineTo(px - 5, py + 4);
      ctx.closePath();
      ctx.fill();
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, px, py + offsetY);
    };

    drawSaddleMarker(lp.l1, 0, 'L₁', -10);
    drawSaddleMarker(lp.l2, 0, 'L₂', -10);
    drawSaddleMarker(lp.l3, 0, 'L₃', -10);
    drawHilltopMarker(lp.l4x, lp.l4y, 'L₄ (位勢峰頂)', -11);
    drawHilltopMarker(lp.l5x, lp.l5y, 'L₅', 16);

    // Primaries m1 & m2
    const m1R = Math.max(9, 13 * Math.pow(1 - mu, 0.33));
    const m2R = Math.max(4.5, 13 * Math.pow(mu, 0.33));

    const grad1 = ctx.createRadialGradient(m1px, m1py, 1, m1px, m1py, m1R * 2.2);
    grad1.addColorStop(0, '#fde047');
    grad1.addColorStop(0.5, '#f59e0b');
    grad1.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = grad1;
    ctx.beginPath();
    ctx.arc(m1px, m1py, m1R * 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(m1px, m1py, m1R, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('m₁', m1px, m1py + m1R + 13);

    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath();
    ctx.arc(m2px, m2py, m2R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#bae6fd';
    ctx.fillText('m₂', m2px, m2py + m2R + 13);

    // Current Probe + Force/Velocity Vectors
    const [ppx, ppy] = toPx(st.x, st.y);
    if (showVectors) {
      const [ux, uy] = computeEffectiveGradU(st.x, st.y, mu);
      const corX = 2 * st.vy;
      const corY = -2 * st.vx;
      const vecScale = 420;
      // Note canvas y is inverted vs world y
      drawArrow(ctx, ppx, ppy, ux * vecScale, -uy * vecScale, '#fbbf24', true); // +grad U (downhill from hilltop)
      drawArrow(ctx, ppx, ppy, st.vx * vecScale, -st.vy * vecScale, '#38bdf8', false); // velocity v
      drawArrow(ctx, ppx, ppy, corX * vecScale, -corY * vecScale, '#34d399', false); // Coriolis -2 z x v
    }

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ppx, ppy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Legend inside map bottom-left
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.fillRect(mapX + 8, mapY + mapH - 52, 248, 44);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.strokeRect(mapX + 8, mapY + mapH - 52, 248, 44);
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fda4af';
    ctx.fillText('■ 零速度曲線禁區 (2U < C_J)', mapX + 14, mapY + mapH - 35);
    ctx.fillStyle = '#34d399';
    ctx.fillText('→ 科氏力 (-2ω×v)', mapX + 14, mapY + mapH - 17);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('⇢ 滑落力 (∇U)', mapX + 124, mapY + mapH - 17);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('→ 速度 v', mapX + 204, mapY + mapH - 17);

    ctx.restore();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
    ctx.lineWidth = 1;
    ctx.strokeRect(mapX, mapY, mapW, mapH);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('A. 共轉會合座標軌道與零速度曲線 (Synodic Frame & ZVC)', mapX, 20);

    // ─── Top-Right Panel: Co-orbital Effective Potential Energy V_eff = -U(r=1, θ) ───
    const rx = 568;
    const ry = 30;
    const rw = W - rx - 16;
    const rh = 198;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('B. 同軌圓環 (r=1) 有效位能剖面 V_eff = -U', rx, 20);

    // Sample V_eff along circle centered at m1 with r = 1, theta in [12 deg, 348 deg]
    const thMin = (15 * Math.PI) / 180;
    const thMax = (345 * Math.PI) / 180;
    const nSamp = 140;
    const vVals: number[] = [];
    for (let i = 0; i <= nSamp; i++) {
      const th = thMin + (i / nSamp) * (thMax - thMin);
      const wx = -mu + Math.cos(th);
      const wy = Math.sin(th);
      vVals.push(-computeEffectiveU(wx, wy, mu));
    }
    const vMax = -lp.cjL4 / 2 + 0.04;
    const vMin = vMax - Math.max(0.28, 3.2 * mu + 0.14);

    const thToPx = (th: number) => rx + ((th - thMin) / (thMax - thMin)) * rw;
    const vToPy = (v: number) => {
      const clamped = Math.max(vMin, Math.min(vMax, v));
      return ry + rh - ((clamped - vMin) / (vMax - vMin)) * (rh - 24) - 10;
    };

    // Probe effective energy line -C_J / 2
    const eProbe = -st.cJ0 / 2;
    const ePy = vToPy(eProbe);
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.7)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(rx, ePy);
    ctx.lineTo(rx + rw, ePy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#fda4af';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`能量準位 -C_J/2 = ${eProbe.toFixed(4)}`, rx + rw - 6, Math.max(ry + 14, ePy - 4));

    // Potential curve
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i <= nSamp; i++) {
      const th = thMin + (i / nSamp) * (thMax - thMin);
      const px = thToPx(th);
      const py = vToPy(vVals[i]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Mark L4 (60 deg), L3 (180 deg), L5 (300 deg) peaks/saddle
    const markTheta = (deg: number, label: string, color: string) => {
      const th = (deg * Math.PI) / 180;
      const wx = -mu + Math.cos(th);
      const wy = Math.sin(th);
      const val = -computeEffectiveU(wx, wy, mu);
      const px = thToPx(th);
      const py = vToPy(val);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, px, py - 7);
    };
    markTheta(60, 'L₄ 峰頂', eigen.isStable ? '#34d399' : '#fb7185');
    markTheta(180, 'L₃', '#fbbf24');
    markTheta(300, 'L₅ 峰頂', eigen.isStable ? '#34d399' : '#fb7185');

    // Current probe angle marker
    let probeTheta = Math.atan2(st.y, st.x + mu);
    if (probeTheta < 0) probeTheta += Math.PI * 2;
    if (probeTheta >= thMin && probeTheta <= thMax) {
      const px = thToPx(probeTheta);
      const py = vToPy(-computeEffectiveU(st.x, st.y, mu));
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('m₂(15°)', rx + 4, ry + rh - 4);
    ctx.textAlign = 'center';
    ctx.fillText('180°', rx + rw / 2, ry + rh - 4);
    ctx.textAlign = 'right';
    ctx.fillText('m₂(345°)', rx + rw - 4, ry + rh - 4);

    // ─── Bottom-Right Panel: L4 Linearized Eigenvalue Plane ───
    const ex = 568;
    const ey = 264;
    const ew = W - ex - 16;
    const eh = H - ey - 16;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
    ctx.strokeRect(ex, ey, ew, eh);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('C. L₄ 特徵值複數平面 (Routh 穩定條件)', ex, ey - 10);

    const ecx = ex + ew / 2;
    const ecy = ey + eh / 2;

    // Unstable right half-plane shading
    ctx.fillStyle = 'rgba(244, 63, 94, 0.1)';
    ctx.fillRect(ecx, ey, ew / 2, eh);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.beginPath();
    ctx.moveTo(ex, ecy);
    ctx.lineTo(ex + ew, ecy);
    ctx.moveTo(ecx, ey);
    ctx.lineTo(ecx, ey + eh);
    ctx.stroke();

    const reSpan = 0.55;
    const imSpan = 1.25;
    for (const r of eigen.roots) {
      const px = ecx + (r.re / reSpan) * (ew * 0.44);
      const py = ecy - (r.im / imSpan) * (eh * 0.44);
      ctx.fillStyle = r.re > 1e-6 ? '#fb7185' : eigen.isStable ? '#34d399' : '#94a3b8';
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Im(λ) 虛軸振盪', ecx + 6, ey + 14);
    ctx.fillStyle = '#fda4af';
    ctx.textAlign = 'right';
    ctx.fillText('Re(λ) > 0 指數發散區', ex + ew - 6, ey + eh - 8);
    ctx.fillStyle = '#cbd5e1';
    ctx.textAlign = 'left';
    ctx.fillText(
      eigen.isStable
        ? `ω_short=${eigen.omegaShort.toFixed(3)}, ω_long=${eigen.omegaLong.toFixed(3)}`
        : `Re(λ)=±${eigen.realGrowth.toFixed(4)} (指數發散)`,
      ex + 8,
      ey + eh - 8
    );
  }, [snapshot.t, mu, preset, deltaR0, lp, eigen, showVectors, showZvc]);

  const regimeBadge = eigen.isStable
    ? '穩定虛特徵值 (μ < 0.03852)：科氏力鎖定峰頂軌道'
    : 'Routh 失穩指數發散 (μ > 0.03852)：軌道向外螺旋逃逸';

  const selectPreset = (id: OrbitPresetId, nextMu: number, nextDr: number) => {
    setPreset(id);
    setMu(nextMu);
    setDeltaR0(nextDr);
    resetSimulation(id, nextMu, nextDr, true);
  };

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-emerald-300">
              圓形限制性三體問題（CR3BP）共轉座標軌道與零速度曲線模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              四階 Runge–Kutta 積分器即時求解會合座標運動方程，實測 L₄/L₅ 峰頂穩定機制與 Routh 臨界質量比門檻
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              eigen.isStable
                ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
                : 'border-rose-500/45 bg-rose-950/60 text-rose-300'
            }`}
          >
            {regimeBadge}
          </span>
        </div>

        {/* 預設情境按鈕列 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => selectPreset('tadpole', 0.01215, 0.02)}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
              preset === 'tadpole'
                ? 'border-emerald-400 bg-emerald-900/60 text-emerald-200'
                : 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/50'
            }`}
          >
            L₄ 特洛伊穩定蝌蚪軌道 (地月 μ = 0.01215)
          </button>
          <button
            type="button"
            onClick={() => selectPreset('horseshoe', 0.005, 0.03)}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
              preset === 'horseshoe'
                ? 'border-sky-400 bg-sky-900/60 text-sky-200'
                : 'border-sky-500/40 bg-sky-950/40 text-sky-300 hover:bg-sky-900/50'
            }`}
          >
            馬蹄形共軌擺盪 (μ = 0.005)
          </button>
          <button
            type="button"
            onClick={() => selectPreset('l2_saddle', 0.01215, 0.015)}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
              preset === 'l2_saddle'
                ? 'border-amber-400 bg-amber-900/60 text-amber-200'
                : 'border-amber-500/40 bg-amber-950/40 text-amber-300 hover:bg-amber-900/50'
            }`}
          >
            L₂ 鞍點滑落與 JWST 脈衝位置保持參考 (L₂ 附近)
          </button>
          <button
            type="button"
            onClick={() => selectPreset('routh_unstable', 0.055, 0.015)}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
              preset === 'routh_unstable'
                ? 'border-rose-400 bg-rose-900/60 text-rose-200'
                : 'border-rose-500/40 bg-rose-950/40 text-rose-300 hover:bg-rose-900/50'
            }`}
          >
            超越勞斯臨界比 (μ = 0.055 &gt; 0.03852) L₄ 失穩逃逸
          </button>
        </div>

        {/* 播放與疊層控制列 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="rounded-lg border border-cyan-500/50 bg-cyan-950/50 px-2.5 py-1.5 font-semibold text-cyan-300 hover:bg-cyan-900/50"
          >
            {isPlaying ? '⏸ 暫停積分' : '▶ 繼續積分'}
          </button>
          <button
            type="button"
            onClick={() => resetSimulation(preset, mu, deltaR0, true)}
            className="rounded-lg border border-slate-600 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
          >
            ↺ 重設 t = 0
          </button>
          <button
            type="button"
            onClick={() => setSpeedMult((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-amber-300 hover:bg-slate-800"
          >
            積分倍速 {speedMult}×
          </button>
          <button
            type="button"
            onClick={() => setShowZvc((v) => !v)}
            className={`rounded-lg border px-2.5 py-1.5 transition-colors ${
              showZvc
                ? 'border-rose-500/45 bg-rose-950/40 text-rose-200'
                : 'border-slate-700 bg-slate-950 text-slate-400'
            }`}
          >
            {showZvc ? '✓ 零速度曲線禁區' : '○ 零速度曲線禁區'}
          </button>
          <button
            type="button"
            onClick={() => setShowVectors((v) => !v)}
            className={`rounded-lg border px-2.5 py-1.5 transition-colors ${
              showVectors
                ? 'border-emerald-500/45 bg-emerald-950/40 text-emerald-200'
                : 'border-slate-700 bg-slate-950 text-slate-400'
            }`}
          >
            {showVectors ? '✓ 科氏力與滑落向量' : '○ 科氏力與滑落向量'}
          </button>
          {snapshot.stoppedReason && (
            <span className="ml-1 rounded border border-amber-500/40 bg-amber-950/50 px-2 py-1 text-[11px] text-amber-200">
              {snapshot.stoppedReason}
            </span>
          )}
        </div>
      </div>

      {/* 主畫布 */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
        <canvas
          ref={canvasRef}
          width={920}
          height={480}
          className="block w-full h-auto rounded-lg"
        />
      </div>

      {/* 即時遙測指標卡 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">雅可比積分常數 C_J</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            {snapshot.cJ.toFixed(6)}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-500">
            L₄ 峰頂 C_J(L₄) = {lp.cjL4.toFixed(5)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">RK4 雅可比飄移 |ΔC_J|</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {snapshot.maxDrift.toExponential(2)}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-500">
            無因次時間 t = {snapshot.t.toFixed(2)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">L₄ 線性穩定特徵值狀態</div>
          <div
            className={`mt-1 font-mono text-xs sm:text-sm font-bold ${
              eigen.isStable ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {eigen.isStable ? '穩定虛特徵值' : 'Routh 失穩指數發散'}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-500">
            {eigen.isStable
              ? `ω_long = ${eigen.omegaLong.toFixed(4)} / ω_short = ${eigen.omegaShort.toFixed(4)}`
              : `增長率 Re(λ) = +${eigen.realGrowth.toFixed(4)}`}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">質量比 μ ／ 距 L₄ 偏移</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            μ = {mu.toFixed(5)}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-slate-500">
            |r - L₄| = {snapshot.distToL4.toFixed(4)} · μ_crit = {ROUTH_CRIT_MU.toFixed(5)}
          </div>
        </div>
      </div>

      {/* 滑桿控制 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">
              雙星／行星質量比 μ = m₂ / (m₁ + m₂)
            </span>
            <span className="font-mono font-bold text-emerald-300">{mu.toFixed(5)}</span>
          </div>
          <input
            type="range"
            aria-label="質量參數 μ"
            min={0.001}
            max={0.08}
            step={0.001}
            value={mu}
            onChange={(e) => {
              const nextMu = parseFloat(e.target.value);
              setMu(nextMu);
              resetSimulation(preset, nextMu, deltaR0);
            }}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.001 (日木級)</span>
            <span>0.01215 (地月)</span>
            <span>0.03852 (Routh 臨界)</span>
            <span>0.080</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">初始平衡點徑向微擾 Δr₀</span>
            <span className="font-mono font-bold text-sky-300">{deltaR0.toFixed(3)}</span>
          </div>
          <input
            type="range"
            aria-label="初始擾動 Δr0"
            min={0.005}
            max={0.08}
            step={0.005}
            value={deltaR0}
            onChange={(e) => {
              const nextDr = parseFloat(e.target.value);
              setDeltaR0(nextDr);
              resetSimulation(preset, mu, nextDr);
            }}
            className="mt-2 w-full accent-sky-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.005 (微小擾動)</span>
            <span>0.020 (蝌蚪軌道)</span>
            <span>0.080 (寬幅擺盪)</span>
          </div>
        </div>
      </div>

      {/* 模型簡化邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：本模擬器採平面圓形限制性三體問題（Planar CR3BP，e = 0、無因次化 m₁ + m₂ = 1、距離 R = 1、ω = 1）與固定步長 Δt = 0.004 之四階 Runge–Kutta 積分；真實太陽－地球系統 μ ≈ 3.003×10⁻⁶，JWST 於日地 L₂ 需每約 21 天施以 Δv 脈衝修正鞍點偏離，本模擬以較大 μ（如 0.01215）使 L₁–L₅ 鞍點結構與零速度禁區在平面尺度下清晰可辨。
        </p>
      </div>
    </div>
  );
};
