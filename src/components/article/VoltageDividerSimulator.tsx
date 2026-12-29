import React, { useState, useMemo } from 'react';

const V_TH = 5.0; // V (Vin=10V, R1=R2=10k)
const R_TH = 5.0; // kOhm

export const VoltageDividerSimulator: React.FC = () => {
  const [rLoadK, setRLoadK] = useState<number>(10.0); // kOhm, 1.0 to 100.0 step 1.0

  const metrics = useMemo(() => {
    const vOut = V_TH * (rLoadK / (R_TH + rLoadK));
    const dropPct = ((V_TH - vOut) / V_TH) * 100;
    const ratio = rLoadK / R_TH;
    return { vOut, dropPct, ratio };
  }, [rLoadK]);

  // SVG plot: V_out (0 to 5.5 V) vs R_L (1 to 100 kOhm)
  const w = 350;
  const h = 170;
  const padL = 42;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minR = 1.0;
  const maxR = 100.0;
  const maxV = 5.5;

  const xToPx = (r: number) => padL + ((r - minR) / (maxR - minR)) * plotW;
  const yToPx = (v: number) => padT + plotH - (v / maxV) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 99; i++) {
      const r = minR + i;
      const v = V_TH * (r / (R_TH + r));
      pts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(r).toFixed(1)} ${yToPx(v).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            分壓器負載效應模擬器（V_in = 10.0 V、R₁ = R₂ = 10.0 kΩ，V_th = 5.00 V、R_th = 5.0 kΩ）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            調整純電阻負載 R_L，觀察實際輸出電壓 V_out 與相對空載之壓降百分比
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRLoadK(10.0)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設 10 kΩ
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: 'R_L = 5 kΩ (= R_th)', r: 5 },
          { label: 'R_L = 10 kΩ', r: 10 },
          { label: 'R_L = 50 kΩ (10×R_th)', r: 50 },
          { label: 'R_L = 100 kΩ (20×R_th)', r: 100 },
        ].map((p) => (
          <button
            key={p.r}
            type="button"
            onClick={() => setRLoadK(p.r)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              rLoadK === p.r ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="divider-rl" className="font-medium text-stone-700">
            負載電阻 R_L（為 R_th 的 {metrics.ratio.toFixed(1)}×）
          </label>
          <span className="font-mono font-semibold text-stone-900">{rLoadK.toFixed(1)} kΩ</span>
        </div>
        <input
          id="divider-rl"
          type="range"
          min={minR}
          max={maxR}
          step={1}
          value={rLoadK}
          onChange={(e) => setRLoadK(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>1 kΩ</span>
          <span>100 kΩ</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">實際輸出 V_out</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.vOut.toFixed(3)} V
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">相對空載壓降</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            −{metrics.dropPct.toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">空載參考 V_th</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            5.000 V
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          輸出電壓 V_out 隨負載 R_L 趨近空載 5.00 V（虛線）
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line
            x1={padL}
            y1={yToPx(V_TH)}
            x2={padL + plotW}
            y2={yToPx(V_TH)}
            stroke="#94a3b8"
            strokeWidth={1.2}
            strokeDasharray="4 3"
          />
          {[0, 2.5, 5.0].map((val) => {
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
          {[1, 25, 50, 100].map((rt) => {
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
          <circle cx={xToPx(rLoadK)} cy={yToPx(metrics.vOut)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            負載電阻 R_L (kΩ)
          </text>
          <text
            x={12}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 12 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            V_out (V)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：理想直流線性電阻與零內阻輸入電源；實務驅動大電流負載應使用緩衝器或穩壓器，而非單純電阻分壓。
      </p>
    </div>
  );
};
