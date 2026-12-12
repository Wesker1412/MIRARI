import React, { useMemo, useState } from 'react';

const C_SOUND = 343.0; // m/s at 20°C dry air
const F0_HZ = 500.0;

export const AcousticDopplerSimulator: React.FC = () => {
  const [vs, setVs] = useState<number>(30);

  const fApproach = (F0_HZ * C_SOUND) / (C_SOUND - vs);
  const fRecede = (F0_HZ * C_SOUND) / (C_SOUND + vs);

  const w = 440;
  const h = 195;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxVs = 150;
  const maxF = 950;

  const toX = (v: number) => padL + (v / maxVs) * plotW;
  const toY = (f: number) => padT + (1 - f / maxF) * plotH;

  const { appPath, recPath } = useMemo(() => {
    const aPts: string[] = [];
    const rPts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const v = (i / 60) * maxVs;
      const fa = (F0_HZ * C_SOUND) / (C_SOUND - v);
      const fr = (F0_HZ * C_SOUND) / (C_SOUND + v);
      aPts.push(`${i === 0 ? 'M' : 'L'}${toX(v).toFixed(1)},${toY(fa).toFixed(1)}`);
      rPts.push(`${i === 0 ? 'M' : 'L'}${toX(v).toFixed(1)},${toY(fr).toFixed(1)}`);
    }
    return { appPath: aPts.join(' '), recPath: rPts.join(' ') };
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            聲波都卜勒效應模擬器（靜止觀察者、次音速移動聲源）
          </h4>
          <p className="text-xs text-slate-400">
            20°C 乾燥空氣聲速 c_s = 343.0 m/s · 固有頻率 f₀ = 500.0 Hz · 紅線：接近 / 藍線：遠離
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setVs(0)}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            靜止聲源 (0 m/s)
          </button>
          <button
            type="button"
            onClick={() => setVs(30)}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            救護車 (30 m/s)
          </button>
          <button
            type="button"
            onClick={() => setVs(100)}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            高速飛行器 (100 m/s)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 250, 500, 750, 950].map((tick) => (
            <g key={tick}>
              <line x1={padL} y1={toY(tick)} x2={w - padR} y2={toY(tick)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(tick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {tick} Hz
              </text>
            </g>
          ))}
          <path d={appPath} fill="none" stroke="#f43f5e" strokeWidth="2.4" />
          <path d={recPath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(vs)} cy={toY(fApproach)} r="4.5" fill="#f43f5e" />
          <circle cx={toX(vs)} cy={toY(fRecede)} r="4.5" fill="#38bdf8" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            聲源速度 v_s (0 – 150 m/s，接近升幅大於遠離降幅)
          </text>
        </svg>
      </div>

      <div className="mt-4">
        <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">聲源速度 v_s</span>
            <span className="font-mono text-amber-300">
              {vs.toFixed(1)} m/s ({(vs * 3.6).toFixed(0)} km/h)
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={150}
            step={5}
            value={vs}
            onChange={(e) => setVs(parseInt(e.target.value, 10))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">接近頻率 f₊</div>
          <div className="font-mono text-sm font-semibold text-rose-400">{fApproach.toFixed(1)} Hz</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">遠離頻率 f₋</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{fRecede.toFixed(1)} Hz</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">前後頻率比 f₊/f₋</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {(fApproach / fRecede).toFixed(3)}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AcousticDopplerSimulator;
