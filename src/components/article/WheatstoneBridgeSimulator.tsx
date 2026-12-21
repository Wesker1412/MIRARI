import React, { useMemo, useState } from 'react';

const R0 = 1000;

export const WheatstoneBridgeSimulator: React.FC = () => {
  const [vs, setVs] = useState<number>(10.0);
  const [rx, setRx] = useState<number>(1010);

  const vgMv = vs * (rx / (R0 + rx) - 0.5) * 1000;
  const vLinMv = (vs / 4) * ((rx - R0) / R0) * 1000;
  const deltaPct = ((rx - R0) / R0) * 100;

  const yMax = Math.ceil((vs / 4) * 0.22 * 1000);

  const { exactPath, linPath } = useMemo(() => {
    const p1: string[] = [];
    const p2: string[] = [];
    for (let i = 0; i <= 50; i++) {
      const r = 800 + (i / 50) * 400;
      const v1 = vs * (r / (R0 + r) - 0.5) * 1000;
      const v2 = (vs / 4) * ((r - R0) / R0) * 1000;
      const x = 48 + ((r - 800) / 400) * 310;
      const y1 = 102.5 - (v1 / yMax) * 72.5;
      const y2 = 102.5 - (v2 / yMax) * 72.5;
      p1.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y1.toFixed(1)}`);
      p2.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y2.toFixed(1)}`);
    }
    return { exactPath: p1.join(' '), linPath: p2.join(' ') };
  }, [vs, yMax]);

  const curX = 48 + ((rx - 800) / 400) * 310;
  const curY = 102.5 - (vgMv / yMax) * 72.5;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">對稱惠斯通電橋模擬器（R₁=R₂=R₃=1,000 Ω）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button type="button" onClick={() => setRx(1000)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            零位平衡 (1,000 Ω)
          </button>
          <button type="button" onClick={() => setRx(1010)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            +1% (1,010 Ω)
          </button>
          <button type="button" onClick={() => setRx(1100)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            +10% (1,100 Ω)
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>待測電阻 R_x</span>
            <span className="font-mono font-semibold">{rx} Ω（{deltaPct >= 0 ? '+' : ''}{deltaPct.toFixed(1)}%）</span>
          </span>
          <input type="range" min={800} max={1200} step={2} value={rx} onChange={(e) => setRx(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>直流激勵電壓 V_s</span>
            <span className="font-mono font-semibold">{vs.toFixed(1)} V</span>
          </span>
          <input type="range" min={2} max={15} step={1} value={vs} onChange={(e) => setVs(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">精確橋間電壓 V_g</div>
          <div className="font-mono text-base font-bold text-indigo-700">{vgMv >= 0 ? '+' : ''}{vgMv.toFixed(3)} mV</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">小訊號線性近似</div>
          <div className="font-mono text-base font-bold text-slate-600">{vLinMv >= 0 ? '+' : ''}{vLinMv.toFixed(3)} mV</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">相對變化 ΔR/R₀</div>
          <div className="font-mono text-base font-bold text-amber-600">{deltaPct >= 0 ? '+' : ''}{deltaPct.toFixed(1)}%</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="48" y1="102.5" x2="358" y2="102.5" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <path d={linPath} fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="4 3" />
        <path d={exactPath} fill="none" stroke="#4f46e5" strokeWidth="2.5" />
        <circle cx={curX} cy={curY} r="5" fill="#d97706" stroke="#ffffff" strokeWidth="1.5" />
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">待測電阻 R_x (Ω)</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">V_g (mV)</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">800</text>
        <text x="203" y="188" textAnchor="middle" fontSize="10" fill="#64748b">1000</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">1200</text>
        <text x="42" y="178" textAnchor="end" fontSize="10" fill="#64748b">-{yMax}</text>
        <text x="42" y="106" textAnchor="end" fontSize="10" fill="#64748b">0</text>
        <text x="42" y="34" textAnchor="end" fontSize="10" fill="#64748b">+{yMax}</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：實線為精確橋間電壓，虛線為小訊號線性近似；假設電壓表輸入阻抗趨近無窮大。
      </p>
    </div>
  );
};
