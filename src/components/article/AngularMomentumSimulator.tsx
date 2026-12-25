import React, { useState, useMemo } from 'react';

const I1 = 4.0; // kg·m^2
const N1 = 1.0; // rev/s
const OMEGA1 = 2 * Math.PI * N1; // rad/s
const L_CONST = I1 * OMEGA1; // kg·m^2/s
const K1 = 0.5 * I1 * OMEGA1 * OMEGA1; // J (~78.9568 J)

export const AngularMomentumSimulator: React.FC = () => {
  const [i2, setI2] = useState<number>(4.0); // kg·m^2, 0.80 to 4.00 step 0.05

  const metrics = useMemo(() => {
    const n2 = (I1 / i2) * N1; // rev/s
    const omega2 = 2 * Math.PI * n2;
    const k2 = 0.5 * i2 * omega2 * omega2; // J
    const deltaK = k2 - K1; // J
    const ratio = I1 / i2;
    return { n2, omega2, k2, deltaK, ratio };
  }, [i2]);

  // SVG plot: K2 (J) vs I2 (kg·m^2)
  const w = 340;
  const h = 165;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minI = 0.8;
  const maxI = 4.0;
  const maxK = 420; // covers I2 = 0.8 -> K2 = 394.78 J cleanly without clipping

  const xToPx = (valI: number) => padL + ((valI - minI) / (maxI - minI)) * plotW;
  const yToPx = (valK: number) => padT + plotH - (valK / maxK) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 64; i++) {
      const currI = minI + (i / 64) * (maxI - minI);
      const currK = K1 * (I1 / currI);
      pts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(currI).toFixed(1)} ${yToPx(currK).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  const currX = xToPx(i2);
  const currY = yToPx(metrics.k2);

  // Visual arm spread proportional to sqrt(i2 / I1)
  const armSpanPx = 16 + 44 * Math.sqrt(i2 / I1);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            角動量守恆與轉動動能模擬器（無外力矩理想模型）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            固定初始 I₁ = 4.00 kg·m²、n₁ = 1.00 圈/秒（L ≈ {L_CONST.toFixed(2)} kg·m²/s），調整收臂後的 I₂
          </p>
        </div>
        <button
          type="button"
          onClick={() => setI2(4.0)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設張臂
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: '張臂預設（I₂ = 4.00）', value: 4.0 },
          { label: '半收臂（I₂ = 2.00）', value: 2.0 },
          { label: '緊收臂（I₂ = 1.00）', value: 1.0 },
        ].map((preset) => (
          <button
            key={preset.value}
            type="button"
            onClick={() => setI2(preset.value)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              Math.abs(i2 - preset.value) < 0.001
                ? 'bg-stone-900 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="inertia-i2" className="font-medium text-stone-700">
            收臂後轉動慣量 I₂
          </label>
          <span className="font-mono font-semibold text-stone-900">
            {i2.toFixed(2)} kg·m²（為初始的 {(i2 / I1).toFixed(2)}×）
          </span>
        </div>
        <input
          id="inertia-i2"
          type="range"
          min={minI}
          max={maxI}
          step={0.05}
          value={i2}
          onChange={(e) => setI2(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>0.80 kg·m²</span>
          <span>4.00 kg·m²</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">轉速 n₂</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.n2.toFixed(2)} 圈/秒
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">轉動動能 K₂</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.k2.toFixed(2)} J
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">內力作功 ΔK</div>
          <div className="text-base sm:text-lg font-bold font-mono text-emerald-700 mt-0.5">
            +{metrics.deltaK.toFixed(2)} J
          </div>
        </div>
      </div>

      {/* Visuals */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
        {/* Top-down mass schematic */}
        <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3 flex flex-col items-center">
          <div className="text-xs font-medium text-stone-600 mb-1">
            質量分布俯視示意（角動量 L 恆定）
          </div>
          <svg viewBox="0 0 180 140" className="w-full max-w-[200px] h-auto">
            <circle cx={90} cy={70} r={14} fill="#1c1917" />
            <line
              x1={90 - armSpanPx}
              y1={70}
              x2={90 + armSpanPx}
              y2={70}
              stroke="#57534e"
              strokeWidth={4}
              strokeLinecap="round"
            />
            <circle cx={90 - armSpanPx} cy={70} r={7} fill="#d97706" />
            <circle cx={90 + armSpanPx} cy={70} r={7} fill="#d97706" />
            <text
              x={90}
              y={122}
              textAnchor="middle"
              className="fill-stone-600 text-[10px] font-mono"
            >
              ω₂ = {metrics.ratio.toFixed(2)} × ω₁
            </text>
          </svg>
        </div>

        {/* K2 vs I2 plot */}
        <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
          <div className="text-xs font-medium text-stone-600 mb-1 text-center">
            轉動動能 K₂ 隨 I₂ 變化（K = L² / 2I）
          </div>
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
            <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
            <line
              x1={padL}
              y1={padT + plotH}
              x2={padL + plotW}
              y2={padT + plotH}
              stroke="#a8a29e"
              strokeWidth={1}
            />
            {[0, maxK / 2, maxK].map((val) => {
              const py = yToPx(val);
              return (
                <g key={val}>
                  <line x1={padL - 3} y1={py} x2={padL} y2={py} stroke="#a8a29e" strokeWidth={1} />
                  <text
                    x={padL - 6}
                    y={py + 3}
                    textAnchor="end"
                    className="fill-stone-500 text-[9px] font-mono"
                  >
                    {val.toFixed(0)}
                  </text>
                </g>
              );
            })}
            {[1.0, 2.0, 4.0].map((tickI) => {
              const px = xToPx(tickI);
              return (
                <g key={tickI}>
                  <line
                    x1={px}
                    y1={padT + plotH}
                    x2={px}
                    y2={padT + plotH + 3}
                    stroke="#a8a29e"
                    strokeWidth={1}
                  />
                  <text
                    x={px}
                    y={padT + plotH + 13}
                    textAnchor="middle"
                    className="fill-stone-500 text-[9px] font-mono"
                  >
                    {tickI.toFixed(1)}
                  </text>
                </g>
              );
            })}
            <path d={curvePath} fill="none" stroke="#d97706" strokeWidth={2.2} />
            <circle cx={currX} cy={currY} r={4.5} fill="#0f172a" />
            <text
              x={padL + plotW / 2}
              y={h - 3}
              textAnchor="middle"
              className="fill-stone-500 text-[9px]"
            >
              轉動慣量 I₂ (kg·m²)
            </text>
            <text
              x={12}
              y={padT + plotH / 2}
              textAnchor="middle"
              transform={`rotate(-90 12 ${padT + plotH / 2})`}
              className="fill-stone-500 text-[9px]"
            >
              K₂ (J)
            </text>
          </svg>
        </div>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：假設冰刀與空氣阻力產生的外力矩為零，且轉軸固定不擺動。動能增加量 ΔK 來自滑冰者肌肉克服離心趨勢將手臂拉向轉軸所作的正功。
      </p>
    </div>
  );
};
