import React, { useMemo, useState } from 'react';

function formatTime(sec: number): string {
  if (sec < 1) return `${(sec * 1000).toFixed(2)} ms`;
  if (sec < 120) return `${sec.toFixed(1)} s`;
  if (sec < 7200) return `${(sec / 60).toFixed(2)} min`;
  return `${(sec / 3600).toFixed(2)} hr`;
}

export const FickDiffusionSimulator: React.FC = () => {
  const [logUm, setLogUm] = useState<number>(1.0); // 10^1 = 10 um
  const [dUm2s, setDUm2s] = useState<number>(1000); // 1.0e-9 m^2/s = 1000 um^2/s

  const distUm = Math.pow(10, logUm);
  const tSec = (distUm * distUm) / (2 * dUm2s);

  const w = 440;
  const h = 195;
  const padL = 52;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minLogL = 0; // 1 um
  const maxLogL = 4; // 10,000 um = 1 cm
  const minLogT = -4; // 0.1 ms
  const maxLogT = 6; // 10^6 s

  const toX = (ll: number) => padL + ((ll - minLogL) / (maxLogL - minLogL)) * plotW;
  const toY = (lt: number) => {
    const clamped = Math.max(minLogT, Math.min(maxLogT, lt));
    return padT + (1 - (clamped - minLogT) / (maxLogT - minLogT)) * plotH;
  };

  const linePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 40; i++) {
      const ll = minLogL + (i / 40) * (maxLogL - minLogL);
      const l = Math.pow(10, ll);
      const t = (l * l) / (2 * dUm2s);
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(ll).toFixed(1)},${toY(Math.log10(t)).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [dUm2s]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            菲克擴散特徵時間 t = L² / (2D) 雙對數模擬器（1D 自由擴散）
          </h4>
          <p className="text-xs text-slate-400">
            預設水中典型小分子 D = 1,000 μm²/s (1.0×10⁻⁹ m²/s) · 雙對數圖斜率恆為 2
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setLogUm(0);
              setDUm2s(1000);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            細菌 (1 μm)
          </button>
          <button
            type="button"
            onClick={() => {
              setLogUm(1);
              setDUm2s(1000);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            真核細胞 (10 μm)
          </button>
          <button
            type="button"
            onClick={() => {
              setLogUm(3);
              setDUm2s(1000);
            }}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            1 mm 組織 (1,000 μm)
          </button>
          <button
            type="button"
            onClick={() => {
              setLogUm(4);
              setDUm2s(1000);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            1 cm 尺度 (10,000 μm)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[-3, -1, 1, 3, 5].map((lt) => (
            <g key={lt}>
              <line x1={padL} y1={toY(lt)} x2={w - padR} y2={toY(lt)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(lt) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                10^{lt} s
              </text>
            </g>
          ))}
          <path d={linePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(logUm)} cy={toY(Math.log10(tSec))} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            擴散距離 L 對數刻度 (1 μm – 10,000 μm = 1 cm)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">擴散距離 L</span>
            <span className="font-mono text-sky-400">
              {distUm >= 1000 ? `${(distUm / 1000).toFixed(2)} mm` : `${distUm.toFixed(1)} μm`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={4}
            step={0.1}
            value={logUm}
            onChange={(e) => setLogUm(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">擴散係數 D</span>
            <span className="font-mono text-amber-300">{dUm2s} μm²/s</span>
          </div>
          <input
            type="range"
            min={100}
            max={2000}
            step={100}
            value={dUm2s}
            onChange={(e) => setDUm2s(parseInt(e.target.value, 10))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">擴散距離 L</div>
          <div className="font-mono text-sm font-semibold text-sky-300">
            {distUm >= 1000 ? `${distUm.toLocaleString()} μm` : `${distUm.toFixed(1)} μm`}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">特徵擴散時間 t</div>
          <div className="font-mono text-sm font-semibold text-rose-400">{formatTime(tSec)}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">原始秒數</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {tSec < 1 ? `${tSec.toFixed(4)} s` : `${Math.round(tSec).toLocaleString()} s`}
          </div>
        </div>
      </div>
    </div>
  );
};

export default FickDiffusionSimulator;
