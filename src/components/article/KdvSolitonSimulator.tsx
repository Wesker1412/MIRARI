import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';

type KdvMode = 'two_soliton' | 'zk_cosine' | 'pure_dispersion';

const N_GRID = 256;
const DOMAIN_L = 40.0;
const DX = DOMAIN_L / N_GRID;
const DT = 0.0025;
const SUBSTEPS_PER_FRAME = 6;
const HISTORY_ROWS = 120;

// Precompute bit-reversed permutation & wavenumbers for radix-2 Cooley-Tukey FFT
const REV_TABLE = (() => {
  const rev = new Uint16Array(N_GRID);
  const bits = Math.round(Math.log2(N_GRID));
  for (let i = 0; i < N_GRID; i++) {
    let x = i;
    let r = 0;
    for (let b = 0; b < bits; b++) {
      r = (r << 1) | (x & 1);
      x >>= 1;
    }
    rev[i] = r;
  }
  return rev;
})();

const K_MODES = (() => {
  const k = new Float64Array(N_GRID);
  const dk = (2 * Math.PI) / DOMAIN_L;
  for (let i = 0; i < N_GRID; i++) {
    if (i < N_GRID / 2) k[i] = i * dk;
    else if (i === N_GRID / 2) k[i] = 0;
    else k[i] = (i - N_GRID) * dk;
  }
  return k;
})();

// 2/3 dealiasing mask for quadratic nonlinearity u^2
const DEALIAS_MASK = (() => {
  const mask = new Uint8Array(N_GRID);
  const cutoff = Math.floor(N_GRID / 3);
  for (let i = 0; i < N_GRID; i++) {
    const idx = i <= N_GRID / 2 ? i : N_GRID - i;
    mask[i] = idx <= cutoff ? 1 : 0;
  }
  return mask;
})();

function fftInPlace(re: Float64Array, im: Float64Array, inverse: boolean) {
  for (let i = 0; i < N_GRID; i++) {
    const j = REV_TABLE[i];
    if (i < j) {
      const tr = re[i];
      const ti = im[i];
      re[i] = re[j];
      im[i] = im[j];
      re[j] = tr;
      im[j] = ti;
    }
  }

  const sign = inverse ? 1 : -1;
  for (let size = 2; size <= N_GRID; size <<= 1) {
    const half = size >> 1;
    const step = (sign * 2 * Math.PI) / size;
    const wStepRe = Math.cos(step);
    const wStepIm = Math.sin(step);

    for (let start = 0; start < N_GRID; start += size) {
      let wRe = 1.0;
      let wIm = 0.0;
      for (let m = 0; m < half; m++) {
        const evenIdx = start + m;
        const oddIdx = evenIdx + half;
        const tRe = wRe * re[oddIdx] - wIm * im[oddIdx];
        const tIm = wRe * im[oddIdx] + wIm * re[oddIdx];

        re[oddIdx] = re[evenIdx] - tRe;
        im[oddIdx] = im[evenIdx] - tIm;
        re[evenIdx] += tRe;
        im[evenIdx] += tIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }

  if (inverse) {
    const invN = 1 / N_GRID;
    for (let i = 0; i < N_GRID; i++) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

// Compute nonlinear RHS: N(uHat) = -3 i alpha k * FFT(u^2), dealiased
function evalNonlinearHat(
  uHatRe: Float64Array,
  uHatIm: Float64Array,
  alpha: number,
  outRe: Float64Array,
  outIm: Float64Array,
  workRe: Float64Array,
  workIm: Float64Array
) {
  if (alpha === 0) {
    outRe.fill(0);
    outIm.fill(0);
    return;
  }
  workRe.set(uHatRe);
  workIm.set(uHatIm);
  fftInPlace(workRe, workIm, true);
  for (let i = 0; i < N_GRID; i++) {
    workRe[i] = workRe[i] * workRe[i];
    workIm[i] = 0;
  }
  fftInPlace(workRe, workIm, false);

  for (let i = 0; i < N_GRID; i++) {
    if (!DEALIAS_MASK[i]) {
      outRe[i] = 0;
      outIm[i] = 0;
    } else {
      const coeff = -3.0 * alpha * K_MODES[i];
      // -3 i k * (a + i b) = 3 k b - 3 i k a = (-coeff * b) + i (coeff * a)
      outRe[i] = -coeff * workIm[i];
      outIm[i] = coeff * workRe[i];
    }
  }
}

function wrapDist(x: number, center: number): number {
  let d = x - center;
  if (d > DOMAIN_L / 2) d -= DOMAIN_L;
  if (d < -DOMAIN_L / 2) d += DOMAIN_L;
  return d;
}

function sech2(z: number): number {
  if (Math.abs(z) > 25) return 0;
  const c = Math.cosh(z);
  return 1 / (c * c);
}

export const KdvSolitonSimulator: React.FC = () => {
  const [mode, setMode] = useState<KdvMode>('two_soliton');
  const [amp1, setAmp1] = useState<number>(2.0); // Tall fast soliton amplitude A1
  const [amp2, setAmp2] = useState<number>(0.75); // Short slow soliton amplitude A2
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [showGhostBaseline, setShowGhostBaseline] = useState<boolean>(true);
  const [hudStats, setHudStats] = useState({
    time: 0,
    massDriftPct: 0,
    energyDriftPct: 0,
  });

  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const spacetimeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Simulation mutable buffers
  const simRef = useRef<{
    u: Float64Array;
    uHatRe: Float64Array;
    uHatIm: Float64Array;
    t: number;
    initMass: number;
    initEnergy: number;
    history: Float32Array[];
    frameTick: number;
  }>({
    u: new Float64Array(N_GRID),
    uHatRe: new Float64Array(N_GRID),
    uHatIm: new Float64Array(N_GRID),
    t: 0,
    initMass: 0,
    initEnergy: 0,
    history: [],
    frameTick: 0,
  });

  // Precomputed integrating factors E = exp(i k^3 dt/2) and E2 = exp(i k^3 dt)
  const factors = useMemo(() => {
    const eRe = new Float64Array(N_GRID);
    const eIm = new Float64Array(N_GRID);
    const e2Re = new Float64Array(N_GRID);
    const e2Im = new Float64Array(N_GRID);
    for (let i = 0; i < N_GRID; i++) {
      const k = K_MODES[i];
      const theta = k * k * k * DT * 0.5;
      eRe[i] = Math.cos(theta);
      eIm[i] = Math.sin(theta);
      e2Re[i] = Math.cos(2 * theta);
      e2Im[i] = Math.sin(2 * theta);
    }
    return { eRe, eIm, e2Re, e2Im };
  }, []);

  // Theoretical soliton kinematics & phase shift for u_t + 6 u u_x + u_xxx = 0
  const theory = useMemo(() => {
    const kappa1 = Math.sqrt(amp1 / 2);
    const kappa2 = Math.sqrt(amp2 / 2);
    const c1 = 2 * amp1;
    const c2 = 2 * amp2;
    const x01 = 8.0;
    const x02 = 17.5;
    const collisionTime = c1 > c2 ? (x02 - x01) / (c1 - c2) : 999;
    let shift1 = 0;
    let shift2 = 0;
    if (kappa1 > kappa2 + 1e-4) {
      const logTerm = Math.log((kappa1 + kappa2) / (kappa1 - kappa2));
      shift1 = logTerm / kappa1;
      shift2 = -logTerm / kappa2;
    }
    return { kappa1, kappa2, c1, c2, x01, x02, collisionTime, shift1, shift2 };
  }, [amp1, amp2]);

  const initSimBuffers = useCallback(
    (targetMode: KdvMode, a1: number, a2: number) => {
      const state = simRef.current;
      const u = state.u;
      for (let i = 0; i < N_GRID; i++) {
        const x = i * DX;
        if (targetMode === 'zk_cosine') {
          // Zabusky-Kruskal style smooth cosine breakdown into soliton train
          u[i] = 0.7 + 0.9 * Math.cos((2 * Math.PI * x) / DOMAIN_L);
        } else if (targetMode === 'pure_dispersion') {
          // Single sech^2 pulse evolved WITHOUT nonlinearity to illustrate dispersive spreading
          const d1 = wrapDist(x, 12.0);
          u[i] = a1 * sech2(Math.sqrt(a1 / 2) * d1);
        } else {
          // Two well-separated sech^2 solitons: fast tall wave at x01=8, slow short wave at x02=17.5
          const d1 = wrapDist(x, 8.0);
          const d2 = wrapDist(x, 17.5);
          u[i] =
            a1 * sech2(Math.sqrt(a1 / 2) * d1) +
            a2 * sech2(Math.sqrt(a2 / 2) * d2);
        }
      }

      state.uHatRe.set(u);
      state.uHatIm.fill(0);
      fftInPlace(state.uHatRe, state.uHatIm, false);

      let mass = 0;
      let energy = 0;
      for (let i = 0; i < N_GRID; i++) {
        mass += u[i] * DX;
        energy += u[i] * u[i] * DX;
      }
      state.t = 0;
      state.initMass = mass;
      state.initEnergy = energy;
      state.history = [new Float32Array(u)];
      state.frameTick = 0;
    },
    []
  );

  const resetSimulation = useCallback(() => {
    initSimBuffers(mode, amp1, amp2);
    setHudStats({ time: 0, massDriftPct: 0, energyDriftPct: 0 });
  }, [initSimBuffers, mode, amp1, amp2]);

  useEffect(() => {
    initSimBuffers(mode, amp1, amp2);
  }, [initSimBuffers, mode, amp1, amp2]);

  // Main IF-RK4 PDE time stepping + Canvas rendering loop
  useEffect(() => {
    let rafId = 0;

    // Allocate reusable RK4 scratch buffers
    const k1Re = new Float64Array(N_GRID);
    const k1Im = new Float64Array(N_GRID);
    const k2Re = new Float64Array(N_GRID);
    const k2Im = new Float64Array(N_GRID);
    const k3Re = new Float64Array(N_GRID);
    const k3Im = new Float64Array(N_GRID);
    const k4Re = new Float64Array(N_GRID);
    const k4Im = new Float64Array(N_GRID);
    const tmpRe = new Float64Array(N_GRID);
    const tmpIm = new Float64Array(N_GRID);
    const workRe = new Float64Array(N_GRID);
    const workIm = new Float64Array(N_GRID);

    const stepPde = (alpha: number) => {
      const state = simRef.current;
      const uR = state.uHatRe;
      const uI = state.uHatIm;
      const { eRe, eIm, e2Re, e2Im } = factors;

      // k1 = dt * N(uHat)
      evalNonlinearHat(uR, uI, alpha, k1Re, k1Im, workRe, workIm);
      for (let i = 0; i < N_GRID; i++) {
        k1Re[i] *= DT;
        k1Im[i] *= DT;
      }

      // tmp = E * (uHat + 0.5 * k1)
      for (let i = 0; i < N_GRID; i++) {
        const ar = uR[i] + 0.5 * k1Re[i];
        const ai = uI[i] + 0.5 * k1Im[i];
        tmpRe[i] = eRe[i] * ar - eIm[i] * ai;
        tmpIm[i] = eRe[i] * ai + eIm[i] * ar;
      }
      evalNonlinearHat(tmpRe, tmpIm, alpha, k2Re, k2Im, workRe, workIm);
      for (let i = 0; i < N_GRID; i++) {
        k2Re[i] *= DT;
        k2Im[i] *= DT;
      }

      // tmp = E * uHat + 0.5 * k2
      for (let i = 0; i < N_GRID; i++) {
        tmpRe[i] = eRe[i] * uR[i] - eIm[i] * uI[i] + 0.5 * k2Re[i];
        tmpIm[i] = eRe[i] * uI[i] + eIm[i] * uR[i] + 0.5 * k2Im[i];
      }
      evalNonlinearHat(tmpRe, tmpIm, alpha, k3Re, k3Im, workRe, workIm);
      for (let i = 0; i < N_GRID; i++) {
        k3Re[i] *= DT;
        k3Im[i] *= DT;
      }

      // tmp = E2 * uHat + E * k3
      for (let i = 0; i < N_GRID; i++) {
        const er = eRe[i] * k3Re[i] - eIm[i] * k3Im[i];
        const ei = eRe[i] * k3Im[i] + eIm[i] * k3Re[i];
        tmpRe[i] = e2Re[i] * uR[i] - e2Im[i] * uI[i] + er;
        tmpIm[i] = e2Re[i] * uI[i] + e2Im[i] * uR[i] + ei;
      }
      evalNonlinearHat(tmpRe, tmpIm, alpha, k4Re, k4Im, workRe, workIm);
      for (let i = 0; i < N_GRID; i++) {
        k4Re[i] *= DT;
        k4Im[i] *= DT;
      }

      // uHat_new = E2 * uHat + (1/6) * (E2 * k1 + 2 * E * (k2 + k3) + k4)
      for (let i = 0; i < N_GRID; i++) {
        const baseRe = e2Re[i] * uR[i] - e2Im[i] * uI[i];
        const baseIm = e2Re[i] * uI[i] + e2Im[i] * uR[i];
        const e2k1Re = e2Re[i] * k1Re[i] - e2Im[i] * k1Im[i];
        const e2k1Im = e2Re[i] * k1Im[i] + e2Im[i] * k1Re[i];
        const sum23Re = k2Re[i] + k3Re[i];
        const sum23Im = k2Im[i] + k3Im[i];
        const ek23Re = eRe[i] * sum23Re - eIm[i] * sum23Im;
        const ek23Im = eRe[i] * sum23Im + eIm[i] * sum23Re;

        uR[i] = baseRe + (e2k1Re + 2 * ek23Re + k4Re[i]) / 6;
        uI[i] = baseIm + (e2k1Im + 2 * ek23Im + k4Im[i]) / 6;
      }
      state.t += DT;
    };

    const drawFrame = () => {
      const state = simRef.current;
      const alpha = mode === 'pure_dispersion' ? 0 : 1;

      if (isPlaying) {
        for (let s = 0; s < SUBSTEPS_PER_FRAME; s++) {
          stepPde(alpha);
        }
        workRe.set(state.uHatRe);
        workIm.set(state.uHatIm);
        fftInPlace(workRe, workIm, true);
        state.u.set(workRe);

        state.frameTick++;
        if (state.frameTick % 3 === 0) {
          state.history.push(new Float32Array(state.u));
          if (state.history.length > HISTORY_ROWS) {
            state.history.shift();
          }
          let mass = 0;
          let energy = 0;
          for (let i = 0; i < N_GRID; i++) {
            mass += state.u[i] * DX;
            energy += state.u[i] * state.u[i] * DX;
          }
          const mDrift = state.initMass !== 0 ? ((mass - state.initMass) / Math.abs(state.initMass)) * 100 : 0;
          const eDrift = state.initEnergy !== 0 ? ((energy - state.initEnergy) / Math.abs(state.initEnergy)) * 100 : 0;
          setHudStats({
            time: state.t,
            massDriftPct: mDrift,
            energyDriftPct: eDrift,
          });
        }
      }

      // ─── Render Left Canvas: 1D Wave Profile u(x,t) ───────────────────
      const waveCanvas = waveCanvasRef.current;
      if (waveCanvas) {
        const ctx = waveCanvas.getContext('2d');
        if (ctx) {
          const w = waveCanvas.width;
          const h = waveCanvas.height;
          ctx.clearRect(0, 0, w, h);
          ctx.fillStyle = '#070b14';
          ctx.fillRect(0, 0, w, h);

          const padL = 44;
          const padR = 16;
          const padT = 36;
          const padB = 38;
          const plotW = w - padL - padR;
          const plotH = h - padT - padB;

          const uMin = -0.6;
          const uMax = 2.8;
          const xToPx = (x: number) => padL + (x / DOMAIN_L) * plotW;
          const uToPy = (val: number) =>
            padT + plotH - ((val - uMin) / (uMax - uMin)) * plotH;

          // Grid
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
          ctx.lineWidth = 1;
          [0, 1, 2].forEach((tick) => {
            const py = uToPy(tick);
            ctx.beginPath();
            ctx.moveTo(padL, py);
            ctx.lineTo(w - padR, py);
            ctx.stroke();

            ctx.fillStyle = '#64748b';
            ctx.font = '10px monospace';
            ctx.textAlign = 'right';
            ctx.fillText(`${tick.toFixed(1)}`, padL - 6, py + 3);
          });
          ctx.textAlign = 'left';

          // Zero axis
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(padL, uToPy(0));
          ctx.lineTo(w - padR, uToPy(0));
          ctx.stroke();

          // Optional Ghost Uncollided Solitons (illustrating Phase Shift!)
          if (mode === 'two_soliton' && showGhostBaseline) {
            const xGhost1 = (((theory.x01 + theory.c1 * state.t) % DOMAIN_L) + DOMAIN_L) % DOMAIN_L;
            const xGhost2 = (((theory.x02 + theory.c2 * state.t) % DOMAIN_L) + DOMAIN_L) % DOMAIN_L;

            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            for (let i = 0; i < N_GRID; i++) {
              const x = i * DX;
              const val = amp1 * sech2(theory.kappa1 * wrapDist(x, xGhost1));
              const px = xToPx(x);
              const py = uToPy(val);
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();

            ctx.strokeStyle = 'rgba(192, 132, 252, 0.45)';
            ctx.beginPath();
            for (let i = 0; i < N_GRID; i++) {
              const x = i * DX;
              const val = amp2 * sech2(theory.kappa2 * wrapDist(x, xGhost2));
              const px = xToPx(x);
              const py = uToPy(val);
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
            ctx.restore();
          }

          // Filled water wave area + bright surface curve
          ctx.beginPath();
          ctx.moveTo(xToPx(0), uToPy(0));
          for (let i = 0; i < N_GRID; i++) {
            const px = xToPx(i * DX);
            const py = uToPy(Math.max(uMin, Math.min(uMax, state.u[i])));
            ctx.lineTo(px, py);
          }
          ctx.lineTo(xToPx(DOMAIN_L), uToPy(0));
          ctx.closePath();

          const grad = ctx.createLinearGradient(0, padT, 0, h - padB);
          grad.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
          grad.addColorStop(1, 'rgba(14, 116, 144, 0.08)');
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          for (let i = 0; i < N_GRID; i++) {
            const px = xToPx(i * DX);
            const py = uToPy(Math.max(uMin, Math.min(uMax, state.u[i])));
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();

          ctx.fillStyle = '#f8fafc';
          ctx.font = 'bold 11px monospace';
          const modeTitle =
            mode === 'zk_cosine'
              ? 'Zabusky–Kruskal 餘弦波分裂成孤立子列車'
              : mode === 'pure_dispersion'
              ? '關閉非線性項：純色散 u_t + u_xxx = 0 鋪平崩解'
              : '雙 sech² 孤立子追撞 · 虛線為「未碰撞」虛擬位置';
          ctx.fillText(modeTitle, 14, 20);

          ctx.fillStyle = '#94a3b8';
          ctx.font = '10px monospace';
          ctx.fillText(`t = ${state.t.toFixed(2)}`, w - 74, 20);
          ctx.textAlign = 'center';
          ctx.fillText('週期空間座標 x ∈ [0, 40]', padL + plotW / 2, h - 8);
          ctx.textAlign = 'left';
        }
      }

      // ─── Render Right Canvas: Space-Time Worldline Hovmöller Diagram ──
      const stCanvas = spacetimeCanvasRef.current;
      if (stCanvas) {
        const ctx = stCanvas.getContext('2d');
        if (ctx) {
          const w = stCanvas.width;
          const h = stCanvas.height;
          ctx.clearRect(0, 0, w, h);
          ctx.fillStyle = '#070b14';
          ctx.fillRect(0, 0, w, h);

          const padL = 40;
          const padR = 16;
          const padT = 36;
          const padB = 38;
          const plotW = w - padL - padR;
          const plotH = h - padT - padB;

          const rows = state.history;
          const colW = plotW / N_GRID;
          const rowH = plotH / HISTORY_ROWS;

          for (let r = 0; r < rows.length; r++) {
            const row = rows[r];
            const py = padT + plotH - (r + 1) * rowH;
            for (let i = 0; i < N_GRID; i += 2) {
              const val = Math.max(0, Math.min(2.4, row[i]));
              const norm = val / 2.2;
              if (norm < 0.03) continue;
              const px = padL + i * colW;
              // Color map: deep navy -> cyan -> bright amber crest
              const red = Math.round(Math.min(255, norm > 0.55 ? 255 * (norm - 0.35) * 1.5 : 20));
              const green = Math.round(Math.min(255, 60 + norm * 175));
              const blue = Math.round(Math.min(255, 110 + (1 - norm * 0.5) * 140));
              ctx.fillStyle = `rgb(${red},${green},${blue})`;
              ctx.fillRect(px, py, colW * 2.1, rowH + 0.6);
            }
          }

          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(padL, padT, plotW, plotH);

          ctx.fillStyle = '#f8fafc';
          ctx.font = 'bold 11px monospace';
          ctx.fillText('時空世界線圖 (x-t)：亮線軌跡呈現碰撞相位位移', 14, 20);

          ctx.fillStyle = '#94a3b8';
          ctx.font = '10px monospace';
          ctx.save();
          ctx.translate(14, padT + plotH / 2);
          ctx.rotate(-Math.PI / 2);
          ctx.textAlign = 'center';
          ctx.fillText('時間推進 t ↑', 0, 0);
          ctx.restore();

          ctx.textAlign = 'center';
          ctx.fillText('空間座標 x ∈ [0, 40]', padL + plotW / 2, h - 8);
          ctx.textAlign = 'left';
        }
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [mode, isPlaying, showGhostBaseline, amp1, amp2, factors, theory]);

  return (
    <div className="my-8 w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3 sm:p-5 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-cyan-400 animate-pulse" />
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-cyan-300">
              1D KdV 偏微分方程偽譜法即時求解 · u_t + 6uu_x + u_xxx = 0
            </span>
          </div>
          <h3 className="mt-1 font-serif text-base sm:text-lg font-bold text-slate-100">
            非線性孤立子碰撞、相位位移與 Zabusky–Kruskal 實驗
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            觀察高振幅快浪追撞矮慢浪後如何毫髮無傷穿越彼此，並與「未碰撞虛擬位置（虛線）」對照相位位移
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer"
          >
            {isPlaying ? '暫停推進' : '繼續模擬'}
          </button>
          <button
            type="button"
            onClick={resetSimulation}
            className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
          >
            重置波場
          </button>
        </div>
      </div>

      {/* Mode Selector */}
      <div className="mt-3 flex flex-wrap gap-2">
        {[
          { id: 'two_soliton' as KdvMode, label: '雙孤立子追撞 (完整 KdV)' },
          { id: 'zk_cosine' as KdvMode, label: 'Zabusky–Kruskal (1965) 餘弦裂解' },
          { id: 'pure_dispersion' as KdvMode, label: '對照組：純色散 u_t + u_xxx = 0' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setMode(item.id);
              setIsPlaying(true);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              mode === item.id
                ? 'bg-cyan-500 text-slate-950 shadow'
                : 'border border-slate-700 bg-slate-950/70 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Dual Canvas */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={waveCanvasRef} width={540} height={300} className="w-full h-auto block rounded-lg" />
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={spacetimeCanvasRef} width={540} height={300} className="w-full h-auto block rounded-lg" />
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">大浪振幅 A₁ (快波)</span>
            <span className="font-mono font-bold text-amber-400 shrink-0">
              {amp1.toFixed(2)} (c₁ = {theory.c1.toFixed(2)})
            </span>
          </div>
          <input
            type="range"
            min={1.2}
            max={2.4}
            step={0.05}
            value={amp1}
            disabled={mode === 'zk_cosine'}
            onChange={(e) => setAmp1(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-500 cursor-pointer disabled:opacity-40"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>波速正比於振幅 c = 2A</span>
            <span>高浪更窄更快</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">小浪振幅 A₂ (慢波)</span>
            <span className="font-mono font-bold text-purple-400 shrink-0">
              {amp2.toFixed(2)} (c₂ = {theory.c2.toFixed(2)})
            </span>
          </div>
          <input
            type="range"
            min={0.35}
            max={1.05}
            step={0.05}
            value={amp2}
            disabled={mode !== 'two_soliton'}
            onChange={(e) => setAmp2(parseFloat(e.target.value))}
            className="mt-2 w-full accent-purple-500 cursor-pointer disabled:opacity-40"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>寬而緩慢的前導波</span>
            <span>碰撞後恢復原速</span>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">碰撞參考虛線 (無交互位置)</span>
            <span className="font-mono text-sky-300">{showGhostBaseline ? '顯示' : '隱藏'}</span>
          </div>
          <button
            type="button"
            onClick={() => setShowGhostBaseline((v) => !v)}
            className={`mt-2 w-full rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
              showGhostBaseline
                ? 'bg-sky-600/80 text-white hover:bg-sky-500'
                : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {showGhostBaseline ? '隱藏未碰撞孤立子虛線' : '顯示未碰撞孤立子虛線'}
          </button>
          <div className="mt-1 text-[10px] text-slate-500">
            碰撞後實線超前/落後虛線即為相位位移
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">大浪超前相位位移 Δx₁</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-amber-300">
            +{theory.shift1.toFixed(2)}
          </div>
          <div className="text-[10px] text-slate-500">超越瞬間大浪向前跳躍</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">小浪滯後相位位移 Δx₂</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-purple-300">
            {theory.shift2.toFixed(2)}
          </div>
          <div className="text-[10px] text-slate-500">被穿越時小浪略微向後退</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">質量守恆誤差 ∫u dx</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-emerald-400">
            {Math.abs(hudStats.massDriftPct).toFixed(4)}%
          </div>
          <div className="text-[10px] text-slate-500">積分因子 RK4 偽譜精確守恆</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">能量守恆誤差 ∫u² dx</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-cyan-400">
            {Math.abs(hudStats.energyDriftPct).toFixed(4)}%
          </div>
          <div className="text-[10px] text-slate-500">t = {hudStats.time.toFixed(2)}（週期邊界）</div>
        </div>
      </div>

      {/* Scientific Caveat Box */}
      <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200/90 space-y-1">
        <div className="font-bold text-amber-300">
          KdV 數學模型與真實水波邊界說明
        </div>
        <p className="leading-relaxed">
          本模擬在週期空間域 L = 40 上以 256 格點積分因子四階 Runge–Kutta 偽譜法即時求解無黏性一維標準化 KdV 方程 u_t + 6uu_x + u_xxx = 0（2/3 去混疊）。真實運河或海洋淺水波受限於弱非線性與長波淺水假設（kh ≪ 1），並會因底部黏滯摩擦與三維橫向擴散而逐漸衰減，無法無限期維持理論孤立子之完全可積守恆態。
        </p>
      </div>
    </div>
  );
};
