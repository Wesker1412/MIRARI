import React, { useMemo, useState } from 'react';

const LY_PER_PC = 3.261563777;

export const StellarParallaxSimulator: React.FC = () => {
  const [parallaxArcsec, setParallaxArcsec] = useState<number>(0.768);

  const distPc = 1 / parallaxArcsec;
  const distLy = distPc * LY_PER_PC;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 50; i++) {
      const p = 0.05 + (i / 50) * 0.95;
      const d = 1 / p;
      const x = 48 + ((p - 0.05) / 0.95) * 310;
      const y = 175 - (d / 20) * 145;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  const curX = 48 + ((parallaxArcsec - 0.05) / 0.95) * 310;
  const curY = 175 - (distPc / 20) * 145;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">周年視差與秒差距距離換算模擬器（d = 1/p）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button type="button" onClick={() => setParallaxArcsec(0.768)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            比鄰星 (0.768″)
          </button>
          <button type="button" onClick={() => setParallaxArcsec(0.379)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            天狼星 (0.379″)
          </button>
          <button type="button" onClick={() => setParallaxArcsec(0.130)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            織女星 (0.130″)
          </button>
        </div>
      </div>

      <div className="mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>周年視差角 p</span>
            <span className="font-mono font-semibold">{parallaxArcsec.toFixed(3)}″</span>
          </span>
          <input type="range" min={0.05} max={1.0} step={0.001} value={parallaxArcsec} onChange={(e) => setParallaxArcsec(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">距離（秒差距）</div>
          <div className="font-mono text-base font-bold text-indigo-700">{distPc.toFixed(3)} pc</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">距離（光年）</div>
          <div className="font-mono text-base font-bold text-amber-600">{distLy.toFixed(3)} ly</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">三角基線</div>
          <div className="font-mono text-base font-bold text-emerald-700">1.00 AU</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="48" y1="175" x2="358" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <path d={curvePath} fill="none" stroke="#4f46e5" strokeWidth="2.5" />
        <circle cx={curX} cy={curY} r="5" fill="#d97706" stroke="#ffffff" strokeWidth="1.5" />
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">周年視差角 p (arcsec)</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">距離 d (pc)</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">0.05″</text>
        <text x="203" y="188" textAnchor="middle" fontSize="10" fill="#64748b">0.525″</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">1.00″</text>
        <text x="42" y="178" textAnchor="end" fontSize="10" fill="#64748b">0</text>
        <text x="42" y="106" textAnchor="end" fontSize="10" fill="#64748b">10</text>
        <text x="42" y="34" textAnchor="end" fontSize="10" fill="#64748b">20</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：小角度近似下 d(pc) = 1/p(″)，1 pc ≈ 3.26156 光年；實際深空測距受視差角量測不確定度限制。
      </p>
    </div>
  );
};
