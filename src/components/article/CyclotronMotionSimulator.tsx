import React, { useState, useMemo } from 'react';

const Q_E = 1.602176634e-19; // C
const M_PROTON = 1.67262192369e-27; // kg
const M_DEUTERON = 3.3435837724e-27; // kg

interface ParticlePreset {
  id: 'proton' | 'deuteron';
  label: string;
  mass: number;
  charge: number;
}

const PARTICLES: ParticlePreset[] = [
  { id: 'proton', label: '質子 (p⁺)', mass: M_PROTON, charge: Q_E },
  { id: 'deuteron', label: '氘核 (d⁺)', mass: M_DEUTERON, charge: Q_E },
];

export const CyclotronMotionSimulator: React.FC = () => {
  const [particleId, setParticleId] = useState<'proton' | 'deuteron'>('proton');
  const [bField, setBField] = useState<number>(1.0); // T, 0.50 to 3.00 step 0.05
  const [speedUnit, setSpeedUnit] = useState<number>(1.0); // × 10^7 m/s, 0.5 to 3.0 step 0.1

  const particle = PARTICLES.find((p) => p.id === particleId) || PARTICLES[0];

  const metrics = useMemo(() => {
    const v = speedUnit * 1e7; // m/s
    const omega = (particle.charge * bField) / particle.mass; // rad/s
    const fcMHz = omega / (2 * Math.PI * 1e6); // MHz
    const periodNs = (2 * Math.PI / omega) * 1e9; // ns
    const radiusCm = ((particle.mass * v) / (particle.charge * bField)) * 100; // cm
    return { v, fcMHz, periodNs, radiusCm };
  }, [particle, bField, speedUnit]);

  // SVG trajectory: consistent linear scale covering full slider range (min ~1.74 cm to max ~125.22 cm) without clamping
  const maxRCm = 130; // cm, covers deuteron at B=0.50 T, v=3.0e7 m/s (~125.22 cm)
  const orbitRpx = (metrics.radiusCm / maxRCm) * 72;

  // Plot: f_c (MHz) vs v (10^7 m/s) — flat horizontal line!
  const w = 320;
  const h = 155;
  const padL = 42;
  const padR = 14;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const yMax = Math.max(20, Math.ceil((metrics.fcMHz * 1.35) / 5) * 5);
  const xToPx = (vUnit: number) => padL + ((vUnit - 0.5) / (3.0 - 0.5)) * plotW;
  const yToPx = (f: number) => padT + plotH - (f / yMax) * plotH;

  const currentX = xToPx(speedUnit);
  const currentY = yToPx(metrics.fcMHz);

  const handleReset = () => {
    setParticleId('proton');
    setBField(1.0);
    setSpeedUnit(1.0);
  };

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            迴旋頻率與拉莫爾半徑互動模擬器（非相對論均勻磁場）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            比較磁場強度 B 與入射速率 v 對軌道半徑 r 及迴旋頻率 f_c 的影響
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設預設
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {PARTICLES.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setParticleId(p.id)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              particleId === p.id
                ? 'bg-stone-900 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setParticleId('proton');
            setBField(1.0);
            setSpeedUnit(1.0);
          }}
          className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
        >
          質子 1.00 T（預設）
        </button>
        <button
          type="button"
          onClick={() => {
            setParticleId('proton');
            setBField(2.0);
            setSpeedUnit(1.0);
          }}
          className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
        >
          質子 2.00 T（磁場加倍）
        </button>
        <button
          type="button"
          onClick={() => {
            setParticleId('proton');
            setBField(1.0);
            setSpeedUnit(2.0);
          }}
          className="rounded-full bg-sky-50 border border-sky-200 px-3 py-1 text-xs font-medium text-sky-900 hover:bg-sky-100"
        >
          速率加倍（2.0×10⁷ m/s）
        </button>
      </div>

      {/* Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
        <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="cyclotron-b" className="font-medium text-stone-700">
              均勻磁場 B
            </label>
            <span className="font-mono font-semibold text-stone-900">
              {bField.toFixed(2)} T
            </span>
          </div>
          <input
            id="cyclotron-b"
            type="range"
            min={0.5}
            max={3.0}
            step={0.05}
            value={bField}
            onChange={(e) => setBField(parseFloat(e.target.value))}
            className="w-full accent-stone-900"
          />
          <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
            <span>0.50 T</span>
            <span>3.00 T</span>
          </div>
        </div>

        <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="cyclotron-v" className="font-medium text-stone-700">
              垂直入射速率 v
            </label>
            <span className="font-mono font-semibold text-stone-900">
              {speedUnit.toFixed(1)} × 10⁷ m/s
            </span>
          </div>
          <input
            id="cyclotron-v"
            type="range"
            min={0.5}
            max={3.0}
            step={0.1}
            value={speedUnit}
            onChange={(e) => setSpeedUnit(parseFloat(e.target.value))}
            className="w-full accent-stone-900"
          />
          <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
            <span>0.5×10⁷</span>
            <span>3.0×10⁷ m/s</span>
          </div>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">迴旋頻率 f_c</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.fcMHz.toFixed(3)} MHz
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">迴旋週期 T</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.periodNs.toFixed(2)} ns
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">軌道半徑 r</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.radiusCm.toFixed(2)} cm
          </div>
        </div>
      </div>

      {/* Visuals */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
        {/* Orbit schematic */}
        <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3 flex flex-col items-center">
          <div className="text-xs font-medium text-stone-600 mb-1">
            圓周軌道示意（統一線性比例尺：虛線外圈 = 130 cm，磁場 ⊗）
          </div>
          <svg viewBox="0 0 180 165" className="w-full max-w-[200px] h-auto">
            {/* Background B-field crosses */}
            {[30, 90, 150].map((cx) =>
              [30, 82, 134].map((cy) => (
                <text
                  key={`${cx}-${cy}`}
                  x={cx}
                  y={cy}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="fill-stone-300 text-[10px] select-none"
                >
                  ⊗
                </text>
              ))
            )}
            {/* Full-scale reference circle (r = 130 cm) */}
            <circle
              cx={90}
              cy={82}
              r={72}
              fill="none"
              stroke="#d6d3d1"
              strokeWidth={1}
              strokeDasharray="4 3"
            />
            <circle
              cx={90}
              cy={82}
              r={orbitRpx}
              fill="rgba(245, 158, 11, 0.08)"
              stroke="#d97706"
              strokeWidth={2}
            />
            <line
              x1={90}
              y1={82}
              x2={90 + orbitRpx}
              y2={82}
              stroke="#78716c"
              strokeWidth={1.2}
              strokeDasharray="3 2"
            />
            <circle cx={90 + orbitRpx} cy={82} r={4} fill="#0f172a" />
            <text
              x={90}
              y={160}
              textAnchor="middle"
              className="fill-stone-700 text-[9px] font-mono"
            >
              r = {metrics.radiusCm.toFixed(2)} cm（外圈 130 cm）
            </text>
          </svg>
        </div>

        {/* f_c vs v plot */}
        <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
          <div className="text-xs font-medium text-stone-600 mb-1 text-center">
            迴旋頻率 f_c 隨速率 v 變化（固定 B）
          </div>
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
            {/* Axes */}
            <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
            <line
              x1={padL}
              y1={padT + plotH}
              x2={padL + plotW}
              y2={padT + plotH}
              stroke="#a8a29e"
              strokeWidth={1}
            />
            {/* Y ticks */}
            {[0, yMax / 2, yMax].map((val) => {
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
                    {val.toFixed(1)}
                  </text>
                </g>
              );
            })}
            {/* X ticks */}
            {[0.5, 1.5, 3.0].map((vTick) => {
              const px = xToPx(vTick);
              return (
                <g key={vTick}>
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
                    {vTick.toFixed(1)}
                  </text>
                </g>
              );
            })}
            {/* Constant f_c line */}
            <line
              x1={padL}
              y1={currentY}
              x2={padL + plotW}
              y2={currentY}
              stroke="#0284c7"
              strokeWidth={2.2}
            />
            <circle cx={currentX} cy={currentY} r={4.5} fill="#0f172a" />
            <text
              x={padL + plotW / 2}
              y={h - 3}
              textAnchor="middle"
              className="fill-stone-500 text-[9px]"
            >
              速率 v (×10⁷ m/s)
            </text>
            <text
              x={12}
              y={padT + plotH / 2}
              textAnchor="middle"
              transform={`rotate(-90 12 ${padT + plotH / 2})`}
              className="fill-stone-500 text-[9px]"
            >
              f_c (MHz)
            </text>
          </svg>
        </div>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：非相對論極限（v ≪ c，忽略相對論動量因子 γ）、均勻靜磁場且忽略輻射阻尼。在高速接近光速時，迴旋頻率會因 γ 增大而下降，須改採同步迴旋加速器或同步加速器設計。
      </p>
    </div>
  );
};
