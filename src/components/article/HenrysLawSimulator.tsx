import React, { useState } from 'react';

interface GasSpec {
  id: 'co2' | 'o2' | 'n2';
  name: string;
  hCp: number; // mmol / (L * atm) at 25°C pure water (Sander 2023)
  maxP: number;
}

const GASES: Record<GasSpec['id'], GasSpec> = {
  co2: { id: 'co2', name: 'CO₂ 二氧化碳 (33.44)', hCp: 33.43725, maxP: 5.0 },
  o2: { id: 'o2', name: 'O₂ 氧氣 (1.32)', hCp: 1.317225, maxP: 5.0 },
  n2: { id: 'n2', name: 'N₂ 氮氣 (0.648)', hCp: 0.64848, maxP: 5.0 },
};

export const HenrysLawSimulator: React.FC = () => {
  const [gasId, setGasId] = useState<GasSpec['id']>('co2');
  const [pAtm, setPAtm] = useState<number>(3.0);

  const gas = GASES[gasId];
  const concMmol = gas.hCp * pAtm;

  const w = 440;
  const h = 195;
  const padL = 52;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxC = gas.hCp * gas.maxP;

  const toX = (p: number) => padL + (p / gas.maxP) * plotW;
  const toY = (c: number) => padT + (1 - c / maxC) * plotH;

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            亨利定律氣體溶解平衡模擬器（25°C 純水物理溶解模型）
          </h4>
          <p className="text-xs text-slate-400">
            c = Hᶜᵖ · P_gas · Sander (2023) 25°C 標準亨利常數（單位：mmol·L⁻¹·atm⁻¹）
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setGasId('co2');
              setPAtm(3.0);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            CO₂ 碳酸飲料 (3.0 atm)
          </button>
          <button
            type="button"
            onClick={() => {
              setGasId('n2');
              setPAtm(0.78);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            N₂ 海面空氣 (0.78 atm)
          </button>
          <button
            type="button"
            onClick={() => {
              setGasId('n2');
              setPAtm(3.12);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            N₂ 水深 30 m (3.12 atm)
          </button>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        {(Object.keys(GASES) as GasSpec['id'][]).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setGasId(id)}
            className={`rounded-lg border px-2.5 py-1 ${
              gasId === id
                ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            {GASES[id].name}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const val = f * maxC;
            return (
              <g key={f}>
                <line x1={padL} y1={toY(val)} x2={w - padR} y2={toY(val)} stroke="#1e293b" />
                <text x={padL - 6} y={toY(val) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                  {val >= 10 ? val.toFixed(0) : val.toFixed(2)}
                </text>
              </g>
            );
          })}
          <line x1={toX(0)} y1={toY(0)} x2={toX(gas.maxP)} y2={toY(maxC)} stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(pAtm)} cy={toY(concMmol)} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            氣體分壓 P_gas (0.0 – 5.0 atm，縱軸為平衡溶解濃度 mmol/L)
          </text>
        </svg>
      </div>

      <div className="mt-4">
        <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">上方氣體分壓 P_gas</span>
            <span className="font-mono text-amber-300">{pAtm.toFixed(2)} atm</span>
          </div>
          <input
            type="range"
            min={0.1}
            max={5.0}
            step={0.02}
            value={pAtm}
            onChange={(e) => setPAtm(parseFloat(e.target.value))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">亨利常數 Hᶜᵖ (25°C)</div>
          <div className="font-mono text-sm font-semibold text-amber-300">
            {gas.hCp >= 10 ? gas.hCp.toFixed(2) : gas.hCp.toFixed(3)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">平衡溶氣濃度 c</div>
          <div className="font-mono text-sm font-semibold text-sky-300">
            {concMmol >= 10 ? concMmol.toFixed(1) : concMmol.toFixed(2)} mmol/L
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">相對 1.0 atm 倍率</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">{pAtm.toFixed(2)}×</div>
        </div>
      </div>
    </div>
  );
};

export default HenrysLawSimulator;
