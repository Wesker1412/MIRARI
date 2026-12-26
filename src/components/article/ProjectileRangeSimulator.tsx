import React, { useState, useMemo } from 'react';

const G = 9.81; // m/s^2

export const ProjectileRangeSimulator: React.FC = () => {
  const [angleDeg, setAngleDeg] = useState<number>(45); // 10 to 80 step 1
  const [v0, setV0] = useState<number>(20.0); // m/s, 10.0 to 30.0 step 1.0

  const metrics = useMemo(() => {
    const rad = (angleDeg * Math.PI) / 180;
    const range = (v0 * v0 * Math.sin(2 * rad)) / G;
    const maxH = (v0 * v0 * Math.sin(rad) * Math.sin(rad)) / (2 * G);
    const flightT = (2 * v0 * Math.sin(rad)) / G;
    const compDeg = 90 - angleDeg;
    const compRad = (compDeg * Math.PI) / 180;
    const compH = (v0 * v0 * Math.sin(compRad) * Math.sin(compRad)) / (2 * G);
    return { range, maxH, flightT, compDeg, compH };
  }, [angleDeg, v0]);

  // SVG trajectory plot: covers full range cleanly without clipping
  const w = 360;
  const h = 175;
  const padL = 42;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxX = Math.max(45, Math.ceil(((v0 * v0) / G) / 10) * 10);
  const maxY = Math.max(25, Math.ceil(((v0 * v0) / (2 * G)) / 5) * 5);

  const xToPx = (x: number) => padL + (x / maxX) * plotW;
  const yToPx = (y: number) => padT + plotH - (y / maxY) * plotH;

  const buildPath = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    const r = (v0 * v0 * Math.sin(2 * rad)) / G;
    const pts: string[] = [];
    for (let i = 0; i <= 50; i++) {
      const x = (i / 50) * r;
      const y = x * Math.tan(rad) - (G * x * x) / (2 * v0 * v0 * Math.cos(rad) * Math.cos(rad));
      pts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(x).toFixed(1)} ${yToPx(Math.max(0, y)).toFixed(1)}`);
    }
    return pts.join(' ');
  };

  const mainPath = useMemo(() => buildPath(angleDeg), [angleDeg, v0, maxX, maxY]);
  const compPath = useMemo(() => buildPath(90 - angleDeg), [angleDeg, v0, maxX, maxY]);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            無阻力平地斜拋軌跡與互補角模擬器（g = 9.81 m/s²）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            實線為當前仰角 θ，虛線為互補角 90°−θ，觀察兩者交會於同一水平落點
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setAngleDeg(45);
            setV0(20.0);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設 45°
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: '30°（低拋互補）', deg: 30 },
          { label: '45°（最大射程）', deg: 45 },
          { label: '60°（高拋互補）', deg: 60 },
          { label: '75°（陡峭高拋）', deg: 75 },
        ].map((p) => (
          <button
            key={p.deg}
            type="button"
            onClick={() => {
              setAngleDeg(p.deg);
              setV0(20.0);
            }}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              angleDeg === p.deg && v0 === 20.0
                ? 'bg-stone-900 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
        <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="proj-angle" className="font-medium text-stone-700">
              發射仰角 θ（互補角 {metrics.compDeg}°）
            </label>
            <span className="font-mono font-semibold text-stone-900">{angleDeg}°</span>
          </div>
          <input
            id="proj-angle"
            type="range"
            min={10}
            max={80}
            step={1}
            value={angleDeg}
            onChange={(e) => setAngleDeg(parseInt(e.target.value, 10))}
            className="w-full accent-stone-900"
          />
          <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
            <span>10°</span>
            <span>80°</span>
          </div>
        </div>

        <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="proj-v0" className="font-medium text-stone-700">
              初速 v₀
            </label>
            <span className="font-mono font-semibold text-stone-900">{v0.toFixed(1)} m/s</span>
          </div>
          <input
            id="proj-v0"
            type="range"
            min={10}
            max={30}
            step={1}
            value={v0}
            onChange={(e) => setV0(parseFloat(e.target.value))}
            className="w-full accent-stone-900"
          />
          <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
            <span>10.0 m/s</span>
            <span>30.0 m/s</span>
          </div>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">水平射程 R</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.range.toFixed(2)} m
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">最大高度 H</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.maxH.toFixed(2)} m
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">滯空時間 T</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.flightT.toFixed(2)} s
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          拋物線軌跡對照（實線：{angleDeg}°｜虛線：{metrics.compDeg}°）
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line
            x1={padL}
            y1={padT + plotH}
            x2={padL + plotW}
            y2={padT + plotH}
            stroke="#a8a29e"
            strokeWidth={1}
          />
          {[0, maxY / 2, maxY].map((val) => {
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
          {[0, maxX / 2, maxX].map((xt) => {
            const px = xToPx(xt);
            return (
              <g key={xt}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {xt.toFixed(0)}
                </text>
              </g>
            );
          })}
          {angleDeg !== 45 && (
            <path d={compPath} fill="none" stroke="#94a3b8" strokeWidth={1.6} strokeDasharray="4 3" />
          )}
          <path d={mainPath} fill="none" stroke="#d97706" strokeWidth={2.4} />
          <circle cx={xToPx(metrics.range)} cy={yToPx(0)} r={4} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            水平距離 x (m)
          </text>
          <text
            x={12}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 12 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            高度 y (m)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：忽略空氣阻力、起落點同高且均勻重力加速度 g = 9.81 m/s² 之理想拋體模型；實際受空氣阻力、旋轉升力、發射速度與高度差影響時，最佳仰角未必為 45°。
      </p>
    </div>
  );
};
