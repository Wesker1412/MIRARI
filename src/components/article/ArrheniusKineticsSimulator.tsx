import React, { useMemo, useState } from 'react';

const R_GAS = 8.314462618; // J / (mol * K)
const T_REF_K = 298.15; // 25°C

export const ArrheniusKineticsSimulator: React.FC = () => {
  const [eaKj, setEaKj] = useState<number>(50);
  const [tempC, setTempC] = useState<number>(35);

  const calcRatio = (ea: number, tc: number) => {
    const tk = tc + 273.15;
    return Math.exp(((ea * 1000) / R_GAS) * (1 / T_REF_K - 1 / tk));
  };

  const ratio = calcRatio(eaKj, tempC);
  const q10 = calcRatio(eaKj, 35); // k(35°C)/k(25°C)

  const w = 440;
  const h = 195;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const minC = 0;
  const maxC = 80;

  // Dynamic log10 y-axis covering [0.01x, 1000x] so high Ea never clamps
  const minLog = -2;
  const maxLog = 3;
  const toX = (tc: number) => padL + ((tc - minC) / (maxC - minC)) * plotW;
  const toY = (r: number) => {
    const lr = Math.log10(Math.max(1e-2, Math.min(1e3, r)));
    return padT + (1 - (lr - minLog) / (maxLog - minLog)) * plotH;
  };

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const tc = minC + (i / 60) * (maxC - minC);
      const r = calcRatio(eaKj, tc);
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(tc).toFixed(1)},${toY(r).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [eaKj]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            阿瑞尼士反應速率與活化能模擬器（對照 25°C 基準）
          </h4>
          <p className="text-xs text-slate-400">
            k(T)/k(25°C) = exp[(E_a/R)(1/298.15 − 1/T)] · 縱軸採對數刻度 (0.01× – 1000×)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setEaKj(20);
              setTempC(35);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            低活化能 (20 kJ/mol, 35°C)
          </button>
          <button
            type="button"
            onClick={() => {
              setEaKj(50);
              setTempC(35);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            中活化能 (50 kJ/mol, 35°C)
          </button>
          <button
            type="button"
            onClick={() => {
              setEaKj(80);
              setTempC(35);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            高活化能 (80 kJ/mol, 35°C)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0.01, 0.1, 1, 10, 100, 1000].map((tick) => (
            <g key={tick}>
              <line x1={padL} y1={toY(tick)} x2={w - padR} y2={toY(tick)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(tick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {tick}×
              </text>
            </g>
          ))}
          <path d={curvePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(tempC)} cy={toY(ratio)} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            反應溫度 T (0°C – 80°C，對數縱軸避免高活化能截平)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">活化能 E_a</span>
            <span className="font-mono text-amber-300">{eaKj} kJ/mol</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={eaKj}
            onChange={(e) => setEaKj(parseInt(e.target.value, 10))}
            className="w-full accent-amber-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">目標溫度 T</span>
            <span className="font-mono text-sky-400">
              {tempC}°C ({(tempC + 273.15).toFixed(1)} K)
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={80}
            step={1}
            value={tempC}
            onChange={(e) => setTempC(parseInt(e.target.value, 10))}
            className="w-full accent-sky-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">相對 25°C 速率倍率</div>
          <div className="font-mono text-sm font-semibold text-sky-300">
            {ratio >= 100 ? ratio.toFixed(1) : ratio.toFixed(2)}×
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">Q₁₀ (25°C → 35°C)</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{q10.toFixed(2)}×</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">與 2× 經驗值對照</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {q10 < 1.6 ? '顯著低於 2×' : q10 > 2.4 ? '顯著高於 2×' : '接近 2×'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ArrheniusKineticsSimulator;
