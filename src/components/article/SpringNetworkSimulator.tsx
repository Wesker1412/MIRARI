import React, { useState } from 'react';

type Mode = 'single' | 'parallel' | 'series';

export const SpringNetworkSimulator: React.FC = () => {
  const [mode, setMode] = useState<Mode>('series');
  const [k1, setK1] = useState<number>(100);
  const [k2, setK2] = useState<number>(100);
  const [force, setForce] = useState<number>(20);

  const kEq =
    mode === 'single'
      ? k1
      : mode === 'parallel'
        ? k1 + k2
        : (k1 * k2) / (k1 + k2);

  const extM = force / kEq;
  const extCm = extM * 100;
  const energyJ = 0.5 * kEq * extM * extM;

  const kPar = k1 + k2;
  const kSer = (k1 * k2) / (k1 + k2);
  const extParCm = (force / kPar) * 100;
  const extSerCm = (force / kSer) * 100;
  const maxBarCm = Math.max(50, Math.ceil(extSerCm * 1.15));

  const barW = (val: number) => (val / maxBarCm) * 240;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">胡克定律與串並聯彈簧模擬器</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {([
            ['single', '單條 (k₁)'],
            ['parallel', '並聯 (k₁+k₂)'],
            ['series', '串聯 (k₁k₂/(k₁+k₂))'],
          ] as [Mode, string][]).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-md border px-2 py-1 ${
                mode === m
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>彈簧 k₁</span>
            <span className="font-mono font-semibold">{k1} N/m</span>
          </span>
          <input type="range" min={50} max={200} step={10} value={k1} onChange={(e) => setK1(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>彈簧 k₂</span>
            <span className="font-mono font-semibold">{k2} N/m</span>
          </span>
          <input type="range" min={50} max={200} step={10} value={k2} onChange={(e) => setK2(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>靜載重 F</span>
            <span className="font-mono font-semibold">{force.toFixed(1)} N</span>
          </span>
          <input type="range" min={5} max={40} step={1} value={force} onChange={(e) => setForce(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">等效勁度 k_eq</div>
          <div className="font-mono text-lg font-bold text-indigo-700">{kEq.toFixed(1)} N/m</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">平衡伸長量 x</div>
          <div className="font-mono text-lg font-bold text-amber-600">{extCm.toFixed(1)} cm</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">彈性位能 U</div>
          <div className="font-mono text-lg font-bold text-emerald-700">{energyJ.toFixed(2)} J</div>
        </div>
      </div>

      <svg viewBox="0 0 380 150" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <text x="16" y="34" fontSize="11" fill="#475569">並聯</text>
        <rect x="60" y="20" width={barW(extParCm)} height="20" rx="4" fill={mode === 'parallel' ? '#4f46e5' : '#cbd5e1'} />
        <text x={66 + barW(extParCm)} y="34" fontSize="11" fill="#334155">{extParCm.toFixed(1)} cm</text>

        <text x="16" y="74" fontSize="11" fill="#475569">單條</text>
        <rect x="60" y="60" width={barW((force / k1) * 100)} height="20" rx="4" fill={mode === 'single' ? '#4f46e5' : '#cbd5e1'} />
        <text x={66 + barW((force / k1) * 100)} y="74" fontSize="11" fill="#334155">{((force / k1) * 100).toFixed(1)} cm</text>

        <text x="16" y="114" fontSize="11" fill="#475569">串聯</text>
        <rect x="60" y="100" width={barW(extSerCm)} height="20" rx="4" fill={mode === 'series' ? '#d97706' : '#cbd5e1'} />
        <text x={66 + barW(extSerCm)} y="114" fontSize="11" fill="#334155">{extSerCm.toFixed(1)} cm</text>

        <text x="190" y="140" textAnchor="middle" fontSize="10" fill="#64748b">
          相同靜載重 F 下的平衡伸長量對照（橫軸動態上限 {maxBarCm} cm）
        </text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：此為理想無質量線性彈簧模型（F = kx，未含塑性降伏與線圈密合極限）。
      </p>
    </div>
  );
};
