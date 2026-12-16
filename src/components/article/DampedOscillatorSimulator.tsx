import React, { useMemo, useState } from 'react';

const W0 = 2 * Math.PI; // f0 = 1.00 Hz

function evalDisplacement(t: number, zeta: number): number {
  if (Math.abs(zeta - 1.0) < 1e-4) {
    return (1 + W0 * t) * Math.exp(-W0 * t);
  }
  if (zeta < 1.0) {
    const wd = W0 * Math.sqrt(1 - zeta * zeta);
    return Math.exp(-zeta * W0 * t) * (Math.cos(wd * t) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(wd * t));
  }
  const s = Math.sqrt(zeta * zeta - 1);
  const r1 = W0 * (-zeta + s);
  const r2 = W0 * (-zeta - s);
  const c1 = -r2 / (r1 - r2);
  const c2 = r1 / (r1 - r2);
  return c1 * Math.exp(r1 * t) + c2 * Math.exp(r2 * t);
}

export const DampedOscillatorSimulator: React.FC = () => {
  const [zeta, setZeta] = useState<number>(0.1);

  const qFactor = 1 / (2 * zeta);
  const fdHz = zeta < 1.0 ? Math.sqrt(1 - zeta * zeta) : 0;
  const regime =
    Math.abs(zeta - 1.0) < 0.02
      ? '臨界阻尼 (無過衝最快回正)'
      : zeta < 1.0
        ? '欠阻尼 (振盪衰減)'
        : '過阻尼 (無振盪緩慢回正)';

  const w = 440;
  const h = 195;
  const padL = 46;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxT = 3.0;

  const toX = (t: number) => padL + (t / maxT) * plotW;
  const toY = (x: number) => padT + ((1.1 - x) / 2.2) * plotH;

  const { curvePath, critPath } = useMemo(() => {
    const pts: string[] = [];
    const cPts: string[] = [];
    for (let i = 0; i <= 90; i++) {
      const t = (i / 90) * maxT;
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(t).toFixed(1)},${toY(evalDisplacement(t, zeta)).toFixed(1)}`);
      cPts.push(`${i === 0 ? 'M' : 'L'}${toX(t).toFixed(1)},${toY(evalDisplacement(t, 1.0)).toFixed(1)}`);
    }
    return { curvePath: pts.join(' '), critPath: cPts.join(' ') };
  }, [zeta]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            阻尼簡諧振盪與品質因子 Q 模擬器（f₀ = 1.00 Hz，靜止釋放）
          </h4>
          <p className="text-xs text-slate-400">
            藍線：當前阻尼比 ζ = {zeta.toFixed(2)} · 黃虛線：臨界阻尼參考 ζ = 1.00
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setZeta(0.1)}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            欠阻尼 (ζ = 0.10)
          </button>
          <button
            type="button"
            onClick={() => setZeta(0.5)}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            中欠阻尼 (ζ = 0.50)
          </button>
          <button
            type="button"
            onClick={() => setZeta(1.0)}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            臨界阻尼 (ζ = 1.00)
          </button>
          <button
            type="button"
            onClick={() => setZeta(2.0)}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            過阻尼 (ζ = 2.00)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[-1, -0.5, 0, 0.5, 1].map((tick) => (
            <g key={tick}>
              <line
                x1={padL}
                y1={toY(tick)}
                x2={w - padR}
                y2={toY(tick)}
                stroke={tick === 0 ? '#475569' : '#1e293b'}
              />
              <text x={padL - 6} y={toY(tick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {tick.toFixed(1)}
              </text>
            </g>
          ))}
          <path d={critPath} fill="none" stroke="#fbbf24" strokeWidth="1.5" strokeDasharray="4 3" />
          <path d={curvePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            時間 t (0.0 – 3.0 s，x(0) = 1.0, v(0) = 0)
          </text>
        </svg>
      </div>

      <div className="mt-4">
        <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">阻尼比 ζ</span>
            <span className="font-mono text-sky-400">{zeta.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.05}
            max={2.5}
            step={0.05}
            value={zeta}
            onChange={(e) => setZeta(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">模型參數 Q = 1/(2ζ)</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{qFactor.toFixed(2)}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">阻尼振盪頻率 f_d</div>
          <div className="font-mono text-sm font-semibold text-sky-300">
            {zeta < 1.0 ? `${fdHz.toFixed(3)} Hz` : '無振盪'}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">阻尼流態</div>
          <div className="font-mono text-xs font-semibold text-emerald-300">{regime}</div>
        </div>
      </div>
    </div>
  );
};

export default DampedOscillatorSimulator;
