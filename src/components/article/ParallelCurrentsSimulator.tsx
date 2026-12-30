import React, { useState, useMemo } from 'react';

const K_AMP = 2e-7; // mu0 / (2*pi) approx 2e-7 N/A^2
const I1 = 10.0; // A
const I2 = 10.0; // A

export const ParallelCurrentsSimulator: React.FC = () => {
  const [sameDir, setSameDir] = useState<boolean>(true);
  const [distCm, setDistCm] = useState<number>(2.0); // 1.0 to 10.0 step 0.5

  const metrics = useMemo(() => {
    const dM = distCm * 1e-2;
    const fPerMMn = ((K_AMP * I1 * I2) / dM) * 1e3; // mN/m
    const b1Mt = ((K_AMP * I1) / dM) * 1e3; // mT (since B1 = mu0 I1/(2pi d))
    return { fPerMMn, b1Mt };
  }, [distCm]);

  // SVG plot: F/L (mN/m) vs d (cm)
  const w = 350;
  const h = 170;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minD = 1.0;
  const maxD = 10.0;
  const maxF = 2.2; // covers d=1 cm -> 2.000 mN/m

  const xToPx = (d: number) => padL + ((d - minD) / (maxD - minD)) * plotW;
  const yToPx = (f: number) => padT + plotH - (f / maxF) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 90; i++) {
      const d = minD + (i / 90) * (maxD - minD);
      const f = ((K_AMP * I1 * I2) / (d * 1e-2)) * 1e3;
      pts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(d).toFixed(1)} ${yToPx(f).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            平行通電導線安培力模擬器（固定 I₁ = I₂ = 10.0 A）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            切換電流同向／反向並調整間距 d，觀察 F/L = μ₀I₁I₂/(2πd) 的 1/d 反比衰減
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSameDir(true);
            setDistCm(2.0);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設 2.0 cm
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        <button
          type="button"
          onClick={() => setSameDir(true)}
          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
            sameDir ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
          }`}
        >
          同向電流（互相吸引）
        </button>
        <button
          type="button"
          onClick={() => setSameDir(false)}
          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
            !sameDir ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
          }`}
        >
          反向電流（互相排斥）
        </button>
        {[1.0, 2.0, 5.0, 10.0].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDistCm(d)}
            className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
          >
            d = {d.toFixed(1)} cm
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="parallel-d" className="font-medium text-stone-700">
            導線間距 d
          </label>
          <span className="font-mono font-semibold text-stone-900">{distCm.toFixed(1)} cm</span>
        </div>
        <input
          id="parallel-d"
          type="range"
          min={minD}
          max={maxD}
          step={0.5}
          value={distCm}
          onChange={(e) => setDistCm(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>1.0 cm</span>
          <span>10.0 cm</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">單位長度磁力大小 |F|/L</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.fPerMMn.toFixed(3)} mN/m
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">作用方向</div>
          <div className="text-base sm:text-lg font-bold text-stone-900 mt-0.5">
            {sameDir ? '互相吸引' : '互相排斥'}
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">導線處磁場 B₁</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.b1Mt.toFixed(3)} mT
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          單位長度安培力大小 |F|/L（mN/m）隨間距 d（cm）反比衰減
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
          {[1, 2, 5, 10].map((dt) => {
            const px = xToPx(dt);
            return (
              <g key={dt}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {dt}
                </text>
              </g>
            );
          })}
          <path d={curvePath} fill="none" stroke={sameDir ? '#0284c7' : '#d97706'} strokeWidth={2.2} />
          <circle cx={xToPx(distCm)} cy={yToPx(metrics.fPerMMn)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            導線間距 d (cm)
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            F/L (mN/m)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：真空中無限長平行細直導線與穩態直流近似（μ₀/(2π) ≈ 2×10⁻⁷ N/A²）。
      </p>
    </div>
  );
};
