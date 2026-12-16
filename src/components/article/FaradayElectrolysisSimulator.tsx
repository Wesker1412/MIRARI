import React, { useState } from 'react';

const FARADAY = 96485.33212; // C / mol

interface IonSpec {
  id: 'cu' | 'ag' | 'al';
  label: string;
  molarMass: number;
  z: number;
}

const IONS: Record<IonSpec['id'], IonSpec> = {
  cu: { id: 'cu', label: '銅 Cu²⁺ (z=2)', molarMass: 63.546, z: 2 },
  ag: { id: 'ag', label: '銀 Ag⁺ (z=1)', molarMass: 107.8682, z: 1 },
  al: { id: 'al', label: '鋁 Al³⁺ (z=3)', molarMass: 26.9815, z: 3 },
};

export const FaradayElectrolysisSimulator: React.FC = () => {
  const [ionId, setIonId] = useState<IonSpec['id']>('cu');
  const [currentA, setCurrentA] = useState<number>(2.0);
  const [minutes, setMinutes] = useState<number>(60);

  const ion = IONS[ionId];
  const chargeC = currentA * (minutes * 60);
  const massG = (chargeC * ion.molarMass) / (ion.z * FARADAY);

  const w = 440;
  const h = 195;
  const padL = 50;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxMin = 120;
  const maxMass = Math.max(1, ((currentA * maxMin * 60 * ion.molarMass) / (ion.z * FARADAY)) * 1.05);

  const toX = (m: number) => padL + (m / maxMin) * plotW;
  const toY = (g: number) => padT + (1 - g / maxMass) * plotH;

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            法拉第電解定量析出模擬器（理想 100% 法拉第效率）
          </h4>
          <p className="text-xs text-slate-400">
            m = I · t · M / (z · F) · F = 96,485.33 C/mol（未計入析氫等副反應損耗）
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(IONS) as IonSpec['id'][]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setIonId(id);
                setCurrentA(2.0);
                setMinutes(60);
              }}
              className={`rounded-lg border px-2.5 py-1 text-xs ${
                ionId === id
                  ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              {IONS[id].label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const val = f * maxMass;
            return (
              <g key={f}>
                <line x1={padL} y1={toY(val)} x2={w - padR} y2={toY(val)} stroke="#1e293b" />
                <text x={padL - 6} y={toY(val) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                  {val.toFixed(1)} g
                </text>
              </g>
            );
          })}
          <line
            x1={toX(0)}
            y1={toY(0)}
            x2={toX(maxMin)}
            y2={toY((currentA * maxMin * 60 * ion.molarMass) / (ion.z * FARADAY))}
            stroke="#38bdf8"
            strokeWidth="2.4"
          />
          <circle cx={toX(minutes)} cy={toY(massG)} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            通電時間 t (0 – 120 分鐘，析出質量隨時間線性累積)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">直流電流 I</span>
            <span className="font-mono text-sky-400">{currentA.toFixed(1)} A</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={5.0}
            step={0.5}
            value={currentA}
            onChange={(e) => setCurrentA(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">通電時間 t</span>
            <span className="font-mono text-amber-300">{minutes} min</span>
          </div>
          <input
            type="range"
            min={10}
            max={120}
            step={10}
            value={minutes}
            onChange={(e) => setMinutes(parseInt(e.target.value, 10))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">總電荷量 Q = It</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{chargeC.toLocaleString()} C</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">理論析出質量 m</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{massG.toFixed(3)} g</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">電子莫耳數 Q/F</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {(chargeC / FARADAY).toFixed(4)} mol
          </div>
        </div>
      </div>
    </div>
  );
};

export default FaradayElectrolysisSimulator;
