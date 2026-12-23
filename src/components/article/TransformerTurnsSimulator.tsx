import React, { useState } from 'react';

const V1 = 120.0;
const N1 = 100;

export const TransformerTurnsSimulator: React.FC = () => {
  const [n2, setN2] = useState<number>(50);
  const [rLoad, setRLoad] = useState<number>(8);

  const ratio = n2 / N1;
  const v2 = V1 * ratio;
  const i2 = v2 / rLoad;
  const i1 = i2 * ratio;
  const rIn = (N1 / n2) * (N1 / n2) * rLoad;
  const powerW = v2 * i2;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">理想變壓器匝數比與反射阻抗模擬器（V₁ = 120 V, N₁ = 100）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button type="button" onClick={() => { setN2(50); setRLoad(8); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            2:1 降壓 (N₂=50)
          </button>
          <button type="button" onClick={() => { setN2(100); setRLoad(8); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            1:1 隔離 (N₂=100)
          </button>
          <button type="button" onClick={() => { setN2(200); setRLoad(8); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            1:2 升壓 (N₂=200)
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>二次側匝數 N₂</span>
            <span className="font-mono font-semibold">{n2} 匝（N₂/N₁ = {ratio.toFixed(2)}）</span>
          </span>
          <input type="range" min={25} max={250} step={5} value={n2} onChange={(e) => setN2(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>二次側純電阻負載 R_L</span>
            <span className="font-mono font-semibold">{rLoad} Ω</span>
          </span>
          <input type="range" min={4} max={32} step={2} value={rLoad} onChange={(e) => setRLoad(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2 border border-slate-200">
          <div className="text-xs text-slate-500">二次側電壓 V₂</div>
          <div className="font-mono text-sm font-bold text-indigo-700">{v2.toFixed(1)} V</div>
        </div>
        <div className="rounded-lg bg-white p-2 border border-slate-200">
          <div className="text-xs text-slate-500">I₁ / I₂</div>
          <div className="font-mono text-xs font-bold text-sky-700">{i1.toFixed(2)} / {i2.toFixed(2)} A</div>
        </div>
        <div className="rounded-lg bg-white p-2 border border-slate-200">
          <div className="text-xs text-slate-500">反射阻抗 R_in</div>
          <div className="font-mono text-sm font-bold text-amber-600">{rIn.toFixed(1)} Ω</div>
        </div>
        <div className="rounded-lg bg-white p-2 border border-slate-200">
          <div className="text-xs text-slate-500">傳輸功率 P</div>
          <div className="font-mono text-sm font-bold text-emerald-700">{powerW.toFixed(0)} W</div>
        </div>
      </div>

      <svg viewBox="0 0 380 135" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <rect x="172" y="22" width="10" height="90" fill="#94a3b8" rx="2" />
        <rect x="198" y="22" width="10" height="90" fill="#94a3b8" rx="2" />
        <rect x="45" y="34" width="115" height="66" rx="8" fill="#eef2ff" stroke="#4f46e5" strokeWidth="2" />
        <text x="102" y="60" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#3730a3">一次側 N₁ = {N1}</text>
        <text x="102" y="78" textAnchor="middle" fontSize="10" fill="#4338ca">{V1.toFixed(0)} V · {i1.toFixed(2)} A</text>

        <rect x="220" y="34" width="115" height="66" rx="8" fill="#ecfdf5" stroke="#059669" strokeWidth="2" />
        <text x="278" y="60" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#065f46">二次側 N₂ = {n2}</text>
        <text x="278" y="78" textAnchor="middle" fontSize="10" fill="#047857">{v2.toFixed(1)} V · {i2.toFixed(2)} A</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：理想交流變壓器模型（零銅損、零鐵損、零漏磁通），不適用於穩恆直流電源。
      </p>
    </div>
  );
};
