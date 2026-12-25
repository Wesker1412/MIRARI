import React, { useState, useMemo } from 'react';

const S0 = 1361.0; // W/m^2 at 1.000 AU

interface PlanetPreset {
  name: string;
  au: number;
}

const PLANETS: PlanetPreset[] = [
  { name: '金星 (0.723 AU)', au: 0.723 },
  { name: '地球 (1.000 AU)', au: 1.0 },
  { name: '火星 (1.524 AU)', au: 1.524 },
  { name: '木星 (5.204 AU)', au: 5.204 },
];

export const InverseSquareLightSimulator: React.FC = () => {
  const [distanceAu, setDistanceAu] = useState<number>(1.0); // 0.500 to 5.500 step 0.001

  const metrics = useMemo(() => {
    const flux = S0 / (distanceAu * distanceAu);
    const relative = 1 / (distanceAu * distanceAu);
    const areaFactor = distanceAu * distanceAu;
    return { flux, relative, areaFactor };
  }, [distanceAu]);

  // SVG plot: Flux (W/m^2) vs distance (AU)
  const w = 360;
  const h = 170;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minAu = 0.5;
  const maxAu = 5.5;
  const maxFlux = 5600; // covers 0.500 AU -> 5444.0 W/m^2 without clipping

  const xToPx = (au: number) => padL + ((au - minAu) / (maxAu - minAu)) * plotW;
  const yToPx = (f: number) => padT + plotH - (f / maxFlux) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 100; i++) {
      const au = minAu + (i / 100) * (maxAu - minAu);
      const f = S0 / (au * au);
      pts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(au).toFixed(1)} ${yToPx(f).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  const currX = xToPx(distanceAu);
  const currY = yToPx(metrics.flux);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            光強平方反比與太陽能通量模擬器（理想點光源真空模型）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            以地球軌道平均太陽常數 S₀ = 1,361.0 W/m²（1.000 AU）為基準，計算不同日距的輻照度
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDistanceAu(1.0)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設地球
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {PLANETS.map((p) => (
          <button
            key={p.name}
            type="button"
            onClick={() => setDistanceAu(p.au)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              Math.abs(distanceAu - p.au) < 0.0005
                ? 'bg-stone-900 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {p.name}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="irradiance-au" className="font-medium text-stone-700">
            距離太陽 r（天文單位 AU）
          </label>
          <span className="font-mono font-semibold text-stone-900">
            {distanceAu.toFixed(3)} AU
          </span>
        </div>
        <input
          id="irradiance-au"
          type="range"
          min={minAu}
          max={maxAu}
          step={0.001}
          value={distanceAu}
          onChange={(e) => setDistanceAu(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>0.500 AU</span>
          <span>5.500 AU</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">太陽能通量 S(r)</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.flux.toFixed(1)} W/m²
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">相對地球倍率</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.relative.toFixed(3)}×
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">同效率垂直入射面積</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.areaFactor.toFixed(2)}×
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          太陽輻照度 S(r) = S₀ / r² 隨日距變化曲線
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
          {[0, maxFlux / 2, maxFlux].map((val) => {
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
                  {val.toFixed(0)}
                </text>
              </g>
            );
          })}
          {[0.5, 1.0, 2.0, 3.5, 5.2].map((auTick) => {
            const px = xToPx(auTick);
            return (
              <g key={auTick}>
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
                  {auTick.toFixed(1)}
                </text>
              </g>
            );
          })}
          <path d={curvePath} fill="none" stroke="#d97706" strokeWidth={2.2} />
          <circle cx={currX} cy={currY} r={4.5} fill="#0f172a" />
          <text
            x={padL + plotW / 2}
            y={h - 3}
            textAnchor="middle"
            className="fill-stone-500 text-[9px]"
          >
            日距 r (AU)
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            S (W/m²)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：假設各向同性點光源、無介質吸收散射且接收面垂直於入射光線。近場大型面光源或準直雷射光束在瑞利範圍內不遵守點光源 1/r² 衰減。
      </p>
    </div>
  );
};
