import React, { useMemo, useState } from 'react';

const MASS = 0.02;
const G = 9.81;

export const EddyCurrentBrakeSimulator: React.FC = () => {
  const [condRatio, setCondRatio] = useState<number>(1.0);
  const [fieldRatio, setFieldRatio] = useState<number>(1.0);

  const k = condRatio * fieldRatio * fieldRatio;
  const vt = (MASS * G) / k;
  const tau = MASS / k;
  const t1m = 1.0 / vt + tau;
  const tFree = Math.sqrt((2 * 1.0) / G);

  const yMax = Math.max(0.6, Math.ceil(vt * 1.15 * 10) / 10);

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    const tMax = 0.25;
    for (let i = 0; i <= 60; i++) {
      const t = (i / 60) * tMax;
      const v = vt * (1 - Math.exp(-t / tau));
      const x = 48 + (t / tMax) * 310;
      const y = 175 - (v / yMax) * 145;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [vt, tau, yMax]);

  const vtY = 175 - (vt / yMax) * 145;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">渦電流磁阻尼墜落模擬器（m = 20 g, 1D 線性模型）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => { setCondRatio(1.0); setFieldRatio(1.0); }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
          >
            銅管基準 (k=1.00)
          </button>
          <button
            type="button"
            onClick={() => { setCondRatio(0.6); setFieldRatio(1.0); }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
          >
            鋁管 (k=0.60)
          </button>
          <button
            type="button"
            onClick={() => { setCondRatio(1.0); setFieldRatio(2.0); }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
          >
            銅管 · 2× 磁場 (k=4.00)
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>相對電導率 σ/σ_Cu</span>
            <span className="font-mono font-semibold">{condRatio.toFixed(2)}×</span>
          </span>
          <input
            type="range"
            min={0.4}
            max={1.1}
            step={0.05}
            value={condRatio}
            onChange={(e) => setCondRatio(Number(e.target.value))}
            className="w-full accent-indigo-600"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>相對磁場強度 B/B₀</span>
            <span className="font-mono font-semibold">{fieldRatio.toFixed(2)}×（k = {k.toFixed(2)} N·s/m）</span>
          </span>
          <input
            type="range"
            min={0.7}
            max={2.0}
            step={0.05}
            value={fieldRatio}
            onChange={(e) => setFieldRatio(Number(e.target.value))}
            className="w-full accent-indigo-600"
          />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">終端速度 v_t</div>
          <div className="font-mono text-lg font-bold text-indigo-700">{(vt * 100).toFixed(2)} cm/s</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">1.00 m 滑落耗時</div>
          <div className="font-mono text-lg font-bold text-amber-600">{t1m.toFixed(2)} s</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">自由落體對照</div>
          <div className="font-mono text-lg font-bold text-slate-600">{tFree.toFixed(3)} s</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="48" y1="175" x2="358" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1={vtY} x2="358" y2={vtY} stroke="#d97706" strokeWidth="1.2" strokeDasharray="4 4" />
        <path d={curvePath} fill="none" stroke="#0284c7" strokeWidth="2.5" />
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">時間 t (s)</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">下墜速度 v (m/s)</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">0</text>
        <text x="203" y="188" textAnchor="middle" fontSize="10" fill="#64748b">0.125</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">0.25</text>
        <text x="42" y="178" textAnchor="end" fontSize="10" fill="#64748b">0</text>
        <text x="42" y="106" textAnchor="end" fontSize="10" fill="#64748b">{(yMax / 2).toFixed(2)}</text>
        <text x="42" y="34" textAnchor="end" fontSize="10" fill="#64748b">{yMax.toFixed(2)}</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：橘色虛線為終端速度 v_t = mg/k。此為低磁雷諾數、忽略自感之準靜態線性阻尼教學模型（F_drag = −kv, k ∝ σB²）。
      </p>
    </div>
  );
};
