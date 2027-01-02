import React, { useMemo, useState } from 'react';

const FOCAL_CM = 20.0;

export const ConcaveMirrorSimulator: React.FC = () => {
  const [doCm, setDoCm] = useState<number>(60.0);

  const metrics = useMemo(() => {
    if (Math.abs(doCm - FOCAL_CM) < 0.05) {
      return { isFocus: true, diCm: Infinity, mag: Infinity, typeLabel: '平行光（無有限像）' };
    }
    const diCm = (doCm * FOCAL_CM) / (doCm - FOCAL_CM);
    const mag = -diCm / doCm;
    const typeLabel = diCm > 0 ? '倒立實像' : '正立放大虛像';
    return { isFocus: false, diCm, mag, typeLabel };
  }, [doCm]);

  const w = 320;
  const h = 155;
  const padL = 42;
  const padR = 16;
  const padT = 14;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const dMin = 10;
  const dMax = 80;
  const mMin = -4;
  const mMax = 4;

  const xToPx = (d: number) => padL + ((d - dMin) / (dMax - dMin)) * plotW;
  const yToPx = (m: number) => padT + ((mMax - Math.max(mMin, Math.min(mMax, m))) / (mMax - mMin)) * plotH;

  const { leftPath, rightPath } = useMemo(() => {
    const lPts: string[] = [];
    const rPts: string[] = [];
    for (let d = 10; d <= 15; d += 0.5) {
      const m = -FOCAL_CM / (d - FOCAL_CM);
      lPts.push(`${lPts.length === 0 ? 'M' : 'L'} ${xToPx(d).toFixed(1)} ${yToPx(m).toFixed(1)}`);
    }
    for (let d = 25; d <= 80; d += 1.0) {
      const m = -FOCAL_CM / (d - FOCAL_CM);
      rPts.push(`${rPts.length === 0 ? 'M' : 'L'} ${xToPx(d).toFixed(1)} ${yToPx(m).toFixed(1)}`);
    }
    return { leftPath: lPts.join(' '), rightPath: rPts.join(' ') };
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">近軸凹面鏡成像模擬器</h4>
          <p className="text-xs text-stone-500 mt-0.5">
            焦距 f = 20.0 cm（曲率半徑 R = 40.0 cm）：1/d_o + 1/d_i = 1/f
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDoCm(60.0)}
          className="px-2.5 py-1 text-xs rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-100"
        >
          ↺ 重設
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: '焦點內 (d_o = 10.0 cm)', d: 10.0 },
          { label: '1.5f (d_o = 30.0 cm)', d: 30.0 },
          { label: '曲率中心 (d_o = 40.0 cm)', d: 40.0 },
          { label: '3f (d_o = 60.0 cm)', d: 60.0 },
        ].map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => setDoCm(p.d)}
            className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${
              Math.abs(doCm - p.d) < 0.1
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
          <label htmlFor="mirror-do">物距 d_o</label>
          <span className="font-mono font-semibold text-stone-900">{doCm.toFixed(1)} cm</span>
        </div>
        <input
          id="mirror-do"
          type="range"
          min={10}
          max={80}
          step={1}
          value={doCm}
          onChange={(e) => setDoCm(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>10.0 cm</span>
          <span>80.0 cm</span>
        </div>
        <div className="text-[11px] text-stone-500 mt-0.5">
          焦點位置：d_o = 20.0 cm（來自同一物點的反射光呈平行光束，無有限距離成像）
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">像距 d_i</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.isFocus ? '無窮遠' : `${metrics.diCm > 0 ? '+' : ''}${metrics.diCm.toFixed(1)} cm`}
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">橫向放大率 m</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.isFocus ? '不適用' : `${metrics.mag > 0 ? '+' : ''}${metrics.mag.toFixed(2)}×`}
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">成像性質</div>
          <div className="text-sm sm:text-base font-bold text-stone-900 mt-1">
            {metrics.typeLabel}
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          橫向放大率 m 隨物距 d_o 變化（虛線為焦點 d_o = 20.0 cm）
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={yToPx(0)} x2={padL + plotW} y2={yToPx(0)} stroke="#a8a29e" strokeWidth={1} />
          <line
            x1={xToPx(FOCAL_CM)}
            y1={padT}
            x2={xToPx(FOCAL_CM)}
            y2={padT + plotH}
            stroke="#94a3b8"
            strokeWidth={1.2}
            strokeDasharray="4 3"
          />
          {[-4, 0, 4].map((val) => {
            const py = yToPx(val);
            return (
              <g key={val}>
                <line x1={padL - 3} y1={py} x2={padL} y2={py} stroke="#a8a29e" strokeWidth={1} />
                <text x={padL - 6} y={py + 3} textAnchor="end" className="fill-stone-500 text-[9px] font-mono">
                  {val > 0 ? `+${val}` : val}
                </text>
              </g>
            );
          })}
          {[10, 20, 40, 60, 80].map((dt) => {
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
          <path d={leftPath} fill="none" stroke="#0284c7" strokeWidth={2.2} />
          <path d={rightPath} fill="none" stroke="#d97706" strokeWidth={2.2} />
          {!metrics.isFocus && Math.abs(metrics.mag) <= mMax && (
            <circle cx={xToPx(doCm)} cy={yToPx(metrics.mag)} r={4.5} fill="#0f172a" />
          )}
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            物距 d_o (cm)
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            放大率 m
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：近軸小孔徑球面凹面鏡近似（忽略球面像差）；圖表縱軸顯示範圍為 m ∈ [−4, +4]。
      </p>
    </div>
  );
};
