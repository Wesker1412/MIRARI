import React, { useEffect, useMemo, useRef, useState } from 'react';

type PotentialMode = 'free' | 'gravity';

interface PathPhasor {
  idx: number;
  u: number;
  action: number;
  phaseRad: number;
  dx: number;
  dy: number;
  cumX: number;
  cumY: number;
  isStationaryZone: boolean;
}

function phaseToColor(phaseRad: number, alpha = 1): string {
  const norm = (((phaseRad % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI);
  const hue = Math.round(norm * 360);
  return `hsla(${hue}, 82%, 62%, ${alpha})`;
}

export const PathIntegralAmplitudeSimulator: React.FC = () => {
  const [potential, setPotential] = useState<PotentialMode>('free');
  const [hbarEff, setHbarEff] = useState<number>(0.18);
  const [uMax, setUMax] = useState<number>(1.8);
  const [nPaths, setNPaths] = useState<number>(81);
  const [uProbe, setUProbe] = useState<number>(0.0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const gGravity = potential === 'gravity' ? 6.4 : 0.0;
  const uClassical = gGravity / 8.0; // V=0 -> 0.0; V=mgx -> 0.80

  const sim = useMemo(() => {
    const uCl = gGravity / 8.0;
    const sMin = -(gGravity * gGravity) / 24.0;
    const stepLen = 1.0 / nPaths;

    const phasors: PathPhasor[] = [];
    let sumX = 0;
    let sumY = 0;

    // 先以起點 (0,0) 累計首尾相接，再置中顯示
    for (let i = 0; i < nPaths; i++) {
      const frac = nPaths > 1 ? i / (nPaths - 1) : 0.5;
      const u = -uMax + frac * 2 * uMax;
      // 精確作用量 S(u) = (8/3)u^2 - (2/3)g*u，對路徑家族 x_u(t) = 4*u*t*(1-t)
      const action = (8.0 / 3.0) * u * u - (2.0 / 3.0) * gGravity * u;
      const deltaS = action - sMin;
      const phaseRad = action / hbarEff;
      const isStationaryZone = Math.abs(deltaS / hbarEff) <= Math.PI * 0.5;

      const dx = stepLen * Math.cos(phaseRad);
      const dy = stepLen * Math.sin(phaseRad);
      sumX += dx;
      sumY += dy;

      phasors.push({
        idx: i,
        u,
        action,
        phaseRad,
        dx,
        dy,
        cumX: sumX,
        cumY: sumY,
        isStationaryZone,
      });
    }

    // 找出最接近 uProbe 的離散路徑
    let probeIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < phasors.length; i++) {
      const d = Math.abs(phasors[i].u - uProbe);
      if (d < bestDiff) {
        bestDiff = d;
        probeIdx = i;
      }
    }

    const totalMag = Math.hypot(sumX, sumY);
    const cohWidth = Math.sqrt((3.0 * Math.PI * hbarEff) / 8.0);
    const stationaryCount = phasors.filter((p) => p.isStationaryZone).length;

    return {
      uCl,
      sMin,
      phasors,
      probeIdx,
      sumX,
      sumY,
      totalMag,
      cohWidth,
      stationaryCount,
    };
  }, [gGravity, hbarEff, uMax, nPaths, uProbe]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, W, H);

    // ─── 左側上：時空路徑家族 x_u(t) ───
    const px = 20;
    const py = 20;
    const pw = 420;
    const ph = 266;

    ctx.fillStyle = '#060e20';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px, py, pw, ph);

    const xRange = Math.max(2.0, uMax + 0.35);
    const toScreenT = (t: number) => px + 34 + t * (pw - 64);
    const toScreenX = (xVal: number) => py + ph * 0.52 - (xVal / xRange) * (ph * 0.42);

    // 座標軸
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.5)';
    ctx.beginPath();
    ctx.moveTo(toScreenT(0), toScreenX(0));
    ctx.lineTo(toScreenT(1), toScreenX(0));
    ctx.stroke();

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('1. 時空路徑家族 x_u(t) = 4u·t(1 − t)', px + 12, py + 20);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10.5px monospace';
    ctx.fillText(
      potential === 'free' ? 'V(x)=0 (古典極值: 直線 u*=0)' : 'V(x)=mgx (古典極值: 拋物線 u*=0.80)',
      px + 12,
      py + 36
    );

    // 繪製所有採樣路徑
    const probePhasor = sim.phasors[sim.probeIdx];
    sim.phasors.forEach((p, idx) => {
      const isProbe = idx === sim.probeIdx;
      if (isProbe) return; // 最後單獨畫探測路徑
      ctx.strokeStyle = phaseToColor(p.phaseRad, p.isStationaryZone ? 0.78 : 0.22);
      ctx.lineWidth = p.isStationaryZone ? 1.8 : 1.0;
      ctx.beginPath();
      for (let s = 0; s <= 32; s++) {
        const t = s / 32;
        const xVal = 4 * p.u * t * (1 - t);
        const sx = toScreenT(t);
        const sy = toScreenX(xVal);
        if (s === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    });

    // 繪製古典穩態路徑 (虛線亮白)
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    for (let s = 0; s <= 40; s++) {
      const t = s / 40;
      const xVal = 4 * sim.uCl * t * (1 - t);
      const sx = toScreenT(t);
      const sy = toScreenX(xVal);
      if (s === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // 繪製使用者焦點探測路徑 u_probe (琥珀色發光)
    if (probePhasor) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      for (let s = 0; s <= 40; s++) {
        const t = s / 40;
        const xVal = 4 * probePhasor.u * t * (1 - t);
        const sx = toScreenT(t);
        const sy = toScreenX(xVal);
        if (s === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // 起點 A 與終點 B 端點
    [0, 1].forEach((tEnd, i) => {
      const ex = toScreenT(tEnd);
      const ey = toScreenX(0);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(ex, ey, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = i === 0 ? 'left' : 'right';
      ctx.fillText(i === 0 ? 'A (0,0)' : 'B (T,0)', i === 0 ? ex + 7 : ex - 7, ey - 8);
    });
    ctx.textAlign = 'left';

    // ─── 左側下：作用量拋物線 S(u) 與穩態區間 ───
    const ax = 20;
    const ay = 300;
    const aw = 420;
    const ah = H - ay - 18;

    ctx.fillStyle = '#060e20';
    ctx.fillRect(ax, ay, aw, ah);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.strokeRect(ax, ay, aw, ah);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('2. 作用量拋物線 S(u)：δS = 0 處相位變化最緩慢', ax + 12, ay + 18);

    const sMaxPlot = Math.max(
      1.0,
      (8 / 3) * uMax * uMax + (2 / 3) * gGravity * uMax
    );
    const toPlotX = (u: number) => ax + 24 + ((u + uMax) / (2 * uMax)) * (aw - 48);
    const toPlotY = (sVal: number) =>
      ay + ah - 18 - ((sVal - sim.sMin) / (sMaxPlot - sim.sMin + 0.5)) * (ah - 46);

    // 標出穩態相位同調帶
    const cohLeft = Math.max(-uMax, sim.uCl - sim.cohWidth);
    const cohRight = Math.min(uMax, sim.uCl + sim.cohWidth);
    ctx.fillStyle = 'rgba(52, 211, 153, 0.14)';
    ctx.fillRect(
      toPlotX(cohLeft),
      ay + 26,
      Math.max(2, toPlotX(cohRight) - toPlotX(cohLeft)),
      ah - 42
    );

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const u = -uMax + (i / 80) * 2 * uMax;
      const sVal = (8 / 3) * u * u - (2 / 3) * gGravity * u;
      const sx = toPlotX(u);
      const sy = toPlotY(sVal);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();

    // 標示古典極值點
    const clPx = toPlotX(sim.uCl);
    const clPy = toPlotY(sim.sMin);
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(clPx, clPy, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // 標示探測點
    if (probePhasor) {
      const prPx = toPlotX(probePhasor.u);
      const prPy = toPlotY(probePhasor.action);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(prPx, prPy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.font = '10px monospace';
      ctx.fillText(
        `u=${probePhasor.u.toFixed(2)}, S/ħ=${(probePhasor.action / hbarEff).toFixed(1)} rad`,
        ax + 12,
        ay + ah - 6
      );
    }

    // ─── 右側：複數平面 Cornu / Euler 螺線相量疊加 ───
    const cxBox = 458;
    const cyBox = 20;
    const cw = W - cxBox - 20;
    const ch = H - 38;

    ctx.fillStyle = '#060e20';
    ctx.fillRect(cxBox, cyBox, cw, ch);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.strokeRect(cxBox, cyBox, cw, ch);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('3. 複數振幅相量總和 Σ e^{iS[x]/ħ} (Cornu 螺線)', cxBox + 14, cyBox + 22);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10.5px sans-serif';
    ctx.fillText('兩端偏離路徑高速旋轉捲成相消螺線，僅穩態區同向疊加為合向量 K', cxBox + 14, cyBox + 39);

    // 計算邊界框以自動置中縮放
    let minX = 0;
    let maxX = 0;
    let minY = 0;
    let maxY = 0;
    sim.phasors.forEach((p) => {
      if (p.cumX < minX) minX = p.cumX;
      if (p.cumX > maxX) maxX = p.cumX;
      if (p.cumY < minY) minY = p.cumY;
      if (p.cumY > maxY) maxY = p.cumY;
    });
    const spanX = Math.max(0.25, maxX - minX);
    const spanY = Math.max(0.25, maxY - minY);
    const plotAreaW = cw - 60;
    const plotAreaH = ch - 86;
    const scale = Math.min(plotAreaW / spanX, plotAreaH / spanY) * 0.85;
    const midX = 0.5 * (minX + maxX);
    const midY = 0.5 * (minY + maxY);
    const originCenterX = cxBox + cw * 0.5;
    const originCenterY = cyBox + 52 + plotAreaH * 0.5;

    const toCpxX = (vx: number) => originCenterX + (vx - midX) * scale;
    const toCpxY = (vy: number) => originCenterY - (vy - midY) * scale;

    // 繪製複數原點十字輔助線
    const ox = toCpxX(0);
    const oy = toCpxY(0);
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cxBox + 16, oy);
    ctx.lineTo(cxBox + cw - 16, oy);
    ctx.moveTo(ox, cyBox + 50);
    ctx.lineTo(ox, cyBox + ch - 16);
    ctx.stroke();

    // 繪製首尾相接的相量箭頭鏈
    let prevX = 0;
    let prevY = 0;
    sim.phasors.forEach((p, idx) => {
      const sx1 = toCpxX(prevX);
      const sy1 = toCpxY(prevY);
      const sx2 = toCpxX(p.cumX);
      const sy2 = toCpxY(p.cumY);
      const isProbe = idx === sim.probeIdx;

      ctx.strokeStyle = isProbe
        ? '#fbbf24'
        : phaseToColor(p.phaseRad, p.isStationaryZone ? 0.95 : 0.65);
      ctx.lineWidth = isProbe ? 4.0 : p.isStationaryZone ? 2.6 : 1.7;
      ctx.beginPath();
      ctx.moveTo(sx1, sy1);
      ctx.lineTo(sx2, sy2);
      ctx.stroke();

      // 小箭頭頭部
      if (nPaths <= 95 || isProbe) {
        const ang = Math.atan2(sy2 - sy1, sx2 - sx1);
        const headLen = isProbe ? 8 : Math.min(6, Math.hypot(sx2 - sx1, sy2 - sy1) * 0.45);
        if (headLen > 2) {
          ctx.beginPath();
          ctx.moveTo(sx2, sy2);
          ctx.lineTo(sx2 - headLen * Math.cos(ang - 0.45), sy2 - headLen * Math.sin(ang - 0.45));
          ctx.moveTo(sx2, sy2);
          ctx.lineTo(sx2 - headLen * Math.cos(ang + 0.45), sy2 - headLen * Math.sin(ang + 0.45));
          ctx.stroke();
        }
      }

      if (isProbe) {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(0.5 * (sx1 + sx2), 0.5 * (sy1 + sy2), 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      prevX = p.cumX;
      prevY = p.cumY;
    });

    // 繪製總和結果向量 K (從起點 (0,0) 指向總和末端)
    const endPxX = toCpxX(sim.sumX);
    const endPxY = toCpxY(sim.sumY);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(endPxX, endPxY);
    ctx.stroke();

    const kAng = Math.atan2(endPxY - oy, endPxX - ox);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(endPxX, endPxY);
    ctx.lineTo(endPxX - 11 * Math.cos(kAng - 0.38), endPxY - 11 * Math.sin(kAng - 0.38));
    ctx.lineTo(endPxX - 11 * Math.cos(kAng + 0.38), endPxY - 11 * Math.sin(kAng + 0.38));
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 11.5px monospace';
    ctx.fillText(`|K| = ${sim.totalMag.toFixed(3)}`, cxBox + 14, cyBox + ch - 12);
    ctx.fillStyle = '#34d399';
    ctx.textAlign = 'right';
    ctx.fillText(
      `同相貢獻路徑: ${sim.stationaryCount} / ${nPaths} 條`,
      cxBox + cw - 14,
      cyBox + ch - 12
    );
    ctx.textAlign = 'left';
  }, [sim, potential, gGravity, hbarEff, uMax, nPaths]);

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* 標題與狀態列 */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              費曼路徑積分與穩態相位相量實驗室
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              觀察有效 ħ_eff 如何把量子相干擴散收斂為古典最小作用量 δS = 0 的唯一軌道
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              hbarEff >= 0.8
                ? 'border-sky-500/45 bg-sky-950/60 text-sky-300'
                : hbarEff >= 0.15
                  ? 'border-amber-500/45 bg-amber-950/60 text-amber-300'
                  : 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
            }`}
          >
            {hbarEff >= 0.8
              ? '深量子區：寬廣路徑同相干涉'
              : hbarEff >= 0.15
                ? '半經典過渡區：螺線開始收束'
                : '古典極限：非穩態路徑劇烈相消'}
          </span>
        </div>

        {/* 預設按鈕與位能切換 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setHbarEff(1.6)}
            className="rounded-lg border border-sky-600/40 bg-sky-950/40 px-2.5 py-1.5 font-medium text-sky-300 hover:bg-sky-900/50"
          >
            微觀量子區 (ħ = 1.60)
          </button>
          <button
            type="button"
            onClick={() => setHbarEff(0.25)}
            className="rounded-lg border border-amber-600/40 bg-amber-950/40 px-2.5 py-1.5 font-medium text-amber-300 hover:bg-amber-900/50"
          >
            半經典區 (ħ = 0.25)
          </button>
          <button
            type="button"
            onClick={() => setHbarEff(0.05)}
            className="rounded-lg border border-emerald-600/40 bg-emerald-950/40 px-2.5 py-1.5 font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            宏觀古典極限 (ħ = 0.05)
          </button>

          <button
            type="button"
            onClick={() => {
              const next = potential === 'free' ? 'gravity' : 'free';
              setPotential(next);
              setUProbe(next === 'gravity' ? 0.8 : 0.0);
            }}
            className={`rounded-lg border px-2.5 py-1.5 font-semibold transition ${
              potential === 'gravity'
                ? 'border-purple-500/50 bg-purple-950/50 text-purple-300'
                : 'border-cyan-500/50 bg-cyan-950/50 text-cyan-300'
            }`}
          >
            {potential === 'free'
              ? '場域：自由粒子 (V = 0)'
              : '場域：均勻重力拋體 (V = mgx)'}
          </button>
        </div>
      </div>

      {/* 主畫布 */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
        <canvas
          ref={canvasRef}
          width={920}
          height={430}
          className="block w-full h-auto rounded-lg"
        />
      </div>

      {/* 指標卡片 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">合振幅大小 |K|</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-cyan-300">
            {sim.totalMag.toFixed(3)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">古典穩態極值 u*</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {uClassical.toFixed(2)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">同相寬度 Δu_coh</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            ±{sim.cohWidth.toFixed(2)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">焦點路徑作用量 S</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {(sim.phasors[sim.probeIdx]?.action ?? 0).toFixed(2)}
          </div>
        </div>
      </div>

      {/* 互動滑桿 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">有效量子尺度 ħ_eff</span>
            <span className="font-mono font-bold text-cyan-300">{hbarEff.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.04}
            max={2.0}
            step={0.02}
            value={hbarEff}
            onChange={(e) => setHbarEff(parseFloat(e.target.value))}
            className="mt-2 w-full accent-cyan-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.04 (古典)</span>
            <span>2.00 (強量子)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">焦點探測路徑 u_probe</span>
            <span className="font-mono font-bold text-amber-300">{uProbe.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={-uMax}
            max={uMax}
            step={0.05}
            value={Math.max(-uMax, Math.min(uMax, uProbe))}
            onChange={(e) => setUProbe(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>−{uMax.toFixed(1)}</span>
            <span>追蹤單一箭頭</span>
            <span>+{uMax.toFixed(1)}</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">路徑彎曲探索寬度 u_max</span>
            <span className="font-mono font-bold text-emerald-300">±{uMax.toFixed(1)}</span>
          </div>
          <input
            type="range"
            min={0.8}
            max={2.4}
            step={0.1}
            value={uMax}
            onChange={(e) => setUMax(parseFloat(e.target.value))}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.8 (窄域)</span>
            <span>2.4 (廣域探索)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">離散路徑取樣數 N</span>
            <span className="font-mono font-bold text-sky-300">{nPaths} 條</span>
          </div>
          <input
            type="range"
            min={25}
            max={141}
            step={4}
            value={nPaths}
            onChange={(e) => setNPaths(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-sky-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>25 條</span>
            <span>141 條</span>
          </div>
        </div>
      </div>

      {/* 模型簡化邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：本實驗以單參數拋物形變路徑家族 x_u(t) = 4u·t(1 − t) 擷取一維泛函空間的主要剖面，藉以精確解析展示穩態相位與 Cornu 螺線自相干涉機構；真實時間切片費曼路徑積分則對無窮維連續但處處不可微之全體路徑空間進行泛函積分並附帶正規化因子 A_N。
        </p>
      </div>
    </div>
  );
};
