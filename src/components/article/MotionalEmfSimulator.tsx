import React, { useState, useMemo } from 'react';

const B_T = 0.5; // T
const L_M = 0.4; // m
const R_OHM = 2.0; // Ohm

export const MotionalEmfSimulator: React.FC = () => {
  const [speedMs, setSpeedMs] = useState<number>(2.0); // 0.5 to 10.0 step 0.5

  const metrics = useMemo(() => {
    const emf = B_T * L_M * speedMs;
    const current = emf / R_OHM;
    const force = B_T * current * L_M;
    const power = emf * current;
    return { emf, current, force, power };
  }, [speedMs]);

  // SVG plot: Power P (0 to 2.2 W) vs v (0.5 to 10.0 m/s)
  const w = 350;
  const h = 170;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minV = 0.5;
  const maxV = 10.0;
  const maxP = 2.2;

  const xToPx = (v: number) => padL + ((v - minV) / (maxV - minV)) * plotW;
  const yToPx = (p: number) => padT + plotH - (p / maxP) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 76; i++) {
      const v = minV + (i / 76) * (maxV - minV);
      const p = (B_T * B_T * L_M * L_M * v * v) / R_OHM;
      pts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(v).toFixed(1)} ${yToPx(p).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            滑軌動生電動勢與功率模擬器（B = 0.50 T、L = 0.40 m、R = 2.0 Ω）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            調整拉動速率 v，觀察 |ℰ| = BLv 與阻力 F 線性成長，以及功率 P = B²L²v²/R 平方成長
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSpeedMs(2.0)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設 2.0 m/s
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: 'v = 1.0 m/s', v: 1.0 },
          { label: 'v = 2.0 m/s（4×功率）', v: 2.0 },
          { label: 'v = 5.0 m/s', v: 5.0 },
          { label: 'v = 10.0 m/s', v: 10.0 },
        ].map((p) => (
          <button
            key={p.v}
            type="button"
            onClick={() => setSpeedMs(p.v)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              Math.abs(speedMs - p.v) < 0.01 ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="motional-v" className="font-medium text-stone-700">
            導體棒等速滑動速率 v
          </label>
          <span className="font-mono font-semibold text-stone-900">{speedMs.toFixed(1)} m/s</span>
        </div>
        <input
          id="motional-v"
          type="range"
          min={minV}
          max={maxV}
          step={0.5}
          value={speedMs}
          onChange={(e) => setSpeedMs(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>0.5 m/s</span>
          <span>10.0 m/s</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">電動勢 |ℰ|</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.emf.toFixed(2)} V
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">感應電流 I</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.current.toFixed(2)} A
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">安培阻力 F</div>
          <div className="text-base sm:text-lg font-bold font-mono text-emerald-700 mt-0.5">
            {metrics.force.toFixed(3)} N
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">機械／熱功率 P</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.power.toFixed(3)} W
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          輸入機械功率（= 焦耳熱功率）P = B²L²v²/R 隨速率 v 平方成長
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          {[0, 1.0, 2.0].map((val) => {
            const py = yToPx(val);
            return (
              <g key={val}>
                <line x1={padL - 3} y1={py} x2={padL} y2={py} stroke="#a8a29e" strokeWidth={1} />
                <text x={padL - 6} y={py + 3} textAnchor="end" className="fill-stone-500 text-[9px] font-mono">
                  {val.toFixed(1)}
                </text>
              </g>
            );
          })}
          {[1, 2, 5, 10].map((vt) => {
            const px = xToPx(vt);
            return (
              <g key={vt}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {vt}
                </text>
              </g>
            );
          })}
          <path d={curvePath} fill="none" stroke="#d97706" strokeWidth={2.2} />
          <circle cx={xToPx(speedMs)} cy={yToPx(metrics.power)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            速率 v (m/s)
          </text>
          <text
            x={12}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 12 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            功率 P (W)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：理想無自感、無機械摩擦滑軌與垂直均勻靜磁場；實際滑動存在接觸電阻與機械摩擦。
      </p>
    </div>
  );
};
