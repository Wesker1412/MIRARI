import React, { useState, useEffect, useRef, useMemo } from 'react';

type WakeRegime = 'creeping' | 'foppl' | 'karman' | 'transition3d';

interface VortexCore {
  x: number;
  y: number;
  gamma: number;
  coreR: number;
}

function getWakeRegime(re: number): WakeRegime {
  if (re < 5) return 'creeping';
  if (re < 47) return 'foppl';
  if (re <= 185) return 'karman';
  return 'transition3d';
}

function getStrouhal(re: number): number {
  if (re < 47) return 0;
  if (re <= 185) {
    // Roshko / Williamson (1996) laminar shedding fit
    return Math.max(0.115, 0.212 * (1 - 21.2 / re));
  }
  // Mode A / B 3D wake transition region approaches ~0.195 - 0.205
  return 0.212 * (1 - 12.7 / re);
}

function getRegimeLabel(regime: WakeRegime): string {
  switch (regime) {
    case 'creeping':
      return 'Re < 5 · 貼附蠕流 (Creeping Flow)';
    case 'foppl':
      return '5 ≤ Re < 47 · 定常 Föppl 雙渦';
    case 'karman':
      return '47 ≤ Re ≤ 185 · 週期性卡門渦街';
    case 'transition3d':
      return 'Re > 185 · 3D 展向失穩邊緣';
  }
}

export const KarmanVortexSimulator: React.FC = () => {
  const [re, setRe] = useState<number>(120);
  const [flowSpeed, setFlowSpeed] = useState<number>(1.2); // U in m/s
  const [diameter, setDiameter] = useState<number>(0.04); // D in m (4 cm)
  const [isPlaying, setIsPlaying] = useState<boolean>(true);

  const wakeCanvasRef = useRef<HTMLCanvasElement>(null);
  const chartCanvasRef = useRef<HTMLCanvasElement>(null);
  const tracersRef = useRef<Array<{ x: number; y: number; row: number }>>([]);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const simTimeRef = useRef<number>(0);

  const regime = useMemo(() => getWakeRegime(re), [re]);
  const strouhal = useMemo(() => getStrouhal(re), [re]);
  const sheddingFreq = useMemo(() => (strouhal * flowSpeed) / diameter, [strouhal, flowSpeed, diameter]);
  const kinematicNu = useMemo(() => (flowSpeed * diameter) / re, [flowSpeed, diameter, re]);
  const aspectHL = re >= 47 ? 0.281 : 0;

  // Initialize tracer streakline particles
  useEffect(() => {
    const pts: Array<{ x: number; y: number; row: number }> = [];
    const rows = 9;
    const cols = 22;
    for (let r = 0; r < rows; r++) {
      const y0 = -1.65 + (r / (rows - 1)) * 3.3;
      for (let c = 0; c < cols; c++) {
        pts.push({
          x: -2.6 + (c / cols) * 11.6,
          y: y0,
          row: r,
        });
      }
    }
    tracersRef.current = pts;
  }, []);

  // Build instantaneous Lamb-Oseen vortex wake configuration at phase t
  const buildVortices = (reVal: number, tPhase: number): VortexCore[] => {
    const vortices: VortexCore[] = [];
    if (reVal < 5) {
      return vortices;
    }

    if (reVal < 47) {
      // Steady symmetric Foppl twin vortices behind cylinder (cylinder centered at 0,0, R=0.55)
      const norm = (reVal - 5) / 42;
      const xCenter = 0.72 + 1.15 * norm;
      const yOffset = 0.28 + 0.08 * norm;
      const strength = 0.85 * Math.sqrt(norm);
      const coreR = 0.36 + 0.14 * norm;
      vortices.push({ x: xCenter, y: yOffset, gamma: -strength, coreR });
      vortices.push({ x: xCenter, y: -yOffset, gamma: strength, coreR });
      return vortices;
    }

    // Karman vortex street (Re >= 47): staggered alternating rows with h/l ≈ 0.281
    const st = getStrouhal(reVal);
    // Normalized longitudinal spacing l / D ≈ Uc / (St * U) with Uc ≈ 0.84 U, D = 1.1
    const D = 1.1;
    const ucRatio = 0.84;
    const lSpacing = Math.max(1.85, Math.min(4.8, (ucRatio * D) / st));
    const hSpacing = 0.281 * lSpacing;
    const hopfAmp = Math.min(1.0, Math.sqrt((reVal - 47) / 45));
    const baseGamma = 1.45 * (0.55 + 0.45 * hopfAmp);
    const omegaPhase = (tPhase * st * 2.2) % 1; // fractional shedding cycle

    for (let k = -1; k < 8; k++) {
      // Upper row (negative/CW circulation)
      const xTop = 0.78 + (k + omegaPhase) * lSpacing;
      if (xTop > 0.65 && xTop < 10.5) {
        const decay = Math.exp(-0.028 * (xTop - 0.8));
        const coreR = 0.30 + 0.032 * (xTop - 0.7) * Math.sqrt(47 / Math.max(47, reVal));
        const yTop = -0.5 * hSpacing * (0.75 + 0.25 * Math.min(1, (xTop - 0.7) / 1.4));
        vortices.push({ x: xTop, y: yTop, gamma: -baseGamma * decay, coreR });
      }
      // Lower row (positive/CCW circulation), staggered by l/2
      const xBot = 0.78 + (k + 0.5 + omegaPhase) * lSpacing;
      if (xBot > 0.65 && xBot < 10.5) {
        const decay = Math.exp(-0.028 * (xBot - 0.8));
        const coreR = 0.30 + 0.032 * (xBot - 0.7) * Math.sqrt(47 / Math.max(47, reVal));
        const yBot = 0.5 * hSpacing * (0.75 + 0.25 * Math.min(1, (xBot - 0.7) / 1.4));
        vortices.push({ x: xBot, y: yBot, gamma: baseGamma * decay, coreR });
      }
    }

    return vortices;
  };

  // Animation loop
  useEffect(() => {
    let animId = 0;
    let last = performance.now();

    const renderFrame = (now: number) => {
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      if (isPlaying) {
        simTimeRef.current += dt * (0.75 + flowSpeed * 0.55);
      }
      const localTime = simTimeRef.current;

      const vortices = buildVortices(re, localTime);
      const R = 0.55; // cylinder radius in world coords: x in [-2.6, 9.0], y in [-2.2, 2.2]
      const Uinf = 1.0 + (flowSpeed - 0.4) * 0.35;

      // Velocity field evaluation with Circle Theorem potential + Lamb-Oseen vortices + cylinder images
      const evalVelocity = (px: number, py: number): [number, number] => {
        const r2 = px * px + py * py;
        if (r2 <= R * R * 0.98) return [0, 0];
        // Potential flow around cylinder
        const invR4 = (R * R) / (r2 * r2);
        let vx = Uinf * (1 - (px * px - py * py) * invR4);
        let vy = -Uinf * (2 * px * py * invR4);

        // Creeping viscous boundary slowdown at very low Re
        if (re < 15) {
          const damp = Math.exp(-Math.max(0, Math.sqrt(r2) - R) * (1.5 / Math.max(1, re)));
          const viscousFactor = 1 - 0.45 * damp * (1 - re / 15);
          vx *= viscousFactor;
          vy *= viscousFactor;
        }

        // Lamb-Oseen vortices + image vortices inside cylinder
        for (let i = 0; i < vortices.length; i++) {
          const v = vortices[i];
          const dx = px - v.x;
          const dy = py - v.y;
          const d2 = dx * dx + dy * dy + 1e-4;
          const c2 = v.coreR * v.coreR;
          const factor = (v.gamma / (2 * Math.PI * d2)) * (1 - Math.exp(-d2 / c2));
          vx += -dy * factor;
          vy += dx * factor;

          // Image vortex at r_img = R^2 / r_v
          const vr2 = v.x * v.x + v.y * v.y;
          if (vr2 > R * R) {
            const ix = (R * R * v.x) / vr2;
            const iy = (R * R * v.y) / vr2;
            const idx = px - ix;
            const idy = py - iy;
            const id2 = idx * idx + idy * idy + 0.04;
            const ifactor = -v.gamma / (2 * Math.PI * id2);
            vx += -idy * ifactor;
            vy += idx * ifactor;
          }
        }
        return [vx, vy];
      };

      // Update tracer particles
      if (isPlaying) {
        const pts = tracersRef.current;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          const [vx1, vy1] = evalVelocity(p.x, p.y);
          const mx = p.x + 0.5 * dt * vx1 * 2.2;
          const my = p.y + 0.5 * dt * vy1 * 2.2;
          const [vx2, vy2] = evalVelocity(mx, my);
          p.x += dt * vx2 * 2.2;
          p.y += dt * vy2 * 2.2;
          // Push outside cylinder if numerical step grazed inside
          const pr = Math.hypot(p.x, p.y);
          if (pr < R * 1.04) {
            p.x = (p.x / (pr || 1)) * R * 1.06;
            p.y = (p.y / (pr || 1)) * R * 1.06;
          }
          if (p.x > 9.0 || Math.abs(p.y) > 2.35) {
            p.x = -2.6;
            p.y = -1.65 + (p.row / 8) * 3.3;
          }
        }
      }

      // ─── Render Wake Canvas ──────────────────────────────────────────
      const wCanvas = wakeCanvasRef.current;
      if (wCanvas) {
        const ctx = wCanvas.getContext('2d');
        if (ctx) {
          const cw = wCanvas.width;
          const ch = wCanvas.height;
          ctx.fillStyle = '#070b14';
          ctx.fillRect(0, 0, cw, ch);

          // Render smooth vorticity scalar field onto offscreen grid (140 x 70)
          const gw = 140;
          const gh = 70;
          if (!offscreenRef.current) {
            offscreenRef.current = document.createElement('canvas');
            offscreenRef.current.width = gw;
            offscreenRef.current.height = gh;
          }
          const oCtx = offscreenRef.current.getContext('2d');
          if (oCtx) {
            const img = oCtx.createImageData(gw, gh);
            const data = img.data;
            for (let gy = 0; gy < gh; gy++) {
              const wy = -2.2 + (gy / (gh - 1)) * 4.4;
              for (let gx = 0; gx < gw; gx++) {
                const wx = -2.6 + (gx / (gw - 1)) * 11.6;
                let omega = 0;
                for (let vi = 0; vi < vortices.length; vi++) {
                  const v = vortices[vi];
                  const dx = wx - v.x;
                  const dy = wy - v.y;
                  const r2 = dx * dx + dy * dy;
                  if (r2 < 2.8) {
                    const c2 = v.coreR * v.coreR;
                    omega += (v.gamma / (Math.PI * c2)) * Math.exp(-r2 / c2);
                  }
                }
                // Boundary shear layer vorticity near cylinder
                const cr = Math.hypot(wx, wy);
                if (cr > R && cr < R + 0.35 && wx > -0.25) {
                  const shear = Math.exp(-Math.pow((cr - R) / 0.16, 2)) * (wy > 0 ? 1.2 : -1.2);
                  omega += shear * (re < 5 ? 0.25 : 0.75);
                }

                const pIdx = (gy * gw + gx) * 4;
                const mag = Math.min(1, Math.abs(omega) * 0.28);
                if (omega >= 0) {
                  // Positive CCW vorticity: warm amber/crimson
                  data[pIdx] = Math.round(12 + 235 * mag);
                  data[pIdx + 1] = Math.round(18 + 115 * mag);
                  data[pIdx + 2] = Math.round(30 + 25 * mag);
                  data[pIdx + 3] = 255;
                } else {
                  // Negative CW vorticity: electric cyan/blue
                  data[pIdx] = Math.round(10 + 36 * mag);
                  data[pIdx + 1] = Math.round(20 + 175 * mag);
                  data[pIdx + 2] = Math.round(38 + 215 * mag);
                  data[pIdx + 3] = 255;
                }
              }
            }
            oCtx.putImageData(img, 0, 0);
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(offscreenRef.current, 0, 0, cw, ch);
          }

          const toCanvas = (wx: number, wy: number): [number, number] => [
            ((wx + 2.6) / 11.6) * cw,
            ((wy + 2.2) / 4.4) * ch,
          ];

          // Draw tracer particles
          const pts = tracersRef.current;
          for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            const [sx, sy] = toCanvas(p.x, p.y);
            ctx.fillStyle = p.row % 2 === 0 ? 'rgba(226, 232, 240, 0.78)' : 'rgba(148, 163, 184, 0.55)';
            ctx.beginPath();
            ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }

          // Annotate Karman street geometry h / l when Re >= 47
          if (re >= 47 && vortices.length >= 4) {
            const topV = vortices.filter((v) => v.gamma < 0 && v.x > 2.2);
            const botV = vortices.filter((v) => v.gamma > 0 && v.x > 2.2);
            if (topV.length >= 2 && botV.length >= 1) {
              const [x1, y1] = toCanvas(topV[0].x, topV[0].y);
              const [x2, y2] = toCanvas(topV[1].x, topV[1].y);
              const [xb, yb] = toCanvas(botV[0].x, botV[0].y);

              // Longitudinal spacing l
              ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
              ctx.lineWidth = 1.3;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.moveTo(x1, y1 - 14);
              ctx.lineTo(x2, y2 - 14);
              ctx.stroke();

              // Transverse spacing h
              ctx.beginPath();
              ctx.moveTo(xb + 12, y1);
              ctx.lineTo(xb + 12, yb);
              ctx.stroke();
              ctx.setLineDash([]);

              ctx.fillStyle = '#fde047';
              ctx.font = '10px monospace';
              ctx.fillText('l', (x1 + x2) * 0.5 - 3, y1 - 18);
              ctx.fillText('h (h/l ≈ 0.281)', xb + 16, (y1 + yb) * 0.5 + 3);
            }
          }

          // Draw cylinder
          const [cx, cy] = toCanvas(0, 0);
          const crPx = (R / 11.6) * cw;
          ctx.fillStyle = '#cbd5e1';
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy, crPx, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 10px monospace';
          ctx.fillText('D', cx - 4, cy + 3.5);

          // Overlay labels
          ctx.fillStyle = '#e2e8f0';
          ctx.font = '11px monospace';
          ctx.fillText(`Re = ${re} | ${getRegimeLabel(regime)}`, 12, 20);
          ctx.fillStyle = '#94a3b8';
          ctx.font = '10px monospace';
          ctx.fillText('青藍：順時針渦量 (-ωz)   琥珀紅：逆時針渦量 (+ωz)', 12, ch - 12);
        }
      }

      // ─── Render Strouhal & Lift Oscillation Canvas ───────────────────
      const cCanvas = chartCanvasRef.current;
      if (cCanvas) {
        const ctx = cCanvas.getContext('2d');
        if (ctx) {
          const w = cCanvas.width;
          const h = cCanvas.height;
          ctx.fillStyle = '#090d16';
          ctx.fillRect(0, 0, w, h);

          // Top half: St(Re) curve
          const pL = 46;
          const pR = 18;
          const topY = 26;
          const topH = h * 0.44;
          const pw = w - pL - pR;

          ctx.strokeStyle = 'rgba(255,255,255,0.08)';
          ctx.lineWidth = 1;
          for (let i = 0; i <= 4; i++) {
            const yy = topY + (topH * i) / 4;
            ctx.beginPath();
            ctx.moveTo(pL, yy);
            ctx.lineTo(pL + pw, yy);
            ctx.stroke();
          }

          // Hopf bifurcation vertical line at Re = 47
          const xHopf = pL + (47 / 300) * pw;
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(xHopf, topY);
          ctx.lineTo(xHopf, topY + topH);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#fb7185';
          ctx.font = '10px monospace';
          ctx.fillText('Re_c ≈ 47 (Hopf 分岔)', xHopf + 4, topY + 12);

          // St(Re) curve
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          for (let rVal = 1; rVal <= 300; rVal += 2) {
            const stVal = getStrouhal(rVal);
            const x = pL + (rVal / 300) * pw;
            const y = topY + topH - (stVal / 0.25) * topH;
            if (rVal === 1) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();

          // Current (Re, St) dot
          const curX = pL + (re / 300) * pw;
          const curY = topY + topH - (strouhal / 0.25) * topH;
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.arc(curX, curY, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.stroke();

          ctx.fillStyle = '#cbd5e1';
          ctx.font = '10px monospace';
          ctx.fillText('St(Re) = fD/U', 8, topY + 10);
          ctx.fillText(`St = ${strouhal.toFixed(3)}`, curX > w - 105 ? curX - 78 : curX + 8, Math.max(topY + 24, curY - 6));

          // Bottom half: Transverse Lift Oscillation CL(t)
          const botY = h * 0.58;
          const botH = h * 0.32;
          const midY = botY + botH * 0.5;
          ctx.strokeStyle = 'rgba(255,255,255,0.1)';
          ctx.beginPath();
          ctx.moveTo(pL, midY);
          ctx.lineTo(pL + pw, midY);
          ctx.stroke();

          ctx.strokeStyle = re >= 47 ? '#34d399' : '#64748b';
          ctx.lineWidth = 2;
          ctx.beginPath();
          const clAmp = re < 47 ? 0 : Math.min(1, Math.sqrt((re - 47) / 60)) * (botH * 0.44);
          for (let px = 0; px <= pw; px += 2) {
            const tWindow = (px / pw) * 3.0;
            const phase = 2 * Math.PI * (strouhal * 2.2) * (localTime - (3.0 - tWindow));
            const val = clAmp * Math.sin(phase);
            const sx = pL + px;
            const sy = midY - val;
            if (px === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          }
          ctx.stroke();

          ctx.fillStyle = '#94a3b8';
          ctx.font = '10px monospace';
          ctx.fillText('橫向升力振盪 C_L(t)', pL, botY - 6);
          ctx.fillText(`剝離頻率 f = ${sheddingFreq.toFixed(1)} Hz`, w - 150, botY - 6);
          ctx.fillText('Re = 0', pL, h - 10);
          ctx.fillText('Re = 300', w - 58, h - 10);
        }
      }

      if (isPlaying) {
        animId = requestAnimationFrame(renderFrame);
      }
    };

    animId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(animId);
  }, [re, flowSpeed, diameter, isPlaying, regime, strouhal, sheddingFreq]);

  return (
    <div className="my-8 w-full max-w-full overflow-x-hidden rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5 text-slate-100 shadow-lg font-sans">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-800 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-cyan-300">
              <span className="h-2 w-2 rounded-full bg-cyan-400" />
              <span>流體穩定性物理 · 圓柱繞流與卡門渦街模擬器</span>
            </div>
            <h3 className="mt-1 font-serif text-lg sm:text-xl font-bold text-slate-50">
              雷諾數分岔與斯特勞哈爾渦旋剝離（Williamson 1996）
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              調節雷諾數 Re、風速 U 與圓柱直徑 D，親眼見證尾跡如何跨越 Re ≈ 47 霍普夫分岔，生成錯列 h/l ≈ 0.281 的卡門渦街
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              re >= 47
                ? 'border-amber-500/50 bg-amber-950/60 text-amber-300'
                : 'border-sky-500/45 bg-sky-950/60 text-sky-300'
            }`}
          >
            {re >= 47 ? `⚡ 渦街剝離中 · St ≈ ${strouhal.toFixed(3)}` : '定常對稱尾跡（無渦街振盪）'}
          </span>
        </div>

        {/* Presets + Play/Pause */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setRe(3)}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition cursor-pointer ${
              re < 5
                ? 'border-sky-400 bg-sky-600 text-white'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            蠕流 (Re = 3)
          </button>
          <button
            type="button"
            onClick={() => setRe(28)}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition cursor-pointer ${
              re >= 5 && re < 47
                ? 'border-emerald-400 bg-emerald-600 text-white'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            對稱 Föppl 雙渦 (Re = 28)
          </button>
          <button
            type="button"
            onClick={() => setRe(120)}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition cursor-pointer ${
              re >= 47 && re <= 185
                ? 'border-amber-400 bg-amber-600 text-white'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            卡門渦街 (Re = 120)
          </button>
          <button
            type="button"
            onClick={() => setRe(240)}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition cursor-pointer ${
              re > 185
                ? 'border-rose-400 bg-rose-600 text-white'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            3D 轉捩邊緣 (Re = 240)
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="rounded-lg border border-cyan-500/50 bg-cyan-950/60 px-2.5 py-1.5 font-semibold text-cyan-200 hover:bg-cyan-900/60 cursor-pointer"
          >
            {isPlaying ? '⏸ 暫停流場' : '▶ 繼續流動'}
          </button>
        </div>
      </div>

      {/* Dual Canvases */}
      <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] text-slate-300">
            <span className="font-semibold">二維圓柱繞流渦量場 ω_z 與流線示蹤粒子</span>
            <span className="font-mono text-cyan-300">由左向右均勻來流</span>
          </div>
          <canvas
            ref={wakeCanvasRef}
            width={560}
            height={280}
            className="block w-full h-auto rounded-lg"
          />
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] text-slate-300">
            <span className="font-semibold">St(Re) 經驗分岔曲線與升力振盪 C_L(t)</span>
            <span className="font-mono text-amber-300">St = fD / U</span>
          </div>
          <canvas
            ref={chartCanvasRef}
            width={560}
            height={280}
            className="block w-full h-auto rounded-lg"
          />
        </div>
      </div>

      {/* Metrics */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">雷諾數 Re = UD/ν</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-cyan-300">
            Re = {re}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">斯特勞哈爾數 St</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {strouhal.toFixed(3)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">渦旋剝離頻率 f</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {sheddingFreq.toFixed(1)} Hz
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">渦街穩定幾何比 h/l</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-rose-300">
            {aspectHL > 0 ? `≈ ${aspectHL.toFixed(3)}` : '無渦街 (定常)'}
          </div>
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-cyan-300">雷諾數 Re</span>
            <span className="font-mono font-bold text-slate-200">{re}</span>
          </div>
          <input
            type="range"
            min={1}
            max={300}
            step={1}
            value={re}
            onChange={(e) => setRe(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-cyan-400 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>1 (蠕流)</span>
            <span>47 (分岔)</span>
            <span>300</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-amber-300">風速 / 流速 U</span>
            <span className="font-mono font-bold text-slate-200">{flowSpeed.toFixed(1)} m/s</span>
          </div>
          <input
            type="range"
            min={0.4}
            max={2.4}
            step={0.1}
            value={flowSpeed}
            onChange={(e) => setFlowSpeed(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-400 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.4 m/s (微風)</span>
            <span>2.4 m/s (強風)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-300">圓柱直徑 D (對應 ν = {(kinematicNu * 1e4).toFixed(2)} cm²/s)</span>
            <span className="font-mono font-bold text-slate-200">{(diameter * 100).toFixed(1)} cm</span>
          </div>
          <input
            type="range"
            min={0.02}
            max={0.10}
            step={0.005}
            value={diameter}
            onChange={(e) => setDiameter(parseFloat(e.target.value))}
            className="mt-2 w-full accent-emerald-400 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>2.0 cm (細電線)</span>
            <span>10.0 cm (粗柱)</span>
          </div>
        </div>
      </div>

      {/* Model Boundary */}
      <div className="mt-4 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-300">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] text-slate-400">
          模型邊界註記：本模擬器為降階二維渦旋動力學示意模型，以勢流圓柱鏡像定理疊加 Lamb-Oseen 高斯渦核，並結合 Williamson (1996) 與 Roshko 實驗經驗 St(Re) 分岔律呈現 Re &lt; 5 蠕流、5–47 對稱 Föppl 雙渦及 Re &gt; 47 交替卡門渦街（未直接求解完整二維 Navier-Stokes 網格）。真實圓柱繞流在 Re ≈ 180–190 以上會出現三維展向失穩（Mode A／Mode B），且若結構發生渦激共振鎖頻（Lock-in），剝離頻率會暫時被結構固有頻率牽引鎖定。
        </p>
      </div>
    </div>
  );
};
