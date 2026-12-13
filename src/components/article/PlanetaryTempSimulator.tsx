import React, { useMemo, useState } from 'react';

const SIGMA = 5.670374419e-8; // W / (m^2 * K^4)

export const PlanetaryTempSimulator: React.FC = () => {
  const [s0, setS0] = useState<number>(1361);
  const [albedo, setAlbedo] = useState<number>(0.3);

  const calcTeq = (s: number, a: number) => Math.pow((s * (1 - a)) / (4 * SIGMA), 0.25);
  const teqK = calcTeq(s0, albedo);
  const teqC = teqK - 273.15;

  const w = 440;
  const h = 195;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxK = 360;

  const toX = (a: number) => padL + (a / 0.9) * plotW;
  const toY = (k: number) => padT + (1 - Math.min(maxK, k) / maxK) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * 0.9;
      const k = calcTeq(s0, a);
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(a).toFixed(1)},${toY(k).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [s0]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            史蒂芬－波茲曼行星有效輻射溫度模擬器（給定反照率黑體平衡）
          </h4>
          <p className="text-xs text-slate-400">
            T_eq = [S₀(1 − A) / (4σ)]^(1/4) · 採現今邦德反照率之有效發射溫度（非移除大氣之反事實地表溫度）
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setS0(1361);
              setAlbedo(0.3);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            地球 (1361 W/m², A=0.30)
          </button>
          <button
            type="button"
            onClick={() => {
              setS0(589);
              setAlbedo(0.25);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            火星 (589 W/m², A=0.25)
          </button>
          <button
            type="button"
            onClick={() => {
              setS0(2601);
              setAlbedo(0.76);
            }}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            金星 (2601 W/m², A=0.76)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 100, 200, 273, 350].map((tick) => (
            <g key={tick}>
              <line
                x1={padL}
                y1={toY(tick)}
                x2={w - padR}
                y2={toY(tick)}
                stroke={tick === 273 ? '#475569' : '#1e293b'}
                strokeDasharray={tick === 273 ? '4 3' : undefined}
              />
              <text x={padL - 6} y={toY(tick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {tick} K
              </text>
            </g>
          ))}
          <path d={curvePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(albedo)} cy={toY(teqK)} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            球面邦德反照率 A (0.00 – 0.90，虛線為水冰點 273 K)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">恆星輻照度 S₀</span>
            <span className="font-mono text-amber-300">{s0} W/m²</span>
          </div>
          <input
            type="range"
            min={300}
            max={3000}
            step={10}
            value={s0}
            onChange={(e) => setS0(parseInt(e.target.value, 10))}
            className="w-full accent-amber-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">邦德反照率 A</span>
            <span className="font-mono text-sky-400">{albedo.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.05}
            max={0.9}
            step={0.01}
            value={albedo}
            onChange={(e) => setAlbedo(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">有效輻射溫度 T_eq (K)</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{teqK.toFixed(1)} K</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">有效輻射溫度 (°C)</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{teqC.toFixed(1)}°C</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">平均吸收通量</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {((s0 * (1 - albedo)) / 4).toFixed(1)} W/m²
          </div>
        </div>
      </div>
    </div>
  );
};

export default PlanetaryTempSimulator;
