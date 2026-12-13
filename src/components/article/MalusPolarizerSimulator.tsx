import React, { useMemo, useState } from 'react';

export const MalusPolarizerSimulator: React.FC = () => {
  const [alphaDeg, setAlphaDeg] = useState<number>(45);

  const rad = (alphaDeg * Math.PI) / 180;
  const i2Pct = Math.pow(Math.cos(rad), 2) * 100;
  const i3Pct = Math.pow(Math.cos(rad), 2) * Math.pow(Math.sin(rad), 2) * 100;

  const w = 440;
  const h = 195;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxPct = 30;

  const toX = (deg: number) => padL + (deg / 90) * plotW;
  const toY = (pct: number) => padT + (1 - pct / maxPct) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const deg = (i / 60) * 90;
      const r = (deg * Math.PI) / 180;
      const pct = Math.pow(Math.cos(r), 2) * Math.pow(Math.sin(r), 2) * 100;
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(deg).toFixed(1)},${toY(pct).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            馬呂斯定律與三片理想偏振片透射模擬器（P1 = 0°、P3 = 90°）
          </h4>
          <p className="text-xs text-slate-400">
            相對於進入 P2 之線偏振光強 I₁：I₃ / I₁ = cos²α · sin²α = (1/4) sin²(2α)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setAlphaDeg(0)}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            0° 完全消光
          </button>
          <button
            type="button"
            onClick={() => setAlphaDeg(30)}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            30° 中間角
          </button>
          <button
            type="button"
            onClick={() => setAlphaDeg(45)}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            45° 最大透射 (25%)
          </button>
          <button
            type="button"
            onClick={() => setAlphaDeg(90)}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            90° 完全消光
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 10, 20, 25, 30].map((tick) => (
            <g key={tick}>
              <line x1={padL} y1={toY(tick)} x2={w - padR} y2={toY(tick)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(tick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {tick}%
              </text>
            </g>
          ))}
          <path d={curvePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(alphaDeg)} cy={toY(i3Pct)} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            中間偏振片 P2 夾角 α (0° – 90°，45° 達最大值 25.00%)
          </text>
        </svg>
      </div>

      <div className="mt-4">
        <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">中間偏振片 P2 角度 α</span>
            <span className="font-mono text-amber-300">{alphaDeg}°</span>
          </div>
          <input
            type="range"
            min={0}
            max={90}
            step={1}
            value={alphaDeg}
            onChange={(e) => setAlphaDeg(parseInt(e.target.value, 10))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">通過 P2 光強 I₂ / I₁</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{i2Pct.toFixed(2)}%</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">通過 P3 光強 I₃ / I₁</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{i3Pct.toFixed(2)}%</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">相對非偏振光 I₃ / I₀</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">{(i3Pct / 2).toFixed(2)}%</div>
        </div>
      </div>
    </div>
  );
};

export default MalusPolarizerSimulator;
