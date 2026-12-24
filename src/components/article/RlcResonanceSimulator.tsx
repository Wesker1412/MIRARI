import React, { useMemo, useState } from 'react';

const L_H = 1e-3;
const C_F = 1e-6;
const V_RMS = 10.0;

export const RlcResonanceSimulator: React.FC = () => {
  const [res, setRes] = useState<number>(10);

  const f0 = 1 / (2 * Math.PI * Math.sqrt(L_H * C_F));
  const qFactor = (1 / res) * Math.sqrt(L_H / C_F);
  const bwHz = f0 / qFactor;
  const iMax = V_RMS / res;

  const yMax = Math.max(1.2, Math.ceil(iMax * 1.15 * 10) / 10);

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 80; i++) {
      const f = 1000 + (i / 80) * 9000;
      const w = 2 * Math.PI * f;
      const xNet = w * L_H - 1 / (w * C_F);
      const z = Math.sqrt(res * res + xNet * xNet);
      const cur = V_RMS / z;
      const x = 48 + ((f - 1000) / 9000) * 310;
      const y = 175 - (cur / yMax) * 145;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [res, yMax]);

  const f0X = 48 + ((f0 - 1000) / 9000) * 310;
  const halfY = 175 - ((iMax / Math.SQRT2) / yMax) * 145;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">串聯 RLC 共振頻率響應模擬器（L=1 mH, C=1 μF, V=10 V）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[5, 10, 20].map((r) => (
            <button key={r} type="button" onClick={() => setRes(r)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
              R = {r} Ω
            </button>
          ))}
        </div>
      </div>

      <div className="mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>串聯電阻 R（f₀ = {f0.toFixed(1)} Hz）</span>
            <span className="font-mono font-semibold">{res.toFixed(1)} Ω</span>
          </span>
          <input type="range" min={5} max={25} step={1} value={res} onChange={(e) => setRes(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">品質因子 Q</div>
          <div className="font-mono text-base font-bold text-indigo-700">{qFactor.toFixed(3)}</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">−3 dB 頻寬 Δf</div>
          <div className="font-mono text-base font-bold text-amber-600">{bwHz.toFixed(1)} Hz</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">共振電流 I_max</div>
          <div className="font-mono text-base font-bold text-emerald-700">{iMax.toFixed(3)} A</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="48" y1="175" x2="358" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1={f0X} y1="30" x2={f0X} y2="175" stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 3" />
        <line x1="48" y1={halfY} x2="358" y2={halfY} stroke="#d97706" strokeWidth="1.2" strokeDasharray="4 3" />
        <path d={curvePath} fill="none" stroke="#4f46e5" strokeWidth="2.5" />
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">頻率 f (kHz)</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">電流 I_rms (A)</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">1</text>
        <text x={f0X} y="188" textAnchor="middle" fontSize="10" fill="#4f46e5">5.03</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">10</text>
        <text x="42" y="178" textAnchor="end" fontSize="10" fill="#64748b">0</text>
        <text x="42" y="106" textAnchor="end" fontSize="10" fill="#64748b">{(yMax / 2).toFixed(2)}</text>
        <text x="42" y="34" textAnchor="end" fontSize="10" fill="#64748b">{yMax.toFixed(2)}</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：橘色虛線為 −3 dB 半功率電流水平（I_max/√2）；理想集總參數模型未含高頻寄生參數。
      </p>
    </div>
  );
};
