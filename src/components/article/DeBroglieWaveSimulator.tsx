import React, { useMemo, useState } from 'react';

const H_PLANCK = 6.62607015e-34;
const M_E = 9.1093837015e-31;
const E_CHARGE = 1.602176634e-19;
const C_LIGHT = 299792458;

function calcLambdaPm(volt: number) {
  const nonRel = (H_PLANCK / Math.sqrt(2 * M_E * E_CHARGE * volt)) * 1e12;
  const rel =
    (H_PLANCK / Math.sqrt(2 * M_E * E_CHARGE * volt * (1 + (E_CHARGE * volt) / (2 * M_E * C_LIGHT * C_LIGHT)))) * 1e12;
  return { nonRel, rel };
}

export const DeBroglieWaveSimulator: React.FC = () => {
  const [volt, setVolt] = useState<number>(200000);

  const { nonRel, rel } = calcLambdaPm(volt);
  const diffPct = ((nonRel - rel) / rel) * 100;

  const w = 440;
  const h = 195;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const minKv = 10;
  const maxKv = 300;
  const maxPm = 14;

  const toX = (kv: number) => padL + ((Math.max(minKv, Math.min(maxKv, kv)) - minKv) / (maxKv - minKv)) * plotW;
  const toY = (pm: number) => padT + (1 - Math.min(maxPm, pm) / maxPm) * plotH;

  const { relPath, nonRelPath } = useMemo(() => {
    const rPts: string[] = [];
    const nPts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const kv = minKv + (i / 60) * (maxKv - minKv);
      const { nonRel: nr, rel: rl } = calcLambdaPm(kv * 1000);
      rPts.push(`${i === 0 ? 'M' : 'L'}${toX(kv).toFixed(1)},${toY(rl).toFixed(1)}`);
      nPts.push(`${i === 0 ? 'M' : 'L'}${toX(kv).toFixed(1)},${toY(nr).toFixed(1)}`);
    }
    return { relPath: rPts.join(' '), nonRelPath: nPts.join(' ') };
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            德布羅意電子物質波與相對論波長模擬器
          </h4>
          <p className="text-xs text-slate-400">
            藍線：相對論精確波長 · 黃虛線：非相對論近似（10–300 kV 圖域；54 V 預設讀數直接顯示於下方）
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setVolt(54)}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            54 V 戴維森－革末實驗
          </button>
          <button
            type="button"
            onClick={() => setVolt(10000)}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            10 kV 掃描電鏡
          </button>
          <button
            type="button"
            onClick={() => setVolt(200000)}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            200 kV 透射電鏡
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 3, 6, 9, 12].map((tick) => (
            <g key={tick}>
              <line x1={padL} y1={toY(tick)} x2={w - padR} y2={toY(tick)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(tick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {tick} pm
              </text>
            </g>
          ))}
          <path d={nonRelPath} fill="none" stroke="#fbbf24" strokeWidth="1.6" strokeDasharray="4 3" />
          <path d={relPath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          {volt >= 10000 && <circle cx={toX(volt / 1000)} cy={toY(rel)} r="4.5" fill="#f43f5e" />}
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            加速電壓 V (10 – 300 kV，當前 V = {volt >= 1000 ? `${(volt / 1000).toFixed(0)} kV` : `${volt} V`})
          </text>
        </svg>
      </div>

      <div className="mt-4">
        <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">電子槍加速電壓 V</span>
            <span className="font-mono text-sky-400">
              {volt >= 1000 ? `${(volt / 1000).toFixed(0)} kV` : `${volt} V`}
            </span>
          </div>
          <input
            type="range"
            min={10000}
            max={300000}
            step={10000}
            value={Math.max(10000, volt)}
            onChange={(e) => setVolt(parseInt(e.target.value, 10))}
            className="w-full accent-sky-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">相對論波長 λ_rel</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{rel.toFixed(2)} pm</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">非相對論近似 λ_nr</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{nonRel.toFixed(2)} pm</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">非相對論高估幅度</div>
          <div className="font-mono text-sm font-semibold text-rose-400">+{diffPct.toFixed(1)}%</div>
        </div>
      </div>
    </div>
  );
};

export default DeBroglieWaveSimulator;
