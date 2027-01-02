import React, { useMemo, useState } from 'react';

const E_SURFACE_KN = 898.755; // kN/C for R = 0.10 m, Q = 1.00 uC

export const GaussSphereSimulator: React.FC = () => {
  const [rRatio, setRRatio] = useState<number>(1.0);

  const calcNormField = (r: number) => (r <= 1.0 ? r : 1.0 / (r * r));

  const metrics = useMemo(() => {
    const normE = calcNormField(rRatio);
    const fieldKn = normE * E_SURFACE_KN;
    const region = rRatio < 1.0 ? '球內（線性）' : rRatio === 1.0 ? '球面（峰值）' : '球外（平方反比）';
    return { normE, fieldKn, region };
  }, [rRatio]);

  const w = 320;
  const h = 155;
  const padL = 42;
  const padR = 16;
  const padT = 14;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const rMin = 0.0;
  const rMax = 3.0;
  const xToPx = (r: number) => padL + ((r - rMin) / (rMax - rMin)) * plotW;
  const yToPx = (val: number) => padT + (1 - val) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    const steps = 120;
    for (let i = 0; i <= steps; i++) {
      const r = rMin + (i / steps) * (rMax - rMin);
      const val = calcNormField(r);
      pts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(r).toFixed(1)} ${yToPx(val).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">均勻帶電絕緣實心球電場模擬器</h4>
          <p className="text-xs text-stone-500 mt-0.5">
            R = 0.10 m、Q = 1.00 μC（球面電場峰值 E_R ≈ 898.8 kN/C）
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRRatio(1.0)}
          className="px-2.5 py-1 text-xs rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-100"
        >
          ↺ 重設
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: '球心 (r/R = 0.00)', r: 0.0 },
          { label: '球內一半 (r/R = 0.50)', r: 0.5 },
          { label: '球面峰值 (r/R = 1.00)', r: 1.0 },
          { label: '球外兩倍 (r/R = 2.00)', r: 2.0 },
        ].map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => setRRatio(p.r)}
            className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${
              Math.abs(rRatio - p.r) < 0.01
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
          <label htmlFor="gauss-r">無因次半徑 r / R</label>
          <span className="font-mono font-semibold text-stone-900">{rRatio.toFixed(2)}</span>
        </div>
        <input
          id="gauss-r"
          type="range"
          min={0.0}
          max={3.0}
          step={0.05}
          value={rRatio}
          onChange={(e) => setRRatio(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>0.00（球心）</span>
          <span>3.00</span>
        </div>
        <div className="text-[11px] text-stone-500 mt-0.5">
          球面峰值位置：r/R = 1.00（由球內線性轉為球外平方反比遞減）
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">歸一化電場 E/E_R</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.normE.toFixed(3)}
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">電場強度 E</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.fieldKn.toFixed(1)} kN/C
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">所在區域</div>
          <div className="text-sm sm:text-base font-bold text-stone-900 mt-1">
            {metrics.region}
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          歸一化電場 E(r)/E_R 隨無因次半徑 r/R 變化（虛線為球面 r/R = 1）
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line
            x1={xToPx(1.0)}
            y1={padT}
            x2={xToPx(1.0)}
            y2={padT + plotH}
            stroke="#94a3b8"
            strokeWidth={1.2}
            strokeDasharray="4 3"
          />
          {[0, 0.5, 1.0].map((val) => {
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
          {[0, 1, 2, 3].map((rt) => {
            const px = xToPx(rt);
            return (
              <g key={rt}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {rt}
                </text>
              </g>
            );
          })}
          <path d={curvePath} fill="none" stroke="#d97706" strokeWidth={2.2} />
          <circle cx={xToPx(rRatio)} cy={yToPx(metrics.normE)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            無因次半徑 r / R
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            E / E_R
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：真空中無外加場、體電荷密度均勻之理想絕緣實心球（Q &gt; 0）；孤立帶淨電荷的理想導體實心球內部電場為零，並在球面內外極限處不連續跳躍。
      </p>
    </div>
  );
};
