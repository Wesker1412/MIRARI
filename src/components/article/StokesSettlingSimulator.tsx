import React, { useMemo, useState } from 'react';

const RHO_WATER = 1000;
const RHO_AIR = 1.2;
const G_ACC = 9.80665;
const ETA_AIR = 1.81e-5; // Pa*s at 20°C

function calcStokes(rUm: number) {
  const r = rUm * 1e-6;
  const vt = (2 * (RHO_WATER - RHO_AIR) * G_ACC * r * r) / (9 * ETA_AIR);
  const re = (RHO_AIR * vt * 2 * r) / ETA_AIR;
  return { vtMmS: vt * 1000, re };
}

export const StokesSettlingSimulator: React.FC = () => {
  const [rUm, setRUm] = useState<number>(10);

  const { vtMmS, re } = calcStokes(rUm);
  const inStokes = re < 0.1;

  const w = 440;
  const h = 195;
  const padL = 50;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxR = 35;
  const maxVt = 155;

  const toX = (r: number) => padL + (r / maxR) * plotW;
  const toY = (v: number) => padT + (1 - v / maxVt) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const r = (i / 60) * maxR;
      const { vtMmS: v } = calcStokes(r);
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(r).toFixed(1)},${toY(v).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            史托克斯雲滴終端沉降速度模擬器（20°C 靜止空氣）
          </h4>
          <p className="text-xs text-slate-400">
            v_t = 2(ρ_p − ρ_f)gr² / (9η) · 嚴格適用低雷諾數 Re &lt; 0.1（半徑 ≲ 18 μm）
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setRUm(1)}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            1 μm 細氣膠
          </button>
          <button
            type="button"
            onClick={() => setRUm(10)}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            10 μm 典型雲滴
          </button>
          <button
            type="button"
            onClick={() => setRUm(30)}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            30 μm 大雲滴
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 30, 60, 90, 120, 150].map((tick) => (
            <g key={tick}>
              <line x1={padL} y1={toY(tick)} x2={w - padR} y2={toY(tick)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(tick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {tick} mm/s
              </text>
            </g>
          ))}
          <path d={curvePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(rUm)} cy={toY(vtMmS)} r="4.5" fill={inStokes ? '#34d399' : '#f43f5e'} />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            水滴半徑 r (1 – 35 μm，終端速度呈 r² 拋物線成長)
          </text>
        </svg>
      </div>

      <div className="mt-4">
        <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">水滴半徑 r</span>
            <span className="font-mono text-sky-400">{rUm} μm</span>
          </div>
          <input
            type="range"
            min={1}
            max={35}
            step={1}
            value={rUm}
            onChange={(e) => setRUm(parseInt(e.target.value, 10))}
            className="w-full accent-sky-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">
            {inStokes ? '史托克斯終端速度 v_t' : '史托克斯模型估計 v_t'}
          </div>
          <div className="font-mono text-sm font-semibold text-sky-300">{vtMmS.toFixed(2)} mm/s</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">雷諾數 Re</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{re.toFixed(3)}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">模型適用判定</div>
          <div className="font-mono text-xs font-semibold text-emerald-300">
            {inStokes ? '嚴格史托克斯區 (Re<0.1)' : '偏離史托克斯區 (Re≥0.1)'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StokesSettlingSimulator;
