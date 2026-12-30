import React, { useState, useMemo } from 'react';

const LENGTH_M = 1.0; // m
const G = 9.81; // m/s^2

export const ConicalPendulumSimulator: React.FC = () => {
  const [angleDeg, setAngleDeg] = useState<number>(30); // 5 to 75 step 5

  const metrics = useMemo(() => {
    const rad = (angleDeg * Math.PI) / 180;
    const h = LENGTH_M * Math.cos(rad);
    const period = 2 * Math.PI * Math.sqrt(h / G);
    const speed = Math.sqrt(G * LENGTH_M * Math.sin(rad) * Math.tan(rad));
    return { h, period, speed };
  }, [angleDeg]);

  // SVG plot: Period T (0 to 2.2 s) vs angle (5 to 75 deg)
  const w = 350;
  const h = 170;
  const padL = 42;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minA = 5;
  const maxA = 75;
  const maxT = 2.2;

  const xToPx = (deg: number) => padL + ((deg - minA) / (maxA - minA)) * plotW;
  const yToPx = (t: number) => padT + plotH - (t / maxT) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let deg = minA; deg <= maxA; deg += 1) {
      const t = 2 * Math.PI * Math.sqrt((LENGTH_M * Math.cos((deg * Math.PI) / 180)) / G);
      pts.push(`${deg === minA ? 'M' : 'L'} ${xToPx(deg).toFixed(1)} ${yToPx(t).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            理想錐動擺週期與垂直高度模擬器（L = 1.00 m、g = 9.81 m/s²）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            調整擺角 θ，觀察垂直高度 h = L cosθ 縮小如何使週期 T = 2π√(h/g) 縮短
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAngleDeg(30)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設 30°
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: '15°（小擺角）', deg: 15 },
          { label: '30°（中等擺角）', deg: 30 },
          { label: '45°（大擺角）', deg: 45 },
          { label: '60°（h 縮半）', deg: 60 },
        ].map((p) => (
          <button
            key={p.deg}
            type="button"
            onClick={() => setAngleDeg(p.deg)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              angleDeg === p.deg ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="conical-angle" className="font-medium text-stone-700">
            錐動擺角 θ
          </label>
          <span className="font-mono font-semibold text-stone-900">{angleDeg}°</span>
        </div>
        <input
          id="conical-angle"
          type="range"
          min={minA}
          max={maxA}
          step={5}
          value={angleDeg}
          onChange={(e) => setAngleDeg(parseInt(e.target.value, 10))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>5°</span>
          <span>75°</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">垂直高度 h</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.h.toFixed(3)} m
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">旋轉週期 T</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.period.toFixed(3)} s
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">切線速率 v</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.speed.toFixed(2)} m/s
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          旋轉週期 T = 2π√(L cosθ / g) 隨擺角 θ 變化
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
          {[15, 30, 45, 60, 75].map((dt) => {
            const px = xToPx(dt);
            return (
              <g key={dt}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {dt}°
                </text>
              </g>
            );
          })}
          <path d={curvePath} fill="none" stroke="#d97706" strokeWidth={2.2} />
          <circle cx={xToPx(angleDeg)} cy={yToPx(metrics.period)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            擺角 θ (度)
          </text>
          <text
            x={12}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 12 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            週期 T (s)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：無質量不可伸長細繩、無空氣阻力之理想質點錐動擺；張力 T_s = mg/cosθ 在 θ → 90° 時發散，受限於細繩抗拉強度。
      </p>
    </div>
  );
};
