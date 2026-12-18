import React, { useMemo, useState } from 'react';

const SPEED_OF_SOUND = 343.0;

export const AcousticPipeSimulator: React.FC = () => {
  const [pipeType, setPipeType] = useState<'open' | 'closed'>('open');
  const [lengthM, setLengthM] = useState<number>(0.5);
  const [modeIndex, setModeIndex] = useState<number>(0);

  const harmonics = pipeType === 'open' ? [1, 2, 3] : [1, 3, 5];
  const n = harmonics[modeIndex];
  const freq =
    pipeType === 'open'
      ? (n * SPEED_OF_SOUND) / (2 * lengthM)
      : (n * SPEED_OF_SOUND) / (4 * lengthM);

  const allFreqs = harmonics.map((h) =>
    pipeType === 'open'
      ? (h * SPEED_OF_SOUND) / (2 * lengthM)
      : (h * SPEED_OF_SOUND) / (4 * lengthM)
  );

  const { posPath, negPath } = useMemo(() => {
    const p1: string[] = [];
    const p2: string[] = [];
    for (let i = 0; i <= 80; i++) {
      const u = i / 80;
      const x = 45 + u * 290;
      const amp =
        pipeType === 'open'
          ? Math.cos(n * Math.PI * u)
          : Math.sin((n * Math.PI * u) / 2);
      const y1 = 100 - amp * 36;
      const y2 = 100 + amp * 36;
      p1.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y1.toFixed(1)}`);
      p2.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y2.toFixed(1)}`);
    }
    return { posPath: p1.join(' '), negPath: p2.join(' ') };
  }, [pipeType, n]);

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">開管／閉管空氣柱駐波模擬器（c = 343.0 m/s）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setPipeType('open')}
            className={`rounded-md border px-2 py-1 ${pipeType === 'open' ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white'}`}
          >
            兩端開管
          </button>
          <button
            type="button"
            onClick={() => setPipeType('closed')}
            className={`rounded-md border px-2 py-1 ${pipeType === 'closed' ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white'}`}
          >
            一端閉管
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>管長 L</span>
            <span className="font-mono font-semibold">{lengthM.toFixed(3)} m</span>
          </span>
          <input type="range" min={0.25} max={1.0} step={0.05} value={lengthM} onChange={(e) => setLengthM(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <div className="flex flex-col gap-1">
          <span>共振模態（第 {n} 諧波）</span>
          <div className="flex gap-1.5">
            {harmonics.map((h, idx) => (
              <button
                key={h}
                type="button"
                onClick={() => setModeIndex(idx)}
                className={`flex-1 rounded-md border py-1 text-xs ${modeIndex === idx ? 'border-amber-600 bg-amber-500 text-white' : 'border-slate-300 bg-white'}`}
              >
                n = {h}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        {allFreqs.map((f, idx) => (
          <div key={idx} className={`rounded-lg p-2.5 border ${idx === modeIndex ? 'bg-indigo-50 border-indigo-300' : 'bg-white border-slate-200'}`}>
            <div className="text-xs text-slate-500">第 {harmonics[idx]} 諧波</div>
            <div className="font-mono text-base font-bold text-indigo-700">{f.toFixed(1)} Hz</div>
          </div>
        ))}
      </div>

      <svg viewBox="0 0 380 185" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="45" y1="55" x2="335" y2="55" stroke="#334155" strokeWidth="3" />
        <line x1="45" y1="145" x2="335" y2="145" stroke="#334155" strokeWidth="3" />
        {pipeType === 'closed' && <line x1="45" y1="55" x2="45" y2="145" stroke="#334155" strokeWidth="4" />}
        <line x1="45" y1="100" x2="335" y2="100" stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 4" />
        <path d={posPath} fill="none" stroke="#4f46e5" strokeWidth="2.5" />
        <path d={negPath} fill="none" stroke="#93c5fd" strokeWidth="2" strokeDasharray="4 3" />
        <text x="190" y="172" textAnchor="middle" fontSize="11" fill="#475569">
          空氣分子縱向位移包絡（f_{n} = {freq.toFixed(1)} Hz）
        </text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：此為忽略管口端校正（約 0.61a）與管壁損耗之一維理想圓柱空氣柱模型。
      </p>
    </div>
  );
};
