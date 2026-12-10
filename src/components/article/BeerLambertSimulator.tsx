import React, { useMemo, useState } from 'react';

const EPSILON = 10000; // L / (mol * cm)

export const BeerLambertSimulator: React.FC = () => {
  const [concUm, setConcUm] = useState<number>(100);
  const [pathCm, setPathCm] = useState<number>(1.0);

  const concM = concUm * 1e-6;
  const absorbance = EPSILON * concM * pathCm;
  const transmittancePct = Math.pow(10, -absorbance) * 100;

  const w = 440;
  const h = 195;
  const padL = 46;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxConc = 250;

  const toX = (c: number) => padL + (c / maxConc) * plotW;
  const toY = (tPct: number) => padT + (1 - tPct / 100) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const c = (i / 60) * maxConc;
      const a = EPSILON * (c * 1e-6) * pathCm;
      const tPct = Math.pow(10, -a) * 100;
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(c).toFixed(1)},${toY(tPct).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [pathCm]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            比爾－朗伯定律與透光率指數衰減模擬器（理想稀薄單色模型）
          </h4>
          <p className="text-xs text-slate-400">
            A = εcℓ = −log₁₀(T) · ε = 1.0×10⁴ L·mol⁻¹·cm⁻¹ · 透光率 T = 10⁻ᴬ
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setConcUm(30);
              setPathCm(1.0);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            30 μM（約半透光）
          </button>
          <button
            type="button"
            onClick={() => {
              setConcUm(100);
              setPathCm(1.0);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            100 μM（基準 A=1）
          </button>
          <button
            type="button"
            onClick={() => {
              setConcUm(200);
              setPathCm(1.0);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            200 μM（雙倍濃度）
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
          <path d={curvePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(concUm)} cy={toY(transmittancePct)} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            溶質濃度 c (0 – 250 μM，當前光徑 ℓ = {pathCm.toFixed(1)} cm)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">溶質濃度 c</span>
            <span className="font-mono text-sky-400">{concUm} μM</span>
          </div>
          <input
            type="range"
            min={0}
            max={250}
            step={5}
            value={concUm}
            onChange={(e) => setConcUm(parseInt(e.target.value, 10))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">比色皿光徑 ℓ</span>
            <span className="font-mono text-amber-300">{pathCm.toFixed(1)} cm</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.1}
            value={pathCm}
            onChange={(e) => setPathCm(parseFloat(e.target.value))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">吸光度 A</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{absorbance.toFixed(2)}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">透光率 T</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{transmittancePct.toFixed(1)}%</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">量測區間提示</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {absorbance < 0.1 ? '偏低 (雜訊敏感)' : absorbance > 1.0 ? '高吸光 (宜稀釋)' : '常用工作範圍'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default BeerLambertSimulator;
