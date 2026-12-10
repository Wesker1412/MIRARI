import React, { useMemo, useState } from 'react';

export const PoiseuilleFlowSimulator: React.FC = () => {
  const [rRatio, setRRatio] = useState<number>(1.0);
  const [dpRatio, setDpRatio] = useState<number>(1.0);

  const flowPct = Math.pow(rRatio, 4) * dpRatio * 100;
  const resistanceMult = 1 / Math.pow(rRatio, 4);

  const w = 440;
  const h = 195;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const minR = 0.4;
  const maxR = 1.25;
  const maxFlowPct = 260;

  const toX = (r: number) => padL + ((r - minR) / (maxR - minR)) * plotW;
  const toY = (q: number) => padT + (1 - Math.min(maxFlowPct, q) / maxFlowPct) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const r = minR + (i / 60) * (maxR - minR);
      const q = Math.pow(r, 4) * dpRatio * 100;
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(r).toFixed(1)},${toY(q).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [dpRatio]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            泊肅葉定律與 r⁴ 層流阻力模擬器（理想剛性圓管牛頓流體）
          </h4>
          <p className="text-xs text-slate-400">
            Q/Q₀ = (r/r₀)⁴ · (ΔP/ΔP₀) · 阻力比 R/R₀ = (r/r₀)⁻⁴
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setRRatio(0.5);
              setDpRatio(1.0);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            半徑縮窄 50% (0.50)
          </button>
          <button
            type="button"
            onClick={() => {
              setRRatio(0.8);
              setDpRatio(1.0);
            }}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            縮窄 20% (0.80)
          </button>
          <button
            type="button"
            onClick={() => {
              setRRatio(1.0);
              setDpRatio(1.0);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            基準管徑 (1.00)
          </button>
          <button
            type="button"
            onClick={() => {
              setRRatio(1.2);
              setDpRatio(1.0);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            擴張 20% (1.20)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 50, 100, 150, 200, 250].map((tick) => (
            <g key={tick}>
              <line x1={padL} y1={toY(tick)} x2={w - padR} y2={toY(tick)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(tick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {tick}%
              </text>
            </g>
          ))}
          <path d={curvePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(rRatio)} cy={toY(flowPct)} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            相對半徑 r / r₀ (0.40 – 1.25，曲線呈四次方陡升)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">相對內半徑 r / r₀</span>
            <span className="font-mono text-sky-400">{rRatio.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.4}
            max={1.25}
            step={0.05}
            value={rRatio}
            onChange={(e) => setRRatio(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">相對驅動壓差 ΔP / ΔP₀</span>
            <span className="font-mono text-amber-300">{dpRatio.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.1}
            value={dpRatio}
            onChange={(e) => setDpRatio(parseFloat(e.target.value))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">相對流量 Q / Q₀</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{flowPct.toFixed(2)}%</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">相對流阻 R / R₀</div>
          <div className="font-mono text-sm font-semibold text-rose-400">{resistanceMult.toFixed(2)}×</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">截面積比 A / A₀</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {(rRatio * rRatio * 100).toFixed(1)}%
          </div>
        </div>
      </div>
    </div>
  );
};

export default PoiseuilleFlowSimulator;
