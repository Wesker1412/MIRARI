import React, { useMemo, useState } from 'react';

export const DecibelScaleSimulator: React.FC = () => {
  const [baseDb, setBaseDb] = useState<number>(60);
  const [count, setCount] = useState<number>(2);

  const deltaDb = 10 * Math.log10(count);
  const totalDb = baseDb + deltaDb;
  const totalIntensity = count * Math.pow(10, (baseDb - 120) / 10);

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 50; i++) {
      const n = 1 + (i / 50) * 99;
      const d = 10 * Math.log10(n);
      const x = 48 + ((n - 1) / 99) * 310;
      const y = 175 - (d / 22) * 145;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  const curX = 48 + ((count - 1) / 99) * 310;
  const curY = 175 - (deltaDb / 22) * 145;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">非相干聲源分貝疊加模擬器</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[1, 2, 10, 100].map((n) => (
            <button key={n} type="button" onClick={() => setCount(n)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
              N = {n}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>單一聲源聲強級 L₁</span>
            <span className="font-mono font-semibold">{baseDb.toFixed(1)} dB</span>
          </span>
          <input type="range" min={30} max={90} step={1} value={baseDb} onChange={(e) => setBaseDb(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>獨立非相干聲源數量 N</span>
            <span className="font-mono font-semibold">{count} 台</span>
          </span>
          <input type="range" min={1} max={100} step={1} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">總聲強級 L_tot</div>
          <div className="font-mono text-base font-bold text-indigo-700">{totalDb.toFixed(2)} dB</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">對數增量 ΔL_I</div>
          <div className="font-mono text-base font-bold text-amber-600">+{deltaDb.toFixed(2)} dB</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">總聲強 I_tot</div>
          <div className="font-mono text-xs font-bold text-emerald-700">{totalIntensity.toExponential(2)} W/m²</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="48" y1="175" x2="358" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <path d={curvePath} fill="none" stroke="#0284c7" strokeWidth="2.5" />
        <circle cx={curX} cy={curY} r="5" fill="#d97706" stroke="#ffffff" strokeWidth="1.5" />
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">獨立聲源數量 N</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">增量 ΔL_I (dB)</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">1</text>
        <text x="203" y="188" textAnchor="middle" fontSize="10" fill="#64748b">50</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">100</text>
        <text x="42" y="178" textAnchor="end" fontSize="10" fill="#64748b">0</text>
        <text x="42" y="106" textAnchor="end" fontSize="10" fill="#64748b">11</text>
        <text x="42" y="34" textAnchor="end" fontSize="10" fill="#64748b">22</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：僅適用彼此非相干（無固定相位干涉）之等聲強獨立聲源；相干波建設性干涉可達 +6.02 dB。
      </p>
    </div>
  );
};
