import React, { useState, useMemo } from 'react';

const RADIUS_M = 200.0; // m
const G = 9.81; // m/s^2

export const BankedCurveSimulator: React.FC = () => {
  const [angleDeg, setAngleDeg] = useState<number>(10); // 2 to 25 step 1

  const metrics = useMemo(() => {
    const rad = (angleDeg * Math.PI) / 180;
    const vMs = Math.sqrt(G * RADIUS_M * Math.tan(rad));
    const vKmh = vMs * 3.6;
    const aCent = (vMs * vMs) / RADIUS_M;
    return { vMs, vKmh, aCent };
  }, [angleDeg]);

  // SVG plot: v (km/h) vs angle (2 to 25 deg)
  const w = 350;
  const h = 170;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minA = 2;
  const maxA = 25;
  const maxKmh = 120; // covers 25 deg (~108.8 km/h) cleanly

  const xToPx = (deg: number) => padL + ((deg - minA) / (maxA - minA)) * plotW;
  const yToPx = (kmh: number) => padT + plotH - (kmh / maxKmh) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let deg = minA; deg <= maxA; deg += 0.5) {
      const kmh = Math.sqrt(G * RADIUS_M * Math.tan((deg * Math.PI) / 180)) * 3.6;
      pts.push(`${deg === minA ? 'M' : 'L'} ${xToPx(deg).toFixed(1)} ${yToPx(kmh).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            傾斜彎道無側向摩擦設計速率模擬器（R = 200 m、g = 9.81 m/s²）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            調整路面內傾角 θ，觀察設計速率 v_design = √(g R tanθ) 與所需向心加速度
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAngleDeg(10)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設 10°
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: '5°（緩傾角）', deg: 5 },
          { label: '10°（中等傾角）', deg: 10 },
          { label: '15°（大傾角）', deg: 15 },
          { label: '20°（賽道級算例）', deg: 20 },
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
          <label htmlFor="banked-angle" className="font-medium text-stone-700">
            路面內傾角 θ
          </label>
          <span className="font-mono font-semibold text-stone-900">{angleDeg}°</span>
        </div>
        <input
          id="banked-angle"
          type="range"
          min={minA}
          max={maxA}
          step={1}
          value={angleDeg}
          onChange={(e) => setAngleDeg(parseInt(e.target.value, 10))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>2°</span>
          <span>25°</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">設計速率 (m/s)</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.vMs.toFixed(2)} m/s
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">設計時速 (km/h)</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.vKmh.toFixed(1)} km/h
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">向心加速度 a_c</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.aCent.toFixed(2)} m/s²
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          無側向摩擦設計時速 v_design（km/h）隨內傾角 θ 變化
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          {[0, 60, 120].map((val) => {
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
          {[5, 10, 15, 20, 25].map((dt) => {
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
          <circle cx={xToPx(angleDeg)} cy={yToPx(metrics.vKmh)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            路面內傾角 θ (度)
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            v (km/h)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：質點模型且側向靜摩擦為零；一般公路受低速防滑規範限制傾角較小，高傾角區間僅作物理教學算例。
      </p>
    </div>
  );
};
