import React, { useState, useEffect, useRef, useMemo } from 'react';

const KB = 1.380649e-23;
const QE = 1.60217663e-19;
const H_PLANCK = 6.62607015e-34;
const M0 = 9.1093837e-31;
const KB_OVER_E = KB / QE; // ~86.1733 uV/K

interface TransportPoint {
  logN: number;
  nCm3: number;
  eta: number;
  seebeckUVK: number;
  sigmaSCm: number;
  powerFactor: number; // mW/(m K^2)
  lorenz1e8: number; // 10^-8 W ohm K^-2
  kappaE: number; // W/(m K)
  kappaTotal: number; // W/(m K)
  zt: number;
}

function fermiIntegral(j: number, eta: number): number {
  if (eta > 10) {
    const jp1 = j + 1;
    const term0 = Math.pow(eta, jp1) / jp1;
    const term2 = (Math.PI * Math.PI / 6) * j * Math.pow(eta, j - 1);
    const term4 =
      j >= 3 ? ((7 * Math.pow(Math.PI, 4)) / 360) * j * (j - 1) * (j - 2) * Math.pow(eta, j - 3) : 0;
    return term0 + term2 + term4;
  }
  const xMax = Math.max(24, eta + 20);
  const steps = 180;
  const dx = xMax / steps;
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const x = (i + 0.5) * dx;
    const ex = x - eta;
    const f = ex > 45 ? 0 : ex < -45 ? 1 : 1 / (Math.exp(ex) + 1);
    sum += Math.pow(x, j) * f;
  }
  return sum * dx;
}

function findReducedFermi(nCm3: number, ncCm3: number): number {
  const targetFhalf = (Math.sqrt(Math.PI) / 2) * (nCm3 / ncCm3);
  let lo = -16;
  let hi = 42;
  for (let iter = 0; iter < 36; iter++) {
    const mid = 0.5 * (lo + hi);
    if (fermiIntegral(0.5, mid) < targetFhalf) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

function evaluateTransport(logN: number, tempK: number, kappaL: number): TransportPoint {
  const nCm3 = Math.pow(10, logN);
  const mEff = 1.1 * M0;
  const ncCm3 = 2 * Math.pow((2 * Math.PI * mEff * KB * tempK) / (H_PLANCK * H_PLANCK), 1.5) * 1e-6;
  const eta = findReducedFermi(nCm3, ncCm3);

  const f0 = Math.max(1e-12, fermiIntegral(0, eta));
  const f1 = fermiIntegral(1, eta);
  const f2 = fermiIntegral(2, eta);

  // Single parabolic band, acoustic phonon scattering (lambda = 0)
  const seebeckVK = KB_OVER_E * (2 * (f1 / f0) - eta);
  const lorenz =
    eta > 10
      ? (Math.PI * Math.PI / 3) * KB_OVER_E * KB_OVER_E
      : KB_OVER_E * KB_OVER_E * (3 * (f2 / f0) - Math.pow(2 * (f1 / f0), 2));

  // Phonon-limited mobility degrades gently with temperature and high-n ionized impurity scattering
  const mu300 = 260 / (1 + Math.pow(nCm3 / 1.5e20, 0.55));
  const mu = mu300 * Math.pow(300 / tempK, 0.85);
  const sigmaSm = nCm3 * 1e6 * QE * mu * 1e-4; // S/m
  const kappaE = lorenz * sigmaSm * tempK;
  const kappaTotal = kappaE + kappaL;
  const powerFactor = seebeckVK * seebeckVK * sigmaSm * 1e3; // mW/(m K^2)
  const zt = (seebeckVK * seebeckVK * sigmaSm * tempK) / kappaTotal;

  return {
    logN,
    nCm3,
    eta,
    seebeckUVK: seebeckVK * 1e6,
    sigmaSCm: sigmaSm / 100,
    powerFactor,
    lorenz1e8: lorenz * 1e8,
    kappaE,
    kappaTotal,
    zt,
  };
}

export const ThermoelectricZTSimulator: React.FC = () => {
  const [logN, setLogN] = useState<number>(19.3);
  const [kappaL, setKappaL] = useState<number>(0.8);
  const [tempK, setTempK] = useState<number>(450);
  const [isAnimating, setIsAnimating] = useState<boolean>(true);

  const curveCanvasRef = useRef<HTMLCanvasElement>(null);
  const pgecCanvasRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef<number>(0);

  // Compute full curve across [17.0, 21.0]
  const curveData = useMemo(() => {
    const pts: TransportPoint[] = [];
    let bestZT = 0;
    let bestLogN = 19.3;
    for (let x = 17.0; x <= 21.001; x += 0.1) {
      const p = evaluateTransport(Number(x.toFixed(2)), tempK, kappaL);
      pts.push(p);
      if (p.zt > bestZT) {
        bestZT = p.zt;
        bestLogN = p.logN;
      }
    }
    return { pts, bestZT, bestLogN };
  }, [tempK, kappaL]);

  const current = useMemo(() => evaluateTransport(logN, tempK, kappaL), [logN, tempK, kappaL]);

  // Carnot fraction when operating between tempK and 300K (or 250K if T=300)
  const tCold = tempK > 300 ? 300 : 250;
  const carnotRatio = useMemo(() => {
    const root = Math.sqrt(1 + current.zt);
    return (root - 1) / (root + tCold / tempK);
  }, [current.zt, tCold, tempK]);

  // Render trade-off curves
  useEffect(() => {
    const canvas = curveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, w, h);

    const padL = 44;
    const padR = 20;
    const padT = 34;
    const padB = 38;
    const pw = w - padL - padR;
    const ph = h - padT - padB;

    // Highlight degenerate semiconductor "Goldilocks" window [19.0, 20.0]
    const x19 = padL + ((19.0 - 17.0) / 4.0) * pw;
    const x20 = padL + ((20.0 - 17.0) / 4.0) * pw;
    ctx.fillStyle = 'rgba(251, 191, 36, 0.08)';
    ctx.fillRect(x19, padT, x20 - x19, ph);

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
    for (let ln = 17; ln <= 21; ln++) {
      const x = padL + ((ln - 17) / 4) * pw;
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + ph);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.fillText(`10^${ln}`, x - 12, h - 14);
    }

    const pts = curveData.pts;
    const maxS = Math.max(400, ...pts.map((p) => p.seebeckUVK));
    const maxSigma = Math.max(1000, ...pts.map((p) => p.sigmaSCm));
    const maxPF = Math.max(2.0, ...pts.map((p) => p.powerFactor));
    const maxKappa = Math.max(6.0, ...pts.map((p) => p.kappaTotal));
    const maxZT = Math.max(1.5, curveData.bestZT * 1.15);

    const drawCurve = (color: string, width: number, dashed: boolean, getVal: (p: TransportPoint) => number, maxVal: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dashed ? [5, 4] : []);
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const x = padL + ((p.logN - 17) / 4) * pw;
        const norm = Math.min(1, Math.max(0, getVal(p) / maxVal));
        const y = padT + (1 - norm) * ph;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    };

    drawCurve('#38bdf8', 2.0, false, (p) => p.seebeckUVK, maxS);
    drawCurve('#34d399', 1.8, false, (p) => Math.log10(Math.max(1, p.sigmaSCm)), Math.log10(maxSigma));
    drawCurve('#f43f5e', 1.8, true, (p) => p.kappaTotal, maxKappa);
    drawCurve('#a78bfa', 1.8, true, (p) => p.powerFactor, maxPF);
    drawCurve('#fbbf24', 3.0, false, (p) => p.zt, maxZT);

    // Current cursor
    const curX = padL + ((logN - 17) / 4) * pw;
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(curX, padT);
    ctx.lineTo(curX, padT + ph);
    ctx.stroke();
    ctx.setLineDash([]);

    const curZTY = padT + (1 - Math.min(1, current.zt / maxZT)) * ph;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(curX, curZTY, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Legend
    ctx.font = '10px monospace';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('― S', padL, 18);
    ctx.fillStyle = '#34d399';
    ctx.fillText('― log σ', padL + 36, 18);
    ctx.fillStyle = '#a78bfa';
    ctx.fillText('-- S²σ', padL + 92, 18);
    ctx.fillStyle = '#f43f5e';
    ctx.fillText('-- κe+κl', padL + 146, 18);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`― ZT (峰值≈${curveData.bestZT.toFixed(2)})`, padL + 214, 18);

    ctx.fillStyle = '#94a3b8';
    ctx.fillText('載子濃度 n (cm⁻³)', padL + pw * 0.36, h - 4);
    ctx.fillText('歸一化', 4, padT + 10);
  }, [curveData, logN, current]);

  // Render PGEC transport canvas (electrons vs phonons)
  useEffect(() => {
    let animId = 0;
    let last = performance.now();

    const drawPGEC = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (isAnimating) {
        phaseRef.current += dt;
      }
      const t = phaseRef.current;

      const canvas = pgecCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.fillStyle = '#090d16';
          ctx.fillRect(0, 0, w, h);

          // Hot / Cold Plates
          const plateW = 34;
          const hotGrad = ctx.createLinearGradient(0, 0, plateW + 30, 0);
          hotGrad.addColorStop(0, 'rgba(239, 68, 68, 0.75)');
          hotGrad.addColorStop(1, 'rgba(239, 68, 68, 0.0)');
          ctx.fillStyle = hotGrad;
          ctx.fillRect(0, 26, plateW + 30, h - 56);

          const coldGrad = ctx.createLinearGradient(w - plateW - 30, 0, w, 0);
          coldGrad.addColorStop(0, 'rgba(56, 189, 248, 0.0)');
          coldGrad.addColorStop(1, 'rgba(56, 189, 248, 0.75)');
          ctx.fillStyle = coldGrad;
          ctx.fillRect(w - plateW - 30, 26, plateW + 30, h - 56);

          // Rattling cage / nanostructured phonon scatterers (more visible & dense as kappaL decreases)
          const pgecStrength = Math.max(0.05, Math.min(1, (12.0 - kappaL) / 11.6));
          const cols = 6;
          const rows = 4;
          const startX = plateW + 46;
          const spanX = w - (plateW + 46) * 2;
          const startY = 48;
          const spanY = h - 98;

          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              const cx = startX + (c / (cols - 1)) * spanX;
              const cy = startY + (r / (rows - 1)) * spanY;
              // Outer crystalline cage (transparent to electrons)
              ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.arc(cx, cy, 14, 0, Math.PI * 2);
              ctx.stroke();

              // Heavy rattling guest atom inside cage
              const rattleAmp = 5.5 * pgecStrength;
              const rx = cx + Math.sin(t * 4.5 + c * 1.7 + r * 2.3) * rattleAmp;
              const ry = cy + Math.cos(t * 5.2 + c * 2.1 - r * 1.4) * rattleAmp;
              ctx.fillStyle = `rgba(244, 63, 94, ${0.22 + 0.65 * pgecStrength})`;
              ctx.beginPath();
              ctx.arc(rx, ry, 3 + 4.5 * pgecStrength, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Electrons (smooth ballistic/crystalline flow from Hot -> Cold, count scales with logN)
          const eCount = Math.round(6 + ((logN - 17) / 4) * 24);
          const eSpeed = 68 + ((logN - 17) / 4) * 40;
          for (let i = 0; i < eCount; i++) {
            const laneY = 38 + ((i * 37) % Math.max(20, h - 84));
            const rawX = (i * 47 + t * eSpeed) % (w - plateW * 2);
            const ex = plateW + rawX;
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.arc(ex, laneY, 3.2, 0, Math.PI * 2);
            ctx.fill();
            // Electron velocity trail
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(Math.max(plateW, ex - 12), laneY);
            ctx.lineTo(ex, laneY);
            ctx.stroke();
          }

          // Phonons (amber heat packets): shoot straight through if kappaL is high; scatter/deflect if PGEC strong!
          const phCount = 12;
          const phSpeed = 55 + (kappaL / 12) * 85;
          for (let i = 0; i < phCount; i++) {
            const baseY = 44 + ((i * 53) % Math.max(20, h - 92));
            const progress = ((i * 0.17 + (t * phSpeed) / 360) % 1);
            const px = plateW + 8 + progress * (w - plateW * 2 - 16);
            // Scattering zigzag amplitude grows with pgecStrength
            const scatterY =
              pgecStrength > 0.25
                ? Math.sin(progress * Math.PI * 7 + i * 2.1) * (24 * pgecStrength)
                : 0;
            const py = Math.max(32, Math.min(h - 36, baseY + scatterY));

            ctx.fillStyle = pgecStrength > 0.65 ? 'rgba(251, 191, 36, 0.55)' : '#f59e0b';
            ctx.beginPath();
            ctx.moveTo(px - 5, py);
            ctx.lineTo(px, py - 4);
            ctx.lineTo(px + 5, py);
            ctx.lineTo(px, py + 4);
            ctx.closePath();
            ctx.fill();
          }

          // Labels
          ctx.fillStyle = '#fca5a5';
          ctx.font = 'bold 11px monospace';
          ctx.fillText(`熱端`, 6, 44);
          ctx.fillText(`${tempK}K`, 5, 58);

          ctx.fillStyle = '#7dd3fc';
          ctx.fillText(`冷端`, w - 31, 44);
          ctx.fillText(`${tCold}K`, w - 32, 58);

          ctx.fillStyle = '#cbd5e1';
          ctx.font = '10px monospace';
          ctx.fillText('青藍球：傳導電子 (電子晶體通道)', plateW + 10, 18);
          ctx.fillStyle = '#fbbf24';
          ctx.fillText('橘菱形：晶格聲子 (遭遇搖晃客體散射)', plateW + 215, 18);

          // Bottom thermal conductivity ratio bar
          const barY = h - 22;
          const barW = w - 28;
          const keFrac = current.kappaE / current.kappaTotal;
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(14, barY, barW, 10);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(14, barY, barW * keFrac, 10);
          ctx.fillStyle = '#f43f5e';
          ctx.fillRect(14 + barW * keFrac, barY, barW * (1 - keFrac), 10);

          ctx.fillStyle = '#cbd5e1';
          ctx.font = '10px monospace';
          ctx.fillText(
            `總熱導 κ = ${current.kappaTotal.toFixed(2)} W/(m·K) [電子 κe=${current.kappaE.toFixed(2)} | 晶格 κl=${kappaL.toFixed(1)}]`,
            14,
            barY - 5
          );
        }
      }

      if (isAnimating) {
        animId = requestAnimationFrame(drawPGEC);
      }
    };

    animId = requestAnimationFrame(drawPGEC);
    return () => cancelAnimationFrame(animId);
  }, [logN, kappaL, tempK, tCold, current, isAnimating]);

  return (
    <div className="my-8 w-full max-w-full overflow-x-hidden rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5 text-slate-100 shadow-lg font-sans">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-800 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-amber-300">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <span>凝態與熱物理 · 熱電優值 ZT 與 PGEC 輸運模擬器</span>
            </div>
            <h3 className="mt-1 font-serif text-lg sm:text-xl font-bold text-slate-50">
              載子濃度權衡與「聲子玻璃－電子晶體」效應（Snyder &amp; Toberer 2008）
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              調節載子濃度 n 與晶格熱導阻尼 κ_l，觀察為何重摻雜簡併半導體區間（10¹⁹–10²⁰ cm⁻³）能突破耦合枷鎖誕生 ZT 黃金峰值
            </p>
          </div>

          <span
            className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              current.zt >= 0.95
                ? 'border-amber-400/60 bg-amber-950/60 text-amber-300'
                : 'border-slate-700 bg-slate-950 text-slate-300'
            }`}
          >
            {current.zt >= 0.95 ? `★ 黃金優值區 · ZT = ${current.zt.toFixed(2)}` : `ZT = ${current.zt.toFixed(2)}`}
          </span>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setLogN(19.3);
              setKappaL(0.8);
              setTempK(450);
            }}
            className="rounded-lg border border-amber-500/50 bg-amber-950/50 px-2.5 py-1.5 font-medium text-amber-200 hover:bg-amber-900/60 cursor-pointer"
          >
            PGEC 黃金區間 (n ≈ 2×10¹⁹, κ_l=0.8)
          </button>
          <button
            type="button"
            onClick={() => {
              setLogN(19.3);
              setKappaL(8.0);
              setTempK(450);
            }}
            className="rounded-lg border border-rose-500/45 bg-rose-950/45 px-2.5 py-1.5 font-medium text-rose-200 hover:bg-rose-900/55 cursor-pointer"
          >
            高晶格熱導結晶 (κ_l=8.0)
          </button>
          <button
            type="button"
            onClick={() => {
              setLogN(21.0);
              setKappaL(0.8);
              setTempK(450);
            }}
            className="rounded-lg border border-sky-500/45 bg-sky-950/45 px-2.5 py-1.5 font-medium text-sky-200 hover:bg-sky-900/55 cursor-pointer"
          >
            過摻雜金屬極限 (n=10²¹)
          </button>
          <button
            type="button"
            onClick={() => setIsAnimating((p) => !p)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            {isAnimating ? '⏸ 暫停粒子' : '▶ 播放輸運'}
          </button>
        </div>
      </div>

      {/* Dual Canvases */}
      <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] text-slate-300">
            <span className="font-semibold">載子濃度對 S、σ、κ 與 ZT 的耦合權衡</span>
            <span className="font-mono text-amber-300">金帶：10¹⁹–10²⁰ cm⁻³</span>
          </div>
          <canvas
            ref={curveCanvasRef}
            width={560}
            height={300}
            className="block w-full h-auto rounded-lg"
          />
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] text-slate-300">
            <span className="font-semibold">聲子玻璃－電子晶體 (PGEC) 微觀輸運</span>
            <span className="font-mono text-cyan-300">電子通行 vs 聲子散射</span>
          </div>
          <canvas
            ref={pgecCanvasRef}
            width={560}
            height={300}
            className="block w-full h-auto rounded-lg"
          />
        </div>
      </div>

      {/* Metrics */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">熱電優值 ZT (峰值 @10^{curveData.bestLogN.toFixed(1)})</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {current.zt.toFixed(2)} ({(carnotRatio * 100).toFixed(1)}% 卡諾)
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">塞貝克係數 |S|</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            {current.seebeckUVK.toFixed(1)} μV/K
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">電導率 σ / 功率因子 S²σ</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {Math.round(current.sigmaSCm)} S/cm · {current.powerFactor.toFixed(2)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">電子熱導 κe = LσT (L={current.lorenz1e8.toFixed(2)}×10⁻⁸)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-rose-300">
            {current.kappaE.toFixed(2)} / 總 {current.kappaTotal.toFixed(2)} W/mK
          </div>
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-sky-300">載子濃度 n = 10^({logN.toFixed(1)})</span>
            <span className="font-mono font-bold text-slate-200">{current.nCm3.toExponential(1)} cm⁻³</span>
          </div>
          <input
            type="range"
            min={17.0}
            max={21.0}
            step={0.1}
            value={logN}
            onChange={(e) => setLogN(parseFloat(e.target.value))}
            className="mt-2 w-full accent-sky-400 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>10¹⁷ (近絕緣)</span>
            <span>10¹⁹·⁵</span>
            <span>10²¹ (金屬)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-rose-300">晶格熱導 κ_l (聲子玻璃調控)</span>
            <span className="font-mono font-bold text-slate-200">{kappaL.toFixed(1)} W/(m·K)</span>
          </div>
          <input
            type="range"
            min={0.4}
            max={12.0}
            step={0.2}
            value={kappaL}
            onChange={(e) => setKappaL(parseFloat(e.target.value))}
            className="mt-2 w-full accent-rose-400 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.4 (極致聲子玻璃)</span>
            <span>12.0 (剛性晶格)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-amber-300">絕對工作溫度 T</span>
            <span className="font-mono font-bold text-slate-200">{tempK} K</span>
          </div>
          <input
            type="range"
            min={300}
            max={800}
            step={25}
            value={tempK}
            onChange={(e) => setTempK(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-amber-400 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>300 K (室溫)</span>
            <span>800 K (高溫廢熱)</span>
          </div>
        </div>
      </div>

      {/* Model Boundary */}
      <div className="mt-4 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-300">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] text-slate-400">
          模型邊界註記：本模擬器採用單拋物線能帶（SPB, m* = 1.1 m₀）與聲學聲子散射近似（Fermi-Dirac 積分加上高濃度雜質散射遷移率折減），真實複材熱電體（如 Bi₂Te₃、方鈷礦、SnSe）在高溫下還會出現雙極少數載子複合（會拉低 S 並新增雙極熱導）、多能谷簡併收斂與晶界能量過濾效應。轉換效率比例以熱端 T 與冷端 {tCold} K 估算。
        </p>
      </div>
    </div>
  );
};
