import React, { useState, useMemo } from 'react';

const V_CIRC = 29.78; // km/s at a = 1.00 AU

export const EllipticalOrbitSimulator: React.FC = () => {
  const [ecc, setEcc] = useState<number>(0.206); // 0.000 to 0.700 step 0.001

  const metrics = useMemo(() => {
    const vp = V_CIRC * Math.sqrt((1 + ecc) / (1 - ecc));
    const va = V_CIRC * Math.sqrt((1 - ecc) / (1 + ecc));
    const ratio = (1 + ecc) / (1 - ecc);
    return { vp, va, ratio };
  }, [ecc]);

  // SVG plot: vp and va (0 to 75 km/s) vs e (0 to 0.7)
  const w = 350;
  const h = 170;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxE = 0.7;
  const maxV = 75.0; // covers e=0.7 -> vp = 70.89 km/s cleanly

  const xToPx = (e: number) => padL + (e / maxE) * plotW;
  const yToPx = (v: number) => padT + plotH - (v / maxV) * plotH;

  const { vpPath, vaPath } = useMemo(() => {
    const pPts: string[] = [];
    const aPts: string[] = [];
    for (let i = 0; i <= 70; i++) {
      const e = (i / 70) * maxE;
      const vp = V_CIRC * Math.sqrt((1 + e) / (1 - e));
      const va = V_CIRC * Math.sqrt((1 - e) / (1 + e));
      pPts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(e).toFixed(1)} ${yToPx(vp).toFixed(1)}`);
      aPts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(e).toFixed(1)} ${yToPx(va).toFixed(1)}`);
    }
    return { vpPath: pPts.join(' '), vaPath: aPts.join(' ') };
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            橢圓軌道近日／遠日點速率模擬器（固定 a = 1.00 AU，v_circ = 29.78 km/s）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            調整離心率 e，觀察近日點 v_p 與遠日點 v_a 的分化與比值 (1+e)/(1−e)
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEcc(0.206)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設 e = 0.206
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: '正圓極限 (e = 0.000)', e: 0.0 },
          { label: '地球同離心率 (e = 0.017)', e: 0.017 },
          { label: '水星同離心率 (e = 0.206)', e: 0.206 },
          { label: '高離心率 (e = 0.600)', e: 0.6 },
        ].map((p) => (
          <button
            key={p.e}
            type="button"
            onClick={() => setEcc(p.e)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              Math.abs(ecc - p.e) < 0.0005 ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="orbit-ecc" className="font-medium text-stone-700">
            軌道離心率 e
          </label>
          <span className="font-mono font-semibold text-stone-900">{ecc.toFixed(3)}</span>
        </div>
        <input
          id="orbit-ecc"
          type="range"
          min={0}
          max={0.7}
          step={0.001}
          value={ecc}
          onChange={(e) => setEcc(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>0.000</span>
          <span>0.700</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">近日點速率 v_p</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.vp.toFixed(2)} km/s
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">遠日點速率 v_a</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.va.toFixed(2)} km/s
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">速率比 v_p / v_a</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.ratio.toFixed(3)}×
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          近日點 v_p（橘線）與遠日點 v_a（藍線）隨離心率 e 變化
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          {[0, 30, 60].map((val) => {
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
          {[0, 0.2, 0.4, 0.6].map((et) => {
            const px = xToPx(et);
            return (
              <g key={et}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {et.toFixed(1)}
                </text>
              </g>
            );
          })}
          <path d={vpPath} fill="none" stroke="#d97706" strokeWidth={2.2} />
          <path d={vaPath} fill="none" stroke="#0284c7" strokeWidth={2.2} />
          <circle cx={xToPx(ecc)} cy={yToPx(metrics.vp)} r={4.5} fill="#0f172a" />
          <circle cx={xToPx(ecc)} cy={yToPx(metrics.va)} r={4} fill="#0284c7" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            離心率 e
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            速率 (km/s)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：中心質量 M ≫ m 之二體牛頓萬有引力 GM 近似（固定太陽質量與 a = 1.00 AU 作離心率對照，e = 0 為無獨特近日／遠日點之正圓極限）。
      </p>
    </div>
  );
};
