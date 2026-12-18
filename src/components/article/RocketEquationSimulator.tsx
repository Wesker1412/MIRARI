import React, { useMemo, useState } from 'react';

const G0 = 9.80665;

export const RocketEquationSimulator: React.FC = () => {
  const [isp, setIsp] = useState<number>(300);
  const [deltaV, setDeltaV] = useState<number>(9.4);

  const ve = isp * G0;
  const massRatio = Math.exp((deltaV * 1000) / ve);
  const propPct = (1 - 1 / massRatio) * 100;
  const dryPct = 100 - propPct;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const dv = (i / 60) * 12;
      const mr = Math.min(40, Math.exp((dv * 1000) / ve));
      const x = 48 + (dv / 12) * 310;
      const y = 175 - ((mr - 1) / 39) * 145;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [ve]);

  const curX = 48 + (deltaV / 12) * 310;
  const curY = 175 - ((Math.min(40, massRatio) - 1) / 39) * 145;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">齊奧爾科夫斯基火箭方程模擬器（理想單級）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => { setIsp(300); setDeltaV(9.4); }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
          >
            煤油/液氧 300 s · 9.4 km/s
          </button>
          <button
            type="button"
            onClick={() => { setIsp(450); setDeltaV(9.4); }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
          >
            液氫/液氧 450 s · 9.4 km/s
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>比衝 I_sp</span>
            <span className="font-mono font-semibold">{isp} s（v_e = {ve.toFixed(1)} m/s）</span>
          </span>
          <input
            type="range"
            min={200}
            max={480}
            step={10}
            value={isp}
            onChange={(e) => setIsp(Number(e.target.value))}
            className="w-full accent-indigo-600"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>目標速度增量 Δv</span>
            <span className="font-mono font-semibold">{deltaV.toFixed(1)} km/s</span>
          </span>
          <input
            type="range"
            min={1.0}
            max={12.0}
            step={0.2}
            value={deltaV}
            onChange={(e) => setDeltaV(Number(e.target.value))}
            className="w-full accent-indigo-600"
          />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">質量比 m₀ / m_f</div>
          <div className="font-mono text-lg font-bold text-indigo-700">{massRatio.toFixed(3)}</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">推進劑占比</div>
          <div className="font-mono text-lg font-bold text-amber-600">{propPct.toFixed(1)}%</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">乾重＋酬載占比</div>
          <div className="font-mono text-lg font-bold text-emerald-700">{dryPct.toFixed(1)}%</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="48" y1="175" x2="358" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <path d={curvePath} fill="none" stroke="#4f46e5" strokeWidth="2.5" />
        <circle cx={curX} cy={curY} r="5" fill="#d97706" stroke="#ffffff" strokeWidth="1.5" />
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">目標速度增量 Δv (km/s)</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">質量比 m₀/m_f（上限 40）</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">0</text>
        <text x="203" y="188" textAnchor="middle" fontSize="10" fill="#64748b">6</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">12</text>
        <text x="42" y="178" textAnchor="end" fontSize="10" fill="#64748b">1</text>
        <text x="42" y="34" textAnchor="end" fontSize="10" fill="#64748b">40</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：此為忽略重力與大氣阻力的理想單級模型（g₀ = 9.80665 m/s²）。當質量比超過 40 時，曲線於圖頂截平顯示，上方讀數仍顯示精確值。
      </p>
    </div>
  );
};
