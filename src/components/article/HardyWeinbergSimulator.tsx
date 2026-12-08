import React, { useMemo, useState } from 'react';

export const HardyWeinbergSimulator: React.FC = () => {
  const [q0, setQ0] = useState<number>(0.1);
  const [selS, setSelS] = useState<number>(0.0);

  const p0 = 1 - q0;
  const fAA = p0 * p0;
  const fAa = 2 * p0 * q0;
  const faa = q0 * q0;

  const isExtinct = q0 >= 1 && selS >= 1;

  const trajectory = useMemo(() => {
    const pts: { gen: number; q: number }[] = [{ gen: 0, q: q0 }];
    if (isExtinct) {
      return pts;
    }
    let q = q0;
    for (let t = 1; t <= 50; t++) {
      const denom = 1 - selS * q * q;
      if (denom <= 1e-12) break;
      q = (q - selS * q * q) / denom;
      pts.push({ gen: t, q });
    }
    return pts;
  }, [q0, selS, isExtinct]);

  const q50 = trajectory[trajectory.length - 1].q;

  // HWE parabola SVG
  const pw = 240;
  const ph = 185;
  const toPX = (qVal: number) => 30 + qVal * 195;
  const toPY = (fVal: number) => 155 - fVal * 135;

  const aaCurve = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 50; i++) {
      const qv = i / 50;
      pts.push(`${i === 0 ? 'M' : 'L'}${toPX(qv).toFixed(1)},${toPY(qv * qv).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  const hetCurve = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 50; i++) {
      const qv = i / 50;
      pts.push(`${i === 0 ? 'M' : 'L'}${toPX(qv).toFixed(1)},${toPY(2 * qv * (1 - qv)).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  const domCurve = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 50; i++) {
      const qv = i / 50;
      pts.push(`${i === 0 ? 'M' : 'L'}${toPX(qv).toFixed(1)},${toPY((1 - qv) * (1 - qv)).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  // 50-gen trajectory SVG
  const tw = 240;
  const th = 185;
  const toTX = (gen: number) => 34 + (gen / 50) * 190;
  const toTY = (qv: number) => 155 - qv * 135;
  const trajPath = trajectory
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${toTX(pt.gen).toFixed(1)},${toTY(pt.q).toFixed(1)}`)
    .join(' ');

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            哈代－溫伯格平衡與 50 世代隱性選擇模擬器
          </h4>
          <p className="text-xs text-slate-400">
            無限大隨機交配決定論模型 · 對照 HWE 基因型拋物線與異型合子屏蔽效應
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setQ0(0.1);
              setSelS(0.0);
            }}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            無天擇平衡 (s=0)
          </button>
          <button
            type="button"
            onClick={() => {
              setQ0(0.5);
              setSelS(0.0);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            等頻率 (p=q=0.50)
          </button>
          <button
            type="button"
            onClick={() => {
              setQ0(0.1);
              setSelS(1.0);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            隱性致死 (s=1.0, q₀=0.10)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="mb-1 text-xs text-slate-400">HWE 基因型拋物線（藍 AA · 綠 Aa · 紅 aa）</div>
          <svg viewBox={`0 0 ${pw} ${ph}`} className="h-auto w-full">
            <line x1={30} y1={155} x2={225} y2={155} stroke="#334155" />
            <path d={domCurve} fill="none" stroke="#38bdf8" strokeWidth="1.8" />
            <path d={hetCurve} fill="none" stroke="#34d399" strokeWidth="2.0" />
            <path d={aaCurve} fill="none" stroke="#f43f5e" strokeWidth="1.8" />
            <line x1={toPX(q0)} y1={18} x2={toPX(q0)} y2={155} stroke="#fbbf24" strokeDasharray="3 3" />
            <circle cx={toPX(q0)} cy={toPY(fAa)} r="3.5" fill="#34d399" />
            <text x={127} y={175} textAnchor="middle" fill="#94a3b8" fontSize="9.5">
              隱性等位基因頻率 q (0 – 1)
            </text>
          </svg>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="mb-1 text-xs text-slate-400">50 世代隱性頻率 q_t 演化軌跡</div>
          <svg viewBox={`0 0 ${tw} ${th}`} className="h-auto w-full">
            <line x1={34} y1={155} x2={224} y2={155} stroke="#334155" />
            <line x1={34} y1={20} x2={34} y2={155} stroke="#334155" />
            <path d={trajPath} fill="none" stroke="#fbbf24" strokeWidth="2.2" />
            <circle cx={toTX(50)} cy={toTY(q50)} r="3.5" fill="#f43f5e" />
            <text x={129} y={175} textAnchor="middle" fill="#94a3b8" fontSize="9.5">
              世代數 t (0 – 50 代)
            </text>
          </svg>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">初始隱性頻率 q₀</span>
            <span className="font-mono text-sky-400">{(q0 * 100).toFixed(0)}%</span>
          </div>
          <input
            type="range"
            min={0.02}
            max={0.95}
            step={0.01}
            value={q0}
            onChange={(e) => setQ0(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">隱性選擇係數 s（aa 適應度 1 - s）</span>
            <span className="font-mono text-rose-400">{selS.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={selS}
            onChange={(e) => setSelS(parseFloat(e.target.value))}
            className="w-full accent-rose-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">初始 AA (p²)</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{(fAA * 100).toFixed(1)}%</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">初始 Aa (2pq)</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">{(fAa * 100).toFixed(1)}%</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">初始 aa (q²)</div>
          <div className="font-mono text-sm font-semibold text-rose-400">{(faa * 100).toFixed(1)}%</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">第 50 世代 q_50</div>
          <div className="font-mono text-sm font-semibold text-amber-300">
            {isExtinct ? '無繁殖族群' : `${(q50 * 100).toFixed(2)}%`}
          </div>
        </div>
      </div>
    </div>
  );
};

export default HardyWeinbergSimulator;
