import React, { useMemo, useState } from 'react';

export const CarnotEfficiencySimulator: React.FC = () => {
  const [tHot, setTHot] = useState<number>(600);
  const [tCold, setTCold] = useState<number>(300);

  const safeTHot = Math.max(tCold + 10, tHot);
  const etaCarnotPct = (1 - tCold / safeTHot) * 100;
  const etaCaPct = (1 - Math.sqrt(tCold / safeTHot)) * 100;

  const w = 440;
  const h = 195;
  const padL = 46;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const minT = 320;
  const maxT = 1200;

  const toX = (t: number) => padL + ((t - minT) / (maxT - minT)) * plotW;
  const toY = (pct: number) => padT + (1 - pct / 100) * plotH;

  const { carnotPath, caPath } = useMemo(() => {
    const cPts: string[] = [];
    const caPts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const th = minT + (i / 60) * (maxT - minT);
      if (th <= tCold) continue;
      const ec = (1 - tCold / th) * 100;
      const eca = (1 - Math.sqrt(tCold / th)) * 100;
      cPts.push(`${cPts.length === 0 ? 'M' : 'L'}${toX(th).toFixed(1)},${toY(ec).toFixed(1)}`);
      caPts.push(`${caPts.length === 0 ? 'M' : 'L'}${toX(th).toFixed(1)},${toY(eca).toFixed(1)}`);
    }
    return { carnotPath: cPts.join(' '), caPath: caPts.join(' ') };
  }, [tCold]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            卡諾熱機效率上限與 Curzon–Ahlborn 內可逆基準模擬器
          </h4>
          <p className="text-xs text-slate-400">
            藍線：卡諾上限 η = 1 − T_C/T_H · 黃虛線：內可逆最大功率基準 η_CA = 1 − √(T_C/T_H)（單位：絕對溫度 K）
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setTHot(600);
              setTCold(300);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            標準基準 (600 K / 300 K)
          </button>
          <button
            type="button"
            onClick={() => {
              setTHot(900);
              setTCold(300);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            高溫燃氣 (900 K / 300 K)
          </button>
          <button
            type="button"
            onClick={() => {
              setTHot(373.15);
              setTCold(293.15);
            }}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            沸水對室溫 (373.15 K / 293.15 K)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 25, 50, 75, 100].map((tick) => (
            <g key={tick}>
              <line x1={padL} y1={toY(tick)} x2={w - padR} y2={toY(tick)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(tick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {tick}%
              </text>
            </g>
          ))}
          <path d={caPath} fill="none" stroke="#fbbf24" strokeWidth="1.8" strokeDasharray="4 3" />
          <path d={carnotPath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(safeTHot)} cy={toY(etaCarnotPct)} r="4.5" fill="#f43f5e" />
          <circle cx={toX(safeTHot)} cy={toY(etaCaPct)} r="4.0" fill="#fbbf24" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            高溫熱源絕對溫度 T_H (320 – 1,200 K，當前 T_C = {tCold.toFixed(1)} K)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">高溫熱源 T_H</span>
            <span className="font-mono text-rose-400">
              {safeTHot.toFixed(1)} K ({(safeTHot - 273.15).toFixed(1)}°C)
            </span>
          </div>
          <input
            type="range"
            min={350}
            max={1200}
            step={10}
            value={safeTHot}
            onChange={(e) => setTHot(parseFloat(e.target.value))}
            className="w-full accent-rose-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">低溫冷源 T_C</span>
            <span className="font-mono text-sky-400">
              {tCold.toFixed(1)} K ({(tCold - 273.15).toFixed(1)}°C)
            </span>
          </div>
          <input
            type="range"
            min={250}
            max={340}
            step={5}
            value={tCold}
            onChange={(e) => setTCold(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">卡諾效率上限 η_Carnot</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{etaCarnotPct.toFixed(1)}%</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">Curzon–Ahlborn 基準</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{etaCaPct.toFixed(1)}%</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">溫差 ΔT</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {(safeTHot - tCold).toFixed(1)} K
          </div>
        </div>
      </div>
    </div>
  );
};

export default CarnotEfficiencySimulator;
