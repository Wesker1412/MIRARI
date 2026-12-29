import React, { useState, useMemo } from 'react';

const M1_KG = 2.0; // kg
const G = 9.81; // m/s^2
const T_ASYMPTOTE = 2 * M1_KG * G; // 39.24 N

export const AtwoodMachineSimulator: React.FC = () => {
  const [m2Kg, setM2Kg] = useState<number>(3.0); // 2.0 to 10.0 step 0.5

  const metrics = useMemo(() => {
    const a = (G * (m2Kg - M1_KG)) / (M1_KG + m2Kg);
    const tension = (2 * M1_KG * m2Kg * G) / (M1_KG + m2Kg);
    const w2 = m2Kg * G;
    return { a, tension, w2 };
  }, [m2Kg]);

  // SVG plot: Tension T (0 to 44 N) vs m2 (2 to 10 kg)
  const w = 350;
  const h = 170;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minM2 = 2.0;
  const maxM2 = 10.0;
  const maxT = 44.0;

  const xToPx = (m: number) => padL + ((m - minM2) / (maxM2 - minM2)) * plotW;
  const yToPx = (t: number) => padT + plotH - (t / maxT) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 64; i++) {
      const m = minM2 + (i / 64) * (maxM2 - minM2);
      const t = (2 * M1_KG * m * G) / (M1_KG + m);
      pts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(m).toFixed(1)} ${yToPx(t).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            理想阿特伍德機模擬器（固定左側 m₁ = 2.00 kg、m₁g = 19.62 N）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            調整右側質量 m₂，觀察加速度 a 趨近 g（9.81 m/s²），以及繩張力 T 漸近趨近上限 2m₁g = 39.24 N
          </p>
        </div>
        <button
          type="button"
          onClick={() => setM2Kg(3.0)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設 3.0 kg
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: 'm₂ = 2.0 kg（平衡）', m: 2.0 },
          { label: 'm₂ = 3.0 kg', m: 3.0 },
          { label: 'm₂ = 4.0 kg（2×）', m: 4.0 },
          { label: 'm₂ = 6.0 kg（3×）', m: 6.0 },
        ].map((p) => (
          <button
            key={p.m}
            type="button"
            onClick={() => setM2Kg(p.m)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              Math.abs(m2Kg - p.m) < 0.01 ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="atwood-m2" className="font-medium text-stone-700">
            右側質量 m₂（重量 m₂g = {metrics.w2.toFixed(2)} N）
          </label>
          <span className="font-mono font-semibold text-stone-900">{m2Kg.toFixed(1)} kg</span>
        </div>
        <input
          id="atwood-m2"
          type="range"
          min={minM2}
          max={maxM2}
          step={0.5}
          value={m2Kg}
          onChange={(e) => setM2Kg(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>2.0 kg</span>
          <span>10.0 kg</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">系統加速度 a</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.a.toFixed(3)} m/s²
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">繩子張力 T</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.tension.toFixed(2)} N
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">張力上限 2m₁g</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            39.24 N
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          繩張力 T（N）隨右側質量 m₂ 漸近趨近上限 39.24 N（虛線）
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line
            x1={padL}
            y1={yToPx(T_ASYMPTOTE)}
            x2={padL + plotW}
            y2={yToPx(T_ASYMPTOTE)}
            stroke="#94a3b8"
            strokeWidth={1.2}
            strokeDasharray="4 3"
          />
          {[0, 22, 44].map((val) => {
            const py = yToPx(val);
            return (
              <g key={val}>
                <line x1={padL - 3} y1={py} x2={padL} y2={py} stroke="#a8a29e" strokeWidth={1} />
                <text x={padL - 6} y={py + 3} textAnchor="end" className="fill-stone-500 text-[9px] font-mono">
                  {val}
                </text>
              </g>
            );
          })}
          {[2, 4, 6, 8, 10].map((mt) => {
            const px = xToPx(mt);
            return (
              <g key={mt}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {mt}
                </text>
              </g>
            );
          })}
          <path d={curvePath} fill="none" stroke="#d97706" strokeWidth={2.2} />
          <circle cx={xToPx(m2Kg)} cy={yToPx(metrics.tension)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            右側質量 m₂ (kg)
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            張力 T (N)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：無質量無摩擦理想定滑輪與不可伸長輕繩；若計入滑輪轉動慣量 I，兩側張力不再相等且加速度降低。
      </p>
    </div>
  );
};
