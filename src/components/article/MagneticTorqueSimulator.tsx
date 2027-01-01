import React, { useState, useMemo } from 'react';

const MU_AM2 = 2.0; // N=100, I=2.0 A, A=0.010 m^2
const B_T = 0.25; // T
const TAU_MAX = MU_AM2 * B_T; // 0.500 N·m

export const MagneticTorqueSimulator: React.FC = () => {
  const [angleDeg, setAngleDeg] = useState<number>(30); // 0 to 180 step 5

  const metrics = useMemo(() => {
    const rad = (angleDeg * Math.PI) / 180;
    const tau = TAU_MAX * Math.sin(rad);
    const uEnergy = -TAU_MAX * Math.cos(rad);
    return { tau, uEnergy };
  }, [angleDeg]);

  // SVG plot: tau (0 to 0.55 N*m) vs angle (0 to 180 deg)
  const w = 350;
  const h = 170;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxA = 180;
  const maxTau = 0.55;

  const xToPx = (deg: number) => padL + (deg / maxA) * plotW;
  const yToPx = (t: number) => padT + plotH - (t / maxTau) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let deg = 0; deg <= 180; deg += 3) {
      const t = TAU_MAX * Math.sin((deg * Math.PI) / 180);
      pts.push(`${deg === 0 ? 'M' : 'L'} ${xToPx(deg).toFixed(1)} ${yToPx(t).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            通電線圈磁力矩與位能模擬器（μ = 2.00 A·m²、B = 0.25 T）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            調整磁偶極矩 μ 與磁場 B 夾角 θ，觀察 τ = μB sinθ 與位能 U = −μB cosθ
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
          { label: '0°（穩定平衡）', deg: 0 },
          { label: '30°（半值力矩）', deg: 30 },
          { label: '60°', deg: 60 },
          { label: '90°（最大力矩）', deg: 90 },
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
          <label htmlFor="torque-angle" className="font-medium text-stone-700">
            夾角 θ（μ 與 B 之間）
          </label>
          <span className="font-mono font-semibold text-stone-900">{angleDeg}°</span>
        </div>
        <input
          id="torque-angle"
          type="range"
          min={0}
          max={180}
          step={5}
          value={angleDeg}
          onChange={(e) => setAngleDeg(parseInt(e.target.value, 10))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>0°（穩定）</span>
          <span>90°</span>
          <span>180°（不穩定）</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">磁力矩大小 τ</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.tau.toFixed(3)} N·m
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">磁偶極位能 U</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {Math.abs(metrics.uEnergy) < 0.0005 ? '0.000' : metrics.uEnergy.toFixed(3)} J
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">最大力矩 μB</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            0.500 N·m
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          磁力矩大小 τ = 0.500 sinθ（N·m）隨夾角 θ 變化
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          {[0, 0.25, 0.5].map((val) => {
            const py = yToPx(val);
            return (
              <g key={val}>
                <line x1={padL - 3} y1={py} x2={padL} y2={py} stroke="#a8a29e" strokeWidth={1} />
                <text x={padL - 6} y={py + 3} textAnchor="end" className="fill-stone-500 text-[9px] font-mono">
                  {val.toFixed(2)}
                </text>
              </g>
            );
          })}
          {[0, 45, 90, 135, 180].map((dt) => {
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
          <circle cx={xToPx(angleDeg)} cy={yToPx(metrics.tau)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            夾角 θ (度)
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            τ (N·m)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：均勻靜磁場中之剛性平面閉合線圈（淨磁力必為零，0° 與 180° 力矩皆為零）；非均勻場在小迴圈緩變場磁偶極近似下才以 ∇(μ·B) 估算梯度力。
      </p>
    </div>
  );
};
