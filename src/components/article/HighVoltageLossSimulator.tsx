import React, { useMemo, useState } from 'react';

const P_LOAD_MW = 100;

export const HighVoltageLossSimulator: React.FC = () => {
  const [vKv, setVKv] = useState<number>(200);
  const [rOhm, setROhm] = useState<number>(10);

  const currentA = (P_LOAD_MW * 1e6) / (vKv * 1e3);
  const lossMw = (currentA * currentA * rOhm) / 1e6;
  const lossPct = (lossMw / P_LOAD_MW) * 100;

  const w = 440;
  const h = 195;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const minV = 100;
  const maxV = 500;
  const maxLossPct = Math.max(15, (((P_LOAD_MW * 1e6) / (minV * 1e3)) ** 2 * rOhm) / 1e6 * 1.05);

  const toX = (v: number) => padL + ((v - minV) / (maxV - minV)) * plotW;
  const toY = (pct: number) => padT + (1 - pct / maxLossPct) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const v = minV + (i / 60) * (maxV - minV);
      const curr = (P_LOAD_MW * 1e6) / (v * 1e3);
      const lp = ((curr * curr * rOhm) / 1e6 / P_LOAD_MW) * 100;
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(v).toFixed(1)},${toY(lp).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [rOhm, maxLossPct]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            高壓輸電 I²R 線路損耗模擬器（輸送功率 P = 100 MW）
          </h4>
          <p className="text-xs text-slate-400">
            理想純阻性／單位功率因數模型：P_loss = (P/V)² · R_line（損耗與電壓平方成反比）
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setVKv(100);
              setROhm(10);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            100 kV 區域輸電
          </button>
          <button
            type="button"
            onClick={() => {
              setVKv(200);
              setROhm(10);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            200 kV 基準
          </button>
          <button
            type="button"
            onClick={() => {
              setVKv(500);
              setROhm(10);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            500 kV 特高壓
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const val = f * maxLossPct;
            return (
              <g key={f}>
                <line x1={padL} y1={toY(val)} x2={w - padR} y2={toY(val)} stroke="#1e293b" />
                <text x={padL - 6} y={toY(val) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                  {val.toFixed(0)}%
                </text>
              </g>
            );
          })}
          <path d={curvePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(vKv)} cy={toY(lossPct)} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            輸電線電壓 V (100 – 500 kV，電壓升為 5 倍、損耗降至 1/25)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">輸電電壓 V</span>
            <span className="font-mono text-sky-400">{vKv} kV</span>
          </div>
          <input
            type="range"
            min={100}
            max={500}
            step={10}
            value={vKv}
            onChange={(e) => setVKv(parseInt(e.target.value, 10))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">線路等效電阻 R_line</span>
            <span className="font-mono text-amber-300">{rOhm.toFixed(1)} Ω</span>
          </div>
          <input
            type="range"
            min={2}
            max={20}
            step={1}
            value={rOhm}
            onChange={(e) => setROhm(parseInt(e.target.value, 10))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">導線電流 I</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{Math.round(currentA)} A</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">焦耳熱損耗 P_loss</div>
          <div className="font-mono text-sm font-semibold text-rose-400">{lossMw.toFixed(2)} MW</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">線損百分比</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">{lossPct.toFixed(2)}%</div>
        </div>
      </div>
    </div>
  );
};

export default HighVoltageLossSimulator;
