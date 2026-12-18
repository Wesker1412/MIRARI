import React, { useState } from 'react';

export const ArchimedesBuoyancySimulator: React.FC = () => {
  const [rhoObj, setRhoObj] = useState<number>(917);
  const [rhoFluid, setRhoFluid] = useState<number>(1025);

  const sinks = rhoObj > rhoFluid;
  const neutral = rhoObj === rhoFluid;
  const subFrac = Math.min(1, rhoObj / rhoFluid);
  const subPct = subFrac * 100;
  const abovePct = (1 - subFrac) * 100;

  const waterY = 85;
  const blockH = 80;
  const blockY = sinks ? 115 : neutral ? waterY + 14 : waterY - (1 - subFrac) * blockH;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">阿基米德浮力與浸沒體積比例模擬器（理想均勻柱體）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button type="button" onClick={() => { setRhoObj(917); setRhoFluid(1025); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            純冰 / 海水
          </button>
          <button type="button" onClick={() => { setRhoObj(917); setRhoFluid(1000); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            純冰 / 淡水
          </button>
          <button type="button" onClick={() => { setRhoObj(700); setRhoFluid(1000); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            橡木 / 淡水
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>物體平均密度 ρ_o</span>
            <span className="font-mono font-semibold">{rhoObj} kg/m³</span>
          </span>
          <input type="range" min={300} max={1200} step={1} value={rhoObj} onChange={(e) => setRhoObj(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>流體密度 ρ_f</span>
            <span className="font-mono font-semibold">{rhoFluid} kg/m³</span>
          </span>
          <input type="range" min={800} max={1260} step={1} value={rhoFluid} onChange={(e) => setRhoFluid(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">浸沒體積比例</div>
          <div className="font-mono text-lg font-bold text-sky-700">{subPct.toFixed(2)}%</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">露出水面比例</div>
          <div className="font-mono text-lg font-bold text-emerald-700">{abovePct.toFixed(2)}%</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">浮沉狀態</div>
          <div className="font-mono text-base font-bold text-slate-800">
            {sinks ? '下沉（ρ_o > ρ_f）' : neutral ? '中性浮力（可懸浮）' : '穩定漂浮'}
          </div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <rect x="20" y={waterY} width="340" height={200 - waterY} fill="#e0f2fe" />
        <line x1="20" y1={waterY} x2="360" y2={waterY} stroke="#0284c7" strokeWidth="2" />
        <rect x="140" y={blockY} width="100" height={blockH} rx="6" fill="#f8fafc" stroke="#334155" strokeWidth="2" />
        <text x="190" y={blockY + blockH / 2 + 4} textAnchor="middle" fontSize="11" fontWeight="bold" fill="#1e293b">
          {sinks ? '沉底' : neutral ? '完全浸沒（可懸浮）' : `${subPct.toFixed(1)}% 在水下`}
        </text>
        <text x="34" y={waterY - 6} fontSize="10" fill="#0369a1">水面</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：示意圖以等截面均勻密度柱體呈現；當 ρ_o = ρ_f 時為完全浸沒之中性浮力，可懸浮於水中而未必浮在水面。真實不規則冰山之水下深度比例與體積比例並不完全等同。
      </p>
    </div>
  );
};
