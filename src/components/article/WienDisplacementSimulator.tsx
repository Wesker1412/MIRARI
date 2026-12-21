import React, { useMemo, useState } from 'react';

const WIEN_B = 2897771.955;
const HC_KB = 1.438776877e7; // nm * K

function planckRel(lamNm: number, tempK: number): number {
  const x = HC_KB / (lamNm * tempK);
  if (x > 700) return 0;
  return 1 / (Math.pow(lamNm, 5) * (Math.exp(x) - 1));
}

export const WienDisplacementSimulator: React.FC = () => {
  const [tempK, setTempK] = useState<number>(5778);

  const lamMax = WIEN_B / tempK;
  const band = lamMax < 380 ? '紫外線區（< 380 nm）' : lamMax <= 750 ? '可見光區（380–750 nm）' : '紅外線區（> 750 nm）';

  const curvePath = useMemo(() => {
    const peakVal = planckRel(lamMax, tempK);
    const pts: string[] = [];
    for (let i = 0; i <= 80; i++) {
      const lam = 150 + (i / 80) * 1450;
      const norm = peakVal > 0 ? planckRel(lam, tempK) / peakVal : 0;
      const x = 48 + ((lam - 150) / 1450) * 310;
      const y = 175 - norm * 140;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [tempK, lamMax]);

  const visX1 = 48 + ((380 - 150) / 1450) * 310;
  const visX2 = 48 + ((750 - 150) / 1450) * 310;
  const peakX = Math.min(358, Math.max(48, 48 + ((lamMax - 150) / 1450) * 310));

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">維恩位移定律與正規化黑體光譜模擬器</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button type="button" onClick={() => setTempK(3000)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            3,000 K (紅矮星)
          </button>
          <button type="button" onClick={() => setTempK(5778)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            5,778 K (太陽)
          </button>
          <button type="button" onClick={() => setTempK(10000)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            10,000 K (織女星級)
          </button>
        </div>
      </div>

      <div className="mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>黑體有效溫度 T</span>
            <span className="font-mono font-semibold">{tempK.toLocaleString()} K</span>
          </span>
          <input type="range" min={2500} max={12000} step={1} value={tempK} onChange={(e) => setTempK(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">按波長分布峰值 λ_max</div>
          <div className="font-mono text-base font-bold text-indigo-700">{lamMax.toFixed(1)} nm</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">峰值所在波段</div>
          <div className="text-sm font-bold text-amber-700">{band}</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <rect x={visX1} y="30" width={visX2 - visX1} height="145" fill="#fef3c7" opacity="0.6" />
        <line x1="48" y1="175" x2="358" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1={peakX} y1="35" x2={peakX} y2="175" stroke="#dc2626" strokeWidth="1.2" strokeDasharray="4 3" />
        <path d={curvePath} fill="none" stroke="#4f46e5" strokeWidth="2.5" />
        <text x={(visX1 + visX2) / 2} y="44" textAnchor="middle" fontSize="9" fill="#b45309">可見光 380–750 nm</text>
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">波長 λ (nm)</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">正規化 B_λ</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">150</text>
        <text x="203" y="188" textAnchor="middle" fontSize="10" fill="#64748b">875</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">1600</text>
        <text x="42" y="178" textAnchor="end" fontSize="10" fill="#64748b">0</text>
        <text x="42" y="106" textAnchor="end" fontSize="10" fill="#64748b">0.5</text>
        <text x="42" y="34" textAnchor="end" fontSize="10" fill="#64748b">1.0</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：曲線為按單位波長間隔正規化之理想黑體光譜 B_λ / B_λ(λ_max)，不含恆星大氣吸收線；人眼色感由整段可見光譜的相對強度分布決定，不能僅憑單一峰值波長位置直接推定顏色。
      </p>
    </div>
  );
};
