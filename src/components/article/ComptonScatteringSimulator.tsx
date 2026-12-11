import React, { useMemo, useState } from 'react';

const LAMBDA_C_PM = 2.42631023867; // pm
const HC_EV_PM = 1239841.984; // eV * pm
const LAMBDA_0_PM = 70.93; // Mo K-alpha1 X-ray (pm)

export const ComptonScatteringSimulator: React.FC = () => {
  const [thetaDeg, setThetaDeg] = useState<number>(90);

  const deltaLambda = LAMBDA_C_PM * (1 - Math.cos((thetaDeg * Math.PI) / 180));
  const lambdaPrime = LAMBDA_0_PM + deltaLambda;
  const e0Kev = HC_EV_PM / LAMBDA_0_PM / 1000;
  const ePrimeKev = HC_EV_PM / lambdaPrime / 1000;
  const kElectronKev = Math.max(0, e0Kev - ePrimeKev);

  const w = 440;
  const h = 195;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxDl = 5.0;

  const toX = (deg: number) => padL + (deg / 180) * plotW;
  const toY = (dl: number) => padT + (1 - dl / maxDl) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const deg = (i / 60) * 180;
      const dl = LAMBDA_C_PM * (1 - Math.cos((deg * Math.PI) / 180));
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(deg).toFixed(1)},${toY(dl).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            康普頓散射波長位移與反衝電子動能模擬器（自由電子模型）
          </h4>
          <p className="text-xs text-slate-400">
            鉬 Kα₁ 入射 X 射線 λ = 70.93 pm (17.48 keV) · Δλ = λ_C(1 − cosθ)，λ_C = 2.4263 pm
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setThetaDeg(0)}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            0° 前向散射：無波長位移、無能量轉移
          </button>
          <button
            type="button"
            onClick={() => setThetaDeg(90)}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            90° 直角散射 (λ_C)
          </button>
          <button
            type="button"
            onClick={() => setThetaDeg(180)}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            180° 背向散射 (2λ_C)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 1, 2, 3, 4, 5].map((tick) => (
            <g key={tick}>
              <line x1={padL} y1={toY(tick)} x2={w - padR} y2={toY(tick)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(tick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {tick} pm
              </text>
            </g>
          ))}
          <path d={curvePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(thetaDeg)} cy={toY(deltaLambda)} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            光子散射角 θ (0° – 180°，最大位移 2λ_C = 4.85 pm)
          </text>
        </svg>
      </div>

      <div className="mt-4">
        <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">光子散射角 θ</span>
            <span className="font-mono text-amber-300">{thetaDeg}°</span>
          </div>
          <input
            type="range"
            min={0}
            max={180}
            step={1}
            value={thetaDeg}
            onChange={(e) => setThetaDeg(parseInt(e.target.value, 10))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">波長位移 Δλ</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{deltaLambda.toFixed(2)} pm</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">散射波長 λ′</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{lambdaPrime.toFixed(2)} pm</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">散射光子能量 E′</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">{ePrimeKev.toFixed(2)} keV</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">反衝電子動能 K_e</div>
          <div className="font-mono text-sm font-semibold text-rose-400">{kElectronKev.toFixed(2)} keV</div>
        </div>
      </div>
    </div>
  );
};

export default ComptonScatteringSimulator;
