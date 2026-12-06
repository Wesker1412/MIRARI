import React, { useMemo, useState } from 'react';

interface SubstanceSpec {
  id: 'water' | 'ethanol' | 'nitrogen';
  name: string;
  dhVapJ: number; // J/mol
  tRefK: number; // boiling point at 101.325 kPa
  tMinC: number;
  tMaxC: number;
}

const SUBSTANCES: Record<SubstanceSpec['id'], SubstanceSpec> = {
  water: { id: 'water', name: '水 (H₂O)', dhVapJ: 40650, tRefK: 373.15, tMinC: 50, tMaxC: 130 },
  ethanol: { id: 'ethanol', name: '乙醇 (C₂H₅OH)', dhVapJ: 38560, tRefK: 351.44, tMinC: 35, tMaxC: 110 },
  nitrogen: { id: 'nitrogen', name: '液態氮 (N₂)', dhVapJ: 5570, tRefK: 77.36, tMinC: -206, tMaxC: -186 },
};

const R_GAS = 8.3145;
const P_REF_KPA = 101.325;

function isaPressureKpa(altitudeM: number): number {
  return P_REF_KPA * Math.pow(1 - 2.25577e-5 * altitudeM, 5.25588);
}

function vaporPressureKpa(tempC: number, spec: SubstanceSpec): number {
  const tK = tempC + 273.15;
  return P_REF_KPA * Math.exp((-spec.dhVapJ / R_GAS) * (1 / tK - 1 / spec.tRefK));
}

function boilingPointC(pressureKpa: number, spec: SubstanceSpec): number {
  const invT = 1 / spec.tRefK - (R_GAS / spec.dhVapJ) * Math.log(pressureKpa / P_REF_KPA);
  return 1 / invT - 273.15;
}

export const ClausiusClapeyronSimulator: React.FC = () => {
  const [subId, setSubId] = useState<SubstanceSpec['id']>('water');
  const [altitudeM, setAltitudeM] = useState<number>(0);
  const [gaugeKpa, setGaugeKpa] = useState<number>(0);

  const spec = SUBSTANCES[subId];
  const atmKpa = isaPressureKpa(altitudeM);
  const totalP = atmKpa + gaugeKpa;
  const tbC = boilingPointC(totalP, spec);

  const w = 440;
  const h = 210;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const pMax = 240;

  const toX = (tC: number) => padL + ((tC - spec.tMinC) / (spec.tMaxC - spec.tMinC)) * plotW;
  const toY = (pKpa: number) => padT + (1 - Math.min(pMax, Math.max(0, pKpa)) / pMax) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    const steps = 80;
    for (let i = 0; i <= steps; i++) {
      const tC = spec.tMinC + (i / steps) * (spec.tMaxC - spec.tMinC);
      const p = vaporPressureKpa(tC, spec);
      if (p <= pMax) {
        pts.push(`${pts.length === 0 ? 'M' : 'L'}${toX(tC).toFixed(1)},${toY(p).toFixed(1)}`);
      }
    }
    return pts.join(' ');
  }, [spec]);

  const dotX = Math.min(w - padR, Math.max(padL, toX(tbC)));
  const dotY = toY(totalP);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            克勞修斯－克拉佩龍飽和蒸氣壓與沸點模擬器
          </h4>
          <p className="text-xs text-slate-400">
            定值 ΔH_vap 近似與 ISA 標準大氣氣壓模型 · 拖動海拔或快鍋表壓觀察 P–T 相邊界交點
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setSubId('water');
              setAltitudeM(3952);
              setGaugeKpa(0);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            玉山主峰 (3,952m)
          </button>
          <button
            type="button"
            onClick={() => {
              setSubId('water');
              setAltitudeM(8849);
              setGaugeKpa(0);
            }}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            聖母峰頂 (8,849m)
          </button>
          <button
            type="button"
            onClick={() => {
              setSubId('water');
              setAltitudeM(0);
              setGaugeKpa(80);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            壓力鍋 (+80 kPa)
          </button>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        {(Object.keys(SUBSTANCES) as SubstanceSpec['id'][]).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubId(id)}
            className={`rounded-lg border px-2.5 py-1 ${
              subId === id
                ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            {SUBSTANCES[id].name}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 60, 120, 180, 240].map((pTick) => (
            <g key={pTick}>
              <line x1={padL} y1={toY(pTick)} x2={w - padR} y2={toY(pTick)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(pTick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {pTick}
              </text>
            </g>
          ))}
          <path d={curvePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <line x1={padL} y1={dotY} x2={w - padR} y2={dotY} stroke="#f59e0b" strokeDasharray="4 3" />
          <line x1={dotX} y1={dotY} x2={dotX} y2={h - padB} stroke="#f43f5e" strokeDasharray="3 3" />
          <circle cx={dotX} cy={dotY} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            溫度 T (°C) · 區間 {spec.tMinC}°C – {spec.tMaxC}°C
          </text>
          <text
            x={12}
            y={padT + plotH / 2}
            textAnchor="middle"
            fill="#94a3b8"
            fontSize="10"
            transform={`rotate(-90 12 ${padT + plotH / 2})`}
          >
            壓力 P (kPa)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">海拔高度 h</span>
            <span className="font-mono text-sky-400">{altitudeM} m</span>
          </div>
          <input
            type="range"
            min={0}
            max={9000}
            step={50}
            value={altitudeM}
            onChange={(e) => setAltitudeM(parseInt(e.target.value, 10))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">額外加壓（快鍋表壓）</span>
            <span className="font-mono text-rose-400">+{gaugeKpa} kPa</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={gaugeKpa}
            onChange={(e) => setGaugeKpa(parseInt(e.target.value, 10))}
            className="w-full accent-rose-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">環境總壓 P</div>
          <div className="font-mono text-sm font-semibold text-amber-300">
            {totalP.toFixed(1)} kPa
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">沸點溫度 T_b</div>
          <div className="font-mono text-sm font-semibold text-rose-400">
            {tbC.toFixed(1)} °C
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">莫耳汽化焓 ΔH_vap</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {(spec.dhVapJ / 1000).toFixed(2)} kJ/mol
          </div>
        </div>
      </div>
    </div>
  );
};

export default ClausiusClapeyronSimulator;
