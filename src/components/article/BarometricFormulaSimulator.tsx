import React, { useMemo, useState } from 'react';

const R_GAS = 8.314462618;
const M_AIR = 0.0289644;
const G0 = 9.80665;
const P0 = 101.325;

export const BarometricFormulaSimulator: React.FC = () => {
  const [tempK, setTempK] = useState<number>(288.15);
  const [altKm, setAltKm] = useState<number>(3.952);

  const scaleH = (R_GAS * tempK) / (M_AIR * G0) / 1000;
  const halfZ = scaleH * Math.LN2;
  const pKpa = P0 * Math.exp(-altKm / scaleH);
  const pct = (pKpa / P0) * 100;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 50; i++) {
      const z = (i / 50) * 15;
      const p = P0 * Math.exp(-z / scaleH);
      const x = 48 + (z / 15) * 310;
      const y = 175 - (p / 110) * 145;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [scaleH]);

  const curX = 48 + (altKm / 15) * 310;
  const curY = 175 - (pKpa / 110) * 145;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">等溫大氣氣壓高度模擬器（P₀ = 101.325 kPa）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button type="button" onClick={() => { setTempK(288.15); setAltKm(3.952); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            玉山 (3.952 km)
          </button>
          <button
            type="button"
            onClick={() => {
              const t = 288.15;
              const h = (R_GAS * t) / (M_AIR * G0) / 1000;
              const zHalf = Number((h * Math.LN2).toFixed(3));
              setTempK(t);
              setAltKm(zHalf);
            }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
          >
            半壓高度 (約 5.846 km)
          </button>
          <button type="button" onClick={() => { setTempK(288.15); setAltKm(8.849); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            聖母峰 (8.849 km)
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>等溫大氣溫度 T</span>
            <span className="font-mono font-semibold">{tempK.toFixed(2)} K（{(tempK - 273.15).toFixed(1)} °C）</span>
          </span>
          <input type="range" min={220} max={320} step={0.05} value={tempK} onChange={(e) => setTempK(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>海拔高度 z</span>
            <span className="font-mono font-semibold">{altKm.toFixed(3)} km</span>
          </span>
          <input type="range" min={0} max={15} step={0.001} value={altKm} onChange={(e) => setAltKm(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">模型氣壓 P(z)</div>
          <div className="font-mono text-base font-bold text-indigo-700">約 {pKpa.toFixed(2)} kPa</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">相對海平面比例</div>
          <div className="font-mono text-base font-bold text-amber-600">{pct.toFixed(1)}%</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">標尺高度 H / 半壓</div>
          <div className="font-mono text-xs font-bold text-emerald-700">{scaleH.toFixed(3)} / {halfZ.toFixed(3)} km</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="48" y1="175" x2="358" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <path d={curvePath} fill="none" stroke="#0284c7" strokeWidth="2.5" />
        <circle cx={curX} cy={curY} r="5" fill="#d97706" stroke="#ffffff" strokeWidth="1.5" />
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">海拔高度 z (km)</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">氣壓 P (kPa)</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">0</text>
        <text x="203" y="188" textAnchor="middle" fontSize="10" fill="#64748b">7.5</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">15</text>
        <text x="42" y="178" textAnchor="end" fontSize="10" fill="#64748b">0</text>
        <text x="42" y="106" textAnchor="end" fontSize="10" fill="#64748b">55.0</text>
        <text x="42" y="34" textAnchor="end" fontSize="10" fill="#64748b">110.0</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：此為乾燥等溫理想大氣模型；真實對流層溫度隨海拔遞減，高海拔實測標準大氣壓低於 288.15 K 等溫估計。
      </p>
    </div>
  );
};
