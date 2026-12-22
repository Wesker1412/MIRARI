import React, { useMemo, useState } from 'react';

export const BeatFrequencySimulator: React.FC = () => {
  const [f1] = useState<number>(440);
  const [deltaF, setDeltaF] = useState<number>(2.0);

  const f2 = f1 + deltaF;
  const fBeat = Math.abs(deltaF);
  const beatPeriod = fBeat > 0 ? 1 / fBeat : null;

  const { wavePath, envPos, envNeg } = useMemo(() => {
    const w: string[] = [];
    const ep: string[] = [];
    const en: string[] = [];
    const tMax = 1.0;
    const carrierVis = 28; // visual carrier cycles for clear envelope display
    for (let i = 0; i <= 200; i++) {
      const t = (i / 200) * tMax;
      const x = 48 + (t / tMax) * 310;
      const env = Math.cos(Math.PI * fBeat * t);
      const yVal = env * Math.cos(2 * Math.PI * carrierVis * t);
      const yW = 102.5 - yVal * 62;
      const yP = 102.5 - Math.abs(env) * 62;
      const yN = 102.5 + Math.abs(env) * 62;
      w.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${yW.toFixed(1)}`);
      ep.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${yP.toFixed(1)}`);
      en.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${yN.toFixed(1)}`);
    }
    return { wavePath: w.join(' '), envPos: ep.join(' '), envNeg: en.join(' ') };
  }, [fBeat]);

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">聲波拍頻與包絡模擬器（f₁ = 440.0 Hz）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[0.0, 2.0, 5.0].map((df) => (
            <button key={df} type="button" onClick={() => setDeltaF(df)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
              Δf = {df.toFixed(1)} Hz
            </button>
          ))}
        </div>
      </div>

      <div className="mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>頻率差 Δf = f₂ − f₁（f₂ = {f2.toFixed(1)} Hz）</span>
            <span className="font-mono font-semibold">{deltaF.toFixed(1)} Hz</span>
          </span>
          <input type="range" min={0} max={10} step={0.5} value={deltaF} onChange={(e) => setDeltaF(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">拍頻 f_beat</div>
          <div className="font-mono text-base font-bold text-indigo-700">{fBeat.toFixed(1)} Hz</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">拍週期 T_beat</div>
          <div className="font-mono text-base font-bold text-amber-600">{beatPeriod === null ? '無拍動' : `${beatPeriod.toFixed(3)} s`}</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">平均載波頻率</div>
          <div className="font-mono text-base font-bold text-emerald-700">{((f1 + f2) / 2).toFixed(2)} Hz</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="48" y1="102.5" x2="358" y2="102.5" stroke="#cbd5e1" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <path d={wavePath} fill="none" stroke="#93c5fd" strokeWidth="1.2" />
        <path d={envPos} fill="none" stroke="#d97706" strokeWidth="2" strokeDasharray="4 3" />
        <path d={envNeg} fill="none" stroke="#d97706" strokeWidth="2" strokeDasharray="4 3" />
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">時間 t (s)</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">正規化振幅</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">0</text>
        <text x="203" y="188" textAnchor="middle" fontSize="10" fill="#64748b">0.5</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">1.0</text>
        <text x="42" y="168" textAnchor="end" fontSize="10" fill="#64748b">-2A</text>
        <text x="42" y="106" textAnchor="end" fontSize="10" fill="#64748b">0</text>
        <text x="42" y="44" textAnchor="end" fontSize="10" fill="#64748b">+2A</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：橘色虛線為真實拍頻包絡 ±2A|cos(πΔft)|；為便於肉眼辨識，圖中藍色載波以示意頻率繪製。
      </p>
    </div>
  );
};
