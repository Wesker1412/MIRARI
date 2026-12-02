import React, { useState, useEffect, useRef, useMemo } from 'react';

type WaveformKind = 'square' | 'sawtooth';
type KernelKind = 'none' | 'lanczos' | 'fejer';

const WILBRAHAM_GIBBS_CONST = 0.0894898722; // (1/pi)*Si(pi) - 1/2 ≈ 8.95% of jump height

function evalTargetWave(x: number, waveform: WaveformKind): number {
  // Wrap x into (-pi, pi]
  let t = ((x + Math.PI) % (2 * Math.PI));
  if (t <= 0) t += 2 * Math.PI;
  t -= Math.PI;
  if (waveform === 'square') {
    if (Math.abs(t) < 1e-9 || Math.abs(Math.abs(t) - Math.PI) < 1e-9) return 0;
    return t > 0 ? 1 : -1;
  }
  // Sawtooth with jump from -1 to +1 at x = 0:
  // For t in (0, pi]: 1 - t/pi; for t in [-pi, 0): -1 - t/pi
  if (Math.abs(t) < 1e-9) return 0;
  return t > 0 ? 1 - t / Math.PI : -1 - t / Math.PI;
}

function kernelWeight(k: number, nMax: number, kernel: KernelKind): number {
  if (kernel === 'none') return 1;
  if (kernel === 'fejer') return Math.max(0, 1 - k / (nMax + 1));
  // Lanczos sigma factor: sinc(k / (N + 1)) = sin(pi * k / (N + 1)) / (pi * k / (N + 1))
  const arg = (Math.PI * k) / (nMax + 1);
  return arg === 0 ? 1 : Math.sin(arg) / arg;
}

function evalPartialSum(x: number, nMax: number, waveform: WaveformKind, kernel: KernelKind): number {
  let sum = 0;
  if (waveform === 'square') {
    for (let k = 1; k <= nMax; k += 2) {
      const w = kernelWeight(k, nMax, kernel);
      sum += w * (Math.sin(k * x) / k);
    }
    return (4 / Math.PI) * sum;
  }
  for (let k = 1; k <= nMax; k += 1) {
    const w = kernelWeight(k, nMax, kernel);
    sum += w * (Math.sin(k * x) / k);
  }
  return (2 / Math.PI) * sum;
}

export const GibbsFourierSimulator: React.FC = () => {
  const [nMax, setNMax] = useState<number>(35);
  const [waveform, setWaveform] = useState<WaveformKind>('square');
  const [kernel, setKernel] = useState<KernelKind>('none');
  const [showUnfilteredRef, setShowUnfilteredRef] = useState<boolean>(true);

  const leftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rightCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const metrics = useMemo(() => {
    // Search near jump x in (0, 0.35] (or wider when N is small) for peak overshoot
    const scanMax = Math.min(Math.PI * 0.9, Math.max(0.4, (3.2 * Math.PI) / (nMax + 1)));
    const steps = 420;
    let peakVal = -Infinity;
    let peakX = 0;
    for (let i = 1; i <= steps; i++) {
      const x = (i / steps) * scanMax;
      const val = evalPartialSum(x, nMax, waveform, kernel);
      if (val > peakVal) {
        peakVal = val;
        peakX = x;
      }
    }

    // Ideal value right at peakX (for square it's 1.0, for sawtooth it's 1 - peakX/pi)
    const idealAtPeak = evalTargetWave(peakX, waveform);
    // Relative to total jump height Delta = 2 (from -1 to +1)
    const overshootAboveOne = Math.max(0, peakVal - 1.0);
    const overshootPctOfJump = (overshootAboveOne / 2.0) * 100;
    const overshootRelativeToLocal = Math.max(0, ((peakVal - idealAtPeak) / 2.0) * 100);

    // Exact Parseval L^2 squared error: (1/2pi) int_{-pi}^{pi} |f - S_N|^2 dx
    let l2ErrSq = waveform === 'square' ? 1.0 : 1.0 / 3.0;
    if (waveform === 'square') {
      let sum = 0;
      for (let k = 1; k <= nMax; k += 2) {
        const w = kernelWeight(k, nMax, kernel);
        sum += (2 * w - w * w) / (k * k);
      }
      l2ErrSq = Math.max(0, 1.0 - (8 / (Math.PI * Math.PI)) * sum);
    } else {
      let sum = 0;
      for (let k = 1; k <= nMax; k += 1) {
        const w = kernelWeight(k, nMax, kernel);
        sum += (2 * w - w * w) / (k * k);
      }
      l2ErrSq = Math.max(0, 1.0 / 3.0 - (2 / (Math.PI * Math.PI)) * sum);
    }

    const harmonicCount = waveform === 'square' ? Math.floor((nMax + 1) / 2) : nMax;

    return {
      peakVal,
      peakX,
      overshootPctOfJump,
      overshootRelativeToLocal,
      l2Rms: Math.sqrt(l2ErrSq),
      harmonicCount,
    };
  }, [nMax, waveform, kernel]);

  // Left canvas: Full period [-pi, pi]
  useEffect(() => {
    const canvas = leftCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);

    const padL = 46;
    const padR = 18;
    const padT = 38;
    const padB = 40;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const xFor = (x: number) => padL + ((x + Math.PI) / (2 * Math.PI)) * plotW;
    const yFor = (y: number) => padT + ((1.35 - y) / 2.7) * plotH;

    // Grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    [-1, -0.5, 0, 0.5, 1].forEach((tick) => {
      const py = yFor(tick);
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(w - padR, py);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(tick.toFixed(1), padL - 6, py + 3);
    });

    [
      { x: -Math.PI, label: '-π' },
      { x: -Math.PI / 2, label: '-π/2' },
      { x: 0, label: '0' },
      { x: Math.PI / 2, label: 'π/2' },
      { x: Math.PI, label: 'π' },
    ].forEach(({ x, label }) => {
      const px = xFor(x);
      ctx.beginPath();
      ctx.moveTo(px, padT);
      ctx.lineTo(px, h - padB);
      ctx.stroke();

      ctx.fillStyle = x === 0 ? '#fbbf24' : '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(label, px, h - padB + 14);
    });
    ctx.textAlign = 'left';

    // Target ideal discontinuous wave (dashed)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    const samples = 420;
    for (let i = 0; i <= samples; i++) {
      const x = -Math.PI + (i / samples) * (2 * Math.PI);
      const y = evalTargetWave(x, waveform);
      const px = xFor(x);
      const py = yFor(y);
      if (i === 0 || Math.abs(x) < 0.016) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Unfiltered ghost reference when smoothing kernel is active
    if (kernel !== 'none' && showUnfilteredRef) {
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.42)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const x = -Math.PI + (i / samples) * (2 * Math.PI);
        const y = evalPartialSum(x, nMax, waveform, 'none');
        const px = xFor(x);
        const py = yFor(y);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Active partial sum curve
    ctx.strokeStyle = kernel === 'fejer' ? '#34d399' : kernel === 'lanczos' ? '#38bdf8' : '#fbbf24';
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
      const x = -Math.PI + (i / samples) * (2 * Math.PI);
      const y = evalPartialSum(x, nMax, waveform, kernel);
      const px = xFor(x);
      const py = yFor(y);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Highlight zoom box around x=0 jump
    const zx1 = xFor(-0.35);
    const zx2 = xFor(0.35);
    const zy1 = yFor(1.26);
    const zy2 = yFor(-1.26);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
    ctx.fillStyle = 'rgba(251, 191, 36, 0.08)';
    ctx.lineWidth = 1.2;
    ctx.fillRect(zx1, zy1, zx2 - zx1, zy2 - zy1);
    ctx.strokeRect(zx1, zy1, zx2 - zx1, zy2 - zy1);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(
      `全週期傅立葉部分和 S_${nMax}(x)（${waveform === 'square' ? '方波' : '鋸齒波'}）`,
      14,
      20
    );

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('相位座標 x ∈ [-π, π]（x = 0 為 Δ=2 跳變間斷點）', padL + plotW / 2, h - 8);
    ctx.textAlign = 'left';
  }, [nMax, waveform, kernel, showUnfilteredRef]);

  // Right canvas: Microscope zoom around discontinuity x in [-0.35, +0.35]
  useEffect(() => {
    const canvas = rightCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);

    const padL = 52;
    const padR = 20;
    const padT = 38;
    const padB = 40;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const xSpan = 0.35;
    const yMin = -0.25;
    const yMax = 1.32;
    const xFor = (x: number) => padL + ((x + xSpan) / (2 * xSpan)) * plotW;
    const yFor = (y: number) => padT + ((yMax - y) / (yMax - yMin)) * plotH;

    // Grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    [0, 0.5, 1.0, 1.179].forEach((tick) => {
      const py = yFor(tick);
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(w - padR, py);
      ctx.stroke();

      ctx.fillStyle = tick > 1.1 ? '#fb7185' : '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(tick > 1.1 ? '1.179' : tick.toFixed(1), padL - 6, py + 3);
    });

    [-0.3, -0.15, 0, 0.15, 0.3].forEach((xt) => {
      const px = xFor(xt);
      ctx.beginPath();
      ctx.moveTo(px, padT);
      ctx.lineTo(px, h - padB);
      ctx.stroke();

      ctx.fillStyle = xt === 0 ? '#fbbf24' : '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(xt === 0 ? '0' : xt.toFixed(2), px, h - padB + 14);
    });
    ctx.textAlign = 'left';

    // Theoretical Gibbs-Wilbraham limit horizontal line: 1 + 2 * 0.08949 = 1.17898
    const gibbsLimitY = 1.0 + 2 * WILBRAHAM_GIBBS_CONST;
    const pyGibbs = yFor(gibbsLimitY);
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, pyGibbs);
    ctx.lineTo(w - padR, pyGibbs);
    ctx.stroke();
    ctx.setLineDash([]);

    // Ideal jump step (0 -> +1 on right, -1 clamped to bottom on left)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(xFor(0), yFor(yMin));
    ctx.lineTo(xFor(0), yFor(1.0));
    for (let i = 0; i <= 80; i++) {
      const x = (i / 80) * xSpan;
      const y = evalTargetWave(x === 0 ? 1e-6 : x, waveform);
      ctx.lineTo(xFor(x), yFor(y));
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Unfiltered ghost reference if filtered
    const samples = 360;
    if (kernel !== 'none' && showUnfilteredRef) {
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const x = -xSpan + (i / samples) * (2 * xSpan);
        const y = evalPartialSum(x, nMax, waveform, 'none');
        const px = xFor(x);
        const py = yFor(Math.max(yMin, Math.min(yMax, y)));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Active partial sum zoomed curve
    ctx.strokeStyle = kernel === 'fejer' ? '#34d399' : kernel === 'lanczos' ? '#38bdf8' : '#fbbf24';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
      const x = -xSpan + (i / samples) * (2 * xSpan);
      const y = evalPartialSum(x, nMax, waveform, kernel);
      const px = xFor(x);
      const py = yFor(Math.max(yMin, Math.min(yMax, y)));
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Mark peak overshoot dot
    if (metrics.peakX <= xSpan) {
      const mx = xFor(metrics.peakX);
      const my = yFor(Math.min(yMax, metrics.peakVal));
      ctx.fillStyle = kernel === 'fejer' ? '#34d399' : kernel === 'lanczos' ? '#38bdf8' : '#fbbf24';
      ctx.beginPath();
      ctx.arc(mx, my, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Annotations
    ctx.fillStyle = '#fda4af';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('吉布斯-威爾布拉漢極限 +8.95% (1.179)', padL + 8, pyGibbs - 6);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('間斷點顯微特寫 x ∈ [-0.35, +0.35] rad', 14, 20);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('隨 N 增加尖峰僅向 x=0 擠壓，高度永不消失', padL + plotW / 2, h - 8);
    ctx.textAlign = 'left';
  }, [nMax, waveform, kernel, showUnfilteredRef, metrics.peakX, metrics.peakVal]);

  return (
    <div className="my-8 w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3 sm:p-5 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-400 animate-pulse" />
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-amber-300">
              調和分析實驗室 · Gibbs–Wilbraham Phenomenon
            </span>
          </div>
          <h3 className="mt-1 font-serif text-base sm:text-lg font-bold text-slate-100">
            傅立葉部分和尖角過衝與平滑核窗抑振模擬器
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            即時疊加前 N ∈ [1, 199] 奇數階傅立葉級數，觀察間斷點 8.95% 過衝極限與藍措斯／費耶平滑核的差異
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setWaveform((w) => (w === 'square' ? 'sawtooth' : 'square'))}
            className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
          >
            波形：{waveform === 'square' ? '方波 (奇次諧波)' : '鋸齒波 (全諧波)'}
          </button>
          <button
            type="button"
            onClick={() => setShowUnfilteredRef((v) => !v)}
            className="rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            {showUnfilteredRef ? '隱藏無濾波對照線' : '顯示無濾波對照線'}
          </button>
        </div>
      </div>

      {/* Smoothing Kernel Selector */}
      <div className="mt-3 flex flex-wrap gap-2">
        {[
          { id: 'none' as KernelKind, label: '標準傅立葉部分和 (無濾波)' },
          { id: 'lanczos' as KernelKind, label: '藍措斯 σ 因子 (Lanczos)' },
          { id: 'fejer' as KernelKind, label: '費耶切薩羅平均 (Fejér)' },
        ].map((item) => {
          const active = kernel === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setKernel(item.id)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                active
                  ? 'bg-sky-500 text-slate-950 shadow'
                  : 'border border-slate-700 bg-slate-950/70 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Dual Canvas */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={leftCanvasRef} width={540} height={310} className="w-full h-auto block rounded-lg" />
        </div>
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={rightCanvasRef} width={540} height={310} className="w-full h-auto block rounded-lg" />
        </div>
      </div>

      {/* Controls */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">最高諧波截斷階數 N（奇數）</span>
            <span className="font-mono font-bold text-amber-400 shrink-0">
              N = {nMax}（共 {metrics.harmonicCount} 項）
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={199}
            step={2}
            value={nMax}
            onChange={(e) => setNMax(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-amber-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>N = 1</span>
            <span>N = 51</span>
            <span>N = 199 (極限逼近)</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {[1, 7, 25, 75, 199].map((presetN) => (
            <button
              key={presetN}
              type="button"
              onClick={() => setNMax(presetN)}
              className={`rounded-lg px-3 py-2 text-xs font-mono font-semibold transition cursor-pointer ${
                nMax === presetN
                  ? 'bg-amber-500 text-slate-950'
                  : 'border border-slate-700 bg-slate-950/70 text-slate-300 hover:bg-slate-800'
              }`}
            >
              N = {presetN}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">實測尖峰過衝比例 (占跳變 Δ)</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-rose-400">
            {metrics.overshootPctOfJump.toFixed(2)}%
          </div>
          <div className="text-[10px] text-slate-500">
            極限常數 8.95%（峰值 {metrics.peakVal.toFixed(4)}）
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">第一過衝尖峰位置 x_peak</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-amber-300">
            {metrics.peakX.toFixed(4)} rad
          </div>
          <div className="text-[10px] text-slate-500">
            近似 π/(N+1) = {(Math.PI / (nMax + 1)).toFixed(4)} rad
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">均方誤差 RMS (L² 範數)</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-sky-400">
            {metrics.l2Rms.toFixed(4)}
          </div>
          <div className="text-[10px] text-slate-500">
            隨 N 持續單調遞減，保證 L² 收斂
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">一致收斂 (L∞) 狀態</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-emerald-400">
            {kernel === 'fejer' ? '0.00% 過衝' : kernel === 'lanczos' ? '抑制 ~87%' : '不可消除'}
          </div>
          <div className="text-[10px] text-slate-500">
            {kernel === 'fejer'
              ? '正核保證無過衝但過渡帶變寬'
              : kernel === 'lanczos'
              ? 'sinc 核大幅壓低振鈴至 ~1.2%'
              : '間斷點附近永遠違反一致收斂'}
          </div>
        </div>
      </div>

      {/* Caveat Box */}
      <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200/90 space-y-1">
        <div className="font-bold text-amber-300">
          數學模型與訊號處理邊界說明
        </div>
        <p className="leading-relaxed">
          本模擬以理想連續週期跳變函數（跳變高度 Δ = 2，由 -1 躍升至 +1）為標的，對稱過衝比例以「超出階梯值相對總跳變 Δ 的比值」計算：無濾波極限為 (1/π)∫₀^π (sin t)/t dt - 1/2 ≈ 8.95%（對應峰值 +1.179）。有限區間採樣之離散傅立葉轉換（DFT）與高維影像壓縮（如 JPEG 振鈴偽影）亦遵循相同原理；實務濾波須在「消除過衝」與「保留陡峭邊緣解析度」之間權衡取捨。
        </p>
      </div>
    </div>
  );
};
