import React, { useMemo, useState } from 'react';

const MASS = 2.0; // kg
const G = 9.81; // m/s^2
const MU_S = 0.5;
const MG = MASS * G; // 19.62 N
const THETA_C_DEG = (Math.atan(MU_S) * 180) / Math.PI; // 26.565 deg

export const InclineFrictionSimulator: React.FC = () => {
  const [angleDeg, setAngleDeg] = useState<number>(20.0);

  const metrics = useMemo(() => {
    const rad = (angleDeg * Math.PI) / 180;
    const fDown = MG * Math.sin(rad);
    const fMax = MU_S * MG * Math.cos(rad);
    const sliding = fDown > fMax;
    return { fDown, fMax, sliding };
  }, [angleDeg]);

  const w = 320;
  const h = 155;
  const padL = 42;
  const padR = 16;
  const padT = 14;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const degMin = 0;
  const degMax = 45;
  const yMax = 15.0;

  const xToPx = (deg: number) => padL + ((deg - degMin) / (degMax - degMin)) * plotW;
  const yToPx = (val: number) => padT + (1 - val / yMax) * plotH;

  const { downPath, maxPath } = useMemo(() => {
    const dPts: string[] = [];
    const mPts: string[] = [];
    const steps = 90;
    for (let i = 0; i <= steps; i++) {
      const deg = degMin + (i / steps) * (degMax - degMin);
      const rad = (deg * Math.PI) / 180;
      const fd = MG * Math.sin(rad);
      const fm = MU_S * MG * Math.cos(rad);
      dPts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(deg).toFixed(1)} ${yToPx(fd).toFixed(1)}`);
      mPts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(deg).toFixed(1)} ${yToPx(fm).toFixed(1)}`);
    }
    return { downPath: dPts.join(' '), maxPath: mPts.join(' ') };
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">斜面靜摩擦力與臨界角模擬器</h4>
          <p className="text-xs text-stone-500 mt-0.5">
            m = 2.00 kg、g = 9.81 m/s²、μ_s = 0.50（臨界角 θ_c ≈ {THETA_C_DEG.toFixed(2)}°）
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAngleDeg(20.0)}
          className="px-2.5 py-1 text-xs rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-100"
        >
          ↺ 重設
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: '平緩 10.0°', deg: 10.0 },
          { label: '中等 20.0°', deg: 20.0 },
          { label: '臨界前 26.5°', deg: 26.5 },
          { label: '滑動 35.0°', deg: 35.0 },
        ].map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => setAngleDeg(p.deg)}
            className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${
              Math.abs(angleDeg - p.deg) < 0.05
                ? 'bg-stone-900 text-white border-stone-900'
                : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="mb-5">
        <div className="flex justify-between text-xs text-stone-600 mb-1">
          <label htmlFor="incline-angle">斜面傾角 θ</label>
          <span className="font-mono font-semibold text-stone-900">{angleDeg.toFixed(1)}°</span>
        </div>
        <input
          id="incline-angle"
          type="range"
          min={0}
          max={45}
          step={0.5}
          value={angleDeg}
          onChange={(e) => setAngleDeg(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>0.0°</span>
          <span>45.0°</span>
        </div>
        <div className="text-[11px] text-stone-500 mt-0.5">
          臨界滑動角：θ_c = arctan(0.50) ≈ 26.57°
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">下滑分量 mg sinθ</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.fDown.toFixed(2)} N
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">最大靜摩擦 μ_s N</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.fMax.toFixed(2)} N
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">運動狀態</div>
          <div className="text-base sm:text-lg font-bold text-stone-900 mt-0.5">
            {metrics.sliding ? '開始滑動' : '維持靜止'}
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          下滑分量（橘）與最大靜摩擦力（藍）隨傾角 θ 變化（單位：N）
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          {[0, 7.5, 15.0].map((val) => {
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
          {[0, 15, 30, 45].map((dt) => {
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
          <path d={downPath} fill="none" stroke="#d97706" strokeWidth={2.2} />
          <path d={maxPath} fill="none" stroke="#0284c7" strokeWidth={2.0} strokeDasharray="4 3" />
          <circle cx={xToPx(angleDeg)} cy={yToPx(metrics.fDown)} r={4.2} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            斜面傾角 θ (度)
          </text>
          <text
            x={12}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 12 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            力 (N)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：Amontons–Coulomb 理想乾摩擦模型（忽略黏附、潤滑與翻倒）；靜止時實際靜摩擦力等於 mg sinθ，而非 μ_s N。
      </p>
    </div>
  );
};
