import React, { useState, useMemo } from 'react';

const V1_INIT = 10.0; // m/s

export const ElasticCollisionSimulator: React.FC = () => {
  const [massRatio, setMassRatio] = useState<number>(1.0); // m2/m1, 0.2 to 10.0 step 0.2

  const metrics = useMemo(() => {
    const v1p = ((1 - massRatio) / (1 + massRatio)) * V1_INIT;
    const v2p = (2 / (1 + massRatio)) * V1_INIT;
    const fEPct = ((4 * massRatio) / ((1 + massRatio) * (1 + massRatio))) * 100;
    return { v1p, v2p, fEPct };
  }, [massRatio]);

  // SVG plot: f_E (%) vs m2/m1 (0.2 to 10.0)
  const w = 350;
  const h = 170;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minR = 0.2;
  const maxR = 10.0;
  const maxY = 105;

  const xToPx = (r: number) => padL + ((r - minR) / (maxR - minR)) * plotW;
  const yToPx = (pct: number) => padT + plotH - (pct / maxY) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 98; i++) {
      const r = minR + (i / 98) * (maxR - minR);
      const pct = ((4 * r) / ((1 + r) * (1 + r))) * 100;
      pts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(r).toFixed(1)} ${yToPx(pct).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            一維完全彈性碰撞模擬器（固定 v₁ = 10.0 m/s、v₂ = 0）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            調整目標球與入射球質量比 m₂/m₁，觀察碰後速度與動能傳遞率 f_E
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMassRatio(1.0)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設等質量
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: '重撞輕 (m₂/m₁ = 0.2)', r: 0.2 },
          { label: '等質量 (m₂/m₁ = 1.0)', r: 1.0 },
          { label: '輕撞重 (m₂/m₁ = 4.0)', r: 4.0 },
          { label: '極懸殊 (m₂/m₁ = 10.0)', r: 10.0 },
        ].map((p) => (
          <button
            key={p.r}
            type="button"
            onClick={() => setMassRatio(p.r)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              Math.abs(massRatio - p.r) < 0.01
                ? 'bg-stone-900 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="collision-ratio" className="font-medium text-stone-700">
            質量比 m₂ / m₁
          </label>
          <span className="font-mono font-semibold text-stone-900">{massRatio.toFixed(1)}×</span>
        </div>
        <input
          id="collision-ratio"
          type="range"
          min={minR}
          max={maxR}
          step={0.2}
          value={massRatio}
          onChange={(e) => setMassRatio(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>0.2×</span>
          <span>10.0×</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">入射球碰後 v₁&apos;</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.v1p >= 0 && Math.abs(metrics.v1p) > 0.005 ? '+' : ''}
            {metrics.v1p.toFixed(2)} m/s
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">目標球碰後 v₂&apos;</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            +{metrics.v2p.toFixed(2)} m/s
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">動能傳遞率 f_E</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.fEPct.toFixed(2)}%
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          動能傳遞率 f_E = 4(m₂/m₁)/(1 + m₂/m₁)² 隨質量比變化
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          {[0, 50, 100].map((val) => {
            const py = yToPx(val);
            return (
              <g key={val}>
                <line x1={padL - 3} y1={py} x2={padL} y2={py} stroke="#a8a29e" strokeWidth={1} />
                <text x={padL - 6} y={py + 3} textAnchor="end" className="fill-stone-500 text-[9px] font-mono">
                  {val}%
                </text>
              </g>
            );
          })}
          {[1, 4, 7, 10].map((rt) => {
            const px = xToPx(rt);
            return (
              <g key={rt}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {rt.toFixed(0)}
                </text>
              </g>
            );
          })}
          <path d={curvePath} fill="none" stroke="#d97706" strokeWidth={2.2} />
          <circle cx={xToPx(massRatio)} cy={yToPx(metrics.fEPct)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            質量比 m₂ / m₁
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            f_E (%)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：一維無摩擦正面完全彈性碰撞（恢復係數 e = 1）；真實碰撞存在形變熱耗散（e &lt; 1）或斜碰旋轉。
      </p>
    </div>
  );
};
