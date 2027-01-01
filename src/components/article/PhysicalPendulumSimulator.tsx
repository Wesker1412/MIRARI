import React, { useState, useMemo } from 'react';

const L_M = 1.0; // m
const G = 9.81; // m/s^2
const T_SIMPLE = 2 * Math.PI * Math.sqrt(L_M / G); // 2.006 s

export const PhysicalPendulumSimulator: React.FC = () => {
  const [pivotD, setPivotD] = useState<number>(0.5); // 0.100 to 0.500 step 0.001 m

  const metrics = useMemo(() => {
    const lEff = (L_M * L_M) / (12 * pivotD) + pivotD;
    const period = 2 * Math.PI * Math.sqrt(lEff / G);
    return { lEff, period };
  }, [pivotD]);

  // SVG plot: T (1.4 to 2.2 s) vs d (0.10 to 0.50 m)
  const w = 350;
  const h = 170;
  const padL = 42;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minD = 0.1;
  const maxD = 0.5;
  const minT = 1.4;
  const maxT = 2.1; // covers d=0.10 -> T=1.938 s cleanly

  const xToPx = (d: number) => padL + ((d - minD) / (maxD - minD)) * plotW;
  const yToPx = (t: number) => padT + plotH - ((t - minT) / (maxT - minT)) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 80; i++) {
      const d = minD + (i / 80) * (maxD - minD);
      const lEff = (L_M * L_M) / (12 * d) + d;
      const t = 2 * Math.PI * Math.sqrt(lEff / G);
      pts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(d).toFixed(1)} ${yToPx(t).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            均勻細棒物理擺模擬器（L = 1.00 m、g = 9.81 m/s²，小角度近似）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            移動轉軸距質心距離 d，觀察有效擺長 L_eff 與週期在 d ≈ 0.289 m 處達到最小值
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPivotD(0.5)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設端點
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: '靠近質心 (d = 0.150 m)', d: 0.15 },
          { label: '最短週期 (d = 0.289 m)', d: 0.289 },
          { label: '偏外 (d = 0.400 m)', d: 0.4 },
          { label: '端點懸掛 (d = 0.500 m)', d: 0.5 },
        ].map((p) => (
          <button
            key={p.d}
            type="button"
            onClick={() => setPivotD(p.d)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              Math.abs(pivotD - p.d) < 0.0005 ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="rod-d" className="font-medium text-stone-700">
            轉軸距質心距離 d
          </label>
          <span className="font-mono font-semibold text-stone-900">{pivotD.toFixed(3)} m</span>
        </div>
        <input
          id="rod-d"
          type="range"
          min={minD}
          max={maxD}
          step={0.001}
          value={pivotD}
          onChange={(e) => setPivotD(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>0.100 m</span>
          <span>0.500 m（端點）</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">有效擺長 L_eff</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.lEff.toFixed(3)} m
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">物理擺週期 T</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.period.toFixed(3)} s
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">1.00 m 單擺對照</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {T_SIMPLE.toFixed(3)} s
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          小角度週期 T（s）隨轉軸位置 d（m）變化（虛線為 1.00 m 單擺 2.006 s）
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line
            x1={padL}
            y1={yToPx(T_SIMPLE)}
            x2={padL + plotW}
            y2={yToPx(T_SIMPLE)}
            stroke="#94a3b8"
            strokeWidth={1.2}
            strokeDasharray="4 3"
          />
          {[1.4, 1.75, 2.1].map((val) => {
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
          {[0.1, 0.2, 0.3, 0.4, 0.5].map((dt) => {
            const px = xToPx(dt);
            return (
              <g key={dt}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {dt.toFixed(1)}
                </text>
              </g>
            );
          })}
          <path d={curvePath} fill="none" stroke="#d97706" strokeWidth={2.2} />
          <circle cx={xToPx(pivotD)} cy={yToPx(metrics.period)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            轉軸距質心 d (m)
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
        模型邊界：一維均勻剛體細棒繞垂直於擺動平面之無摩擦水平軸作小角度簡諧擺動；d → 0⁺ 時週期發散，d = 0 時無重力恢復力矩與小角度振盪。
      </p>
    </div>
  );
};
