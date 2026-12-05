import React, { useMemo, useState } from 'react';

interface SirPoint {
  t: number;
  s: number;
  i: number;
  r: number;
}

function solveSirRk4(r0: number, infectiousDays: number, vaxFraction: number): {
  series: SirPoint[];
  peakI: number;
  peakDay: number;
  sFinal: number;
  iEnd: number;
  converged: boolean;
  totalInfected: number;
  herdThreshold: number;
  overshoot: number;
} {
  const gamma = 1 / Math.max(1, infectiousDays);
  const beta = r0 * gamma;
  const i0 = 0.002;
  const r0Init = Math.min(0.995, Math.max(0, vaxFraction));
  const s0 = Math.max(0, 1 - r0Init - i0);

  let s = s0;
  let i = i0;
  let r = r0Init;
  const dt = 0.25;
  const totalDays = 160;
  const steps = Math.floor(totalDays / dt);

  const series: SirPoint[] = [];
  let peakI = i;
  let peakDay = 0;

  for (let step = 0; step <= steps; step++) {
    const t = step * dt;
    if (step % 2 === 0) {
      series.push({ t, s, i, r });
    }
    if (i > peakI) {
      peakI = i;
      peakDay = t;
    }

    const ds1 = -beta * s * i;
    const di1 = beta * s * i - gamma * i;
    const dr1 = gamma * i;

    const s2 = s + 0.5 * dt * ds1;
    const i2 = i + 0.5 * dt * di1;
    const ds2 = -beta * s2 * i2;
    const di2 = beta * s2 * i2 - gamma * i2;
    const dr2 = gamma * i2;

    const s3 = s + 0.5 * dt * ds2;
    const i3 = i + 0.5 * dt * di2;
    const ds3 = -beta * s3 * i3;
    const di3 = beta * s3 * i3 - gamma * i3;
    const dr3 = gamma * i3;

    const s4 = s + dt * ds3;
    const i4 = i + dt * di3;
    const ds4 = -beta * s4 * i4;
    const di4 = beta * s4 * i4 - gamma * i4;
    const dr4 = gamma * i4;

    s = Math.max(0, s + (dt / 6) * (ds1 + 2 * ds2 + 2 * ds3 + ds4));
    i = Math.max(0, i + (dt / 6) * (di1 + 2 * di2 + 2 * di3 + di4));
    r = Math.min(1, r + (dt / 6) * (dr1 + 2 * dr2 + 2 * dr3 + dr4));
  }

  const herdThreshold = r0 > 1 ? 1 - 1 / r0 : 0;
  const sFinal = s;
  const iEnd = i;
  const converged = iEnd < 0.001 && r0 * sFinal < 1;
  const totalInfected = Math.max(0, s0 + i0 - sFinal);
  const sThreshold = r0 > 1 ? 1 / r0 : 1;
  const overshoot = converged && r0 > 1 && s0 > sThreshold ? Math.max(0, sThreshold - sFinal) : 0;

  return { series, peakI, peakDay, sFinal, iEnd, converged, totalInfected, herdThreshold, overshoot };
}

export const SirEpidemicSimulator: React.FC = () => {
  const [r0, setR0] = useState<number>(3.0);
  const [infectiousDays, setInfectiousDays] = useState<number>(5);
  const [vaxPct, setVaxPct] = useState<number>(0);

  const sim = useMemo(
    () => solveSirRk4(r0, infectiousDays, vaxPct / 100),
    [r0, infectiousDays, vaxPct]
  );

  const w = 440;
  const h = 220;
  const padL = 40;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const toX = (t: number) => padL + (t / 160) * plotW;
  const toY = (val: number) => padT + (1 - val) * plotH;

  const sPath = sim.series
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toX(p.t).toFixed(1)},${toY(p.s).toFixed(1)}`)
    .join(' ');
  const iPath = sim.series
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toX(p.t).toFixed(1)},${toY(p.i).toFixed(1)}`)
    .join(' ');
  const rPath = sim.series
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toX(p.t).toFixed(1)},${toY(p.r).toFixed(1)}`)
    .join(' ');

  const sThresholdY = r0 > 1 ? toY(1 / r0) : null;

  // Phase plane (S vs I)
  const pw = 240;
  const ph = 220;
  const pPlotW = pw - 44;
  const pPlotH = ph - 44;
  const pToX = (sVal: number) => 32 + sVal * pPlotW;
  const pToY = (iVal: number) => 16 + (1 - iVal) * pPlotH;
  const phasePath = sim.series
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${pToX(p.s).toFixed(1)},${pToY(p.i).toFixed(1)}`)
    .join(' ');

  const rEffInitial = r0 * Math.max(0, 1 - vaxPct / 100 - 0.002);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            Kermack–McKendrick SIR 傳染病動力學與流行過衝模擬器
          </h4>
          <p className="text-xs text-slate-400">
            RK4 數值積分（模擬窗 0–160 天）· 同步觀察時間序列 S(t), I(t), R(t) 與 S–I 相平面軌跡
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setR0(3.0);
              setInfectiousDays(5);
              setVaxPct(0);
            }}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            自然爆發 (R₀=3)
          </button>
          <button
            type="button"
            onClick={() => {
              setR0(1.8);
              setInfectiousDays(5);
              setVaxPct(0);
            }}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            壓平曲線 (R₀=1.8)
          </button>
          <button
            type="button"
            onClick={() => {
              setR0(3.0);
              setInfectiousDays(5);
              setVaxPct(67);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            達群體免疫 (67%)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 lg:col-span-2">
          <div className="mb-1 flex items-center justify-between text-xs text-slate-400">
            <span>時間序列：S(t) 易感 · I(t) 感染 · R(t) 移除</span>
            <span>0–160 天</span>
          </div>
          <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
            {[0, 0.25, 0.5, 0.75, 1].map((g) => (
              <g key={g}>
                <line
                  x1={padL}
                  y1={toY(g)}
                  x2={w - padR}
                  y2={toY(g)}
                  stroke="#1e293b"
                  strokeWidth="1"
                />
                <text x={padL - 6} y={toY(g) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                  {Math.round(g * 100)}%
                </text>
              </g>
            ))}
            {sThresholdY !== null && (
              <g>
                <line
                  x1={padL}
                  y1={sThresholdY}
                  x2={w - padR}
                  y2={sThresholdY}
                  stroke="#f59e0b"
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                />
                <text x={w - padR - 4} y={sThresholdY - 4} textAnchor="end" fill="#fbbf24" fontSize="9">
                  門檻線 S/N = 1/R₀ ({((1 / r0) * 100).toFixed(1)}%)
                </text>
              </g>
            )}
            <path d={sPath} fill="none" stroke="#38bdf8" strokeWidth="2.2" />
            <path d={iPath} fill="none" stroke="#f43f5e" strokeWidth="2.4" />
            <path d={rPath} fill="none" stroke="#34d399" strokeWidth="2.0" />
            <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
              時間 t (天)
            </text>
          </svg>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="mb-1 flex justify-between text-xs text-slate-400">
            <span>S–I 相平面軌跡</span>
            <span className="text-sky-400">● 第 160 天</span>
          </div>
          <svg viewBox={`0 0 ${pw} ${ph}`} className="h-auto w-full">
            <rect x={32} y={16} width={pPlotW} height={pPlotH} fill="none" stroke="#1e293b" />
            {r0 > 1 && (
              <line
                x1={pToX(1 / r0)}
                y1={16}
                x2={pToX(1 / r0)}
                y2={16 + pPlotH}
                stroke="#f59e0b"
                strokeWidth="1.2"
                strokeDasharray="3 3"
              />
            )}
            <path d={phasePath} fill="none" stroke="#fb7185" strokeWidth="2.2" />
            <circle
              data-testid="sir-phase-endpoint"
              cx={pToX(sim.sFinal)}
              cy={pToY(sim.iEnd)}
              r="3.5"
              fill="#38bdf8"
            />
            <text x={32 + pPlotW / 2} y={ph - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
              易感比例 S/N →
            </text>
            <text
              x={12}
              y={16 + pPlotH / 2}
              textAnchor="middle"
              fill="#94a3b8"
              fontSize="10"
              transform={`rotate(-90 12 ${16 + pPlotH / 2})`}
            >
              感染比例 I/N
            </text>
          </svg>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">基本再生數 R₀</span>
            <span className="font-mono font-semibold text-rose-400">{r0.toFixed(1)}</span>
          </div>
          <input
            type="range"
            min={0.6}
            max={6.0}
            step={0.1}
            value={r0}
            onChange={(e) => setR0(parseFloat(e.target.value))}
            className="w-full accent-rose-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">平均傳染期 1/γ</span>
            <span className="font-mono font-semibold text-sky-400">{infectiousDays} 天</span>
          </div>
          <input
            type="range"
            min={2}
            max={14}
            step={1}
            value={infectiousDays}
            onChange={(e) => setInfectiousDays(parseInt(e.target.value, 10))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">初始疫苗免疫覆蓋率 v</span>
            <span className="font-mono font-semibold text-emerald-400">{vaxPct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={90}
            step={1}
            value={vaxPct}
            onChange={(e) => setVaxPct(parseInt(e.target.value, 10))}
            className="w-full accent-emerald-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-5">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">初始 R_eff</div>
          <div className="font-mono text-sm font-semibold text-white">{rEffInitial.toFixed(2)}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">群體免疫門檻 p_c</div>
          <div className="font-mono text-sm font-semibold text-amber-300">
            {(sim.herdThreshold * 100).toFixed(1)}%
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">感染峰值 I_max</div>
          <div className="font-mono text-sm font-semibold text-rose-400">
            {(sim.peakI * 100).toFixed(1)}% (D{Math.round(sim.peakDay)})
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">截至第 160 天累計感染</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {(sim.totalInfected * 100).toFixed(1)}%
            {!sim.converged && <span className="ml-1 text-[10px] text-amber-300">(未收斂)</span>}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">
            {sim.converged ? '流行過衝量' : '過衝量（D160 未收斂）'}
          </div>
          <div className="font-mono text-sm font-semibold text-sky-300">
            {sim.converged ? `+${(sim.overshoot * 100).toFixed(1)}%` : '尚未收斂'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SirEpidemicSimulator;
