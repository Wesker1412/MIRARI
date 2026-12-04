import React, { useEffect, useRef, useState } from 'react';

type SwimmerMode = 'scallop_stokes' | 'purcell_3link' | 'helical_wave' | 'scallop_inertial';

interface SwimmerPoint {
  t: number;
  x: number;
}

interface VortexWake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
}

interface SwimmerSimState {
  phase: number; // [0, 1) within current gait cycle
  time: number; // dimensionless cycles elapsed
  x: number; // cumulative displacement in μm
  uInertial: number; // inertial velocity offset for high-Re scallop
  theta1: number; // rad (or main hinge angle / mode 1)
  theta2: number; // rad (second hinge / mode 2)
  history: SwimmerPoint[];
  shapeTrail: Array<{ q1: number; q2: number }>;
  vortices: VortexWake[];
  tracers: Array<{ x: number; y: number }>;
}

interface TelemetrySnapshot {
  time: number;
  x: number;
  theta1: number;
  theta2: number;
  reynolds: number;
  stoppingDistText: string;
  stoppingRatioText: string;
  cycleDisplacement: number;
  enclosedArea: number;
}

const MAX_HISTORY_POINTS = 260;
const MAX_TRAIL_POINTS = 140;
const LINK_LEN_UM = 0.85; // μm per link -> 3-link total length ~ 2.55 μm
const SCALLOP_BLADE_UM = 1.25;
const FLAGELLUM_LEN_UM = 2.4;
const ZETA_PAR = 1.0;
const ZETA_PERP = 2.0; // slender-body anisotropic drag ratio ζ_⊥ / ζ_∥ ≈ 2

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes piecewise-smooth gait phase coordinates (θ₁, θ₂) and time derivatives (dθ₁/dφ, dθ₂/dφ)
 * for normalized cycle variable φ ∈ [0, 1).
 */
function evaluateGait(
  mode: SwimmerMode,
  phi: number,
  thetaMaxRad: number,
  speedAsym: number,
  handedness: 1 | -1
): { theta1: number; theta2: number; dTheta1: number; dTheta2: number } {
  const p = ((phi % 1) + 1) % 1;

  if (mode === 'scallop_stokes' || mode === 'scallop_inertial') {
    // Reciprocal 1-DOF hinge: slow open (duration T_open), fast snap shut (duration T_close)
    // speedAsym = T_open / T_close >= 1.0
    const openFrac = speedAsym / (1 + speedAsym);
    const closeFrac = 1 - openFrac;
    const baseOpen = degToRad(12);
    const amp = thetaMaxRad;

    if (p < openFrac) {
      const s = p / openFrac;
      const smooth = 0.5 - 0.5 * Math.cos(Math.PI * s);
      const dSmooth = (0.5 * Math.PI * Math.sin(Math.PI * s)) / openFrac;
      const theta = baseOpen + amp * smooth;
      const dTheta = amp * dSmooth;
      return { theta1: theta, theta2: 0, dTheta1: dTheta, dTheta2: 0 };
    }
    const s = (p - openFrac) / Math.max(1e-6, closeFrac);
    const smooth = 0.5 + 0.5 * Math.cos(Math.PI * s);
    const dSmooth = (-0.5 * Math.PI * Math.sin(Math.PI * s)) / Math.max(1e-6, closeFrac);
    const theta = baseOpen + amp * smooth;
    const dTheta = amp * dSmooth;
    return { theta1: theta, theta2: 0, dTheta1: dTheta, dTheta2: 0 };
  }

  if (mode === 'purcell_3link') {
    // 4-stroke square loop in 2D shape space (θ₁, θ₂) ∈ [-θ_max, +θ_max]²
    // speedAsym scales strokes 1 & 2 vs 3 & 4 to show Stokes rate-independence
    const halfWeight = speedAsym / (1 + speedAsym);
    const s1End = 0.5 * halfWeight;
    const s2End = halfWeight;
    const s3End = halfWeight + 0.5 * (1 - halfWeight);

    // Smooth corner profile inside each stroke to keep derivatives continuous
    const segInterp = (u: number, len: number) => {
      const val = 0.5 - 0.5 * Math.cos(Math.PI * u);
      const dVal = (0.5 * Math.PI * Math.sin(Math.PI * u)) / Math.max(1e-6, len);
      return { val, dVal };
    };

    let q1 = 0;
    let q2 = 0;
    let dq1 = 0;
    let dq2 = 0;

    if (p < s1End) {
      const len = s1End;
      const { val, dVal } = segInterp(p / len, len);
      q1 = -thetaMaxRad + 2 * thetaMaxRad * val;
      q2 = -thetaMaxRad;
      dq1 = 2 * thetaMaxRad * dVal;
      dq2 = 0;
    } else if (p < s2End) {
      const len = s2End - s1End;
      const { val, dVal } = segInterp((p - s1End) / len, len);
      q1 = thetaMaxRad;
      q2 = -thetaMaxRad + 2 * thetaMaxRad * val;
      dq1 = 0;
      dq2 = 2 * thetaMaxRad * dVal;
    } else if (p < s3End) {
      const len = s3End - s2End;
      const { val, dVal } = segInterp((p - s2End) / len, len);
      q1 = thetaMaxRad - 2 * thetaMaxRad * val;
      q2 = thetaMaxRad;
      dq1 = -2 * thetaMaxRad * dVal;
      dq2 = 0;
    } else {
      const len = 1 - s3End;
      const { val, dVal } = segInterp((p - s3End) / len, len);
      q1 = -thetaMaxRad;
      q2 = thetaMaxRad - 2 * thetaMaxRad * val;
      dq1 = 0;
      dq2 = -2 * thetaMaxRad * dVal;
    }

    if (handedness === 1) {
      return { theta1: q1, theta2: q2, dTheta1: dq1, dTheta2: dq2 };
    }
    return { theta1: q2, theta2: q1, dTheta1: dq2, dTheta2: dq1 };
  }

  // helical_wave: orthogonal travelling-wave mode projection (q1, q2) = θ_max (cos φ, ±sin φ)
  const omega = 2 * Math.PI;
  const phaseAngle = handedness * omega * p;
  return {
    theta1: thetaMaxRad * Math.cos(phaseAngle),
    theta2: thetaMaxRad * Math.sin(phaseAngle),
    dTheta1: -handedness * omega * thetaMaxRad * Math.sin(phaseAngle),
    dTheta2: handedness * omega * thetaMaxRad * Math.cos(phaseAngle),
  };
}

/**
 * Exact 3x3 linear solver via Gaussian elimination with partial pivoting.
 */
function solve3x3(A: number[][], b: number[]): [number, number, number] {
  const M = [
    [A[0][0], A[0][1], A[0][2], b[0]],
    [A[1][0], A[1][1], A[1][2], b[1]],
    [A[2][0], A[2][1], A[2][2], b[2]],
  ];

  for (let col = 0; col < 3; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) pivotRow = r;
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-12) continue;
    for (let r = col + 1; r < 3; r++) {
      const factor = M[r][col] / diag;
      for (let c = col; c < 4; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = [0, 0, 0];
  for (let r = 2; r >= 0; r--) {
    let sum = M[r][3];
    for (let c = r + 1; c < 3; c++) sum -= M[r][c] * x[c];
    x[r] = Math.abs(M[r][r]) > 1e-12 ? sum / M[r][r] : 0;
  }
  return [x[0], x[1], x[2]];
}

/**
 * Exact Resistive Force Theory (RFT) instantaneous velocity for Purcell's 3-link swimmer
 * enforcing force-free and torque-free Stokes balance via exact 2-point Gauss-Legendre integration.
 */
function computeThreeLinkRftVelocity(
  theta1: number,
  theta2: number,
  dTheta1: number,
  dTheta2: number
): number {
  const L = LINK_LEN_UM;
  const gaussNodes = [0.5 - 1 / (2 * Math.sqrt(3)), 0.5 + 1 / (2 * Math.sqrt(3))];

  const A = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const rhs = [0, 0, 0];

  const accumulateSegment = (
    rx: number,
    ry: number,
    tx: number,
    ty: number,
    vxRel: number,
    vyRel: number,
    weight: number
  ) => {
    const nx = -ty;
    const ny = tx;
    const Rxx = ZETA_PAR * tx * tx + ZETA_PERP * nx * nx;
    const Rxy = (ZETA_PAR - ZETA_PERP) * tx * ty;
    const Ryy = ZETA_PAR * ty * ty + ZETA_PERP * ny * ny;

    // Velocity at point r: (Ux - Ω*ry + vxRel, Uy + Ω*rx + vyRel)
    // Force balance: Σ R * v = 0, Torque balance: Σ (rx * Fy - ry * Fx) = 0
    A[0][0] += weight * Rxx;
    A[0][1] += weight * Rxy;
    A[0][2] += weight * (-Rxx * ry + Rxy * rx);

    A[1][0] += weight * Rxy;
    A[1][1] += weight * Ryy;
    A[1][2] += weight * (-Rxy * ry + Ryy * rx);

    A[2][0] += weight * (rx * Rxy - ry * Rxx);
    A[2][1] += weight * (rx * Ryy - ry * Rxy);
    A[2][2] += weight * (rx * (-Rxy * ry + Ryy * rx) - ry * (-Rxx * ry + Rxy * rx));

    const fxRel = Rxx * vxRel + Rxy * vyRel;
    const fyRel = Rxy * vxRel + Ryy * vyRel;
    rhs[0] -= weight * fxRel;
    rhs[1] -= weight * fyRel;
    rhs[2] -= weight * (rx * fyRel - ry * fxRel);
  };

  // Link 2 (central body): from (-L/2, 0) to (+L/2, 0)
  for (const s of gaussNodes) {
    const u = (s - 0.5) * L;
    accumulateSegment(u, 0, 1, 0, 0, 0, 0.5 * L);
  }

  // Link 1 (rear arm): attached at (-L/2, 0), extending backward along -(cos θ1, sin θ1)
  const t1x = Math.cos(theta1);
  const t1y = Math.sin(theta1);
  for (const s of gaussNodes) {
    const u = s * L;
    const rx = -0.5 * L - u * t1x;
    const ry = -u * t1y;
    const vxRel = u * t1y * dTheta1;
    const vyRel = -u * t1x * dTheta1;
    accumulateSegment(rx, ry, t1x, t1y, vxRel, vyRel, 0.5 * L);
  }

  // Link 3 (front arm): attached at (+L/2, 0), extending forward along (cos θ2, sin θ2)
  const t3x = Math.cos(theta2);
  const t3y = Math.sin(theta2);
  for (const s of gaussNodes) {
    const u = s * L;
    const rx = 0.5 * L + u * t3x;
    const ry = u * t3y;
    const vxRel = -u * t3y * dTheta2;
    const vyRel = u * t3x * dTheta2;
    accumulateSegment(rx, ry, t3x, t3y, vxRel, vyRel, 0.5 * L);
  }

  const [ux] = solve3x3(A, rhs);
  return ux;
}

/**
 * Exact RFT instantaneous x-velocity for a 1-hinge two-blade scallop in Stokes flow,
 * where blades open forward from the rear hinge along (cos α, ±sin α), α = θ/2.
 */
function computeScallopStokesVelocity(theta: number, dTheta: number): number {
  const alpha = 0.5 * theta;
  const dAlpha = 0.5 * dTheta;
  const sinA = Math.sin(alpha);
  const cosA = Math.cos(alpha);
  const denom = ZETA_PAR * cosA * cosA + ZETA_PERP * sinA * sinA;
  return (0.5 * ZETA_PERP * SCALLOP_BLADE_UM * sinA * dAlpha) / Math.max(1e-6, denom);
}

/**
 * Exact RFT x-velocity for a propagating sinusoidal flagellum wave with anisotropic drag.
 */
function computeWaveRftVelocity(
  phi: number,
  thetaMaxRad: number,
  handedness: 1 | -1
): number {
  const nSeg = 24;
  const ds = FLAGELLUM_LEN_UM / nSeg;
  const k = (2 * Math.PI) / (FLAGELLUM_LEN_UM * 0.75);
  const omega = 2 * Math.PI;
  const amp = Math.tan(0.5 * thetaMaxRad) / k;
  const headDrag = 0.85 * ZETA_PERP;

  let thrustNum = 0;
  let dragDen = headDrag;

  for (let i = 0; i < nSeg; i++) {
    const s = (i + 0.5) * ds;
    // Wave propagates from head toward tail (+s = -x) for handedness = +1 -> forward (+x) thrust
    const phase = k * s - handedness * omega * phi;
    const slope = -k * amp * Math.cos(phase);
    const vy = -handedness * omega * amp * Math.cos(phase);
    const beta = Math.atan(slope);
    const sinB = Math.sin(beta);
    const cosB = Math.cos(beta);

    thrustNum += (ZETA_PERP - ZETA_PAR) * sinB * cosB * vy * ds;
    dragDen += (ZETA_PAR * cosB * cosB + ZETA_PERP * sinB * sinB) * ds;
  }

  return thrustNum / Math.max(1e-6, dragDen);
}

/**
 * Inertial activation factor σ(Re) ∈ [0, 1] that is strictly 0 in the Stokes regime (Re ≤ 10⁻²)
 * and smoothly activates vortex-shedding propulsion as inertia dominates (Re ≫ 1).
 */
function computeInertialFactor(reynolds: number): number {
  if (reynolds <= 0.02) return 0;
  return (reynolds * reynolds) / (reynolds * reynolds + 40);
}

/**
 * Integrates one full gait cycle deterministically to compute exact net displacement Δx/cycle
 * and signed configuration-space area ∮ θ₁ dθ₂.
 */
function computeExactCycleMetrics(
  mode: SwimmerMode,
  logRe: number,
  thetaMaxDeg: number,
  speedAsym: number,
  handedness: 1 | -1
): { cycleDisplacement: number; enclosedArea: number; reynolds: number } {
  const reynolds = Math.pow(10, logRe);
  const thetaMaxRad = degToRad(thetaMaxDeg);
  const steps = 240;
  const dPhi = 1 / steps;
  const sigma = computeInertialFactor(reynolds);

  let netDx = 0;
  let area = 0;
  let uInert = 0;
  const inertDecay = Math.exp(-3.2 * dPhi);

  for (let i = 0; i < steps; i++) {
    const phi = (i + 0.5) * dPhi;
    const g = evaluateGait(mode, phi, thetaMaxRad, speedAsym, handedness);
    const gPrev = evaluateGait(mode, i * dPhi, thetaMaxRad, speedAsym, handedness);
    const gNext = evaluateGait(mode, (i + 1) * dPhi, thetaMaxRad, speedAsym, handedness);

    // Signed Green's theorem area: 0.5 * ∮ (θ₁ dθ₂ - θ₂ dθ₁)
    area += 0.5 * (gPrev.theta1 * (gNext.theta2 - gPrev.theta2) - gPrev.theta2 * (gNext.theta1 - gPrev.theta1));

    if (mode === 'scallop_stokes' || mode === 'scallop_inertial') {
      const uStokes = computeScallopStokesVelocity(g.theta1, g.dTheta1);
      // Fast snap closure (dTheta1 < 0) sheds backward fluid jet under inertia -> positive forward thrust
      const jetImpulse = sigma * 0.095 * (-g.dTheta1 * Math.abs(g.dTheta1)) * dPhi;
      uInert = uInert * inertDecay + jetImpulse;
      netDx += (uStokes + uInert) * dPhi;
    } else if (mode === 'purcell_3link') {
      const uRft = computeThreeLinkRftVelocity(g.theta1, g.theta2, g.dTheta1, g.dTheta2);
      netDx += uRft * dPhi;
    } else {
      const uWave = computeWaveRftVelocity(phi, thetaMaxRad, handedness);
      netDx += uWave * dPhi;
    }
  }

  // Enforce exact zero for reciprocal Stokes scallop when Re <= 0.02
  if ((mode === 'scallop_stokes' || mode === 'scallop_inertial') && sigma === 0) {
    netDx = 0;
  }

  return {
    cycleDisplacement: netDx,
    enclosedArea: area,
    reynolds,
  };
}

function formatStoppingMetrics(reynolds: number): { distText: string; ratioText: string } {
  const bodyRefUm = 2.0; // E. coli reference body length L ≈ 2 μm
  // Purcell (1977) Stokes coasting distance: d_stop = m U / (6 π μ a) = (L / 18) * Re
  const ratio = reynolds / 18;
  const distMeters = ((bodyRefUm * 1e-6) / 18) * reynolds;

  let distText = '';
  if (distMeters < 1e-9) {
    const angstrom = distMeters * 1e10;
    distText = angstrom < 0.1 ? `${angstrom.toFixed(3)} Å` : `${angstrom.toFixed(2)} Å`;
  } else if (distMeters < 1e-6) {
    distText = `${(distMeters * 1e9).toFixed(2)} nm`;
  } else if (distMeters < 1e-3) {
    distText = `${(distMeters * 1e6).toFixed(2)} μm`;
  } else {
    distText = `${(distMeters * 1e3).toFixed(2)} mm`;
  }

  const ratioText =
    ratio < 0.001
      ? `${ratio.toExponential(1)} L`
      : ratio < 1
        ? `${ratio.toFixed(3)} L`
        : `${ratio.toFixed(1)} L`;

  return { distText, ratioText };
}

function formatReynolds(reynolds: number): string {
  if (reynolds >= 10 && reynolds < 1000) return `${reynolds.toFixed(1)}`;
  const exp = Math.floor(Math.log10(reynolds));
  const mant = reynolds / Math.pow(10, exp);
  const supMap: Record<string, string> = {
    '-': '⁻',
    '0': '⁰',
    '1': '¹',
    '2': '²',
    '3': '³',
    '4': '⁴',
    '5': '⁵',
    '6': '⁶',
    '7': '⁷',
    '8': '⁸',
    '9': '⁹',
  };
  const expStr = String(exp)
    .split('')
    .map((ch) => supMap[ch] ?? ch)
    .join('');
  return `${mant.toFixed(1)}×10${expStr}`;
}

function createInitialSim(
  mode: SwimmerMode,
  thetaMaxDeg: number,
  speedAsym: number,
  handedness: 1 | -1
): SwimmerSimState {
  const g0 = evaluateGait(mode, 0, degToRad(thetaMaxDeg), speedAsym, handedness);
  const tracers: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 28; i++) {
    tracers.push({
      x: ((i * 37) % 100) / 10 - 5,
      y: (((i * 53) % 100) / 100 - 0.5) * 4.4,
    });
  }
  return {
    phase: 0,
    time: 0,
    x: 0,
    uInertial: 0,
    theta1: g0.theta1,
    theta2: g0.theta2,
    history: [{ t: 0, x: 0 }],
    shapeTrail: [{ q1: g0.theta1, q2: g0.theta2 }],
    vortices: [],
    tracers,
  };
}

function createInitialSnapshot(
  mode: SwimmerMode,
  logRe: number,
  thetaMaxDeg: number,
  speedAsym: number,
  handedness: 1 | -1
): TelemetrySnapshot {
  const g0 = evaluateGait(mode, 0, degToRad(thetaMaxDeg), speedAsym, handedness);
  const metrics = computeExactCycleMetrics(mode, logRe, thetaMaxDeg, speedAsym, handedness);
  const stop = formatStoppingMetrics(metrics.reynolds);
  return {
    time: 0,
    x: 0,
    theta1: g0.theta1,
    theta2: g0.theta2,
    reynolds: metrics.reynolds,
    stoppingDistText: stop.distText,
    stoppingRatioText: stop.ratioText,
    cycleDisplacement: metrics.cycleDisplacement,
    enclosedArea: metrics.enclosedArea,
  };
}

function stepSimState(
  st: SwimmerSimState,
  dPhi: number,
  mode: SwimmerMode,
  logRe: number,
  thetaMaxDeg: number,
  speedAsym: number,
  handedness: 1 | -1
): void {
  const reynolds = Math.pow(10, logRe);
  const sigma = computeInertialFactor(reynolds);
  const thetaMaxRad = degToRad(thetaMaxDeg);
  const subSteps = 6;
  const subDt = dPhi / subSteps;
  const inertDecay = Math.exp(-3.2 * subDt);

  for (let s = 0; s < subSteps; s++) {
    const nextPhase = (st.phase + subDt) % 1;
    const midPhase = (st.phase + 0.5 * subDt) % 1;
    const g = evaluateGait(mode, midPhase, thetaMaxRad, speedAsym, handedness);

    let ux = 0;
    if (mode === 'scallop_stokes' || mode === 'scallop_inertial') {
      const uStokes = computeScallopStokesVelocity(g.theta1, g.dTheta1);
      const jetImpulse = sigma * 0.095 * (-g.dTheta1 * Math.abs(g.dTheta1)) * subDt;
      st.uInertial = st.uInertial * inertDecay + jetImpulse;
      ux = uStokes + st.uInertial;

      // Spawn shed vortex rings during rapid inertial closure
      if (sigma > 0.2 && g.dTheta1 < -2.2 && s === 0 && st.vortices.length < 36) {
        st.vortices.push({
          x: st.x + 1.15,
          y: (Math.random() > 0.5 ? 1 : -1) * 0.35,
          vx: 1.8 + sigma * 1.4,
          vy: (Math.random() - 0.5) * 0.6,
          radius: 0.14,
          alpha: 0.85,
        });
      }
    } else if (mode === 'purcell_3link') {
      ux = computeThreeLinkRftVelocity(g.theta1, g.theta2, g.dTheta1, g.dTheta2);
    } else {
      ux = computeWaveRftVelocity(midPhase, thetaMaxRad, handedness);
    }

    st.x += ux * subDt;
    st.phase = nextPhase;
    st.time += subDt;
    st.theta1 = g.theta1;
    st.theta2 = g.theta2;
  }

  // Advance shed vortices
  for (let i = st.vortices.length - 1; i >= 0; i--) {
    const v = st.vortices[i];
    v.x += v.vx * dPhi;
    v.y += v.vy * dPhi;
    v.radius += 0.35 * dPhi;
    v.alpha -= 0.72 * dPhi;
    if (v.alpha <= 0.02) {
      st.vortices.splice(i, 1);
    }
  }

  const lastTrail = st.shapeTrail[st.shapeTrail.length - 1];
  if (
    !lastTrail ||
    Math.hypot(st.theta1 - lastTrail.q1, st.theta2 - lastTrail.q2) > 0.03
  ) {
    st.shapeTrail.push({ q1: st.theta1, q2: st.theta2 });
    if (st.shapeTrail.length > MAX_TRAIL_POINTS) {
      st.shapeTrail.shift();
    }
  }

  const lastHist = st.history[st.history.length - 1];
  if (!lastHist || st.time - lastHist.t >= 0.05) {
    st.history.push({ t: st.time, x: st.x });
    if (st.history.length > MAX_HISTORY_POINTS) {
      st.history.shift();
    }
  }
}

export const LowReynoldsSwimmerSimulator: React.FC = () => {
  const [mode, setMode] = useState<SwimmerMode>('scallop_stokes');
  const [logRe, setLogRe] = useState<number>(-4.0);
  const [thetaMaxDeg, setThetaMaxDeg] = useState<number>(55);
  const [speedAsym, setSpeedAsym] = useState<number>(4.0);
  const [handedness, setHandedness] = useState<1 | -1>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return true;
  });

  const [snapshot, setSnapshot] = useState<TelemetrySnapshot>(() =>
    createInitialSnapshot('scallop_stokes', -4.0, 55, 4.0, 1)
  );

  const simRef = useRef<SwimmerSimState>(createInitialSim('scallop_stokes', 55, 4.0, 1));
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const syncTelemetry = (
    nextMode: SwimmerMode,
    nextLogRe: number,
    nextThetaDeg: number,
    nextAsym: number,
    nextHand: 1 | -1
  ) => {
    const st = simRef.current;
    const metrics = computeExactCycleMetrics(
      nextMode,
      nextLogRe,
      nextThetaDeg,
      nextAsym,
      nextHand
    );
    const stop = formatStoppingMetrics(metrics.reynolds);
    setSnapshot({
      time: st.time,
      x: st.x,
      theta1: st.theta1,
      theta2: st.theta2,
      reynolds: metrics.reynolds,
      stoppingDistText: stop.distText,
      stoppingRatioText: stop.ratioText,
      cycleDisplacement: metrics.cycleDisplacement,
      enclosedArea: metrics.enclosedArea,
    });
  };

  const resetSimulation = (
    nextMode = mode,
    nextLogRe = logRe,
    nextThetaDeg = thetaMaxDeg,
    nextAsym = speedAsym,
    nextHand = handedness
  ) => {
    simRef.current = createInitialSim(nextMode, nextThetaDeg, nextAsym, nextHand);
    syncTelemetry(nextMode, nextLogRe, nextThetaDeg, nextAsym, nextHand);
  };

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      stepSimState(simRef.current, 0.014, mode, logRe, thetaMaxDeg, speedAsym, handedness);
      syncTelemetry(mode, logRe, thetaMaxDeg, speedAsym, handedness);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, mode, logRe, thetaMaxDeg, speedAsym, handedness]);

  useEffect(() => {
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

    // ─── Panel A (Left): Fluid Tank & Swimmer Geometry ───
    const tankX = 20;
    const tankY = 34;
    const tankW = 516;
    const tankH = H - 56;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(tankX, tankY, tankW, tankH);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(tankX, tankY, tankW, tankH);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    const panelATitle =
      mode === 'scallop_stokes' || mode === 'scallop_inertial'
        ? logRe >= 0
          ? 'A. 大尺度慣性流體槽（渦流噴射打破時間反演）'
          : 'A. 史托克斯黏滯槽：1-鉸鏈扇貝（快收慢張仍原地打轉）'
        : mode === 'purcell_3link'
          ? 'A. 史托克斯黏滯槽：Purcell 雙鉸鏈三連桿游泳者'
          : 'A. 史托克斯黏滯槽：各向異性阻力（F_⊥ ≠ F_∥）行波鞭毛';
    ctx.fillText(panelATitle, tankX, tankY - 10);

    // Camera follows swimmer wrapped cleanly every 8 μm, plus moving μm ruler
    const scalePxPerUm = 68;
    const tankCenterX = tankX + tankW * 0.5;
    const tankCenterY = tankY + tankH * 0.48;
    const camShiftUm = st.x;
    const wrappedShiftPx = ((camShiftUm * scalePxPerUm) % (scalePxPerUm * 2) + scalePxPerUm * 2) % (scalePxPerUm * 2);

    ctx.save();
    ctx.beginPath();
    ctx.rect(tankX + 1, tankY + 1, tankW - 2, tankH - 2);
    ctx.clip();

    // Vertical grid lines representing fixed fluid frame (moving backward as swimmer advances)
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.55)';
    ctx.lineWidth = 1;
    for (let gx = tankX - scalePxPerUm * 2; gx <= tankX + tankW + scalePxPerUm * 2; gx += scalePxPerUm) {
      const lineX = gx - wrappedShiftPx;
      ctx.beginPath();
      ctx.moveTo(lineX, tankY);
      ctx.lineTo(lineX, tankY + tankH);
      ctx.stroke();
    }

    // Horizontal center axis
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.45)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(tankX, tankCenterY);
    ctx.lineTo(tankX + tankW, tankCenterY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Fluid tracer particles anchored to fluid rest frame (wrap modulo tank width)
    for (const tr of st.tracers) {
      const relUm = (((tr.x - camShiftUm) % 7.5) + 7.5 + 3.75) % 7.5 - 3.75;
      const px = tankCenterX + relUm * scalePxPerUm;
      const py = tankCenterY + tr.y * scalePxPerUm;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.38)';
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shed vortex wakes (for high-Re inertial mode)
    for (const v of st.vortices) {
      const px = tankCenterX + (v.x - camShiftUm) * scalePxPerUm;
      const py = tankCenterY + v.y * scalePxPerUm;
      ctx.strokeStyle = `rgba(56, 189, 248, ${clamp(v.alpha, 0, 0.9)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, v.radius * scalePxPerUm, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Reference start flag (at x = 0 in fluid rest frame if visible, else arrow indicator)
    const originPx = tankCenterX + (0 - camShiftUm) * scalePxPerUm;
    if (originPx >= tankX + 12 && originPx <= tankX + tankW - 12) {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(originPx, tankY + 26);
      ctx.lineTo(originPx, tankY + tankH - 26);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#fbbf24';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('起點 x=0', originPx, tankY + 18);
    }

    // Draw the swimmer centered horizontally around tankCenterX (with small local excursion)
    const drawBaseX = tankCenterX;
    const drawBaseY = tankCenterY;

    if (mode === 'scallop_stokes' || mode === 'scallop_inertial') {
      const alpha = 0.5 * st.theta1;
      const bladePx = SCALLOP_BLADE_UM * scalePxPerUm;
      const hingeX = drawBaseX - bladePx * 0.45;
      const hingeY = drawBaseY;
      const topTipX = hingeX + bladePx * Math.cos(alpha);
      const topTipY = hingeY - bladePx * Math.sin(alpha);
      const botTipX = hingeX + bladePx * Math.cos(alpha);
      const botTipY = hingeY + bladePx * Math.sin(alpha);

      // Soft fluid cone fill
      const isInertialActive = computeInertialFactor(Math.pow(10, logRe)) > 0.2;
      ctx.fillStyle = isInertialActive ? 'rgba(56, 189, 248, 0.14)' : 'rgba(244, 63, 94, 0.12)';
      ctx.beginPath();
      ctx.moveTo(hingeX, hingeY);
      ctx.lineTo(topTipX, topTipY);
      ctx.lineTo(botTipX, botTipY);
      ctx.closePath();
      ctx.fill();

      // Shells
      ctx.strokeStyle = isInertialActive ? '#38bdf8' : '#fb7185';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hingeX, hingeY);
      ctx.lineTo(topTipX, topTipY);
      ctx.moveTo(hingeX, hingeY);
      ctx.lineTo(botTipX, botTipY);
      ctx.stroke();

      // Hinge joint
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(hingeX, hingeY, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(hingeX, hingeY, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Motion phase label
      const openFrac = speedAsym / (1 + speedAsym);
      const isOpening = st.phase < openFrac;
      ctx.fillStyle = isOpening ? '#94a3b8' : '#fbbf24';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        isOpening ? `慢張開 (1× 速率)` : `快閉合 (${speedAsym.toFixed(1)}× 速率)`,
        drawBaseX,
        drawBaseY + bladePx * 0.92
      );
    } else if (mode === 'purcell_3link') {
      const segPx = LINK_LEN_UM * scalePxPerUm;
      const p12x = drawBaseX - 0.5 * segPx;
      const p12y = drawBaseY;
      const p23x = drawBaseX + 0.5 * segPx;
      const p23y = drawBaseY;
      const p0x = p12x - segPx * Math.cos(st.theta1);
      const p0y = p12y - segPx * Math.sin(st.theta1);
      const p3x = p23x + segPx * Math.cos(st.theta2);
      const p3y = p23y + segPx * Math.sin(st.theta2);

      // Links
      ctx.lineCap = 'round';
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.lineTo(p12x, p12y);
      ctx.stroke();

      ctx.strokeStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(p12x, p12y);
      ctx.lineTo(p23x, p23y);
      ctx.stroke();

      ctx.strokeStyle = '#34d399';
      ctx.beginPath();
      ctx.moveTo(p23x, p23y);
      ctx.lineTo(p3x, p3y);
      ctx.stroke();

      // Hinges
      for (const [jx, jy, lbl, col] of [
        [p12x, p12y, 'θ₁', '#38bdf8'],
        [p23x, p23y, 'θ₂', '#34d399'],
      ] as const) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(jx, jy, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#cbd5e1';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(lbl, jx, jy - 14);
      }
    } else {
      // helical_wave: cell head + travelling wave flagellum + live anisotropic drag vectors F_⊥, F_∥
      const flagPx = FLAGELLUM_LEN_UM * scalePxPerUm;
      const headX = drawBaseX + flagPx * 0.35;
      const headY = drawBaseY;
      const k = (2 * Math.PI) / (FLAGELLUM_LEN_UM * 0.75);
      const omega = 2 * Math.PI;
      const ampUm = Math.tan(0.5 * degToRad(thetaMaxDeg)) / k;

      // Flagellum curve
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const samples = 48;
      for (let i = 0; i <= samples; i++) {
        const sUm = (i / samples) * FLAGELLUM_LEN_UM;
        const phase = k * sUm - handedness * omega * st.phase;
        const px = headX - sUm * scalePxPerUm;
        const py = headY + ampUm * Math.sin(phase) * scalePxPerUm;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Draw anisotropic force vectors on 3 sample points along flagellum
      for (const frac of [0.25, 0.52, 0.78]) {
        const sUm = frac * FLAGELLUM_LEN_UM;
        const phase = k * sUm - handedness * omega * st.phase;
        const px = headX - sUm * scalePxPerUm;
        const py = headY + ampUm * Math.sin(phase) * scalePxPerUm;
        const slope = -k * ampUm * Math.cos(phase);
        const vy = -handedness * omega * ampUm * Math.cos(phase);
        const beta = Math.atan(slope);
        const tx = Math.cos(beta);
        const ty = Math.sin(beta);
        const nx = -ty;
        const ny = tx;

        // Fluid force on filament from transverse wave motion:
        const vPerp = vy * ny;
        const vPar = vy * ty;
        const fPerpX = -ZETA_PERP * vPerp * nx * 10;
        const fPerpY = -ZETA_PERP * vPerp * ny * 10;
        const fParX = -ZETA_PAR * vPar * tx * 10;
        const fParY = -ZETA_PAR * vPar * ty * 10;
        const fNetX = fPerpX + fParX;
        const fNetY = fPerpY + fParY;

        if (Math.hypot(fNetX, fNetY) > 4) {
          // Normal drag component (rose)
          ctx.strokeStyle = 'rgba(251, 113, 133, 0.85)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + fPerpX, py + fPerpY);
          ctx.stroke();

          // Net forward thrust tilt (amber)
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + fNetX, py + fNetY);
          ctx.stroke();
        }
      }

      // Cell head capsule
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.ellipse(headX + 18, headY, 22, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Legend for anisotropic forces inside tank
      ctx.fillStyle = '#fda4af';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('— F_⊥ (法向阻力大)', tankX + 12, tankY + tankH - 30);
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('— 合推力方向 (ζ_⊥/ζ_∥ ≈ 2)', tankX + 12, tankY + tankH - 14);
    }

    // Bottom ruler ticks in tank
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      `累積位移 x = ${st.x >= 0 ? '+' : ''}${st.x.toFixed(3)} μm  |  流體座標網格 = 1.0 μm/格`,
      tankX + tankW / 2,
      tankY + tankH - 10
    );
    ctx.restore();

    // ─── Panel B1 (Top-Right): 2D Configuration Shape Space (θ₁, θ₂) ───
    const spX = 562;
    const spY = 34;
    const spW = W - spX - 20;
    const spH = 192;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(spX, spY, spW, spH);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.strokeRect(spX, spY, spW, spH);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('B1. 形狀空間迴路 (θ₁, θ₂) 與幾何相面積', spX, spY - 10);

    const cx = spX + spW / 2;
    const cy = spY + spH / 2 + 4;
    const maxR = Math.min(spW, spH) * 0.36;

    // Crosshairs
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(spX + 18, cy);
    ctx.lineTo(spX + spW - 18, cy);
    ctx.moveTo(cx, spY + 18);
    ctx.lineTo(cx, spY + spH - 18);
    ctx.stroke();

    const maxPlotRad = degToRad(80);
    const mapQ1 = (q1: number) => cx + (q1 / maxPlotRad) * maxR;
    const mapQ2 = (q2: number) => cy - (q2 / maxPlotRad) * maxR;

    // Draw closed ideal orbit for current settings
    const orbitPts: Array<{ x: number; y: number }> = [];
    const thetaMaxRad = degToRad(thetaMaxDeg);
    for (let i = 0; i <= 96; i++) {
      const g = evaluateGait(mode, i / 96, thetaMaxRad, speedAsym, handedness);
      // Center 1-hinge scallop horizontally around 0 for clean visual comparison
      const q1Plot =
        mode === 'scallop_stokes' || mode === 'scallop_inertial'
          ? g.theta1 - degToRad(12 + 0.5 * thetaMaxDeg)
          : g.theta1;
      orbitPts.push({ x: mapQ1(q1Plot), y: mapQ2(g.theta2) });
    }

    if (mode === 'purcell_3link' || mode === 'helical_wave') {
      ctx.fillStyle =
        snapshot.enclosedArea >= 0 ? 'rgba(52, 211, 153, 0.16)' : 'rgba(251, 113, 133, 0.16)';
      ctx.beginPath();
      orbitPts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();
      ctx.fill();
    }

    ctx.strokeStyle =
      mode === 'scallop_stokes' || mode === 'scallop_inertial'
        ? '#fb7185'
        : snapshot.enclosedArea >= 0
          ? '#34d399'
          : '#f472b6';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    orbitPts.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();

    // Current dot in shape space
    const curQ1 =
      mode === 'scallop_stokes' || mode === 'scallop_inertial'
        ? st.theta1 - degToRad(12 + 0.5 * thetaMaxDeg)
        : st.theta1;
    const dotX = mapQ1(curQ1);
    const dotY = mapQ2(st.theta2);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(dotX, dotY, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'right';
    ctx.fillText('θ₁', spX + spW - 8, cy - 5);
    ctx.textAlign = 'left';
    ctx.fillText('θ₂', cx + 6, spY + 16);
    ctx.fillStyle = Math.abs(snapshot.enclosedArea) < 1e-4 ? '#fda4af' : '#6ee7b7';
    ctx.fillText(
      Math.abs(snapshot.enclosedArea) < 1e-4
        ? '∮ θ₁ dθ₂ = 0 (一維退化互逆線)'
        : `有向面積 = ${snapshot.enclosedArea >= 0 ? '+' : ''}${snapshot.enclosedArea.toFixed(3)} rad²`,
      spX + 10,
      spY + spH - 8
    );

    // ─── Panel B2 (Bottom-Right): Displacement x(t) Time Series ───
    const tsX = 562;
    const tsY = 256;
    const tsW = W - tsX - 20;
    const tsH = H - tsY - 22;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(tsX, tsY, tsW, tsH);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.strokeRect(tsX, tsY, tsW, tsH);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('B2. 位移時間序列 x(t) (μm vs 步態週期)', tsX, tsY - 8);

    const tStart = st.history[0]?.t ?? 0;
    const tEnd = Math.max(tStart + 4.0, st.time);
    const tSpan = tEnd - tStart;

    let minY = -0.35;
    let maxY = 0.35;
    for (const pt of st.history) {
      if (pt.x < minY) minY = pt.x;
      if (pt.x > maxY) maxY = pt.x;
    }
    const padY = Math.max(0.15, (maxY - minY) * 0.18);
    minY -= padY;
    maxY += padY;
    const spanY = Math.max(0.2, maxY - minY);

    // Zero displacement line
    const zeroY = tsY + tsH - ((0 - minY) / spanY) * tsH;
    if (zeroY >= tsY && zeroY <= tsY + tsH) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(tsX, zeroY);
      ctx.lineTo(tsX + tsW, zeroY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Curve
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    st.history.forEach((pt, idx) => {
      const px = tsX + ((pt.t - tStart) / tSpan) * tsW;
      const py = tsY + tsH - ((pt.x - minY) / spanY) * tsH;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`週期 t = ${st.time.toFixed(2)}`, tsX + 8, tsY + tsH - 6);
    ctx.textAlign = 'right';
    ctx.fillText(`x(t) = ${st.x >= 0 ? '+' : ''}${st.x.toFixed(3)} μm`, tsX + tsW - 8, tsY + 14);
  }, [snapshot, mode, logRe, thetaMaxDeg, speedAsym, handedness]);

  const isStokes = logRe <= -1.5;
  const isReciprocalMode = mode === 'scallop_stokes' || mode === 'scallop_inertial';
  const regimeBadge =
    isReciprocalMode && isStokes
      ? '低雷諾數史托克斯區：扇貝定理鎖死淨位移'
      : isReciprocalMode && !isStokes
        ? '高雷諾數慣性區：渦流剝離突破扇貝定理'
        : isStokes
          ? '非互逆幾何相：零慣性亦能穩定推進'
          : '非互逆推進＋高 Re 慣性混合區';

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-sky-300">
              Purcell 扇貝定理與低雷諾數游泳者互動模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              基於阻力理論（Resistive Force Theory）實時求解形狀空間幾何相迴路與流體雷諾數轉換
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              Math.abs(snapshot.cycleDisplacement) < 1e-4
                ? 'border-rose-500/45 bg-rose-950/60 text-rose-300'
                : 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
            }`}
          >
            {regimeBadge}
          </span>
        </div>

        {/* 預設與控制按鈕列 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('scallop_stokes');
              setLogRe(-4.0);
              setThetaMaxDeg(55);
              setSpeedAsym(4.0);
              setHandedness(1);
              resetSimulation('scallop_stokes', -4.0, 55, 4.0, 1);
              setIsPlaying(true);
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
              mode === 'scallop_stokes' && logRe < 0
                ? 'border-rose-400 bg-rose-950/70 text-rose-200'
                : 'border-rose-500/40 bg-rose-950/35 text-rose-300 hover:bg-rose-900/50'
            }`}
          >
            1-鉸鏈互逆扇貝 (Re=10⁻⁴)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('purcell_3link');
              setLogRe(-4.0);
              setThetaMaxDeg(60);
              setSpeedAsym(2.0);
              setHandedness(1);
              resetSimulation('purcell_3link', -4.0, 60, 2.0, 1);
              setIsPlaying(true);
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
              mode === 'purcell_3link'
                ? 'border-emerald-400 bg-emerald-950/70 text-emerald-200'
                : 'border-emerald-500/40 bg-emerald-950/35 text-emerald-300 hover:bg-emerald-900/50'
            }`}
          >
            Purcell 三連桿游泳者 (Re=10⁻⁴)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('helical_wave');
              setLogRe(-4.0);
              setThetaMaxDeg(50);
              setSpeedAsym(1.0);
              setHandedness(1);
              resetSimulation('helical_wave', -4.0, 50, 1.0, 1);
              setIsPlaying(true);
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
              mode === 'helical_wave'
                ? 'border-sky-400 bg-sky-950/70 text-sky-200'
                : 'border-sky-500/40 bg-sky-950/35 text-sky-300 hover:bg-sky-900/50'
            }`}
          >
            螺旋鞭毛／行波 (Re=10⁻⁴)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('scallop_inertial');
              setLogRe(4.0);
              setThetaMaxDeg(55);
              setSpeedAsym(4.0);
              setHandedness(1);
              resetSimulation('scallop_inertial', 4.0, 55, 4.0, 1);
              setIsPlaying(true);
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
              mode === 'scallop_inertial' || (mode === 'scallop_stokes' && logRe >= 2)
                ? 'border-amber-400 bg-amber-950/70 text-amber-200'
                : 'border-amber-500/40 bg-amber-950/35 text-amber-300 hover:bg-amber-900/50'
            }`}
          >
            大尺度慣性扇貝 (Re=10⁴)
          </button>

          <button
            type="button"
            onClick={() => {
              const nextHand: 1 | -1 = handedness === 1 ? -1 : 1;
              setHandedness(nextHand);
              syncTelemetry(mode, logRe, thetaMaxDeg, speedAsym, nextHand);
            }}
            className="rounded-lg border border-violet-500/45 bg-violet-950/45 px-2.5 py-1.5 font-medium text-violet-300 hover:bg-violet-900/55"
          >
            ⇄ 反轉手性 ({handedness === 1 ? '+1' : '-1'})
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
            onClick={() => resetSimulation()}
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
          height={440}
          className="block w-full h-auto rounded-lg"
        />
      </div>

      {/* 即時物理遙測指標卡 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">雷諾數 Re</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            Re = {formatReynolds(snapshot.reynolds)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">關馬達後慣性滑行距離</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {snapshot.stoppingDistText} ({snapshot.stoppingRatioText})
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">單週期淨位移 Δx / cycle</div>
          <div
            className={`mt-1 font-mono text-sm sm:text-base font-bold ${
              Math.abs(snapshot.cycleDisplacement) < 1e-4 ? 'text-rose-300' : 'text-emerald-300'
            }`}
          >
            {snapshot.cycleDisplacement >= 0 && Math.abs(snapshot.cycleDisplacement) >= 1e-4
              ? '+'
              : ''}
            {snapshot.cycleDisplacement.toFixed(3)} μm
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">Stokes 形狀空間有向面積</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-violet-300">
            {snapshot.enclosedArea >= 0 && Math.abs(snapshot.enclosedArea) >= 1e-4 ? '+' : ''}
            {snapshot.enclosedArea.toFixed(3)} rad²
          </div>
        </div>
      </div>

      {/* 參數控制滑桿 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="re-slider" className="font-semibold text-slate-300">
              對數雷諾數 log₁₀(Re)
            </label>
            <span className="font-mono font-bold text-sky-300">
              {logRe.toFixed(1)} (Re={formatReynolds(snapshot.reynolds)})
            </span>
          </div>
          <input
            id="re-slider"
            type="range"
            min={-5.0}
            max={4.0}
            step={0.5}
            value={logRe}
            onChange={(e) => {
              const nextLogRe = parseFloat(e.target.value);
              setLogRe(nextLogRe);
              syncTelemetry(mode, nextLogRe, thetaMaxDeg, speedAsym, handedness);
            }}
            className="mt-2 w-full accent-sky-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>10⁻⁵ (大腸桿菌)</span>
            <span>10⁰ (過度區)</span>
            <span>10⁴ (宏觀扇貝)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="theta-slider" className="font-semibold text-slate-300">
              鉸鏈張角／行波振幅 θ_max
            </label>
            <span className="font-mono font-bold text-emerald-300">{thetaMaxDeg.toFixed(0)}°</span>
          </div>
          <input
            id="theta-slider"
            type="range"
            min={15}
            max={75}
            step={5}
            value={thetaMaxDeg}
            onChange={(e) => {
              const nextTheta = parseFloat(e.target.value);
              setThetaMaxDeg(nextTheta);
              syncTelemetry(mode, logRe, nextTheta, speedAsym, handedness);
            }}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>15° (微幅)</span>
            <span>45°</span>
            <span>75° (大行程)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="asym-slider" className="font-semibold text-slate-300">
              快收慢張速度比（速率不對稱）
            </label>
            <span className="font-mono font-bold text-amber-300">{speedAsym.toFixed(1)}×</span>
          </div>
          <input
            id="asym-slider"
            type="range"
            min={1.0}
            max={5.0}
            step={0.5}
            value={speedAsym}
            onChange={(e) => {
              const nextAsym = parseFloat(e.target.value);
              setSpeedAsym(nextAsym);
              syncTelemetry(mode, logRe, thetaMaxDeg, nextAsym, handedness);
            }}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>1.0× (等速)</span>
            <span>3.0×</span>
            <span>5.0× (史托克斯下仍 Δx=0)</span>
          </div>
        </div>
      </div>

      {/* 模型邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：低雷諾數三連桿、單鉸鏈扇貝與行波鞭毛均以平面細長體阻力理論（Resistive Force Theory, ζ_⊥/ζ_∥ = 2.0）求解無外力與無外力矩平衡；慣性滑行距離以 L = 2 μm 微生物尺度的史托克斯阻力減速公式 (L/18)·Re 估算；高雷諾數扇貝模式採用現象學噴流與渦流剝離阻尼項示範慣性如何打破時間反演對稱，未直接離散求解完整二維 Navier–Stokes 邊界層渦度場。
        </p>
      </div>
    </div>
  );
};
