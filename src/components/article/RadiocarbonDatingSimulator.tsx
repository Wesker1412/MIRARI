import React, { useMemo, useState } from 'react';

const T_LIBBY = 5568;
const T_CAMBRIDGE = 5730;

export const RadiocarbonDatingSimulator: React.FC = () => {
  const [remainPct, setRemainPct] = useState<number>(25.0);

  const frac = Math.max(0.002, remainPct / 100);
  const ageLibby = Math.round((-T_LIBBY * Math.log(frac)) / Math.LN2);
  const ageCambridge = Math.round((-T_CAMBRIDGE * Math.log(frac)) / Math.LN2);

  const w = 440;
  const h = 195;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxAge = 55000;

  const toX = (age: number) => padL + (Math.min(maxAge, age) / maxAge) * plotW;
  const toY = (f: number) => padT + (1 - f) * plotH;

  const { libbyPath, camPath } = useMemo(() => {
    const lPts: string[] = [];
    const cPts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const t = (i / 60) * maxAge;
      const fl = Math.pow(2, -t / T_LIBBY);
      const fc = Math.pow(2, -t / T_CAMBRIDGE);
      lPts.push(`${i === 0 ? 'M' : 'L'}${toX(t).toFixed(1)},${toY(fl).toFixed(1)}`);
      cPts.push(`${i === 0 ? 'M' : 'L'}${toX(t).toFixed(1)},${toY(fc).toFixed(1)}`);
    }
    return { libbyPath: lPts.join(' '), camPath: cPts.join(' ') };
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            放射性碳-14 指數衰變與雙半衰期模擬器（未校正年代）
          </h4>
          <p className="text-xs text-slate-400">
            藍線：劍橋半衰期 5,730 年 · 黃虛線：Libby 傳統 BP 半衰期 5,568 年（真實日曆年須經 IntCal20 校正）
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setRemainPct(50.0)}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            殘餘 50%
          </button>
          <button
            type="button"
            onClick={() => setRemainPct(25.0)}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            殘餘 25%
          </button>
          <button
            type="button"
            onClick={() => setRemainPct(1.0)}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            殘餘 1%（近四萬年）
          </button>
          <button
            type="button"
            onClick={() => setRemainPct(0.2)}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            殘餘 0.2%（約五萬年）
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 0.25, 0.5, 0.75, 1].map((g) => (
            <g key={g}>
              <line x1={padL} y1={toY(g)} x2={w - padR} y2={toY(g)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(g) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {Math.round(g * 100)}%
              </text>
            </g>
          ))}
          <path d={libbyPath} fill="none" stroke="#fbbf24" strokeWidth="1.6" strokeDasharray="4 3" />
          <path d={camPath} fill="none" stroke="#38bdf8" strokeWidth="2.2" />
          <circle cx={toX(ageCambridge)} cy={toY(frac)} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            未校正放射性碳年代 (0 – 55,000 年)
          </text>
        </svg>
      </div>

      <div className="mt-4">
        <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">殘餘 ¹⁴C 比例 f = N(t) / N₀</span>
            <span className="font-mono text-sky-400">{remainPct.toFixed(1)}%</span>
          </div>
          <input
            type="range"
            min={0.2}
            max={100}
            step={0.2}
            value={remainPct}
            onChange={(e) => setRemainPct(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">Libby 傳統 BP (5,568)</div>
          <div className="font-mono text-sm font-semibold text-amber-300">
            {ageLibby.toLocaleString()} yr
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">劍橋半衰期 (5,730)</div>
          <div className="font-mono text-sm font-semibold text-sky-300">
            {ageCambridge.toLocaleString()} yr
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">兩種模型估算年齡差</div>
          <div className="font-mono text-sm font-semibold text-rose-400">
            +{(ageCambridge - ageLibby).toLocaleString()} yr
          </div>
        </div>
      </div>
    </div>
  );
};

export default RadiocarbonDatingSimulator;
