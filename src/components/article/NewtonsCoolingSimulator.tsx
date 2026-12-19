import React, { useMemo, useState } from 'react';

export const NewtonsCoolingSimulator: React.FC = () => {
  const [t0, setT0] = useState<number>(90);
  const [tEnv, setTEnv] = useState<number>(20);
  const [k, setK] = useState<number>(0.05);

  const halfLife = Math.LN2 / k;
  const tempAt = (t: number) => tEnv + (t0 - tEnv) * Math.exp(-k * t);
  const t10 = tempAt(10);
  const t20 = tempAt(20);
  const t30 = tempAt(30);

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const t = i;
      const temp = tEnv + (t0 - tEnv) * Math.exp(-k * t);
      const x = 48 + (t / 60) * 310;
      const y = 175 - (temp / 100) * 145;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [t0, tEnv, k]);

  const envY = 175 - (tEnv / 100) * 145;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">牛頓冷卻定律模擬器（集總電容模型）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button type="button" onClick={() => { setT0(90); setTEnv(20); setK(0.05); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            馬克杯 (k=0.050)
          </button>
          <button type="button" onClick={() => { setT0(90); setTEnv(20); setK(0.015); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            保溫杯 (k=0.015)
          </button>
          <button type="button" onClick={() => { setT0(90); setTEnv(20); setK(0.10); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            吹風冷卻 (k=0.100)
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>初始溫度 T₀</span>
            <span className="font-mono font-semibold">{t0.toFixed(1)} °C</span>
          </span>
          <input type="range" min={40} max={100} step={1} value={t0} onChange={(e) => setT0(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>環境室溫 T_env</span>
            <span className="font-mono font-semibold">{tEnv.toFixed(1)} °C</span>
          </span>
          <input type="range" min={0} max={35} step={1} value={tEnv} onChange={(e) => setTEnv(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>冷卻常數 k</span>
            <span className="font-mono font-semibold">{k.toFixed(3)} min⁻¹</span>
          </span>
          <input type="range" min={0.01} max={0.12} step={0.005} value={k} onChange={(e) => setK(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-4 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2 border border-slate-200">
          <div className="text-xs text-slate-500">冷卻半衰期</div>
          <div className="font-mono text-sm font-bold text-indigo-700">{halfLife.toFixed(2)} min</div>
        </div>
        <div className="rounded-lg bg-white p-2 border border-slate-200">
          <div className="text-xs text-slate-500">10 分鐘</div>
          <div className="font-mono text-sm font-bold text-amber-600">{t10.toFixed(2)} °C</div>
        </div>
        <div className="rounded-lg bg-white p-2 border border-slate-200">
          <div className="text-xs text-slate-500">20 分鐘</div>
          <div className="font-mono text-sm font-bold text-sky-700">{t20.toFixed(2)} °C</div>
        </div>
        <div className="rounded-lg bg-white p-2 border border-slate-200">
          <div className="text-xs text-slate-500">30 分鐘</div>
          <div className="font-mono text-sm font-bold text-emerald-700">{t30.toFixed(2)} °C</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="48" y1="175" x2="358" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1={envY} x2="358" y2={envY} stroke="#0284c7" strokeWidth="1.2" strokeDasharray="4 4" />
        <path d={curvePath} fill="none" stroke="#ea580c" strokeWidth="2.5" />
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">時間 t (min)</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">溫度 T (°C)</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">0</text>
        <text x="203" y="188" textAnchor="middle" fontSize="10" fill="#64748b">30</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">60</text>
        <text x="42" y="178" textAnchor="end" fontSize="10" fill="#64748b">0</text>
        <text x="42" y="106" textAnchor="end" fontSize="10" fill="#64748b">50</text>
        <text x="42" y="34" textAnchor="end" fontSize="10" fill="#64748b">100</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：藍色虛線為環境室溫 T_env。此為均勻內部溫度與常數對流係數之線性冷卻模型，未含蒸發潛熱與 T⁴ 熱輻射修正。
      </p>
    </div>
  );
};
