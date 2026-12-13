import React, { useMemo, useState } from 'react';

const VS_VOLT = 10.0;

export const RcCircuitSimulator: React.FC = () => {
  const [rKohm, setRKohm] = useState<number>(10);
  const [cUf, setCUf] = useState<number>(100);
  const [tauMult, setTauMult] = useState<number>(1.0);

  const tauSec = (rKohm * 1e3) * (cUf * 1e-6);
  const tSec = tauMult * tauSec;
  const chgFrac = 1 - Math.exp(-tauMult);
  const disFrac = Math.exp(-tauMult);

  const w = 440;
  const h = 195;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxTau = 5.0;

  const toX = (k: number) => padL + (k / maxTau) * plotW;
  const toY = (frac: number) => padT + (1 - frac) * plotH;

  const { chgPath, disPath } = useMemo(() => {
    const cPts: string[] = [];
    const dPts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const k = (i / 60) * maxTau;
      cPts.push(`${i === 0 ? 'M' : 'L'}${toX(k).toFixed(1)},${toY(1 - Math.exp(-k)).toFixed(1)}`);
      dPts.push(`${i === 0 ? 'M' : 'L'}${toX(k).toFixed(1)},${toY(Math.exp(-k)).toFixed(1)}`);
    }
    return { chgPath: cPts.join(' '), disPath: dPts.join(' ') };
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            理想串聯 RC 電路充放電模擬器（V_s = 10.0 V）
          </h4>
          <p className="text-xs text-slate-400">
            時間常數 τ = R·C = {tauSec.toFixed(2)} s · 藍線：充電 1 − e^(−t/τ) / 黃虛線：放電 e^(−t/τ)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTauMult(1.0)}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            t = 1τ (63.2%)
          </button>
          <button
            type="button"
            onClick={() => setTauMult(3.0)}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            t = 3τ (95.0%)
          </button>
          <button
            type="button"
            onClick={() => setTauMult(5.0)}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            t = 5τ (99.3%)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 0.25, 0.5, 0.75, 1].map((g) => (
            <g key={g}>
              <line x1={padL} y1={toY(g)} x2={w - padR} y2={toY(g)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(g) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {Math.round(g * 100)}%
              </text>
            </g>
          ))}
          <path d={disPath} fill="none" stroke="#fbbf24" strokeWidth="1.8" strokeDasharray="4 3" />
          <path d={chgPath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(tauMult)} cy={toY(chgFrac)} r="4.5" fill="#f43f5e" />
          <circle cx={toX(tauMult)} cy={toY(disFrac)} r="4.0" fill="#fbbf24" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            無因次時間 t / τ (0 – 5τ，當前實際時間 t = {tSec.toFixed(2)} s)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">電阻 R</span>
            <span className="font-mono text-sky-400">{rKohm} kΩ</span>
          </div>
          <input
            type="range"
            min={1}
            max={50}
            step={1}
            value={rKohm}
            onChange={(e) => setRKohm(parseInt(e.target.value, 10))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">電容 C</span>
            <span className="font-mono text-emerald-300">{cUf} μF</span>
          </div>
          <input
            type="range"
            min={10}
            max={500}
            step={10}
            value={cUf}
            onChange={(e) => setCUf(parseInt(e.target.value, 10))}
            className="w-full accent-emerald-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">觀測時間 t / τ</span>
            <span className="font-mono text-amber-300">{tauMult.toFixed(1)}τ</span>
          </div>
          <input
            type="range"
            min={0}
            max={5.0}
            step={0.1}
            value={tauMult}
            onChange={(e) => setTauMult(parseFloat(e.target.value))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">時間常數 τ = RC</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">{tauSec.toFixed(2)} s</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">充電電壓 V_充</div>
          <div className="font-mono text-sm font-semibold text-sky-300">
            {(VS_VOLT * chgFrac).toFixed(2)} V ({(chgFrac * 100).toFixed(1)}%)
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">放電電壓 V_放</div>
          <div className="font-mono text-sm font-semibold text-amber-300">
            {(VS_VOLT * disFrac).toFixed(2)} V ({(disFrac * 100).toFixed(1)}%)
          </div>
        </div>
      </div>
    </div>
  );
};

export default RcCircuitSimulator;
