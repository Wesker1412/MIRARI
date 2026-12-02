import React, { useState, useEffect, useRef, useMemo } from 'react';

type DesignMode = 'monomer' | 'c4_oligomer' | 'binder';

interface ResidueTarget {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  chain: number;
  idxInChain: number;
}

interface HotspotPoint {
  x: number;
  y: number;
  z: number;
  r: number;
  isHotspot: boolean;
}

const TOTAL_STEPS = 50;

function seededRand(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function seededGauss(seed: number): number {
  const u1 = Math.max(1e-5, seededRand(seed));
  const u2 = seededRand(seed + 97.13);
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function buildTargetStructure(mode: DesignMode): {
  residues: ResidueTarget[];
  targetSurface: HotspotPoint[];
} {
  const residues: ResidueTarget[] = [];
  const targetSurface: HotspotPoint[] = [];

  if (mode === 'monomer') {
    // 36 residues forming a compact 3-helix bundle
    const helixCenters = [
      { cx: -0.95, cz: -0.45, dir: 1 },
      { cx: 0.95, cz: -0.45, dir: -1 },
      { cx: 0.0, cz: 0.95, dir: 1 },
    ];
    let globalIdx = 0;
    for (let h = 0; h < 3; h++) {
      const hc = helixCenters[h];
      for (let k = 0; k < 12; k++) {
        const t = k / 11;
        const y = hc.dir * (-1.3 + 2.6 * t);
        const theta = k * 1.745; // ~100 deg per residue in alpha helix
        const rad = 0.42;
        const x = hc.cx + rad * Math.cos(theta);
        const z = hc.cz + rad * Math.sin(theta);
        residues.push({
          x,
          y,
          z,
          nx: Math.cos(theta),
          ny: 0.22 * hc.dir,
          nz: Math.sin(theta),
          chain: 0,
          idxInChain: globalIdx++,
        });
      }
    }
  } else if (mode === 'c4_oligomer') {
    // 4 symmetric chains around Y-axis, each 10 residues forming a C4 transmembrane-like pore
    const perChain = 10;
    for (let c = 0; c < 4; c++) {
      const rot = (c * Math.PI) / 2;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      for (let k = 0; k < perChain; k++) {
        const t = k / (perChain - 1);
        const localX = 1.28 + 0.32 * Math.cos(k * 1.72);
        const localY = -1.25 + 2.5 * t;
        const localZ = 0.32 * Math.sin(k * 1.72);
        const x = localX * cosR - localZ * sinR;
        const z = localX * sinR + localZ * cosR;
        const lnx = Math.cos(k * 1.72);
        const lnz = Math.sin(k * 1.72);
        residues.push({
          x,
          y: localY,
          z,
          nx: lnx * cosR - lnz * sinR,
          ny: 0.25,
          nz: lnx * sinR + lnz * cosR,
          chain: c,
          idxInChain: k,
        });
      }
    }
  } else {
    // Target-conditioned binder: fixed receptor pocket on left/bottom + 28-residue 2-helix binder docking into cleft
    for (let iy = -3; iy <= 3; iy++) {
      for (let iz = -2; iz <= 2; iz++) {
        const py = iy * 0.42;
        const pz = iz * 0.48;
        const pocketCurve = -0.35 + 0.22 * (py * py * 0.45 + pz * pz * 0.4);
        const isHotspot = Math.abs(iy) <= 1 && Math.abs(iz) <= 1 && (iy + iz) % 2 === 0;
        targetSurface.push({
          x: pocketCurve - 0.85,
          y: py,
          z: pz,
          r: isHotspot ? 0.28 : 0.24,
          isHotspot,
        });
      }
    }

    // Complementary 2-helix miniprotein binder hugging the receptor pocket (x > -0.45)
    let g = 0;
    const binderHelices = [
      { cx: 0.12, cz: -0.42, dir: 1 },
      { cx: 0.65, cz: 0.42, dir: -1 },
    ];
    for (let h = 0; h < 2; h++) {
      const bh = binderHelices[h];
      for (let k = 0; k < 14; k++) {
        const t = k / 13;
        const y = bh.dir * (-1.15 + 2.3 * t);
        const theta = k * 1.745;
        const rad = 0.36;
        // Slight curvature matching receptor cleft
        const arch = -0.22 * (1 - Math.pow((t - 0.5) * 2, 2));
        const x = bh.cx + arch + rad * Math.cos(theta);
        const z = bh.cz + rad * Math.sin(theta);
        residues.push({
          x,
          y,
          z,
          nx: Math.cos(theta),
          ny: 0.2 * bh.dir,
          nz: Math.sin(theta),
          chain: 0,
          idxInChain: g++,
        });
      }
    }
  }

  return { residues, targetSurface };
}

export const ProteinRfdiffusionSimulator: React.FC = () => {
  const [mode, setMode] = useState<DesignMode>('binder');
  const [step, setStep] = useState<number>(36);
  const [guidance, setGuidance] = useState<number>(1.2);
  const [viewYaw, setViewYaw] = useState<number>(0.45);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const structureCanvasRef = useRef<HTMLCanvasElement>(null);
  const scheduleCanvasRef = useRef<HTMLCanvasElement>(null);

  const { residues, targetSurface } = useMemo(() => buildTargetStructure(mode), [mode]);

  // Auto-play diffusion trajectory when user presses play
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setStep((prev) => {
        if (prev >= TOTAL_STEPS) {
          setIsPlaying(false);
          return TOTAL_STEPS;
        }
        return prev + 1;
      });
    }, 95);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  // Compute current SE(3) denoised coordinates and metrics
  const currentFrames = useMemo(() => {
    const progress = step / TOTAL_STEPS; // 0 (pure noise) -> 1 (denoised)
    const sigmaTrans = Math.pow(1 - progress, 1.45) * 2.5 / Math.sqrt(guidance);
    const sigmaRot = Math.pow(1 - progress, 1.2) * Math.PI;

    const frames = residues.map((res, idx) => {
      // Equivariant C4 symmetry shares noise realization across symmetric chains
      const noiseKey = mode === 'c4_oligomer' ? res.idxInChain : idx;
      const dx = seededGauss(noiseKey * 3 + 11) * sigmaTrans;
      const dy = seededGauss(noiseKey * 3 + 29) * sigmaTrans;
      const dz = seededGauss(noiseKey * 3 + 47) * sigmaTrans;

      let rx = dx;
      let rz = dz;
      if (mode === 'c4_oligomer') {
        const rot = (res.chain * Math.PI) / 2;
        rx = dx * Math.cos(rot) - dz * Math.sin(rot);
        rz = dx * Math.sin(rot) + dz * Math.cos(rot);
      }

      const x = res.x + rx;
      const y = res.y + dy;
      const z = res.z + rz;

      // Local SO(3) orientation frame perturbation
      const rotErrAngle = seededGauss(noiseKey * 5 + 71) * sigmaRot;
      const randNx = seededGauss(noiseKey * 5 + 83);
      const randNy = seededGauss(noiseKey * 5 + 97);
      const randNz = seededGauss(noiseKey * 5 + 109);
      const blend = Math.exp(-0.45 * sigmaRot * sigmaRot);
      let nx = res.nx * blend + randNx * (1 - blend);
      let ny = res.ny * blend + randNy * (1 - blend);
      let nz = res.nz * blend + randNz * (1 - blend);
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      if (mode === 'c4_oligomer') {
        const rot = (res.chain * Math.PI) / 2;
        const cnx = res.nx * Math.cos(-rot) - res.nz * Math.sin(-rot);
        const cnz = res.nx * Math.sin(-rot) + res.nz * Math.cos(-rot);
        const bnx = cnx * blend + randNx * (1 - blend);
        const bnz = cnz * blend + randNz * (1 - blend);
        nx = bnx * Math.cos(rot) - bnz * Math.sin(rot);
        nz = bnx * Math.sin(rot) + bnz * Math.cos(rot);
        const len2 = Math.hypot(nx, ny, nz) || 1;
        nx /= len2;
        ny /= len2;
        nz /= len2;
      }

      const d2 = (x - res.x) ** 2 + (y - res.y) ** 2 + (z - res.z) ** 2;
      const dot = Math.max(-1, Math.min(1, nx * res.nx + ny * res.ny + nz * res.nz));

      return {
        ...res,
        x,
        y,
        z,
        nx,
        ny,
        nz,
        rotErrRad: Math.abs(rotErrAngle),
        d2,
        alignedScore: 0.5 * (1 + dot),
      };
    });

    const sumSqDist = frames.reduce((acc, f) => acc + f.d2, 0);
    const rotAlignedSum = frames.reduce((acc, f) => acc + f.alignedScore, 0);
    const rmsdAngstrom = Math.sqrt(sumSqDist / Math.max(1, residues.length)) * 3.8;
    const orientationOrder = (rotAlignedSum / Math.max(1, residues.length)) * 100;
    const helixFraction = Math.min(96, Math.max(8, orientationOrder * (1 - Math.min(0.65, rmsdAngstrom / 12))));

    return {
      frames,
      sigmaTrans,
      sigmaRot,
      rmsdAngstrom,
      orientationOrder,
      helixFraction,
    };
  }, [residues, step, guidance, mode]);

  // Draw 3D SE(3) structure canvas
  useEffect(() => {
    const canvas = structureCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, w, h);

    // Subtle coordinate grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = 40; gx < w; gx += 48) {
      ctx.beginPath();
      ctx.moveTo(gx, 24);
      ctx.lineTo(gx, h - 24);
      ctx.stroke();
    }
    for (let gy = 24; gy < h - 24; gy += 48) {
      ctx.beginPath();
      ctx.moveTo(24, gy);
      ctx.lineTo(w - 24, gy);
      ctx.stroke();
    }

    const cosY = Math.cos(viewYaw);
    const sinY = Math.sin(viewYaw);
    const pitch = 0.24;
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const project = (x: number, y: number, z: number) => {
      const xr = x * cosY - z * sinY;
      const zr0 = x * sinY + z * cosY;
      const yr = y * cosP - zr0 * sinP;
      const zr = y * sinP + zr0 * cosP;
      const camDist = 7.5;
      const scale = (camDist / (camDist + zr)) * 88;
      return {
        sx: w * 0.5 + xr * scale,
        sy: h * 0.52 + yr * scale,
        depth: zr,
        scale,
      };
    };

    // Draw C4 symmetry guides if applicable
    if (mode === 'c4_oligomer') {
      const topAxis = project(0, -1.8, 0);
      const botAxis = project(0, 1.8, 0);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(topAxis.sx, topAxis.sy);
      ctx.lineTo(botAxis.sx, botAxis.sy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '10px monospace';
      ctx.fillText('C4 對稱軸', topAxis.sx + 6, topAxis.sy + 10);
    }

    // Collect renderables for painter depth sort
    type RenderItem =
      | { kind: 'target'; depth: number; sx: number; sy: number; r: number; isHotspot: boolean }
      | {
          kind: 'residue';
          depth: number;
          sx: number;
          sy: number;
          ux: number;
          uy: number;
          chain: number;
          idx: number;
          scale: number;
        };

    const items: RenderItem[] = [];

    for (const tp of targetSurface) {
      const p = project(tp.x, tp.y, tp.z);
      items.push({
        kind: 'target',
        depth: p.depth,
        sx: p.sx,
        sy: p.sy,
        r: tp.r * p.scale * 0.68,
        isHotspot: tp.isHotspot,
      });
    }

    const projectedFrames = currentFrames.frames.map((f, idx) => {
      const p = project(f.x, f.y, f.z);
      const tip = project(f.x + f.nx * 0.36, f.y + f.ny * 0.36, f.z + f.nz * 0.36);
      items.push({
        kind: 'residue',
        depth: p.depth,
        sx: p.sx,
        sy: p.sy,
        ux: tip.sx,
        uy: tip.sy,
        chain: f.chain,
        idx,
        scale: p.scale,
      });
      return { ...p, chain: f.chain, idxInChain: f.idxInChain };
    });

    // Draw backbone ribbon connections per chain (fade in as RMSD decreases)
    const chainColors = ['#38bdf8', '#34d399', '#fbbf24', '#f472b6'];
    const ribbonAlpha = Math.max(0.18, Math.min(0.92, 1 - currentFrames.sigmaTrans * 0.32));
    for (let i = 0; i < projectedFrames.length - 1; i++) {
      const a = projectedFrames[i];
      const b = projectedFrames[i + 1];
      if (a.chain !== b.chain) continue;
      ctx.strokeStyle = chainColors[a.chain % chainColors.length];
      ctx.globalAlpha = ribbonAlpha;
      ctx.lineWidth = Math.max(1.5, 3.8 * (step / TOTAL_STEPS));
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Sort back-to-front
    items.sort((a, b) => b.depth - a.depth);

    for (const item of items) {
      if (item.kind === 'target') {
        ctx.beginPath();
        ctx.arc(item.sx, item.sy, item.r, 0, Math.PI * 2);
        if (item.isHotspot) {
          ctx.fillStyle = 'rgba(244, 63, 94, 0.32)';
          ctx.strokeStyle = 'rgba(251, 113, 133, 0.85)';
        } else {
          ctx.fillStyle = 'rgba(100, 116, 139, 0.16)';
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        }
        ctx.lineWidth = 1.2;
        ctx.fill();
        ctx.stroke();
      } else {
        const col = chainColors[item.chain % chainColors.length];
        // Local SO(3) orientation vector (peptide plane normal / C=O frame)
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(item.sx, item.sy);
        ctx.lineTo(item.ux, item.uy);
        ctx.stroke();

        // C_alpha rigid-body origin sphere
        const rad = Math.max(3.2, Math.min(7.5, item.scale * 0.065));
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(item.sx, item.sy, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Labels & Legend
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '11px monospace';
    const modeLabel =
      mode === 'monomer'
        ? '無條件自由單體（三螺旋束）'
        : mode === 'c4_oligomer'
          ? 'C4 對稱等變擴散（四聚體環）'
          : '靶點條件約束設計（粉紅＝靶點熱點）';
    ctx.fillText(modeLabel, 14, 22);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText(
      `去噪步數 ${step}/${TOTAL_STEPS} | Cα 位置標準差 σ_x = ${currentFrames.sigmaTrans.toFixed(2)}`,
      14,
      h - 14
    );
  }, [currentFrames, targetSurface, viewYaw, mode, step]);

  // Draw SE(3) denoising schedule & convergence curve canvas
  useEffect(() => {
    const canvas = scheduleCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);

    const padL = 46;
    const padR = 22;
    const padT = 32;
    const padB = 42;
    const pw = w - padL - padR;
    const ph = h - padT - padB;

    // Grid
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padT + (ph * i) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + pw, y);
      ctx.stroke();
    }

    // Curve 1: R^3 Translation Noise (normalized)
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let s = 0; s <= TOTAL_STEPS; s++) {
      const p = s / TOTAL_STEPS;
      const val = Math.pow(1 - p, 1.45) / Math.sqrt(guidance);
      const norm = Math.min(1, val / 1.42);
      const x = padL + p * pw;
      const y = padT + (1 - norm) * ph;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Curve 2: SO(3) Orientation Variance (normalized)
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let s = 0; s <= TOTAL_STEPS; s++) {
      const p = s / TOTAL_STEPS;
      const val = Math.pow(1 - p, 1.2);
      const x = padL + p * pw;
      const y = padT + (1 - val) * ph;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Curve 3: Secondary Structure Order (alpha-helix coherence)
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let s = 0; s <= TOTAL_STEPS; s++) {
      const p = s / TOTAL_STEPS;
      const order = 1 - Math.pow(1 - p, 1.65);
      const x = padL + p * pw;
      const y = padT + (1 - order) * ph;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Current step marker
    const curX = padL + (step / TOTAL_STEPS) * pw;
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(curX, padT);
    ctx.lineTo(curX, padT + ph);
    ctx.stroke();
    ctx.setLineDash([]);

    // Legend
    ctx.font = '10px monospace';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('― R³ 平移雜訊', padL, 18);
    ctx.fillStyle = '#f59e0b';
    ctx.fillText('― SO(3) 旋轉方差', padL + 102, 18);
    ctx.fillStyle = '#34d399';
    ctx.fillText('― 骨架有序度', padL + 226, 18);

    ctx.fillStyle = '#94a3b8';
    ctx.fillText('t = T (純高斯/均勻雜訊)', padL, h - 14);
    ctx.fillText('t = 0 (收斂骨架)', padL + pw - 96, h - 14);
    ctx.fillText('歸一化尺度', 6, padT + 10);
  }, [step, guidance]);

  return (
    <div className="my-8 w-full max-w-full overflow-x-hidden rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5 text-slate-100 shadow-lg font-sans">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-800 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-cyan-300">
              <span className="h-2 w-2 rounded-full bg-cyan-400" />
              <span>RFdiffusion · SE(3) 剛體骨架去噪設計模擬器</span>
            </div>
            <h3 className="mt-1 font-serif text-lg sm:text-xl font-bold text-slate-50">
              從隨機剛體雲到互補骨架：SE(3) 擴散逆問題演示
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              同時對每個胺基酸殘基的 Cα 三維座標（ℝ³）與局部旋轉矩陣（SO(3)）執行反覆去噪，生成自然界未曾存在的新折疊
            </p>
          </div>

          <span className="inline-flex shrink-0 items-center rounded-full border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-300">
            {step >= 45 ? '骨架收斂 → 待 ProteinMPNN 填序' : `去噪進行中 (${Math.round((step / TOTAL_STEPS) * 100)}%)`}
          </span>
        </div>

        {/* Mode & Playback Buttons */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('monomer');
              setStep(36);
              setIsPlaying(false);
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition cursor-pointer ${
              mode === 'monomer'
                ? 'border-sky-400 bg-sky-600 text-white'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            自由單體摺疊
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('c4_oligomer');
              setStep(36);
              setIsPlaying(false);
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition cursor-pointer ${
              mode === 'c4_oligomer'
                ? 'border-emerald-400 bg-emerald-600 text-white'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            C₄ 對稱環狀低聚體
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('binder');
              setStep(36);
              setIsPlaying(false);
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition cursor-pointer ${
              mode === 'binder'
                ? 'border-rose-400 bg-rose-600 text-white'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            結合靶點口袋條件
          </button>

          <button
            type="button"
            onClick={() => {
              if (step >= TOTAL_STEPS) setStep(0);
              setIsPlaying((p) => !p);
            }}
            className="rounded-lg border border-cyan-500/50 bg-cyan-950/60 px-2.5 py-1.5 font-semibold text-cyan-200 hover:bg-cyan-900/60 cursor-pointer"
          >
            {isPlaying ? '⏸ 暫停去噪' : '▶ 播放去噪'}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setStep(0);
            }}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            ↺ 重置純雜訊 (t = T)
          </button>
        </div>
      </div>

      {/* Dual Canvases */}
      <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] text-slate-300">
            <span className="font-semibold">三維剛體殘基雲 SE(3) 投影</span>
            <span className="font-mono text-slate-400">{residues.length} 殘基剛體框架</span>
          </div>
          <canvas
            ref={structureCanvasRef}
            width={540}
            height={330}
            className="block w-full h-auto rounded-lg"
          />
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] text-slate-300">
            <span className="font-semibold">ℝ³ 平移與 SO(3) 旋轉雜訊衰減曲線</span>
            <span className="font-mono text-amber-300">反向擴散 t = T → 0</span>
          </div>
          <canvas
            ref={scheduleCanvasRef}
            width={540}
            height={330}
            className="block w-full h-auto rounded-lg"
          />
        </div>
      </div>

      {/* Metrics */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">反向擴散步數</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-cyan-300">
            Step {step} / {TOTAL_STEPS}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">骨架收斂偏差 (示意 RMSD)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {currentFrames.rmsdAngstrom.toFixed(2)} Å
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">SO(3) 局部朝向對齊度</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {currentFrames.orientationOrder.toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">α-螺旋結構有序占比</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            {currentFrames.helixFraction.toFixed(0)}%
          </div>
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-cyan-300">反向去噪進度 (t = T → 0)</span>
            <span className="font-mono font-bold text-slate-200">{step} / {TOTAL_STEPS}</span>
          </div>
          <input
            type="range"
            min={0}
            max={TOTAL_STEPS}
            step={1}
            value={step}
            onChange={(e) => {
              setIsPlaying(false);
              setStep(parseInt(e.target.value, 10));
            }}
            className="mt-2 w-full accent-cyan-400 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0 (混沌雜訊)</span>
            <span>50 (穩定骨架)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-amber-300">幾何條件導引強度</span>
            <span className="font-mono font-bold text-slate-200">{guidance.toFixed(1)}×</span>
          </div>
          <input
            type="range"
            min={0.6}
            max={2.0}
            step={0.1}
            value={guidance}
            onChange={(e) => setGuidance(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-400 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.6× (高探索多樣性)</span>
            <span>2.0× (強約束收斂)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-300">三維結構觀察視角</span>
            <span className="font-mono font-bold text-slate-200">{Math.round((viewYaw * 180) / Math.PI)}°</span>
          </div>
          <input
            type="range"
            min={-3.14}
            max={3.14}
            step={0.08}
            value={viewYaw}
            onChange={(e) => setViewYaw(parseFloat(e.target.value))}
            className="mt-2 w-full accent-emerald-400 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>-180°</span>
            <span>+180°</span>
          </div>
        </div>
      </div>

      {/* Pipeline Reminder + Model Boundary */}
      <div className="mt-4 space-y-2 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-300">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="rounded bg-sky-950/70 border border-sky-700/50 px-2 py-0.5 text-sky-300">
            1. RFdiffusion 生成主鏈骨架
          </span>
          <span className="text-slate-500">→</span>
          <span className="rounded bg-amber-950/70 border border-amber-700/50 px-2 py-0.5 text-amber-300">
            2. ProteinMPNN 填入胺基酸序列
          </span>
          <span className="text-slate-500">→</span>
          <span className="rounded bg-emerald-950/70 border border-emerald-700/50 px-2 py-0.5 text-emerald-300">
            3. 結構自洽過濾與濕實驗室篩選
          </span>
        </div>
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] text-slate-400">
          模型邊界註記：本模擬器為低維度幾何示意模型，直觀呈現 RFdiffusion 如何對 ℝ³ 平移座標與 SO(3) 局部旋轉方向執行等變擴散去噪，並未在瀏覽器內執行完整的 RoseTTAFold 神經網路權重推論。真實設計產出之主鏈骨架仍不含側鏈序列，必須銜接 ProteinMPNN 序列設計與實驗室表現純化及結合活性篩選，方能確認實際生物功能。
        </p>
      </div>
    </div>
  );
};
