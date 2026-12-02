import React, { useState, useEffect, useRef, useMemo } from 'react';

type RheologyPreset = 'cst_moderate' | 'dst_liquid' | 'dst_thickened' | 'shear_jammed';

interface PresetSpec {
  id: RheologyPreset;
  shortLabel: string;
  label: string;
  phi: number;
  stressRatio: number; // sigma / sigma*
  phiM: number;
  description: string;
}

const PHI_0 = 0.64; // Frictionless random close packing

const PRESETS: Record<RheologyPreset, PresetSpec> = {
  cst_moderate: {
    id: 'cst_moderate',
    shortLabel: '中濃連續增稠 CST',
    label: '中濃度連續剪切增稠 (φ = 0.48 < φ_m)',
    phi: 0.48,
    stressRatio: 2.2,
    phiM: 0.56,
    description:
      '體積分率 φ 低於摩擦阻塞閾值 φ_m：即便高剪切應力擊穿靜電排斥膜、讓顆粒進入摩擦接觸，系統仍有足夠自由體積可供錯動，黏度只呈現平滑有限倍數的連續上升（CST）。',
  },
  dst_liquid: {
    id: 'dst_liquid',
    shortLabel: '高濃低應力 (類液態)',
    label: '高濃度低應力潤滑態 (φ = 0.585, σ < σ*)',
    phi: 0.585,
    stressRatio: 0.3,
    phiM: 0.56,
    description:
      '雖然顆粒濃度極高（φ = 0.585），但溫和剪切應力尚未壓破顆粒間的排斥潤滑膜。系統以無摩擦阻塞極限 φ_0 ≈ 0.64 為界，仍能像牛奶般順暢流動。',
  },
  dst_thickened: {
    id: 'dst_thickened',
    shortLabel: '高濃不連續增稠 DST',
    label: '不連續剪切增稠跳變 (φ_m < φ < φ_0, σ > σ*)',
    phi: 0.585,
    stressRatio: 2.4,
    phiM: 0.56,
    description:
      '當 σ 跨過臨界應力 σ*，排斥膜被壓潰並觸發大量紅色摩擦接觸力鏈，阻塞門檻 φ_J(σ) 急跌逼近 φ；流變曲線彎折為 S 形，黏度發生數十至數百倍的不連續暴跳（DST）。',
  },
  shear_jammed: {
    id: 'shear_jammed',
    shortLabel: '跨樣本阻塞態',
    label: '剪切誘發跨樣本固體阻塞 (Shear Jamming)',
    phi: 0.61,
    stressRatio: 3.5,
    phiM: 0.56,
    description:
      '於 φ = 0.61 且高應力下，φ_J(σ) 跌破當前體積分率 φ，貫穿上下剪切板的紅色摩擦接觸力鏈全面鎖死，懸浮液在瞬間表現出承載重量、抵抗形變的類固體響應。',
  },
};

const PRESET_ORDER: RheologyPreset[] = [
  'cst_moderate',
  'dst_liquid',
  'dst_thickened',
  'shear_jammed',
];

interface ParticleDisk {
  x: number;
  y: number;
  r: number;
  layer: number;
  vxJitter: number;
}

function createSuspensionParticles(): ParticleDisk[] {
  const disks: ParticleDisk[] = [];
  const rows = 6;
  const cols = 10;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const idx = row * cols + col;
      const offsetX = (row % 2) * 20 + ((idx * 13) % 9) - 4;
      const offsetY = ((idx * 17) % 11) - 5;
      disks.push({
        x: 34 + col * 42 + offsetX,
        y: 66 + row * 34 + offsetY,
        r: 12.2 + (idx % 3) * 1.1,
        layer: row,
        vxJitter: (((idx * 29) % 10) - 5) * 0.6,
      });
    }
  }
  return disks;
}

function evalWyartCates(phi: number, stressRatio: number, phiM: number) {
  const sigma = Math.max(0.02, stressRatio);
  const frictionFrac = Math.exp(-1.0 / sigma); // f(sigma) = exp(-sigma* / sigma)
  const phiJ = PHI_0 * (1 - frictionFrac) + phiM * frictionFrac;
  const jammed = phi >= phiJ - 0.002;
  const etaRel = jammed
    ? 8000
    : Math.min(8000, Math.pow(1 - phi / phiJ, -2));
  const gammaDotNorm = sigma / etaRel;
  return {
    frictionFrac,
    phiJ,
    jammed,
    etaRel,
    gammaDotNorm,
  };
}

export const ShearThickeningSimulator: React.FC = () => {
  const [preset, setPreset] = useState<RheologyPreset>('dst_thickened');
  const [phi, setPhi] = useState<number>(PRESETS.dst_thickened.phi);
  const [stressRatio, setStressRatio] = useState<number>(PRESETS.dst_thickened.stressRatio);
  const [phiM, setPhiM] = useState<number>(PRESETS.dst_thickened.phiM);
  const [isRunning, setIsRunning] = useState<boolean>(true);

  const cellCanvasRef = useRef<HTMLCanvasElement>(null);
  const curveCanvasRef = useRef<HTMLCanvasElement>(null);
  const particlesRef = useRef<ParticleDisk[]>(createSuspensionParticles());
  const plateOffsetRef = useRef<number>(0);

  const wcState = useMemo(
    () => evalWyartCates(phi, stressRatio, phiM),
    [phi, stressRatio, phiM]
  );

  const regimeLabel = useMemo(() => {
    if (wcState.jammed) return '跨樣本剪切阻塞 (Shear Jammed)';
    if (phi > phiM) {
      if (wcState.frictionFrac > 0.45) return '不連續增稠高黏分支 (DST)';
      return '高濃潤滑低黏分支 (可觸發 DST)';
    }
    return wcState.frictionFrac > 0.3 ? '連續剪切增稠態 (CST)' : '自由錯動潤滑態';
  }, [wcState.jammed, wcState.frictionFrac, phi, phiM]);

  const applyPreset = (id: RheologyPreset) => {
    const cfg = PRESETS[id];
    setPreset(id);
    setPhi(cfg.phi);
    setStressRatio(cfg.stressRatio);
    setPhiM(cfg.phiM);
  };

  useEffect(() => {
    let rafId = 0;
    let lastNow = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      // Shear velocity scales with gammaDotNorm = sigma / etaRel
      // Notice: when DST or jamming happens, high sigma produces MUCH SLOWER shear rate!
      const visualShearSpeed = isRunning
        ? Math.min(115, Math.max(1.2, wcState.gammaDotNorm * 950))
        : 0;
      plateOffsetRef.current = (plateOffsetRef.current + visualShearSpeed * dt) % 480;

      const particles = particlesRef.current;
      const cellTop = 48;
      const cellBot = 264;
      const cellH = cellBot - cellTop;

      // Visual particle size subtly expands with phi to reflect crowding
      const radiusScale = 0.84 + ((phi - 0.44) / 0.18) * 0.28;

      if (isRunning) {
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          const yNorm = 1 - (p.y - cellTop) / cellH; // 1 at top moving plate, 0 at bottom fixed plate
          const vx = visualShearSpeed * yNorm + p.vxJitter * (1 - wcState.frictionFrac * 0.85);
          p.x += vx * dt;
          if (p.x > 466) p.x -= 448;
          if (p.x < 18) p.x += 448;
        }
      }

      // ─── 1. Draw Dense Suspension Shear Cell Canvas ────────────────────────
      const cellCanvas = cellCanvasRef.current;
      if (cellCanvas) {
        const ctx = cellCanvas.getContext('2d');
        if (ctx) {
          const W = 480;
          const H = 300;
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = '#070b14';
          ctx.fillRect(0, 0, W, H);

          // Fluid matrix background
          ctx.fillStyle = '#0b1324';
          ctx.fillRect(14, cellTop, W - 28, cellH);

          // Top moving shear plate & bottom stationary plate
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(14, cellTop - 12, W - 28, 12);
          ctx.fillRect(14, cellBot, W - 28, 12);

          // Plate teeth showing shear motion
          ctx.fillStyle = '#38bdf8';
          for (let tx = 14 + (plateOffsetRef.current % 32); tx < W - 20; tx += 32) {
            ctx.fillRect(tx, cellTop - 5, 10, 5);
          }
          ctx.fillStyle = '#475569';
          for (let tx = 20; tx < W - 20; tx += 32) {
            ctx.fillRect(tx, cellBot, 10, 5);
          }

          // Velocity profile arrows on left side
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
          ctx.lineWidth = 1.4;
          for (let row = 0; row < 4; row++) {
            const ay = cellTop + 26 + row * 52;
            const len = Math.max(6, (1 - row / 4) * Math.min(34, visualShearSpeed * 0.45));
            ctx.beginPath();
            ctx.moveTo(22, ay);
            ctx.lineTo(22 + len, ay);
            ctx.stroke();
          }

          // Identify contacting / force-chain pairs
          // Threshold expands smoothly with friction fraction & volume fraction
          const contactReach =
            26 * radiusScale * (0.94 + wcState.frictionFrac * 0.25 + (phi - 0.5) * 0.35);

          // Draw lubricated halos first when friction is low
          if (wcState.frictionFrac < 0.7) {
            const haloAlpha = (1 - wcState.frictionFrac) * 0.24;
            for (let i = 0; i < particles.length; i++) {
              const p = particles[i];
              ctx.beginPath();
              ctx.arc(p.x, p.y, p.r * radiusScale + 4, 0, Math.PI * 2);
              ctx.fillStyle = `rgba(56, 189, 248, ${haloAlpha.toFixed(3)})`;
              ctx.fill();
            }
          }

          // Compute frictional force-chain bonds
          const isInvolved = new Uint8Array(particles.length);
          const forceChains: { x1: number; y1: number; x2: number; y2: number; strength: number }[] = [];
          if (wcState.frictionFrac > 0.14) {
            for (let i = 0; i < particles.length; i++) {
              for (let j = i + 1; j < particles.length; j++) {
                const dx = particles[j].x - particles[i].x;
                const dy = particles[j].y - particles[i].y;
                const dist = Math.hypot(dx, dy);
                if (dist < contactReach * 1.48) {
                  // Favor compressive diagonal (top-right to bottom-left: dx*dy < 0)
                  const compressBias = dx * dy < 0 ? 1.0 : 0.45;
                  const strength =
                    wcState.frictionFrac *
                    compressBias *
                    Math.max(0.2, 1 - dist / (contactReach * 1.55));
                  if (strength > 0.14) {
                    forceChains.push({
                      x1: particles[i].x,
                      y1: particles[i].y,
                      x2: particles[j].x,
                      y2: particles[j].y,
                      strength,
                    });
                    isInvolved[i] = 1;
                    isInvolved[j] = 1;
                  }
                }
              }
            }
          }

          // Draw particles
          for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            const rr = p.r * radiusScale;
            ctx.beginPath();
            ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
            if (isInvolved[i] && wcState.frictionFrac > 0.35) {
              ctx.fillStyle = wcState.jammed ? '#ef4444' : '#f97316';
              ctx.strokeStyle = '#fecaca';
            } else {
              ctx.fillStyle = '#38bdf8';
              ctx.strokeStyle = '#bae6fd';
            }
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.stroke();
          }

          // Overlay bright red frictional force-chain network on top
          for (let k = 0; k < forceChains.length; k++) {
            const fc = forceChains[k];
            ctx.beginPath();
            ctx.moveTo(fc.x1, fc.y1);
            ctx.lineTo(fc.x2, fc.y2);
            ctx.strokeStyle = `rgba(239, 68, 68, ${Math.min(0.95, 0.35 + fc.strength * 0.9).toFixed(2)})`;
            ctx.lineWidth = 1.8 + fc.strength * 3.8;
            ctx.stroke();
          }

          // Canvas HUD
          ctx.fillStyle = '#e2e8f0';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText('高濃度懸浮粒子剪切流場（力鏈網絡微觀視圖）', 16, 22);

          ctx.fillStyle = '#94a3b8';
          ctx.font = '10px monospace';
          ctx.textAlign = 'right';
          ctx.fillText(
            `φ = ${phi.toFixed(3)} | φ_J(σ) = ${wcState.phiJ.toFixed(3)}`,
            W - 16,
            22
          );

          ctx.fillStyle = wcState.frictionFrac > 0.45 ? '#fca5a5' : '#7dd3fc';
          ctx.font = '10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(
            wcState.jammed
              ? '紅色摩擦接觸力鏈貫穿上下板 → 發生剪切阻塞 (Shear Jamming)'
              : wcState.frictionFrac > 0.45
              ? '排斥潤滑膜壓破 → 紅色摩擦接觸力鏈迅速擴張、黏度暴升'
              : '低應力下靜電／立體排斥膜完整 → 顆粒無摩擦潤滑錯動',
            W / 2,
            290
          );
        }
      }

      // ─── 2. Draw Wyart–Cates Flow Curve η_r(γ̇) ────────────────────────────
      const curveCanvas = curveCanvasRef.current;
      if (curveCanvas) {
        const ctx = curveCanvas.getContext('2d');
        if (ctx) {
          const W = 480;
          const H = 300;
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = '#070b14';
          ctx.fillRect(0, 0, W, H);

          const padL = 54;
          const padR = 18;
          const padT = 34;
          const padB = 42;
          const plotW = W - padL - padR;
          const plotH = H - padT - padB;

          ctx.fillStyle = '#e2e8f0';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText('Wyart–Cates 流變曲線：相對黏度 η_r vs 剪切率 γ̇/γ̇₀', padL, 20);

          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1;
          ctx.strokeRect(padL, padT, plotW, plotH);

          // Sample stress sigma in [0.03, 12] to build parametric curve (gammaDot(sigma), eta(sigma))
          const pts: { logG: number; logE: number; sigma: number; jammed: boolean }[] = [];
          const nPts = 140;
          for (let i = 0; i < nPts; i++) {
            const s = 0.03 * Math.pow(12 / 0.03, i / (nPts - 1));
            const res = evalWyartCates(phi, s, phiM);
            pts.push({
              logG: Math.log10(Math.max(1e-4, res.gammaDotNorm)),
              logE: Math.log10(Math.max(1, res.etaRel)),
              sigma: s,
              jammed: res.jammed,
            });
          }

          const logGMin = -3.4;
          const logGMax = 0.4;
          const logEMin = 0.4;
          const logEMax = 4.0;

          const toX = (lg: number) =>
            padL + Math.max(0, Math.min(1, (lg - logGMin) / (logGMax - logGMin))) * plotW;
          const toY = (le: number) =>
            padT + plotH - Math.max(0, Math.min(1, (le - logEMin) / (logEMax - logEMin))) * plotH;

          // Grid lines
          ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
          for (const gxTick of [-3, -2, -1, 0]) {
            const gx = toX(gxTick);
            ctx.beginPath();
            ctx.moveTo(gx, padT);
            ctx.lineTo(gx, padT + plotH);
            ctx.stroke();
            ctx.fillStyle = '#94a3b8';
            ctx.font = '10px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(`10^${gxTick}`, gx, padT + plotH + 14);
          }
          for (const gyTick of [1, 2, 3, 4]) {
            const gy = toY(gyTick);
            ctx.beginPath();
            ctx.moveTo(padL, gy);
            ctx.lineTo(padL + plotW, gy);
            ctx.stroke();
            ctx.fillStyle = '#94a3b8';
            ctx.font = '10px monospace';
            ctx.textAlign = 'right';
            ctx.fillText(`10^${gyTick}`, padL - 6, gy + 3);
          }

          // Draw S-shaped curve, distinguishing stable vs unstable (d logG / d sigma < 0) segments
          for (let i = 1; i < pts.length; i++) {
            const p0 = pts[i - 1];
            const p1 = pts[i];
            const backward = p1.logG < p0.logG;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(toX(p0.logG), toY(p0.logE));
            ctx.lineTo(toX(p1.logG), toY(p1.logE));
            if (backward) {
              ctx.setLineDash([4, 4]);
              ctx.strokeStyle = '#fbbf24';
              ctx.lineWidth = 1.8;
            } else {
              ctx.strokeStyle = p1.jammed ? '#ef4444' : '#38bdf8';
              ctx.lineWidth = 2.6;
            }
            ctx.stroke();
            ctx.restore();
          }

          // Check if S-shaped curve has a fold (turnaround gammaDotMax) -> draw vertical DST jump guide
          let turnaroundIdx = -1;
          for (let i = 1; i < pts.length; i++) {
            if (pts[i].logG < pts[i - 1].logG) {
              turnaroundIdx = i - 1;
              break;
            }
          }
          if (turnaroundIdx > 0) {
            const jumpX = toX(pts[turnaroundIdx].logG);
            const yLow = toY(pts[turnaroundIdx].logE);
            ctx.save();
            ctx.setLineDash([3, 3]);
            ctx.strokeStyle = 'rgba(248, 113, 113, 0.75)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(jumpX, yLow);
            ctx.lineTo(jumpX, padT + 14);
            ctx.stroke();
            ctx.restore();

            ctx.fillStyle = '#fca5a5';
            ctx.font = 'bold 10px sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText('DST 不連續跳變 ↑', Math.min(W - 108, jumpX + 5), padT + 26);
          }

          // Plot active operating point (gammaDotNorm, etaRel)
          const curX = toX(Math.log10(Math.max(1e-4, wcState.gammaDotNorm)));
          const curY = toY(Math.log10(Math.max(1, wcState.etaRel)));
          ctx.beginPath();
          ctx.arc(curX, curY, 6.5, 0, Math.PI * 2);
          ctx.fillStyle = wcState.jammed ? '#ef4444' : '#fbbf24';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = '#cbd5e1';
          ctx.font = '10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('無因次剪切率 γ̇ / γ̇₀ (對數尺度)', padL + plotW / 2, H - 8);

          // Legend
          ctx.textAlign = 'left';
          ctx.font = '10px sans-serif';
          ctx.fillStyle = '#38bdf8';
          ctx.fillText('— 穩態流變支', padL + 8, padT + 14);
          if (turnaroundIdx > 0) {
            ctx.fillStyle = '#fbbf24';
            ctx.fillText('--- S 形折返不穩定支', padL + 8, padT + 28);
          }
        }
      }

      if (isRunning) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [isRunning, phi, stressRatio, phiM, wcState]);

  const activeMeta = PRESETS[preset];

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              Wyart–Cates 不連續剪切增稠與摩擦阻塞模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              調整體積分率 φ 與剪切應力 σ / σ*，觀察顆粒由潤滑錯動切換至紅色摩擦接觸力鏈與 S 形流變跳變
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center self-start rounded-full border border-cyan-500/30 bg-cyan-950/60 px-2.5 py-1 font-mono text-[11px] font-semibold text-cyan-300">
            φ_0 = 0.64 → φ_m = {phiM.toFixed(2)}
          </span>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-2">
          {PRESET_ORDER.map((id) => {
            const cfg = PRESETS[id];
            const active = preset === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => applyPreset(id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-cyan-600 text-white shadow-sm ring-1 ring-cyan-400/50'
                    : 'border border-slate-700/80 bg-slate-950/70 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {cfg.shortLabel}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setIsRunning((r) => !r)}
            className="ml-auto rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            {isRunning ? '暫停流場' : '繼續流場'}
          </button>
        </div>
      </div>

      {/* Dual Canvases */}
      <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas
            ref={cellCanvasRef}
            width={480}
            height={300}
            className="block w-full h-auto rounded-lg"
            aria-label="高濃度懸浮粒子剪切流場與摩擦接觸力鏈視覺化"
          />
        </div>
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas
            ref={curveCanvasRef}
            width={480}
            height={300}
            className="block w-full h-auto rounded-lg"
            aria-label="Wyart-Cates 相對黏度對剪切率之 S 形流變曲線"
          />
        </div>
      </div>

      {/* Telemetry Readouts */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">相對黏度 η / η₀</div>
          <div
            className={`mt-1 font-mono text-sm sm:text-base font-bold ${
              wcState.jammed
                ? 'text-rose-400'
                : wcState.etaRel > 120
                ? 'text-amber-300'
                : 'text-cyan-300'
            }`}
          >
            {wcState.jammed ? '> 8000× (阻塞)' : `${wcState.etaRel.toFixed(1)}×`}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">摩擦接觸比例 f(σ)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-orange-300">
            {(wcState.frictionFrac * 100).toFixed(1)}%
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">動態阻塞門檻 φ_J(σ)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {wcState.phiJ.toFixed(3)}{' '}
            <span className="text-[11px] font-normal text-slate-400">
              (φ={phi.toFixed(3)})
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">流變狀態判定</div>
          <div className="mt-1 text-xs font-semibold leading-snug text-slate-100">
            {regimeLabel}
          </div>
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">顆粒體積分率 φ</span>
            <span className="font-mono font-bold text-cyan-300">{phi.toFixed(3)}</span>
          </div>
          <input
            type="range"
            min={0.44}
            max={0.625}
            step={0.005}
            value={phi}
            onChange={(e) => setPhi(parseFloat(e.target.value))}
            className="mt-2 w-full accent-cyan-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.44 (CST 區)</span>
            <span>0.585 (DST 窗)</span>
            <span>0.625</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">無因次剪切應力 σ / σ*</span>
            <span className="font-mono font-bold text-amber-300">
              {stressRatio.toFixed(1)}
            </span>
          </div>
          <input
            type="range"
            min={0.1}
            max={6.0}
            step={0.1}
            value={stressRatio}
            onChange={(e) => setStressRatio(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.1 潤滑態</span>
            <span>1.0 臨界σ*</span>
            <span>6.0 壓破膜</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">摩擦阻塞極限 φ_m</span>
            <span className="font-mono font-bold text-rose-300">{phiM.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.54}
            max={0.6}
            step={0.01}
            value={phiM}
            onChange={(e) => setPhiM(parseFloat(e.target.value))}
            className="mt-2 w-full accent-rose-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.54 (高摩擦)</span>
            <span>0.60 (低摩擦)</span>
          </div>
        </div>
      </div>

      {/* Model note */}
      <div className="mt-4 space-y-2 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-300">
        <p>
          <strong className="text-cyan-300">{activeMeta.label}：</strong>
          {activeMeta.description}
        </p>
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] text-slate-400">
          模型簡化邊界：流變曲線嚴格依循 Wyart–Cates (2014) 穩態平均場本構模型（φ₀ = 0.64, f(σ) = exp(−σ*/σ), η_r = (1 − φ/φ_J)^−2）；左側粒子層流與接觸力鏈為二維幾何切片示意，未完整求解三維多體離散元素法 (DEM) 與動態凝固波前之慣性耦合。
        </p>
      </div>
    </div>
  );
};
