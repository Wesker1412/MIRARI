import React, { useMemo, useState } from 'react';

const REF_R_CM = 2.0;

export const YoungLaplaceSimulator: React.FC = () => {
  const [radiusCm, setRadiusCm] = useState<number>(1.0);
  const [gamma, setGamma] = useState<number>(0.025);

  const dpPa = (4 * gamma) / (radiusCm / 100);
  const dpRefPa = (4 * gamma) / (REF_R_CM / 100);
  const diffPa = dpPa - dpRefPa;

  const w = 440;
  const h = 195;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const minR = 0.5;
  const maxR = 3.0;
  const maxDp = Math.max(30, (4 * gamma) / (minR / 100) * 1.05);

  const toX = (r: number) => padL + ((r - minR) / (maxR - minR)) * plotW;
  const toY = (dp: number) => padT + (1 - dp / maxDp) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const r = minR + (i / 60) * (maxR - minR);
      const dp = (4 * gamma) / (r / 100);
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(r).toFixed(1)},${toY(dp).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [gamma, maxDp]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            肥皂泡楊－拉普拉斯超壓模擬器（雙介面恆定表面張力模型）
          </h4>
          <p className="text-xs text-slate-400">
            ΔP = 4γ/R · 對照固定大泡 R_ref = 2.0 cm (ΔP_ref = {dpRefPa.toFixed(1)} Pa)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setRadiusCm(0.5);
              setGamma(0.025);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            小泡 (R = 0.5 cm)
          </button>
          <button
            type="button"
            onClick={() => {
              setRadiusCm(1.0);
              setGamma(0.025);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            預設基準 (R = 1.0 cm)
          </button>
          <button
            type="button"
            onClick={() => {
              setRadiusCm(2.0);
              setGamma(0.025);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            等大基準 (R = 2.0 cm)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const val = frac * maxDp;
            return (
              <g key={frac}>
                <line x1={padL} y1={toY(val)} x2={w - padR} y2={toY(val)} stroke="#1e293b" />
                <text x={padL - 6} y={toY(val) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                  {val.toFixed(0)} Pa
                </text>
              </g>
            );
          })}
          <path d={curvePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(REF_R_CM)} cy={toY(dpRefPa)} r="4" fill="#fbbf24" />
          <circle cx={toX(radiusCm)} cy={toY(dpPa)} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            肥皂泡半徑 R (0.5 – 3.0 cm，紅點為當前泡泡、黃點為 2.0 cm 對照大泡)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">泡泡半徑 R</span>
            <span className="font-mono text-sky-400">{radiusCm.toFixed(1)} cm</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={3.0}
            step={0.1}
            value={radiusCm}
            onChange={(e) => setRadiusCm(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">液膜表面張力 γ</span>
            <span className="font-mono text-amber-300">{gamma.toFixed(3)} N/m</span>
          </div>
          <input
            type="range"
            min={0.015}
            max={0.04}
            step={0.005}
            value={gamma}
            onChange={(e) => setGamma(parseFloat(e.target.value))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">當前泡泡超壓 ΔP</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{dpPa.toFixed(1)} Pa</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">與 2.0 cm 大泡壓差</div>
          <div className="font-mono text-sm font-semibold text-amber-300">
            {diffPa >= 0 ? `+${diffPa.toFixed(1)}` : diffPa.toFixed(1)} Pa
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">連通時氣流方向</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {Math.abs(diffPa) < 0.05 ? '壓差歸零 (平衡)' : diffPa > 0 ? '流向 2.0 cm 大泡' : '由 2.0 cm 流入'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default YoungLaplaceSimulator;
