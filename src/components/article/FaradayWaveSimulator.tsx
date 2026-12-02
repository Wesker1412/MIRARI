import React, { useState, useEffect, useRef, useMemo } from 'react';

type PatternSymmetry = 'stripes' | 'squares' | 'hexagons' | 'quasicrystal12';
type CavityShape = 'circular' | 'square';

interface FloquetResult {
  maxMultiplier: number;
  unstable: boolean;
  growthRate: number;
}

// Compute exact Floquet monodromy matrix eigenvalues for damped Mathieu equation:
// d^2 u / dtau^2 + 2*gamma*(du/dtau) + (p - 2*q*cos(2*tau))*u = 0 over one forcing period tau in [0, pi]
function evalMathieuFloquet(p: number, q: number, gamma: number): FloquetResult {
  const nSteps = 22;
  const h = Math.PI / nSteps;

  const integrateBasis = (u0: number, v0: number): [number, number] => {
    let u = u0;
    let v = v0;
    for (let i = 0; i < nSteps; i++) {
      const tau = i * h;
      const rhs = (t: number, uu: number, vv: number) =>
        -2 * gamma * vv - (p - 2 * q * Math.cos(2 * t)) * uu;

      const k1u = v;
      const k1v = rhs(tau, u, v);

      const k2u = v + 0.5 * h * k1v;
      const k2v = rhs(tau + 0.5 * h, u + 0.5 * h * k1u, v + 0.5 * h * k1v);

      const k3u = v + 0.5 * h * k2v;
      const k3v = rhs(tau + 0.5 * h, u + 0.5 * h * k2u, v + 0.5 * h * k2v);

      const k4u = v + h * k3v;
      const k4v = rhs(tau + h, u + h * k3u, v + h * k3v);

      u += (h / 6) * (k1u + 2 * k2u + 2 * k3u + k4u);
      v += (h / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
    }
    return [u, v];
  };

  const [m11, m21] = integrateBasis(1, 0);
  const [m12, m22] = integrateBasis(0, 1);

  const trace = m11 + m22;
  const det = m11 * m22 - m12 * m21; // Should equal exp(-2*gamma*pi)
  const disc = trace * trace - 4 * det;

  let maxMag = 0;
  if (disc >= 0) {
    const sq = Math.sqrt(disc);
    maxMag = Math.max(Math.abs(0.5 * (trace + sq)), Math.abs(0.5 * (trace - sq)));
  } else {
    maxMag = Math.sqrt(Math.max(0, det));
  }

  return {
    maxMultiplier: maxMag,
    unstable: maxMag > 1.0005,
    growthRate: Math.log(Math.max(1e-6, maxMag)) / Math.PI,
  };
}

export const FaradayWaveSimulator: React.FC = () => {
  const [symmetry, setSymmetry] = useState<PatternSymmetry>('quasicrystal12');
  const [cavityShape, setCavityShape] = useState<CavityShape>('circular');
  const [accelRatio, setAccelRatio] = useState<number>(0.68); // a / g
  const [pParam, setPParam] = useState<number>(1.0); // (2*omega_0 / Omega)^2 -> 1.0 = subharmonic resonance
  const [dampingGamma, setDampingGamma] = useState<number>(0.12);
  const [phaseStep, setPhaseStep] = useState<number>(0); // Advances forcing time by half-periods to show subharmonic inversion

  const mathieuCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const patternCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Map normalized acceleration a/g to Mathieu forcing amplitude q
  // At p = 1 (subharmonic omega = Omega/2), critical threshold is q_c ~ 2*gamma -> a_c/g
  const qParam = useMemo(() => accelRatio * 0.92, [accelRatio]);

  // Compute exact Floquet stability map on (p, q) grid whenever dampingGamma changes
  const stabilityGrid = useMemo(() => {
    const cols = 74;
    const rows = 54;
    const pMin = 0.05;
    const pMax = 5.0;
    const qMin = 0.0;
    const qMax = 2.6;
    const growth = new Float32Array(cols * rows);

    for (let r = 0; r < rows; r++) {
      const qVal = qMax - ((r + 0.5) / rows) * (qMax - qMin);
      for (let c = 0; c < cols; c++) {
        const pVal = pMin + ((c + 0.5) / cols) * (pMax - pMin);
        const res = evalMathieuFloquet(pVal, qVal, dampingGamma);
        growth[r * cols + c] = res.unstable ? res.growthRate : -0.01;
      }
    }
    return { cols, rows, pMin, pMax, qMin, qMax, growth };
  }, [dampingGamma]);

  const currentFloquet = useMemo(
    () => evalMathieuFloquet(pParam, qParam, dampingGamma),
    [pParam, qParam, dampingGamma]
  );

  // Estimate critical q_c at current pParam by bisection
  const criticalAccelRatio = useMemo(() => {
    let lo = 0;
    let hi = 3.0;
    for (let iter = 0; iter < 14; iter++) {
      const mid = 0.5 * (lo + hi);
      if (evalMathieuFloquet(pParam, mid, dampingGamma).unstable) {
        hi = mid;
      } else {
        lo = mid;
      }
    }
    return hi / 0.92;
  }, [pParam, dampingGamma]);

  // Determine nearest resonant tongue label (subharmonic p~1 vs harmonic p~4)
  const resonanceRegime = useMemo(() => {
    if (!currentFloquet.unstable) {
      return {
        label: '穩定平面液面（低於阻尼閾值）',
        isSubharmonic: true,
        freqRatio: 0.5,
      };
    }
    if (pParam < 2.4) {
      return {
        label: '第一不穩定舌區：次諧波共振 ω = Ω / 2',
        isSubharmonic: true,
        freqRatio: 0.5,
      };
    }
    return {
      label: '第二不穩定舌區：諧波共振 ω = Ω',
      isSubharmonic: false,
      freqRatio: 1.0,
    };
  }, [currentFloquet.unstable, pParam]);

  // Canvas 1: Mathieu (p, q) Instability Tongues + Subharmonic Time Trace
  useEffect(() => {
    const canvas = mathieuCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    // Left panel: (p, q) Mathieu Instability Tongues
    const padL = 48;
    const padT = 36;
    const padB = 38;
    const mapW = W * 0.56 - padL;
    const mapH = H - padT - padB;

    const { cols, rows, pMin, pMax, qMin, qMax, growth } = stabilityGrid;
    const cellW = mapW / cols;
    const cellH = mapH / rows;

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11.5px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`馬蒂厄方程 (p, q) 參數共振穩定圖（黏滯阻尼 γ = ${dampingGamma.toFixed(2)}）`, 14, 21);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const g = growth[r * cols + c];
        if (g > 0) {
          const intensity = Math.min(1, g / 0.45);
          const red = Math.round(215 + 40 * intensity);
          const green = Math.round(80 + 115 * (1 - intensity * 0.5));
          const blue = Math.round(25 + 35 * (1 - intensity));
          ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${0.32 + 0.58 * intensity})`;
          ctx.fillRect(padL + c * cellW, padT + r * cellH, cellW + 0.6, cellH + 0.6);
        }
      }
    }

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, mapW, mapH);

    const px = (p: number) => padL + ((p - pMin) / (pMax - pMin)) * mapW;
    const qy = (q: number) => padT + mapH - ((q - qMin) / (qMax - qMin)) * mapH;

    // Reference vertical lines at p = 1 (omega = Omega/2) and p = 4 (omega = Omega)
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
    ctx.beginPath();
    ctx.moveTo(px(1.0), padT);
    ctx.lineTo(px(1.0), padT + mapH);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(192, 132, 252, 0.5)';
    ctx.beginPath();
    ctx.moveTo(px(4.0), padT);
    ctx.lineTo(px(4.0), padT + mapH);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#7dd3fc';
    ctx.textAlign = 'center';
    ctx.fillText('p=1 (ω=Ω/2)', px(1.0), padT + 13);
    ctx.fillStyle = '#d8b4fe';
    ctx.fillText('p=4 (ω=Ω)', px(4.0), padT + 13);

    // Current operating point (pParam, qParam)
    const curX = px(Math.max(pMin, Math.min(pMax, pParam)));
    const curY = qy(Math.max(qMin, Math.min(qMax, qParam)));
    ctx.fillStyle = currentFloquet.unstable ? '#facc15' : '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(curX, curY, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Axes labels for left panel
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    for (const pt of [1, 2, 3, 4, 5]) {
      ctx.fillText(`${pt}`, px(pt), padT + mapH + 13);
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText('頻率調諧參數 p = (2ω₀ / Ω)²', padL + mapW / 2, H - 8);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    for (const qt of [0, 0.5, 1.0, 1.5, 2.0, 2.5]) {
      ctx.fillText(qt.toFixed(1), padL - 6, qy(qt) + 3);
    }
    ctx.save();
    ctx.translate(14, padT + mapH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText('驅動強迫 q ∝ a / g', 0, 0);
    ctx.restore();

    // Right panel: Subharmonic vs Driving Time Trace
    const rLeft = W * 0.62;
    const rW = W - rLeft - 16;
    const rTop = 36;
    const rH = H - rTop - 38;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11.5px sans-serif';
    ctx.fillText('驅動振動 cos(Ωt) vs 液面駐波 η(t)', rLeft, 21);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.strokeRect(rLeft, rTop, rW, rH);

    // Draw 4 forcing cycles (Omega*t from 0 to 8*pi)
    const nTrace = 240;
    const maxOmegaT = 8 * Math.PI;
    const ampScale = currentFloquet.unstable
      ? Math.min(1.0, 0.35 + 1.45 * Math.sqrt(currentFloquet.growthRate))
      : 0.04;

    const midDriveY = rTop + rH * 0.28;
    const midWaveY = rTop + rH * 0.72;

    // Driving waveform cos(Omega*t)
    ctx.strokeStyle = '#a78bfa';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i <= nTrace; i++) {
      const frac = i / nTrace;
      const ot = frac * maxOmegaT + phaseStep * Math.PI;
      const x = rLeft + frac * rW;
      const y = midDriveY - Math.cos(ot) * (rH * 0.16);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Surface wave eta(t) oscillating at freqRatio * Omega (1/2 for subharmonic!)
    ctx.strokeStyle = currentFloquet.unstable ? '#22d3ee' : '#64748b';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i <= nTrace; i++) {
      const frac = i / nTrace;
      const ot = frac * maxOmegaT + phaseStep * Math.PI;
      const x = rLeft + frac * rW;
      const y = midWaveY - ampScale * Math.cos(resonanceRegime.freqRatio * ot) * (rH * 0.22);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#c4b5fd';
    ctx.fillText('搖晃台加速度 Ω (週期 T)', rLeft + 6, rTop + 14);
    ctx.fillStyle = currentFloquet.unstable ? '#67e8f9' : '#94a3b8';
    ctx.fillText(
      resonanceRegime.isSubharmonic
        ? '液面駐波 ω = Ω/2 (週期 2T！)'
        : '液面駐波 ω = Ω (週期 T)',
      rLeft + 6,
      rTop + rH * 0.54
    );

    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.fillText('4 個搖晃週期時間軸 (Ωt = 0 → 8π)', rLeft + rW / 2, H - 8);
  }, [stabilityGrid, pParam, qParam, dampingGamma, currentFloquet, resonanceRegime, phaseStep]);

  // Canvas 2: 2D Faraday Standing Wave Interference Pattern in Cavity
  useEffect(() => {
    const canvas = patternCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      `二維${cavityShape === 'circular' ? '圓形共振腔' : '方形共振槽'}法拉第駐波干涉場（每按一次半週期：波峰波谷反轉對照）`,
      14,
      22
    );

    const dishR = 112;
    const cx = W * 0.36;
    const cy = H * 0.54;

    // Saturated wave amplitude above Mathieu threshold
    const amp = currentFloquet.unstable
      ? Math.min(1.0, 0.32 + 1.3 * Math.sqrt(currentFloquet.growthRate))
      : 0.03;
    // Phase sign flips every forcing cycle (Omega*t advances by 2*pi -> subharmonic cos(Omega*t/2) flips sign!)
    const temporalFactor = Math.cos(resonanceRegime.freqRatio * phaseStep * Math.PI);

    // Wavevector directions for chosen symmetry
    const dirs: Array<[number, number]> = [];
    const nVec =
      symmetry === 'stripes'
        ? 1
        : symmetry === 'squares'
          ? 2
          : symmetry === 'hexagons'
            ? 3
            : 6;
    const angleStep = Math.PI / nVec;
    for (let j = 0; j < nVec; j++) {
      const th = j * angleStep + 0.15;
      dirs.push([Math.cos(th), Math.sin(th)]);
    }

    const kMag = 0.21; // spatial wavenumber in canvas pixel units
    const res = 2; // 2x2 pixel blocks for crisp fast rendering
    for (let py = -dishR; py <= dishR; py += res) {
      for (let px = -dishR; px <= dishR; px += res) {
        const r2 = px * px + py * py;
        if (cavityShape === 'circular' && r2 > dishR * dishR) continue;

        let sum = 0;
        for (let j = 0; j < dirs.length; j++) {
          sum += Math.cos(kMag * (dirs[j][0] * px + dirs[j][1] * py));
        }
        let val = (sum / dirs.length) * temporalFactor;
        if (cavityShape === 'circular') {
          const rNorm = Math.sqrt(r2) / dishR;
          // Gentle boundary meniscus damping near circular wall
          val *= 1 - 0.32 * Math.pow(rNorm, 3);
        }

        const height = amp * val; // in [-1, 1]
        // Map height to specular fluid shading: deep sapphire trough -> bright cyan/pearl crest
        const norm = 0.5 + 0.5 * Math.max(-1, Math.min(1, height));
        const red = Math.round(8 + 205 * Math.pow(norm, 2.3));
        const green = Math.round(35 + 195 * Math.pow(norm, 1.45));
        const blue = Math.round(75 + 178 * Math.pow(norm, 0.85));

        ctx.fillStyle = `rgb(${red}, ${green}, ${blue})`;
        ctx.fillRect(cx + px, cy + py, res, res);
      }
    }

    // Draw vessel boundary rim
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    if (cavityShape === 'circular') {
      ctx.beginPath();
      ctx.arc(cx, cy, dishR, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeRect(cx - dishR, cy - dishR, dishR * 2, dishR * 2);
    }

    // Right side: Symmetry & Wavevector Star Diagram (k-space modes)
    const kCx = W * 0.78;
    const kCy = H * 0.52;
    const kRad = 62;

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('波矢空間對稱干涉模態 (k-Space)', kCx, 54);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(kCx, kCy, kRad, 0, Math.PI * 2);
    ctx.stroke();

    dirs.forEach(([dx, dy]) => {
      ctx.strokeStyle = currentFloquet.unstable ? '#38bdf8' : '#475569';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(kCx - dx * kRad * 0.88, kCy - dy * kRad * 0.88);
      ctx.lineTo(kCx + dx * kRad * 0.88, kCy + dy * kRad * 0.88);
      ctx.stroke();

      for (const sgn of [-1, 1]) {
        ctx.fillStyle = currentFloquet.unstable ? '#facc15' : '#64748b';
        ctx.beginPath();
        ctx.arc(kCx + sgn * dx * kRad * 0.88, kCy + sgn * dy * kRad * 0.88, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10.5px sans-serif';
    const modeDesc =
      symmetry === 'stripes'
        ? '1 對波矢 → 平行條紋'
        : symmetry === 'squares'
          ? '2 對正交波矢 → 正方形格子'
          : symmetry === 'hexagons'
            ? '3 對 60° 波矢 → 六角蜂巢'
            : '6 對 30° 波矢 → 12 重準晶星形';
    ctx.fillText(modeDesc, kCx, kCy + kRad + 22);
    ctx.fillStyle = currentFloquet.unstable ? '#7dd3fc' : '#fca5a5';
    ctx.fillText(
      currentFloquet.unstable
        ? `當前處於不穩定駐波態 (a/g = ${accelRatio.toFixed(2)})`
        : `未達臨界加速度 (需 > ${criticalAccelRatio.toFixed(2)} g)`,
      kCx,
      kCy + kRad + 38
    );
  }, [symmetry, cavityShape, currentFloquet, resonanceRegime, phaseStep, accelRatio, criticalAccelRatio]);

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-sky-300">
              法拉第波馬蒂厄參數共振與二維駐波干涉模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              結合 Floquet 單值矩陣求解馬蒂厄 (p, q) 不穩定舌區與液面次諧波 ω = Ω/2 駐波對稱模態渲染
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              currentFloquet.unstable
                ? 'border-amber-500/50 bg-amber-950/60 text-amber-300'
                : 'border-slate-600 bg-slate-800 text-slate-300'
            }`}
          >
            {resonanceRegime.label}
          </span>
        </div>

        {/* Pattern & Action Controls */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setSymmetry('stripes')}
            className={`rounded-lg border px-2.5 py-1.5 font-medium ${
              symmetry === 'stripes'
                ? 'border-sky-400 bg-sky-950/70 text-sky-200'
                : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700'
            }`}
          >
            條紋模態
          </button>
          <button
            type="button"
            onClick={() => setSymmetry('squares')}
            className={`rounded-lg border px-2.5 py-1.5 font-medium ${
              symmetry === 'squares'
                ? 'border-sky-400 bg-sky-950/70 text-sky-200'
                : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700'
            }`}
          >
            正方形格子
          </button>
          <button
            type="button"
            onClick={() => setSymmetry('hexagons')}
            className={`rounded-lg border px-2.5 py-1.5 font-medium ${
              symmetry === 'hexagons'
                ? 'border-sky-400 bg-sky-950/70 text-sky-200'
                : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700'
            }`}
          >
            六邊形蜂巢
          </button>
          <button
            type="button"
            onClick={() => setSymmetry('quasicrystal12')}
            className={`rounded-lg border px-2.5 py-1.5 font-medium ${
              symmetry === 'quasicrystal12'
                ? 'border-amber-400 bg-amber-950/70 text-amber-200'
                : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700'
            }`}
          >
            12 重準晶星形
          </button>
          <button
            type="button"
            onClick={() => setCavityShape((c) => (c === 'circular' ? 'square' : 'circular'))}
            className="rounded-lg border border-indigo-500/45 bg-indigo-950/50 px-2.5 py-1.5 font-medium text-indigo-300 hover:bg-indigo-900/50"
          >
            腔體：{cavityShape === 'circular' ? '圓形皿' : '方形槽'}
          </button>
          <button
            type="button"
            onClick={() => setPhaseStep((s) => s + 2)}
            className="ml-auto rounded-lg border border-emerald-500/45 bg-emerald-950/50 px-2.5 py-1.5 font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            推進 1 個搖晃週期 (+2π)
          </button>
        </div>
      </div>

      {/* Canvases */}
      <div className="mt-4 grid grid-cols-1 gap-4">
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas ref={mathieuCanvasRef} width={760} height={240} className="block h-auto w-full rounded-lg" />
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas ref={patternCanvasRef} width={760} height={275} className="block h-auto w-full rounded-lg" />
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">垂直加速度閾值比 a / g</span>
            <span className="font-mono font-bold text-amber-300">{accelRatio.toFixed(2)} g</span>
          </div>
          <input
            type="range"
            min={0.05}
            max={2.2}
            step={0.02}
            value={accelRatio}
            onChange={(e) => setAccelRatio(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.05 g 平靜</span>
            <span>閾值 {criticalAccelRatio.toFixed(2)} g</span>
            <span>2.20 g 劇烈</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">頻率調諧 p = (2ω₀ / Ω)²</span>
            <span className="font-mono font-bold text-sky-300">p = {pParam.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.2}
            max={4.6}
            step={0.05}
            value={pParam}
            onChange={(e) => setPParam(parseFloat(e.target.value))}
            className="mt-2 w-full accent-sky-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>p=1.0 (ω=Ω/2)</span>
            <span>p=2.5 穩定帶</span>
            <span>p=4.0 (ω=Ω)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">流體黏滯阻尼係數 γ</span>
            <span className="font-mono font-bold text-emerald-300">γ = {dampingGamma.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.0}
            max={0.35}
            step={0.01}
            value={dampingGamma}
            onChange={(e) => setDampingGamma(parseFloat(e.target.value))}
            className="mt-2 w-full accent-emerald-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.00 無黏滯</span>
            <span>0.12 水/乙醇</span>
            <span>0.35 甘油高黏滯</span>
          </div>
        </div>
      </div>

      {/* Live Readouts */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">Floquet 最大乘子 |μ|</div>
          <div className="mt-1 font-mono text-base font-bold text-amber-300">
            {currentFloquet.maxMultiplier.toFixed(3)}
          </div>
          <div className="text-[10px] text-slate-500">&gt; 1.000 即失穩長出駐波</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">次諧波／諧波響應比</div>
          <div className="mt-1 font-mono text-base font-bold text-sky-300">
            ω / Ω = {resonanceRegime.freqRatio.toFixed(1)}
          </div>
          <div className="text-[10px] text-slate-500">
            {resonanceRegime.isSubharmonic ? '搖晃兩下才擺動一輪' : '與搖晃同頻率擺動'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">當前臨界加速度閾值</div>
          <div className="mt-1 font-mono text-base font-bold text-emerald-300">
            {criticalAccelRatio.toFixed(2)} g
          </div>
          <div className="text-[10px] text-slate-500">隨阻尼 γ 提高而抬升舌尖</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">搖晃相位推進累積</div>
          <div className="mt-1 font-mono text-base font-bold text-slate-200">
            {(phaseStep / 2).toFixed(0)} T_drive
          </div>
          <div className="text-[10px] text-slate-500">偶奇週期波峰波谷對調</div>
        </div>
      </div>

      {/* Physical Interpretation & Model Boundaries */}
      <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-400">
        <div>
          <strong className="text-slate-200">物理判讀：</strong>
          無黏滯理想流體只要微弱搖晃就能在 p = 1 處長出駐波；加入實際黏滯阻尼 γ 後，不穩定舌尖向上抬離橫軸形成臨界加速度閾值 a_c / g。由於次諧波駐波週期是搖晃週期的兩倍，每當你點擊「推進 1 個搖晃週期」，畫面上的波峰與波谷就會彼此對調反轉。
        </div>
        <div>
          <strong className="text-slate-300">模型簡化邊界：</strong>
          穩定圖由線性阻尼馬蒂厄方程之 Floquet 單值矩陣精確求解；上方二維液面圖案則採用多波矢駐波線性疊加結合唯象振幅飽和因子，未求解完整三維 Navier–Stokes 非線性三波共振選擇機制（該機制才真正決定特定黏滯度與雙頻驅動下勝出的是正方形、六邊形還是 12 重準晶）。
        </div>
      </div>
    </div>
  );
};
