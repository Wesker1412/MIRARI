import React, { useState } from 'react';

export const DiffractionGratingSimulator: React.FC = () => {
  const [linesPerMm, setLinesPerMm] = useState<number>(600);
  const [lambdaNm, setLambdaNm] = useState<number>(532);

  const dNm = 1e6 / linesPerMm;
  const mMax = Math.floor(dNm / lambdaNm);
  const orders: { m: number; deg: number }[] = [];
  for (let m = 1; m <= mMax; m++) {
    orders.push({ m, deg: (Math.asin((m * lambdaNm) / dNm) * 180) / Math.PI });
  }

  const rayColor = lambdaNm < 490 ? '#6366f1' : lambdaNm < 570 ? '#10b981' : '#ef4444';

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">正入射繞射光柵模擬器（d sin θ_m = m λ）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button type="button" onClick={() => setLambdaNm(450)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            藍紫 450 nm
          </button>
          <button type="button" onClick={() => setLambdaNm(532)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            綠光 532 nm
          </button>
          <button type="button" onClick={() => setLambdaNm(650)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            紅光 650 nm
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>刻線密度 N（d = {dNm.toFixed(2)} nm）</span>
            <span className="font-mono font-semibold">{linesPerMm} lines/mm</span>
          </span>
          <input type="range" min={300} max={1200} step={50} value={linesPerMm} onChange={(e) => setLinesPerMm(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>入射波長 λ</span>
            <span className="font-mono font-semibold">{lambdaNm} nm</span>
          </span>
          <input type="range" min={400} max={700} step={2} value={lambdaNm} onChange={(e) => setLambdaNm(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">一階繞射角 θ₁</div>
          <div className="font-mono text-base font-bold text-indigo-700">{orders[0] ? `${orders[0].deg.toFixed(2)}°` : '無'}</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">二階繞射角 θ₂</div>
          <div className="font-mono text-base font-bold text-amber-600">{orders[1] ? `${orders[1].deg.toFixed(2)}°` : '不存在'}</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">最高允許階數 m_max</div>
          <div className="font-mono text-base font-bold text-emerald-700">{mMax}</div>
        </div>
      </div>

      <svg viewBox="0 0 380 185" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="90" y1="25" x2="90" y2="160" stroke="#334155" strokeWidth="4" strokeDasharray="5 3" />
        <line x1="20" y1="92.5" x2="90" y2="92.5" stroke={rayColor} strokeWidth="3" />
        <line x1="90" y1="92.5" x2="345" y2="92.5" stroke={rayColor} strokeWidth="2" strokeDasharray="4 3" />
        <text x="352" y="96" fontSize="10" fill="#475569">m=0</text>
        {orders.map((o) => {
          const rad = (o.deg * Math.PI) / 180;
          const len = 130;
          const dx = Math.cos(rad) * len;
          const dy = Math.sin(rad) * len;
          return (
            <g key={o.m}>
              <line x1="90" y1="92.5" x2={90 + dx} y2={92.5 - dy} stroke={rayColor} strokeWidth="2" />
              <line x1="90" y1="92.5" x2={90 + dx} y2={92.5 + dy} stroke={rayColor} strokeWidth="2" />
              <text x={94 + dx} y={92.5 - dy} fontSize="10" fill="#334155">+{o.m} ({o.deg.toFixed(1)}°)</text>
            </g>
          );
        })}
        <text x="90" y="176" textAnchor="middle" fontSize="10" fill="#64748b">光柵平面</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：正入射平面波理想光柵模型；斜入射須計入入射角項 d(sin θ_m ± sin θ_i) = mλ。
      </p>
    </div>
  );
};
