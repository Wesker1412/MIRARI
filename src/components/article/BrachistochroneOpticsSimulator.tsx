import React, { useState, useEffect, useRef, useMemo } from 'react';

type SimMode = 'race' | 'tautochrone';

interface SamplePoint {
  x: number;
  y: number;
  t: number;
  v: number;
  thetaRad: number;
}

interface TrackSolution {
  id: 'cycloid' | 'power' | 'circle' | 'line';
  label: string;
  color: string;
  totalTime: number;
  samples: SamplePoint[];
}

const G = 9.81;
const YB = 1.0;

function solveCycloidParams(xb: number, yb: number): { R: number; phiB: number } {
  const targetRatio = xb / yb;
  let lo = 1e-4;
  let hi = 2 * Math.PI - 1e-4;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    const denom = 1 - Math.cos(mid);
    const ratio = denom > 1e-12 ? (mid - Math.sin(mid)) / denom : 0;
    if (ratio < targetRatio) lo = mid;
    else hi = mid;
  }
  const phiB = 0.5 * (lo + hi);
  const R = yb / (1 - Math.cos(phiB));
  return { R, phiB };
}

function buildCycloidTrack(xb: number, yb: number, nSteps = 220): TrackSolution {
  const { R, phiB } = solveCycloidParams(xb, yb);
  const samples: SamplePoint[] = [];
  const scaleT = Math.sqrt(R / G);
  for (let i = 0; i <= nSteps; i++) {
    const phi = (i / nSteps) * phiB;
    const x = R * (phi - Math.sin(phi));
    const y = R * (1 - Math.cos(phi));
    const t = phi * scaleT;
    const v = Math.sqrt(Math.max(0, 2 * G * y));
    const thetaRad = phi / 2;
    samples.push({ x, y, t, v, thetaRad });
  }
  return {
    id: 'cycloid',
    label: '解析擺線 (最速降線)',
    color: '#34d399',
    totalTime: phiB * scaleT,
    samples,
  };
}

function buildLineTrack(xb: number, yb: number, nSteps = 140): TrackSolution {
  const L = Math.hypot(xb, yb);
  const totalTime = Math.sqrt((2 * L * L) / (G * yb));
  const thetaRad = Math.atan2(xb, yb);
  const samples: SamplePoint[] = [];
  for (let i = 0; i <= nSteps; i++) {
    const frac = i / nSteps;
    const t = frac * totalTime;
    const sFrac = frac * frac;
    const x = xb * sFrac;
    const y = yb * sFrac;
    const v = Math.sqrt(Math.max(0, 2 * G * y));
    samples.push({ x, y, t, v, thetaRad });
  }
  return {
    id: 'line',
    label: '直線斜面',
    color: '#94a3b8',
    totalTime,
    samples,
  };
}

function buildCircleTrack(xb: number, yb: number, nSteps = 200): TrackSolution {
  // 圓心位於 x = xb, 經過 (0,0) 與最低點 (xb, yb)
  const Rc = (xb * xb + yb * yb) / (2 * yb);
  const yc = yb - Rc;
  const alphaStart = Math.atan2(-xb, Rc); // 與垂直線夾角（負值）
  const samples: SamplePoint[] = [];
  let tAcc = 0;
  let prevX = 0;
  let prevY = 0;

  const evalSub = 6;
  const totalSubs = nSteps * evalSub;
  for (let k = 0; k <= totalSubs; k++) {
    const alpha = alphaStart * (1 - k / totalSubs);
    const x = xb + Rc * Math.sin(alpha);
    const y = yc + Rc * Math.cos(alpha);
    if (k > 0) {
      const ds = Math.hypot(x - prevX, y - prevY);
      const yMid = 0.5 * (y + prevY);
      const vMid = Math.sqrt(Math.max(1e-7, 2 * G * yMid));
      tAcc += ds / vMid;
    }
    if (k % evalSub === 0) {
      const thetaRad = Math.PI / 2 - Math.abs(alpha);
      samples.push({
        x,
        y,
        t: tAcc,
        v: Math.sqrt(Math.max(0, 2 * G * y)),
        thetaRad,
      });
    }
    prevX = x;
    prevY = y;
  }

  return {
    id: 'circle',
    label: '圓弧軌道',
    color: '#38bdf8',
    totalTime: tAcc,
    samples,
  };
}

function buildPowerTrack(
  xb: number,
  yb: number,
  p: number,
  nSteps = 220
): TrackSolution {
  // 使用無奇異點參數化並以複合中點法積分 dt = ds / sqrt(2gy)
  const samples: SamplePoint[] = [];
  const sub = 6;
  const totalSubs = nSteps * sub;
  let tAcc = 0;
  let prevX = 0;
  let prevY = 0;

  const evalXY = (uFrac: number) => {
    const x = xb * uFrac;
    const y = yb * Math.pow(uFrac, p);
    return { x, y };
  };

  for (let k = 0; k <= totalSubs; k++) {
    const w = k / totalSubs;
    // w^gamma 密度聚集於 x=0 附近以確保低速起點精度
    const uFrac = Math.pow(w, p < 1 ? 2.0 : 1.0 / (1.0 - p / 2.0));
    const { x, y } = evalXY(uFrac);
    if (k > 0) {
      const wPrev = (k - 0.5) / totalSubs;
      const uMid = Math.pow(wPrev, p < 1 ? 2.0 : 1.0 / (1.0 - p / 2.0));
      const { y: yMidRaw } = evalXY(uMid);
      const ds = Math.hypot(x - prevX, y - prevY);
      const vMid = Math.sqrt(Math.max(1e-8, 2 * G * yMidRaw));
      tAcc += ds / vMid;
    }
    if (k % sub === 0) {
      const dydx =
        uFrac > 1e-6 ? (p * yb * Math.pow(uFrac, p - 1)) / xb : p < 1 ? 1e4 : 0;
      const thetaRad = Math.atan2(1, Math.max(0, dydx));
      samples.push({
        x,
        y,
        t: tAcc,
        v: Math.sqrt(Math.max(0, 2 * G * y)),
        thetaRad,
      });
    }
    prevX = x;
    prevY = y;
  }

  return {
    id: 'power',
    label: `冪次軌道 y∝x^(${p.toFixed(2)})`,
    color: '#fbbf24',
    totalTime: tAcc,
    samples,
  };
}

function interpolateTrackAtTime(track: TrackSolution, tQuery: number): SamplePoint {
  const { samples } = track;
  if (tQuery <= 0) return samples[0];
  if (tQuery >= track.totalTime) return samples[samples.length - 1];

  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= tQuery) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const dt = Math.max(1e-9, b.t - a.t);
  const f = (tQuery - a.t) / dt;
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    t: tQuery,
    v: a.v + (b.v - a.v) * f,
    thetaRad: a.thetaRad + (b.thetaRad - a.thetaRad) * f,
  };
}

export const BrachistochroneOpticsSimulator: React.FC = () => {
  const [mode, setMode] = useState<SimMode>('race');
  const [xbRatio, setXbRatio] = useState<number>(2.4);
  const [powerExp, setPowerExp] = useState<number>(0.45);
  const [showOpticalLayers, setShowOpticalLayers] = useState<boolean>(true);
  const [customPhiDeg, setCustomPhiDeg] = useState<number>(48);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [timeProgress, setTimeProgress] = useState<number>(0.84); // 0..1 相對最慢軌或比賽階段

  const canvasRef = useRef<HTMLCanvasElement>(null);

  const tracks = useMemo(() => {
    const cycloid = buildCycloidTrack(xbRatio, YB);
    const power = buildPowerTrack(xbRatio, YB, powerExp);
    const circle = buildCircleTrack(xbRatio, YB);
    const line = buildLineTrack(xbRatio, YB);
    return [cycloid, power, circle, line];
  }, [xbRatio, powerExp]);

  const maxRaceTime = useMemo(
    () => Math.max(...tracks.map((tr) => tr.totalTime)),
    [tracks]
  );

  // 等時性模式固定擺線半徑 R = 0.55 m
  const tautR = 0.55;
  const tautPeriodHalf = useMemo(() => Math.PI * Math.sqrt(tautR / G), [tautR]);

  const currentSimTime = useMemo(() => {
    if (mode === 'race') return timeProgress * maxRaceTime;
    return timeProgress * tautPeriodHalf;
  }, [mode, timeProgress, maxRaceTime, tautPeriodHalf]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      setTimeProgress((prev) => {
        const duration = mode === 'race' ? maxRaceTime : tautPeriodHalf;
        const next = prev + (dt * 0.72) / duration;
        if (next >= 1.0) {
          setIsPlaying(false);
          return 1.0;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, mode, maxRaceTime, tautPeriodHalf]);

  // 繪製主畫布
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    if (mode === 'race') {
      const { R } = solveCycloidParams(xbRatio, YB);
      const maxDipY = Math.max(YB, 2 * R);
      const padL = 56;
      const padR = 36;
      const padT = 56;
      const padB = 46;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const scale = Math.min(plotW / xbRatio, plotH / maxDipY);
      const originX = padL + (plotW - xbRatio * scale) * 0.5;
      const originY = padT;

      const toPx = (x: number, y: number) => ({
        px: originX + x * scale,
        py: originY + y * scale,
      });

      // 光學分層折射率背景 n(y) ∝ 1 / sqrt(2gy)
      if (showOpticalLayers) {
        const layers = 18;
        const layerH = (maxDipY * scale) / layers;
        for (let i = 0; i < layers; i++) {
          const yMid = ((i + 0.5) / layers) * maxDipY;
          const density = Math.min(1, 0.22 / Math.sqrt(Math.max(0.03, yMid)));
          ctx.fillStyle = `rgba(56, 189, 248, ${(0.04 + 0.22 * density).toFixed(3)})`;
          ctx.fillRect(originX - 18, originY + i * layerH, xbRatio * scale + 36, layerH + 0.5);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(originX - 18, originY + i * layerH);
          ctx.lineTo(originX + xbRatio * scale + 18, originY + i * layerH);
          ctx.stroke();
        }
        ctx.fillStyle = '#7dd3fc';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('光學等效介質：高折射率慢速層 n(y) ∝ 1/√(2gy)', originX - 12, originY + 14);
        ctx.fillText('深處低折射率高速層（法線偏折加速）', originX - 12, originY + maxDipY * scale - 6);
      }

      // 終點水平參考線 y = Y_B
      const bPt = toPx(xbRatio, YB);
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.35)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(originX - 16, bPt.py);
      ctx.lineTo(bPt.px + 16, bPt.py);
      ctx.stroke();
      ctx.setLineDash([]);

      // 繪製四條軌道
      tracks.forEach((track) => {
        ctx.strokeStyle = track.color;
        ctx.lineWidth = track.id === 'cycloid' ? 3.2 : 2.0;
        ctx.beginPath();
        track.samples.forEach((pt, idx) => {
          const { px, py } = toPx(pt.x, pt.y);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      });

      // 起點 A 與終點 B 標記
      const aPt = toPx(0, 0);
      [
        { pt: aPt, label: '起點 A (0, 0)' },
        { pt: bPt, label: `終點 B (${xbRatio.toFixed(1)}m, ${YB.toFixed(1)}m)` },
      ].forEach(({ pt, label }) => {
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(pt.px, pt.py, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, pt.px, pt.py - 10);
      });

      // 繪製移動鋼珠與擺線司乃耳法線角度
      tracks.forEach((track) => {
        const st = interpolateTrackAtTime(track, currentSimTime);
        const { px, py } = toPx(st.x, st.y);

        if (track.id === 'cycloid' && showOpticalLayers && st.y > 0.02) {
          // 垂直法線
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(px, py - 24);
          ctx.lineTo(px, py + 24);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        ctx.fillStyle = track.color;
        ctx.beginPath();
        ctx.arc(px, py, track.id === 'cycloid' ? 7.5 : 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });

      // 標題與右上司乃耳不變量讀數
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('四軌競速實驗室：費馬最小時間光學類比 × 變分最速降線', 16, 24);

      const cycState = interpolateTrackAtTime(tracks[0], currentSimTime);
      const snellConst =
        cycState.v > 1e-4
          ? Math.sin(cycState.thetaRad) / cycState.v
          : 1 / (2 * Math.sqrt(G * R));
      ctx.fillStyle = '#a7f3d0';
      ctx.font = '11px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(
        `擺線司乃耳不變量 sinθ / v = ${snellConst.toFixed(4)} s/m`,
        W - 16,
        24
      );
    } else {
      // 等時性模式 (Tautochrone)：三顆球由不同高度沿同一條倒擺線滑到底點 φ = π
      const padL = 56;
      const padR = 56;
      const padT = 62;
      const padB = 46;
      const totalSpanX = Math.PI * tautR; // 半擺線寬度
      const totalSpanY = 2 * tautR;
      const scale = Math.min((W - padL - padR) / totalSpanX, (H - padT - padB) / totalSpanY);
      const originX = padL + ((W - padL - padR) - totalSpanX * scale) * 0.5;
      const originY = padT;

      const toPx = (phi: number) => ({
        px: originX + tautR * (phi - Math.sin(phi)) * scale,
        py: originY + tautR * (1 - Math.cos(phi)) * scale,
      });

      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('擺線等時性（Tautochrone）驗證：不同高度同時釋放，同時撞線', 16, 24);
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '11px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`理論半週期 T = π√(R/g) = ${tautPeriodHalf.toFixed(3)} s`, W - 16, 24);

      // 繪製倒擺線軌道 (φ: 0 .. π)
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      for (let i = 0; i <= 160; i++) {
        const phi = (i / 160) * Math.PI;
        const { px, py } = toPx(phi);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // 最低點終點標記 φ = π
      const bot = toPx(Math.PI);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(bot.px, bot.py, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('最低點匯聚終點 (φ = π)', bot.px, bot.py + 22);

      // 三顆不同釋放角 φ0 的小球：依擺線簡諧等時方程 cos(φ/2) = cos(φ0/2) * cos(t * sqrt(g/4R)) 演化
      const releases = [
        { label: `自訂高點 (${customPhiDeg}°)`, phi0: (customPhiDeg * Math.PI) / 180, color: '#fbbf24' },
        { label: '中段釋放 (85°)', phi0: (85 * Math.PI) / 180, color: '#38bdf8' },
        { label: '低段近底 (130°)', phi0: (130 * Math.PI) / 180, color: '#f472b6' },
      ];
      const omega = Math.sqrt(G / (4 * tautR));

      releases.forEach((rel, idx) => {
        const startPt = toPx(rel.phi0);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.arc(startPt.px, startPt.py, 4, 0, Math.PI * 2);
        ctx.fill();

        const arg = Math.min(Math.PI / 2, omega * currentSimTime);
        const cosHalf = Math.cos(rel.phi0 / 2) * Math.cos(arg);
        const phiNow = 2 * Math.acos(Math.min(1, Math.max(0, cosHalf)));
        const curPt = toPx(phiNow);

        ctx.fillStyle = rel.color;
        ctx.beginPath();
        ctx.arc(curPt.px, curPt.py, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = rel.color;
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(rel.label, startPt.px + 12, startPt.py - 4 + idx * 2);
      });
    }
  }, [
    mode,
    tracks,
    xbRatio,
    showOpticalLayers,
    currentSimTime,
    customPhiDeg,
    tautR,
    tautPeriodHalf,
  ]);

  const cycloidTime = tracks[0].totalTime;
  const lineTime = tracks[3].totalTime;
  const speedUpPct = ((lineTime - cycloidTime) / lineTime) * 100;

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* 標題與模式切換 */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              最速降線與費馬最小時間變分實驗室
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              同場實測直線、圓弧、可調冪次軌道與解析擺線之無摩擦滑降時間，並檢驗連續折射類比與擺線等時性
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center self-start rounded-full border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-300">
            {mode === 'race'
              ? `擺線比直線快 ${speedUpPct.toFixed(1)}%`
              : `等時匯聚 T = ${tautPeriodHalf.toFixed(3)} s`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('race');
              setIsPlaying(false);
              setTimeProgress(0.84);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === 'race'
                ? 'bg-cyan-600 text-white shadow-sm ring-1 ring-cyan-400/50'
                : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            四軌競速 × 光學折射層
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('tautochrone');
              setIsPlaying(false);
              setTimeProgress(0.78);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === 'tautochrone'
                ? 'bg-emerald-600 text-white shadow-sm ring-1 ring-emerald-400/50'
                : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            擺線等時性 (Tautochrone)
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isPlaying && timeProgress >= 0.99) setTimeProgress(0);
              setIsPlaying((p) => !p);
            }}
            className="rounded-lg border border-amber-500/45 bg-amber-950/50 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-900/50"
          >
            {isPlaying ? '⏸ 暫停滑降' : timeProgress >= 0.99 ? '↺ 重新出發競速' : '▶ 播放滑降'}
          </button>

          {mode === 'race' && (
            <button
              type="button"
              onClick={() => setShowOpticalLayers((v) => !v)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                showOpticalLayers
                  ? 'border-sky-500/50 bg-sky-950/50 text-sky-300'
                  : 'border-slate-700 bg-slate-950 text-slate-400'
              }`}
            >
              {showOpticalLayers ? '光學折射層：開啟' : '光學折射層：隱藏'}
            </button>
          )}
        </div>
      </div>

      {/* 主畫布 */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
        <canvas
          ref={canvasRef}
          width={920}
          height={410}
          className="block w-full h-auto rounded-lg"
        />
      </div>

      {/* 四軌時間讀數卡片 */}
      {mode === 'race' && (
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {tracks.map((tr) => (
            <div
              key={tr.id}
              className="rounded-xl border border-slate-800 bg-slate-950/75 p-3"
            >
              <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: tr.color }}
                />
                <span className="truncate">{tr.label}</span>
              </div>
              <div className="mt-1 font-mono text-sm sm:text-base font-bold text-slate-100">
                {tr.totalTime.toFixed(4)} s
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 互動滑桿 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">時間軸進度 t</span>
            <span className="font-mono font-bold text-cyan-300">
              {currentSimTime.toFixed(3)} s
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={timeProgress}
            onChange={(e) => {
              setIsPlaying(false);
              setTimeProgress(parseFloat(e.target.value));
            }}
            className="mt-2 w-full accent-cyan-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>t = 0 (釋放)</span>
            <span>抵達終點</span>
          </div>
        </div>

        {mode === 'race' ? (
          <>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">終點水平跨距 X_B / Y_B</span>
                <span className="font-mono font-bold text-emerald-300">
                  {xbRatio.toFixed(2)} : 1
                </span>
              </div>
              <input
                type="range"
                min={1.15}
                max={3.6}
                step={0.05}
                value={xbRatio}
                onChange={(e) => setXbRatio(parseFloat(e.target.value))}
                className="mt-2 w-full accent-emerald-500"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                <span>1.15 (單調下降)</span>
                <span>&gt;1.57 先深潛再回升</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">冪次軌道指數 p</span>
                <span className="font-mono font-bold text-amber-300">
                  p = {powerExp.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0.25}
                max={1.75}
                step={0.05}
                value={powerExp}
                onChange={(e) => setPowerExp(parseFloat(e.target.value))}
                className="mt-2 w-full accent-amber-500"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                <span>0.25 (極陡俯衝)</span>
                <span>1.0 (退化為直線)</span>
                <span>1.75</span>
              </div>
            </div>
          </>
        ) : (
          <div className="sm:col-span-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">金色測試球釋放角度 φ₀</span>
              <span className="font-mono font-bold text-amber-300">
                {customPhiDeg}° (理論匯聚時間依然為 {tautPeriodHalf.toFixed(3)} s)
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={155}
              step={1}
              value={customPhiDeg}
              onChange={(e) => setCustomPhiDeg(parseInt(e.target.value, 10))}
              className="mt-2 w-full accent-amber-500"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-400">
              <span>15° (極高點遠距出發)</span>
              <span>90°</span>
              <span>155° (近谷底出發)</span>
            </div>
          </div>
        )}
      </div>

      {/* 簡化模型邊界聲明 */}
      <div className="mt-4 space-y-2 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-300">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] text-slate-400">
          模型簡化邊界註記：採理想無滑動摩擦之質點模型（未計入實心鋼珠滾動轉動慣量 2/5 mR² 與空氣阻力；若為均勻實心球無滑動純滾動，所有無摩擦理想時間皆等比例乘上 √(7/5) ≈ 1.183 倍，不改變最速降線幾何形狀）。圓弧與冪次軌道時間由無奇異點參數化之高密度複合中點積分求得。
        </p>
      </div>
    </div>
  );
};
