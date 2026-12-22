import React, { useMemo, useState } from 'react';

const R_GAS = 8.314462618;

export const OsmoticPressureSimulator: React.FC = () => {
  const [conc, setConc] = useState<number>(0.154);
  const [vanHoffI, setVanHoffI] = useState<number>(2);
  const [tempC, setTempC] = useState<number>(37);

  const tempK = tempC + 273.15;
  const piKpa = vanHoffI * conc * R_GAS * tempK;
  const piAtm = piKpa / 101.325;

  const yMax = Math.ceil((vanHoffI * 0.8 * R_GAS * tempK * 1.1) / 500) * 500;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let j = 0; j <= 40; j++) {
      const c = (j / 40) * 0.8;
      const p = vanHoffI * c * R_GAS * tempK;
      const x = 48 + (c / 0.8) * 310;
      const y = 175 - (p / yMax) * 145;
      pts.push(`${j === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [vanHoffI, tempK, yMax]);

  const curX = 48 + (conc / 0.8) * 310;
  const curY = 175 - (piKpa / yMax) * 145;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">凡特荷夫滲透壓模擬器（理想稀溶液 Π = icRT）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button type="button" onClick={() => { setConc(0.154); setVanHoffI(2); setTempC(37); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            生理食鹽水 (0.154 M)
          </button>
          <button type="button" onClick={() => { setConc(0.308); setVanHoffI(1); setTempC(37); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            理想等滲葡萄糖 (0.308 M)
          </button>
          <button type="button" onClick={() => { setConc(0.600); setVanHoffI(2); setTempC(20); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            海水參考 (0.600 M)
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>莫耳濃度 c</span>
            <span className="font-mono font-semibold">{conc.toFixed(3)} mol/L</span>
          </span>
          <input type="range" min={0.01} max={0.8} step={0.002} value={conc} onChange={(e) => setConc(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>凡特荷夫因子 i</span>
            <span className="font-mono font-semibold">{vanHoffI}</span>
          </span>
          <input type="range" min={1} max={3} step={1} value={vanHoffI} onChange={(e) => setVanHoffI(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>溫度 T</span>
            <span className="font-mono font-semibold">{tempC}°C ({tempK.toFixed(2)} K)</span>
          </span>
          <input type="range" min={5} max={50} step={1} value={tempC} onChange={(e) => setTempC(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">理想滲透壓 Π</div>
          <div className="font-mono text-base font-bold text-indigo-700">{piKpa.toFixed(1)} kPa</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">相當於大氣壓</div>
          <div className="font-mono text-base font-bold text-amber-600">{piAtm.toFixed(2)} atm</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">有效粒子濃度 ic</div>
          <div className="font-mono text-base font-bold text-emerald-700">{(vanHoffI * conc).toFixed(3)} mol/L</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="48" y1="175" x2="358" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <path d={curvePath} fill="none" stroke="#0284c7" strokeWidth="2.5" />
        <circle cx={curX} cy={curY} r="5" fill="#d97706" stroke="#ffffff" strokeWidth="1.5" />
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">溶質濃度 c (mol/L)</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">滲透壓 Π (kPa)</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">0</text>
        <text x="203" y="188" textAnchor="middle" fontSize="10" fill="#64748b">0.4</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">0.8</text>
        <text x="42" y="178" textAnchor="end" fontSize="10" fill="#64748b">0</text>
        <text x="42" y="106" textAnchor="end" fontSize="10" fill="#64748b">{(yMax / 2).toFixed(0)}</text>
        <text x="42" y="34" textAnchor="end" fontSize="10" fill="#64748b">{yMax}</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：此為理想稀溶液與理想完全解離近似；真實電解質受離子交互作用影響，滲透係數會偏離 1（大小與方向視濃度、溫度與組成而定）。
      </p>
    </div>
  );
};
