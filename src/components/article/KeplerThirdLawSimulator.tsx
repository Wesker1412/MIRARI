import React, { useMemo, useState } from 'react';

export const KeplerThirdLawSimulator: React.FC = () => {
  const [aAu, setAAu] = useState<number>(1.0);
  const [massSolar, setMassSolar] = useState<number>(1.0);

  const pYr = Math.sqrt(Math.pow(aAu, 3) / massSolar);
  const pDays = pYr * 365.25;

  const w = 440;
  const h = 195;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxA = 6.0;
  const maxP = Math.max(15, Math.sqrt(Math.pow(maxA, 3) / massSolar) * 1.05);

  const toX = (a: number) => padL + (a / maxA) * plotW;
  const toY = (p: number) => padT + (1 - p / maxP) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * maxA;
      const p = Math.sqrt(Math.pow(a, 3) / massSolar);
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(a).toFixed(1)},${toY(p).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [massSolar, maxP]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            克卜勒第三定律軌道週期模擬器（牛頓二體近似 M ≫ m）
          </h4>
          <p className="text-xs text-slate-400">
            P_yr = √(a_AU³ / (M / M☉)) · 1 yr = 365.25 d（忽略伴星質量與多體攝動）
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setAAu(0.052);
              setMassSolar(1.0);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            熱木星模型 (0.052 AU)
          </button>
          <button
            type="button"
            onClick={() => {
              setAAu(1.0);
              setMassSolar(1.0);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            地球 (1.000 AU)
          </button>
          <button
            type="button"
            onClick={() => {
              setAAu(1.524);
              setMassSolar(1.0);
            }}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            火星 (1.524 AU)
          </button>
          <button
            type="button"
            onClick={() => {
              setAAu(5.203);
              setMassSolar(1.0);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            木星 (5.203 AU)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const val = f * maxP;
            return (
              <g key={f}>
                <line x1={padL} y1={toY(val)} x2={w - padR} y2={toY(val)} stroke="#1e293b" />
                <text x={padL - 6} y={toY(val) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                  {val.toFixed(1)} yr
                </text>
              </g>
            );
          })}
          <path d={curvePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(aAu)} cy={toY(pYr)} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            軌道半長軸 a (0.05 – 6.00 AU，週期呈 a^(3/2) 成長)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">軌道半長軸 a</span>
            <span className="font-mono text-sky-400">{aAu.toFixed(3)} AU</span>
          </div>
          <input
            type="range"
            min={0.05}
            max={6.0}
            step={0.05}
            value={aAu}
            onChange={(e) => setAAu(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">母恆星質量 M</span>
            <span className="font-mono text-amber-300">{massSolar.toFixed(2)} M☉</span>
          </div>
          <input
            type="range"
            min={0.2}
            max={3.0}
            step={0.1}
            value={massSolar}
            onChange={(e) => setMassSolar(parseFloat(e.target.value))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">公轉週期 (年)</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{pYr.toFixed(3)} yr</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">公轉週期 (天)</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{pDays.toFixed(1)} d</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">平均軌道速度 (相對地球)</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {Math.sqrt(massSolar / aAu).toFixed(2)}×
          </div>
        </div>
      </div>
    </div>
  );
};

export default KeplerThirdLawSimulator;
