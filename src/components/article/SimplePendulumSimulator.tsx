import React, { useMemo, useState } from 'react';

const G = 9.80665;

function agmEllipticRatio(deg: number): number {
  const k = Math.sin(((deg * Math.PI) / 180) / 2);
  let a = 1;
  let b = Math.sqrt(Math.max(1e-12, 1 - k * k));
  for (let i = 0; i < 16; i++) {
    const an = (a + b) / 2;
    b = Math.sqrt(a * b);
    a = an;
  }
  return 1 / a;
}

export const SimplePendulumSimulator: React.FC = () => {
  const [lengthM, setLengthM] = useState<number>(1.0);
  const [angleDeg, setAngleDeg] = useState<number>(60);

  const t0 = 2 * Math.PI * Math.sqrt(lengthM / G);
  const ratio = agmEllipticRatio(angleDeg);
  const tExact = t0 * ratio;
  const errPct = (ratio - 1) * 100;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const deg = 1 + (i / 60) * 119;
      const r = agmEllipticRatio(deg);
      const x = 48 + ((deg - 1) / 119) * 310;
      const y = 175 - ((r - 1) / 0.4) * 145;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  const curX = 48 + ((angleDeg - 1) / 119) * 310;
  const curY = 175 - ((ratio - 1) / 0.4) * 145;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">單擺大角度非線性週期模擬器（AGM 精確橢圓積分）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[5, 30, 60, 90].map((d) => (
            <button key={d} type="button" onClick={() => setAngleDeg(d)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
              {d}°
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>擺長 L</span>
            <span className="font-mono font-semibold">{lengthM.toFixed(2)} m</span>
          </span>
          <input type="range" min={0.25} max={2.5} step={0.05} value={lengthM} onChange={(e) => setLengthM(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>最大擺角 θ₀</span>
            <span className="font-mono font-semibold">{angleDeg}°</span>
          </span>
          <input type="range" min={1} max={120} step={1} value={angleDeg} onChange={(e) => setAngleDeg(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">小角度週期 T₀</div>
          <div className="font-mono text-base font-bold text-slate-700">{t0.toFixed(4)} s</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">精確週期 T(θ₀)</div>
          <div className="font-mono text-base font-bold text-indigo-700">{tExact.toFixed(4)} s</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">週期拉長比例</div>
          <div className="font-mono text-base font-bold text-amber-600">+{errPct.toFixed(2)}%</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="48" y1="175" x2="358" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <path d={curvePath} fill="none" stroke="#4f46e5" strokeWidth="2.5" />
        <circle cx={curX} cy={curY} r="5" fill="#d97706" stroke="#ffffff" strokeWidth="1.5" />
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">最大擺角 θ₀ (°)</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">比值 T(θ₀) / T₀</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">1°</text>
        <text x="203" y="188" textAnchor="middle" fontSize="10" fill="#64748b">60°</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">120°</text>
        <text x="42" y="178" textAnchor="end" fontSize="10" fill="#64748b">1.00</text>
        <text x="42" y="106" textAnchor="end" fontSize="10" fill="#64748b">1.20</text>
        <text x="42" y="34" textAnchor="end" fontSize="10" fill="#64748b">1.40</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：無阻尼、無質量剛性細桿之理想單擺模型（g = 9.80665 m/s²），120° 時比值為 1.3729（位於縱軸上限 1.40 內無截平）。
      </p>
    </div>
  );
};
