import React, { useState } from 'react';

const MATERIALS = [
  { id: 'foam', name: '發泡保溫材', k: 0.04 },
  { id: 'wood', name: '乾燥木材', k: 0.15 },
  { id: 'glass', name: '窗戶玻璃', k: 1.0 },
  { id: 'aluminum', name: '鋁合金', k: 200.0 },
];

export const ThermalConductionSimulator: React.FC = () => {
  const [matId, setMatId] = useState<string>('wood');
  const [thickCm, setThickCm] = useState<number>(2.0);
  const [deltaT, setDeltaT] = useState<number>(20.0);

  const mat = MATERIALS.find((m) => m.id === matId) || MATERIALS[1];
  const thickM = thickCm / 100;
  const flux = (mat.k * deltaT) / thickM;
  const rArea = thickM / mat.k;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">傅立葉一維穩態熱傳導模擬器（q″ = kΔT/L）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {MATERIALS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMatId(m.id)}
              className={`rounded-md border px-2 py-1 ${matId === m.id ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white'}`}
            >
              {m.name} ({m.k})
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>平板厚度 L</span>
            <span className="font-mono font-semibold">{thickCm.toFixed(1)} cm</span>
          </span>
          <input type="range" min={0.5} max={10.0} step={0.5} value={thickCm} onChange={(e) => setThickCm(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>兩面溫差 ΔT</span>
            <span className="font-mono font-semibold">{deltaT.toFixed(1)} K</span>
          </span>
          <input type="range" min={5} max={50} step={1} value={deltaT} onChange={(e) => setDeltaT(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">熱導率 k</div>
          <div className="font-mono text-base font-bold text-slate-700">{mat.k} W/(m·K)</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">穩態熱通量 q″</div>
          <div className="font-mono text-base font-bold text-amber-600">{flux >= 1000 ? flux.toLocaleString('en-US', { maximumFractionDigits: 1 }) : flux.toFixed(1)} W/m²</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">單位面積熱阻 L/k</div>
          <div className="font-mono text-sm font-bold text-indigo-700">{rArea < 0.001 ? rArea.toExponential(2) : rArea.toFixed(4)} m²·K/W</div>
        </div>
      </div>

      <svg viewBox="0 0 380 140" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        {MATERIALS.map((m, idx) => {
          const fVal = (m.k * deltaT) / thickM;
          const logW = Math.max(8, ((Math.log10(fVal) - 0.5) / 5.5) * 230);
          const y = 20 + idx * 28;
          return (
            <g key={m.id}>
              <text x="14" y={y + 13} fontSize="10" fill="#475569">{m.name}</text>
              <rect x="82" y={y} width={Math.min(230, logW)} height="18" rx="3" fill={m.id === matId ? '#4f46e5' : '#cbd5e1'} />
              <text x={88 + Math.min(230, logW)} y={y + 13} fontSize="10" fill="#334155">
                {fVal >= 1000 ? `${(fVal / 1000).toFixed(1)}k` : fVal.toFixed(1)}
              </text>
            </g>
          );
        })}
        <text x="190" y="135" textAnchor="middle" fontSize="10" fill="#64748b">對數尺度熱通量對照（W/m²）</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：一維穩態純傳導教學模型（不含表面對流熱阻與輻射換熱）；瞬間觸摸冷熱感另受熱滲透係數影響。
      </p>
    </div>
  );
};
