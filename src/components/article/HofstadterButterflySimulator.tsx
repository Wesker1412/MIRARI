import React, { useState, useEffect, useRef, useMemo } from 'react';

const PHI_0 = 4.135667696e-15; // Magnetic flux quantum h/e in Wb (T·m^2)

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

/**
 * Exact real symmetric Jacobi eigensolver for small-to-medium Harper matrices (q x q).
 * Returns eigenvalues sorted ascending.
 */
function symmetricEigenvalues(matrix: number[], n: number): number[] {
  const a = new Float64Array(matrix);
  const maxSweeps = 18;

  for (let sweep = 0; sweep < maxSweeps; sweep++) {
    let maxOff = 0;
    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const val = Math.abs(a[p * n + q]);
        if (val > maxOff) maxOff = val;
      }
    }
    if (maxOff < 1e-10) break;

    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = a[p * n + q];
        if (Math.abs(apq) < 1e-12) continue;

        const app = a[p * n + p];
        const aqq = a[q * n + q];
        const tau = (aqq - app) / (2 * apq);
        const t =
          tau >= 0
            ? 1 / (tau + Math.sqrt(1 + tau * tau))
            : -1 / (-tau + Math.sqrt(1 + tau * tau));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = t * c;

        a[p * n + p] = app - t * apq;
        a[q * n + q] = aqq + t * apq;
        a[p * n + q] = 0;
        a[q * n + p] = 0;

        for (let r = 0; r < n; r++) {
          if (r === p || r === q) continue;
          const arp = a[r * n + p];
          const arq = a[r * n + q];
          const newArp = c * arp - s * arq;
          const newArq = s * arp + c * arq;
          a[r * n + p] = newArp;
          a[p * n + r] = newArp;
          a[r * n + q] = newArq;
          a[q * n + r] = newArq;
        }
      }
    }
  }

  const evals: number[] = [];
  for (let i = 0; i < n; i++) evals.push(a[i * n + i]);
  evals.sort((x, y) => x - y);
  return evals;
}

/**
 * Diagonalize exact Harper tight-binding matrix at rational flux alpha = p/q
 * using Chambers' extremal Bloch points (theta_x, theta_y) = (0, 0) and (pi, pi/q)
 * to recover all q exact subband energy intervals [E_min, E_max].
 */
function solveHarperSubbands(p: number, q: number): [number, number][] {
  if (q === 1) {
    return [[-4, 4]];
  }
  if (q === 2) {
    // Analytic 2x2 Harper spectrum: E = +/- 2 sqrt(cos^2(theta_y) + cos^2(theta_x/2))
    // Lower band [-2*sqrt(2), 0], upper band [0, 2*sqrt(2)] (touching at Dirac point E=0)
    const maxE = 2 * Math.SQRT2;
    return [
      [-maxE, 0],
      [0, maxE],
    ];
  }

  const buildAndSolve = (thetaY: number, cornerSign: number): number[] => {
    const mat = new Array<number>(q * q).fill(0);
    for (let m = 0; m < q; m++) {
      mat[m * q + m] = 2 * Math.cos((2 * Math.PI * p * m) / q - thetaY);
      if (m + 1 < q) {
        mat[m * q + (m + 1)] = 1;
        mat[(m + 1) * q + m] = 1;
      }
    }
    mat[q - 1] = cornerSign;
    mat[(q - 1) * q] = cornerSign;
    return symmetricEigenvalues(mat, q);
  };

  const ePlus = buildAndSolve(0, 1);
  const eMinus = buildAndSolve(Math.PI / q, -1);

  const bands: [number, number][] = [];
  for (let j = 0; j < q; j++) {
    const lo = Math.min(ePlus[j], eMinus[j]);
    const hi = Math.max(ePlus[j], eMinus[j]);
    bands.push([lo, hi]);
  }
  return bands;
}

/**
 * Solve Wannier / TKNN Diophantine equation r = q * s_r + p * t_r with |t_r| < q/2
 */
function solveGapChernNumber(p: number, q: number, r: number): { t: number; s: number } | null {
  if (q % 2 === 0 && r === q / 2) {
    return null; // Middle bands touch at Dirac point E = 0
  }
  const halfQ = Math.floor(q / 2);
  for (let t = -halfQ; t <= halfQ; t++) {
    const rem = r - p * t;
    if (rem % q === 0) {
      return { t, s: rem / q };
    }
  }
  return null;
}

interface FractionSpectrum {
  p: number;
  q: number;
  alpha: number;
  bands: [number, number][];
}

type ZoomWindow = 'full' | 'mid' | 'deep';

const ZOOM_RANGES: Record<ZoomWindow, { label: string; min: number; max: number; qMax: number }> = {
  full: { label: '完整蝴蝶 [0, 1]', min: 0, max: 1, qMax: 26 },
  mid: { label: '左翼碎形放大 [0.16, 0.50]', min: 0.16, max: 0.5, qMax: 36 },
  deep: { label: '深層自相似羽翼 [0.33, 0.46]', min: 0.33, max: 0.46, qMax: 44 },
};

export const HofstadterButterflySimulator: React.FC = () => {
  const [zoom, setZoom] = useState<ZoomWindow>('full');
  const [selectedPQ, setSelectedPQ] = useState<{ p: number; q: number }>({ p: 1, q: 3 });
  const [showWannier, setShowWannier] = useState<boolean>(true);
  const [latticeNm, setLatticeNm] = useState<number>(12.0);

  const butterflyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const subbandCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const range = ZOOM_RANGES[zoom];

  // Compute exact diagonalized Hofstadter butterfly dataset for the active window
  const spectrumList = useMemo<FractionSpectrum[]>(() => {
    const list: FractionSpectrum[] = [];
    for (let q = 1; q <= range.qMax; q++) {
      for (let p = 0; p <= q; p++) {
        if (gcd(p, q) !== 1) continue;
        const alpha = p / q;
        if (alpha < range.min - 1e-9 || alpha > range.max + 1e-9) continue;
        list.push({
          p,
          q,
          alpha,
          bands: solveHarperSubbands(p, q),
        });
      }
    }
    list.sort((a, b) => a.alpha - b.alpha);
    return list;
  }, [range.min, range.max, range.qMax]);

  // Ensure selected index stays aligned inside current window
  const selectedIndex = useMemo(() => {
    let bestIdx = 0;
    let bestDist = Infinity;
    const targetAlpha = selectedPQ.p / selectedPQ.q;
    spectrumList.forEach((item, idx) => {
      const dist = Math.abs(item.alpha - targetAlpha);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }, [spectrumList, selectedPQ]);

  const activeSpec = useMemo<FractionSpectrum>(() => {
    return (
      spectrumList[selectedIndex] ?? {
        p: 1,
        q: 3,
        alpha: 1 / 3,
        bands: solveHarperSubbands(1, 3),
      }
    );
  }, [spectrumList, selectedIndex]);

  // Real magnetic field B = alpha * Phi_0 / a^2
  const magneticFieldTesla = useMemo(() => {
    const aMeters = latticeNm * 1e-9;
    return (activeSpec.alpha * PHI_0) / (aMeters * aMeters);
  }, [activeSpec.alpha, latticeNm]);

  // Compute gap Chern numbers for selected fraction p/q
  const gapTopologies = useMemo(() => {
    const { p, q, bands } = activeSpec;
    const gaps: {
      r: number;
      eLow: number;
      eHigh: number;
      gapWidth: number;
      chern: number | null;
    }[] = [];
    for (let r = 1; r < q; r++) {
      const eLow = bands[r - 1][1];
      const eHigh = bands[r][0];
      const sol = solveGapChernNumber(p, q, r);
      gaps.push({
        r,
        eLow,
        eHigh,
        gapWidth: Math.max(0, eHigh - eLow),
        chern: sol ? sol.t : null,
      });
    }
    return gaps;
  }, [activeSpec]);

  // Draw Main Hofstadter Butterfly Spectrum Canvas
  useEffect(() => {
    const canvas = butterflyCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    const padL = 46;
    const padR = 16;
    const padT = 36;
    const padB = 36;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const ax = (alpha: number) => padL + ((alpha - range.min) / (range.max - range.min)) * plotW;
    const ey = (e: number) => padT + ((4 - e) / 8) * plotH;

    // Header
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('哈珀緊束縛矩陣真實對角化：霍夫施塔特蝴蝶碎形能譜 (E/t vs. Φ/Φ₀)', 14, 22);

    // Subtle energy grid
    ctx.strokeStyle = '#141c2f';
    ctx.lineWidth = 1;
    [-4, -2, 0, 2, 4].forEach((e) => {
      const y = ey(e);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${e}`, padL - 6, y + 3);
    });

    // Plot diagonalized subbands for every rational flux alpha = p/q
    spectrumList.forEach((spec) => {
      const x = ax(spec.alpha);
      // Higher-denominator fractions drawn slightly thinner & brighter cyan/emerald
      const weight = Math.max(0.35, 1 - spec.q / (range.qMax + 6));
      ctx.strokeStyle =
        spec.q <= 8
          ? `rgba(56, 189, 248, ${0.88 * weight + 0.12})`
          : `rgba(103, 232, 249, ${0.75 * weight + 0.18})`;
      ctx.lineWidth = spec.q <= 6 ? 2.4 : spec.q <= 16 ? 1.7 : 1.25;

      spec.bands.forEach(([eLo, eHi]) => {
        const yTop = ey(eHi);
        const yBot = ey(eLo);
        ctx.beginPath();
        ctx.moveTo(x, yTop);
        ctx.lineTo(x, Math.max(yTop + 1.4, yBot));
        ctx.stroke();
      });
    });

    // Highlight active vertical slice alpha = p/q
    const xSel = ax(activeSpec.alpha);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(xSel, padT);
    ctx.lineTo(xSel, padT + plotH);
    ctx.stroke();
    ctx.setLineDash([]);

    // Highlight active subbands on the slice
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3.2;
    activeSpec.bands.forEach(([eLo, eHi]) => {
      ctx.beginPath();
      ctx.moveTo(xSel, ey(eHi));
      ctx.lineTo(xSel, Math.max(ey(eHi) + 2, ey(eLo)));
      ctx.stroke();
    });

    // Optional Wannier topological gap labels for major butterflies
    if (showWannier && zoom === 'full') {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.9)';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('C = +1', ax(0.25), ey(-2.15));
      ctx.fillText('C = -1', ax(0.25), ey(2.15));
      ctx.fillText('C = -1', ax(0.75), ey(-2.15));
      ctx.fillText('C = +1', ax(0.75), ey(2.15));
    }

    // X-axis flux ticks
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i <= 4; i++) {
      const a = range.min + (i / 4) * (range.max - range.min);
      ctx.fillText(a.toFixed(2), ax(a), padT + plotH + 15);
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText('無因次磁通比 Φ / Φ₀ = p / q（點擊能譜可選擇對應分數）', padL + plotW / 2, H - 8);
  }, [spectrumList, activeSpec, range, showWannier, zoom]);

  // Draw Selected Subband & Gap Chern Number Inspector Canvas
  useEffect(() => {
    const canvas = subbandCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    const padL = 44;
    const padR = 16;
    const padT = 36;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const ey = (e: number) => padT + ((4 - e) / 8) * plotH;

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      `Φ/Φ₀ = ${activeSpec.p}/${activeSpec.q} 的 ${activeSpec.q} 條分裂子能帶與萬尼爾陳數`,
      14,
      22
    );

    // Energy axis
    ctx.strokeStyle = '#1e293b';
    [-4, -2, 0, 2, 4].forEach((e) => {
      const y = ey(e);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${e}`, padL - 6, y + 3);
    });

    const bandX = padL + 16;
    const bandW = Math.min(115, plotW * 0.42);

    // Draw gaps & Chern numbers first
    gapTopologies.forEach((gap) => {
      if (gap.gapWidth < 0.04) return;
      const yTop = ey(gap.eHigh);
      const yBot = ey(gap.eLow);
      const yMid = 0.5 * (yTop + yBot);

      ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
      ctx.fillRect(bandX, yTop, plotW - 24, yBot - yTop);

      if (gap.chern !== null && yBot - yTop > 11) {
        ctx.fillStyle = gap.chern > 0 ? '#34d399' : '#fb7185';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'left';
        const signStr = gap.chern > 0 ? `+${gap.chern}` : `${gap.chern}`;
        ctx.fillText(
          `能隙 ${gap.r}/${activeSpec.q} · 陳數 C = ${signStr}`,
          bandX + bandW + 12,
          yMid + 4
        );
      }
    });

    // Draw q discrete subband blocks
    activeSpec.bands.forEach(([eLo, eHi], idx) => {
      const yTop = ey(eHi);
      const yBot = Math.max(yTop + 2.5, ey(eLo));
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(bandX, yTop, bandW, yBot - yTop);
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(bandX, yTop, bandW, yBot - yTop);

      if (activeSpec.q <= 9 && yBot - yTop > 9) {
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`Band ${idx + 1}`, bandX + bandW / 2, 0.5 * (yTop + yBot) + 3);
      }
    });

    if (activeSpec.q % 2 === 0 && activeSpec.q >= 2) {
      ctx.fillStyle = '#fbbf24';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('E=0 處為偶數 q 狄拉克接觸點（無能隙）', bandX + bandW + 12, ey(0) + 4);
    }

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('子能帶能量區間 E/t', padL + plotW / 2, H - 8);
  }, [activeSpec, gapTopologies]);

  const handleButterflyClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = butterflyCanvasRef.current;
    if (!canvas || spectrumList.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const padL = 46;
    const padR = 16;
    const plotW = canvas.width - padL - padR;
    const frac = Math.max(0, Math.min(1, (clickX - padL) / plotW));
    const clickedAlpha = range.min + frac * (range.max - range.min);

    let nearest = spectrumList[0];
    let minD = Infinity;
    for (const item of spectrumList) {
      const d = Math.abs(item.alpha - clickedAlpha);
      if (d < minD) {
        minD = d;
        nearest = item;
      }
    }
    setSelectedPQ({ p: nearest.p, q: nearest.q });
  };

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              霍夫施塔特蝴蝶：實時哈珀矩陣對角化與拓撲陳數檢視器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              直接在瀏覽器對角化任意有理磁通 Φ/Φ₀ = p/q 的 q×q 緊束縛哈密頓矩陣，探索碎形自相似與莫爾超晶格磁場門檻
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center self-start rounded-full border border-cyan-500/45 bg-cyan-950/60 px-2.5 py-1 font-mono text-[11px] font-semibold text-cyan-300">
            Φ/Φ₀ = {activeSpec.p}/{activeSpec.q} ({activeSpec.alpha.toFixed(4)})
          </span>
        </div>

        {/* Zoom & Fraction Presets */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(Object.keys(ZOOM_RANGES) as ZoomWindow[]).map((zk) => (
            <button
              key={zk}
              type="button"
              onClick={() => setZoom(zk)}
              className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${
                zoom === zk
                  ? 'bg-cyan-600 text-white'
                  : 'border border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {ZOOM_RANGES[zk].label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowWannier((prev) => !prev)}
            className={`ml-auto rounded-lg px-2.5 py-1.5 font-medium transition ${
              showWannier
                ? 'border border-amber-500/50 bg-amber-950/50 text-amber-300'
                : 'border border-slate-700 bg-slate-800 text-slate-300'
            }`}
          >
            {showWannier ? '✓ 顯示主要陳數標註' : '隱藏陳數標註'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[11px] text-slate-400">經典有理磁通切片：</span>
          {[
            { p: 1, q: 2 },
            { p: 1, q: 3 },
            { p: 2, q: 5 },
            { p: 3, q: 7 },
            { p: 5, q: 13 },
            { p: 8, q: 21 },
          ].map((frac) => (
            <button
              key={`${frac.p}/${frac.q}`}
              type="button"
              onClick={() => {
                setZoom('full');
                setSelectedPQ(frac);
              }}
              className={`rounded-md px-2 py-1 font-mono text-[11px] transition ${
                activeSpec.p === frac.p && activeSpec.q === frac.q
                  ? 'bg-amber-500 font-bold text-slate-950'
                  : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {frac.p}/{frac.q}
            </button>
          ))}
        </div>
      </div>

      {/* Dual Canvases */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2 lg:col-span-3">
          <canvas
            ref={butterflyCanvasRef}
            width={560}
            height={320}
            onClick={handleButterflyClick}
            className="block h-auto w-full cursor-crosshair rounded-lg"
          />
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2 lg:col-span-2">
          <canvas ref={subbandCanvasRef} width={380} height={320} className="block h-auto w-full rounded-lg" />
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">掃描有理磁通切片 p/q</span>
            <span className="font-mono font-bold text-amber-300">
              {activeSpec.p}/{activeSpec.q} (Φ/Φ₀ ≈ {activeSpec.alpha.toFixed(3)})
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, spectrumList.length - 1)}
            step={1}
            value={selectedIndex}
            onChange={(e) => {
              const item = spectrumList[parseInt(e.target.value, 10)];
              if (item) setSelectedPQ({ p: item.p, q: item.q });
            }}
            className="mt-2 w-full accent-amber-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>{range.min.toFixed(2)}</span>
            <span>共 {spectrumList.length} 組互質分數即時對角化</span>
            <span>{range.max.toFixed(2)}</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">晶格週期尺度 a（普通晶體 vs 莫爾超晶格）</span>
            <span className="font-mono font-bold text-emerald-300">{latticeNm.toFixed(1)} nm</span>
          </div>
          <input
            type="range"
            min={0.3}
            max={15.0}
            step={0.1}
            value={latticeNm}
            onChange={(e) => setLatticeNm(parseFloat(e.target.value))}
            className="mt-2 w-full accent-emerald-400"
          />
          <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-400">
            <button
              type="button"
              onClick={() => setLatticeNm(0.3)}
              className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-rose-300 hover:bg-slate-800"
            >
              普通原子晶格 (0.3 nm)
            </button>
            <button
              type="button"
              onClick={() => setLatticeNm(12.0)}
              className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-emerald-300 hover:bg-slate-800"
            >
              石墨烯/hBN 莫爾晶格 (12 nm)
            </button>
          </div>
        </div>
      </div>

      {/* Live Metrics */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">分裂朗道－布洛赫子能帶數</div>
          <div className="mt-1 font-mono text-base font-bold text-cyan-300">
            q = {activeSpec.q} 條子帶
          </div>
          <div className="text-[10px] text-slate-500">磁超胞面積擴大 {activeSpec.q} 倍</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">所需真實實驗室磁場 B</div>
          <div
            className={`mt-1 font-mono text-base font-bold ${
              magneticFieldTesla > 45 ? 'text-rose-400' : 'text-emerald-300'
            }`}
          >
            {magneticFieldTesla >= 1000
              ? `${magneticFieldTesla.toFixed(0)} T`
              : `${magneticFieldTesla.toFixed(2)} T`}
          </div>
          <div className="text-[10px] text-slate-500">
            {magneticFieldTesla > 45 ? '遠超地球穩態磁鐵極限' : '可於高磁場實驗室達成'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">最大獨立能隙數</div>
          <div className="mt-1 font-mono text-base font-bold text-amber-300">
            {gapTopologies.filter((g) => g.gapWidth > 0.04).length} 個能隙
          </div>
          <div className="text-[10px] text-slate-500">偶數 q 中央為狄拉克接觸點</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">最低能隙量子霍爾陳數</div>
          <div className="mt-1 font-mono text-base font-bold text-slate-200">
            {gapTopologies.length > 0 && gapTopologies[0].chern !== null
              ? `C = ${gapTopologies[0].chern > 0 ? '+' : ''}${gapTopologies[0].chern}`
              : '無能隙 (q=1 或 2)'}
          </div>
          <div className="text-[10px] text-slate-500">σ_xy = C · (e² / h)</div>
        </div>
      </div>

      <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-400">
        <div>
          <strong className="text-slate-200">物理判讀：</strong>
          當晶格週期僅 0.3 nm（如普通銅或矽晶體）時，達成 Φ/Φ₀ = 1/3 需要超過 15,000 特斯拉的磁場；將雙層異質結構放大至 ~12 nm 的莫爾超晶格後，同樣的分數磁通僅需不到 10 T 即可在實驗室完整揭開霍夫施塔特蝴蝶與碎形霍爾電導階梯。
        </div>
        <div>
          <strong className="text-slate-300">模型簡化邊界：</strong>
          採用理想二維正方單軌域各向同性緊束縛哈珀模型（忽略電子間庫倫排斥與莫爾超晶格的真實六方蜂巢能帶及晶格弛豫），並以正方單位晶胞近似估算所需磁場量級 B = α Φ₀ / a²。
        </div>
      </div>
    </div>
  );
};
