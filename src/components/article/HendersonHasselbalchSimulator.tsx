import React, { useMemo, useState } from 'react';

export const HendersonHasselbalchSimulator: React.FC = () => {
  const [pka, setPka] = useState<number>(4.76);
  const [logRatio, setLogRatio] = useState<number>(0.0); // log10([A-]/[HA])

  const ratio = Math.pow(10, logRatio);
  const ph = pka + logRatio;
  const baseFracPct = (ratio / (1 + ratio)) * 100;

  const w = 440;
  const h = 195;
  const padL = 46;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const minPh = Math.floor(pka - 2);
  const maxPh = Math.ceil(pka + 2);

  const toX = (fracPct: number) => padL + (fracPct / 100) * plotW;
  const toY = (p: number) => padT + (1 - (p - minPh) / (maxPh - minPh)) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const f = 2 + (i / 60) * 96; // 2% to 98%
      const r = f / (100 - f);
      const p = pka + Math.log10(r);
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(f).toFixed(1)},${toY(p).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [pka, minPh, maxPh]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            亨德森－哈塞爾巴爾赫緩衝溶液模擬器（理想稀薄模型）
          </h4>
          <p className="text-xs text-slate-400">
            pH = pK_a + log₁₀([A⁻]/[HA]) · 當前 pK_a = {pka.toFixed(2)}（斜率最平緩區位於 pK_a ± 1）
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setPka(4.76);
              setLogRatio(-1.0);
            }}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            醋酸 1:10 (pH 3.76)
          </button>
          <button
            type="button"
            onClick={() => {
              setPka(4.76);
              setLogRatio(0.0);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            醋酸 1:1 (pH 4.76)
          </button>
          <button
            type="button"
            onClick={() => {
              setPka(4.76);
              setLogRatio(1.0);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            醋酸 10:1 (pH 5.76)
          </button>
          <button
            type="button"
            onClick={() => {
              setPka(6.1);
              setLogRatio(Math.log10(20));
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            血液緩衝 (pK_a′=6.10, 20:1)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[minPh, (minPh + maxPh) / 2, maxPh].map((tick) => (
            <g key={tick}>
              <line x1={padL} y1={toY(tick)} x2={w - padR} y2={toY(tick)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(tick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                pH {tick.toFixed(1)}
              </text>
            </g>
          ))}
          <path d={curvePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(baseFracPct)} cy={toY(ph)} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            共軛鹼占比 [A⁻]/([HA]+[A⁻]) (0% – 100%，50% 處緩衝容量最大)
          </text>
        </svg>
      </div>

      <div className="mt-4">
        <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">對數比值 log₁₀([A⁻]/[HA])</span>
            <span className="font-mono text-sky-400">
              {logRatio >= 0 ? `+${logRatio.toFixed(2)}` : logRatio.toFixed(2)}（比值 {ratio.toFixed(2)}）
            </span>
          </div>
          <input
            type="range"
            min={-1.5}
            max={1.5}
            step={0.05}
            value={logRatio}
            onChange={(e) => setLogRatio(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">計算 pH 值</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{ph.toFixed(2)}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">比值 [A⁻]/[HA]</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{ratio.toFixed(2)}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">共軛鹼占比</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">{baseFracPct.toFixed(1)}%</div>
        </div>
      </div>
    </div>
  );
};

export default HendersonHasselbalchSimulator;
