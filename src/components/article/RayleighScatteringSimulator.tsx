import React, { useMemo, useState } from 'react';

const REF_NM = 650;

export const RayleighScatteringSimulator: React.FC = () => {
  const [lambdaNm, setLambdaNm] = useState<number>(450);

  const relStrength = Math.pow(REF_NM / lambdaNm, 4);

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const lam = 380 + (i / 60) * 320;
      const val = Math.pow(REF_NM / lam, 4);
      const x = 48 + ((lam - 380) / 320) * 310;
      const y = 175 - (val / 9.0) * 145;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  const curX = 48 + ((lambdaNm - 380) / 320) * 310;
  const curY = 175 - (relStrength / 9.0) * 145;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">瑞利散射 λ⁻⁴ 相對強度模擬器（以 650 nm 為 1.00×）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            { nm: 400, label: '紫光 400 nm' },
            { nm: 450, label: '藍光 450 nm' },
            { nm: 532, label: '綠光 532 nm' },
            { nm: 650, label: '紅光 650 nm' },
          ].map((p) => (
            <button key={p.nm} type="button" onClick={() => setLambdaNm(p.nm)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>入射光波長 λ</span>
            <span className="font-mono font-semibold">{lambdaNm} nm</span>
          </span>
          <input type="range" min={380} max={700} step={2} value={lambdaNm} onChange={(e) => setLambdaNm(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">相對 650 nm 散射強度</div>
          <div className="font-mono text-lg font-bold text-indigo-700">{relStrength.toFixed(2)}×</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">波長比 λ_ref / λ</div>
          <div className="font-mono text-lg font-bold text-amber-600">{(REF_NM / lambdaNm).toFixed(3)}</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="48" y1="175" x2="358" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <path d={curvePath} fill="none" stroke="#4f46e5" strokeWidth="2.5" />
        <circle cx={curX} cy={curY} r="5" fill="#d97706" stroke="#ffffff" strokeWidth="1.5" />
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">波長 λ (nm)</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">相對散射強度 (×)</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">380</text>
        <text x="203" y="188" textAnchor="middle" fontSize="10" fill="#64748b">540</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">700</text>
        <text x="42" y="178" textAnchor="end" fontSize="10" fill="#64748b">0</text>
        <text x="42" y="106" textAnchor="end" fontSize="10" fill="#64748b">4.5</text>
        <text x="42" y="34" textAnchor="end" fontSize="10" fill="#64748b">9.0</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：此為忽略折射率色散之理想瑞利散射 λ⁻⁴ 模型（d ≪ λ）；天空實際視覺色彩另取決於太陽光譜與人眼視錐靈敏度。
      </p>
    </div>
  );
};
