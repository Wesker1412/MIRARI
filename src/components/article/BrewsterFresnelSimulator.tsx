import React, { useMemo, useState } from 'react';

function fresnelReflectance(thetaDeg: number, n2: number): { rs: number; rp: number; thetaTDeg: number } {
  const n1 = 1.0;
  const ti = (thetaDeg * Math.PI) / 180;
  const sinT = (n1 / n2) * Math.sin(ti);
  const tt = Math.asin(Math.min(1, sinT));
  const thetaTDeg = (tt * 180) / Math.PI;
  if (thetaDeg < 0.001) {
    const r0 = Math.pow((n1 - n2) / (n1 + n2), 2);
    return { rs: r0, rp: r0, thetaTDeg: 0 };
  }
  const cosI = Math.cos(ti);
  const cosT = Math.cos(tt);
  const rs = Math.pow((n1 * cosI - n2 * cosT) / (n1 * cosI + n2 * cosT), 2);
  const rp = Math.pow((n1 * cosT - n2 * cosI) / (n1 * cosT + n2 * cosI), 2);
  return { rs, rp, thetaTDeg };
}

export const BrewsterFresnelSimulator: React.FC = () => {
  const [n2, setN2] = useState<number>(1.333);
  const [thetaDeg, setThetaDeg] = useState<number>(53.1);

  const brewsterDeg = (Math.atan(n2) * 180) / Math.PI;
  const cur = fresnelReflectance(thetaDeg, n2);

  const w = 440;
  const h = 210;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const toX = (deg: number) => padL + (deg / 89) * plotW;
  const toY = (r: number) => padT + (1 - r) * plotH;

  const { rsPath, rpPath } = useMemo(() => {
    const sPts: string[] = [];
    const pPts: string[] = [];
    for (let deg = 0; deg <= 89; deg += 1) {
      const { rs, rp } = fresnelReflectance(deg, n2);
      sPts.push(`${deg === 0 ? 'M' : 'L'}${toX(deg).toFixed(1)},${toY(rs).toFixed(1)}`);
      pPts.push(`${deg === 0 ? 'M' : 'L'}${toX(deg).toFixed(1)},${toY(rp).toFixed(1)}`);
    }
    return { rsPath: sPts.join(' '), rpPath: pPts.join(' ') };
  }, [n2]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            菲涅耳反射率與布魯斯特角模擬器（無損非磁性介電界面）
          </h4>
          <p className="text-xs text-slate-400">
            掃描 0°–89° · 藍線：s 偏振反射率 R_s · 紅線：p 偏振反射率 R_p（於 θ_B 嚴格歸零）
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setN2(1.333);
              setThetaDeg(Number(((Math.atan(1.333) * 180) / Math.PI).toFixed(2)));
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            水 (n₂=1.333)
          </button>
          <button
            type="button"
            onClick={() => {
              setN2(1.52);
              setThetaDeg(Number(((Math.atan(1.52) * 180) / Math.PI).toFixed(2)));
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            冕玻璃 (n₂=1.520)
          </button>
          <button
            type="button"
            onClick={() => {
              setN2(2.417);
              setThetaDeg(Number(((Math.atan(2.417) * 180) / Math.PI).toFixed(2)));
            }}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            鑽石 (n₂=2.417)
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
          <line
            x1={toX(brewsterDeg)}
            y1={padT}
            x2={toX(brewsterDeg)}
            y2={h - padB}
            stroke="#fbbf24"
            strokeDasharray="4 3"
          />
          <path d={rsPath} fill="none" stroke="#38bdf8" strokeWidth="2.2" />
          <path d={rpPath} fill="none" stroke="#f43f5e" strokeWidth="2.2" />
          <circle cx={toX(thetaDeg)} cy={toY(cur.rs)} r="4" fill="#38bdf8" />
          <circle cx={toX(thetaDeg)} cy={toY(cur.rp)} r="4" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            入射角 θ_i (0° – 89°) · 黃虛線 θ_B = {brewsterDeg.toFixed(1)}°
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">入射角 θ_i</span>
            <span className="font-mono text-rose-400">{thetaDeg.toFixed(1)}°</span>
          </div>
          <input
            type="range"
            min={0}
            max={89}
            step={0.1}
            value={thetaDeg}
            onChange={(e) => setThetaDeg(parseFloat(e.target.value))}
            className="w-full accent-rose-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">介質折射率 n₂（n₁ = 1.000）</span>
            <span className="font-mono text-sky-400">{n2.toFixed(3)}</span>
          </div>
          <input
            type="range"
            min={1.1}
            max={2.6}
            step={0.005}
            value={n2}
            onChange={(e) => setN2(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">布魯斯特角 θ_B</div>
          <div className="font-mono text-sm font-semibold text-amber-300">
            {brewsterDeg.toFixed(1)}°
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">p 偏振反射率 R_p</div>
          <div className="font-mono text-sm font-semibold text-rose-400">
            {(cur.rp * 100).toFixed(1)}%
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">s 偏振反射率 R_s</div>
          <div className="font-mono text-sm font-semibold text-sky-300">
            {(cur.rs * 100).toFixed(1)}%
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">反射與折射光夾角</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {(180 - (thetaDeg + cur.thetaTDeg)).toFixed(1)}°
          </div>
        </div>
      </div>
    </div>
  );
};

export default BrewsterFresnelSimulator;
