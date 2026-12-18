import React, { useMemo, useState } from 'react';

const N0 = 1.0;
const N2 = 1.52;

function calcReflectance(lambdaNm: number, n1: number, dNm: number): number {
  const r01 = (N0 - n1) / (N0 + n1);
  const r12 = (n1 - N2) / (n1 + N2);
  const delta = (4 * Math.PI * n1 * dNm) / lambdaNm;
  const num = r01 * r01 + r12 * r12 + 2 * r01 * r12 * Math.cos(delta);
  const den = 1 + r01 * r01 * r12 * r12 + 2 * r01 * r12 * Math.cos(delta);
  return (num / den) * 100;
}

export const ThinFilmInterferenceSimulator: React.FC = () => {
  const [n1, setN1] = useState<number>(1.38);
  const [dNm, setDNm] = useState<number>(99.64);

  const rBare = Math.pow((N2 - N0) / (N2 + N0), 2) * 100;
  const r550 = calcReflectance(550, n1, dNm);
  const r420 = calcReflectance(420, n1, dNm);
  const r680 = calcReflectance(680, n1, dNm);

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 74; i++) {
      const lam = 380 + i * 5;
      const r = calcReflectance(lam, n1, dNm);
      const x = 48 + ((lam - 380) / 370) * 310;
      const y = 175 - (Math.min(8, r) / 8) * 145;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [n1, dNm]);

  const bareY = 175 - (rBare / 8) * 145;
  const x550 = 48 + ((550 - 380) / 370) * 310;
  const y550 = 175 - (Math.min(8, r550) / 8) * 145;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">單層抗反射鍍膜光譜模擬器（正入射, n₂ = 1.52）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => { setN1(1.38); setDNm(99.64); }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
          >
            MgF₂（n₁=1.38, 99.64 nm）
          </button>
          <button
            type="button"
            onClick={() => { setN1(1.233); setDNm(111.52); }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
          >
            理想匹配（n₁=1.233）
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>薄膜折射率 n₁</span>
            <span className="font-mono font-semibold">{n1.toFixed(3)}</span>
          </span>
          <input
            type="range"
            min={1.15}
            max={1.50}
            step={0.005}
            value={n1}
            onChange={(e) => setN1(Number(e.target.value))}
            className="w-full accent-indigo-600"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>薄膜厚度 d</span>
            <span className="font-mono font-semibold">{dNm.toFixed(2)} nm</span>
          </span>
          <input
            type="range"
            min={50}
            max={180}
            step={0.5}
            value={dNm}
            onChange={(e) => setDNm(Number(e.target.value))}
            className="w-full accent-indigo-600"
          />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">550 nm 綠光反射率</div>
          <div className="font-mono text-lg font-bold text-emerald-700">{r550.toFixed(2)}%</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">420 / 680 nm 反射率</div>
          <div className="font-mono text-sm font-bold text-fuchsia-700">{r420.toFixed(2)}% / {r680.toFixed(2)}%</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">未鍍膜玻璃反射率</div>
          <div className="font-mono text-lg font-bold text-slate-600">{rBare.toFixed(2)}%</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="48" y1="175" x2="358" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1={bareY} x2="358" y2={bareY} stroke="#94a3b8" strokeWidth="1.2" strokeDasharray="4 4" />
        <path d={curvePath} fill="none" stroke="#7c3aed" strokeWidth="2.5" />
        <circle cx={x550} cy={y550} r="5" fill="#10b981" stroke="#ffffff" strokeWidth="1.5" />
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">波長 λ (nm)</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">單面反射率 R (%)</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">380</text>
        <text x={x550} y="188" textAnchor="middle" fontSize="10" fill="#059669">550</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">750</text>
        <text x="42" y="178" textAnchor="end" fontSize="10" fill="#64748b">0%</text>
        <text x="42" y={bareY + 3} textAnchor="end" fontSize="10" fill="#64748b">4.3%</text>
        <text x="42" y="34" textAnchor="end" fontSize="10" fill="#64748b">8%</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：虛線為未鍍膜玻璃單面反射率 4.26%。此為正入射、無色散、無吸收之單層 Airy 多重反射模型。
      </p>
    </div>
  );
};
