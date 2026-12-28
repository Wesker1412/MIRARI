import React, { useState, useMemo } from 'react';

export const ElectricDipoleSimulator: React.FC = () => {
  const [distRatio, setDistRatio] = useState<number>(2.0); // r/r0, 1.0 to 4.0 step 0.1

  const metrics = useMemo(() => {
    const mono = 1 / (distRatio * distRatio);
    const dipole = 1 / (distRatio * distRatio * distRatio);
    const ratioDipoleToMono = dipole / mono; // 1/distRatio
    return { mono, dipole, ratioDipoleToMono };
  }, [distRatio]);

  // SVG plot: Relative E (0 to 1.05) vs r/r0 (1.0 to 4.0)
  const w = 350;
  const h = 170;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minR = 1.0;
  const maxR = 4.0;
  const maxY = 1.05;

  const xToPx = (r: number) => padL + ((r - minR) / (maxR - minR)) * plotW;
  const yToPx = (y: number) => padT + plotH - (y / maxY) * plotH;

  const { monoPath, dipolePath } = useMemo(() => {
    const mPts: string[] = [];
    const dPts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const r = minR + (i / 60) * (maxR - minR);
      mPts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(r).toFixed(1)} ${yToPx(1 / (r * r)).toFixed(1)}`);
      dPts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(r).toFixed(1)} ${yToPx(1 / (r * r * r)).toFixed(1)}`);
    }
    return { monoPath: mPts.join(' '), dipolePath: dPts.join(' ') };
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            單極（1/r²）與電偶極（1/r³）遠場衰減對照模擬器
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            沿固定方向、各自以遠場參考距離 r₀（r₀ ≫ d）處之 E(r₀) 歸一化（基準可不同），比較衰減倍率
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDistRatio(2.0)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設 2.0×
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: 'r = 1.0 r₀（基準）', r: 1.0 },
          { label: 'r = 2.0 r₀（距離加倍）', r: 2.0 },
          { label: 'r = 3.0 r₀', r: 3.0 },
          { label: 'r = 4.0 r₀', r: 4.0 },
        ].map((p) => (
          <button
            key={p.r}
            type="button"
            onClick={() => setDistRatio(p.r)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              Math.abs(distRatio - p.r) < 0.01
                ? 'bg-stone-900 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="dipole-r" className="font-medium text-stone-700">
            距離倍率 r / r₀
          </label>
          <span className="font-mono font-semibold text-stone-900">{distRatio.toFixed(1)}×</span>
        </div>
        <input
          id="dipole-r"
          type="range"
          min={minR}
          max={maxR}
          step={0.1}
          value={distRatio}
          onChange={(e) => setDistRatio(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>1.0×</span>
          <span>4.0×</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">點電荷 1/r²</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.mono.toFixed(4)}×
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">電偶極 1/r³</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.dipole.toFixed(4)}×
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">相對衰減比</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.ratioDipoleToMono.toFixed(3)}×
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          相對電場強度衰減（藍線：點電荷 1/r²｜橘線：電偶極 1/r³）
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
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
          {[1, 2, 3, 4].map((rt) => {
            const px = xToPx(rt);
            return (
              <g key={rt}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {rt.toFixed(1)}
                </text>
              </g>
            );
          })}
          <path d={monoPath} fill="none" stroke="#0284c7" strokeWidth={2.0} />
          <path d={dipolePath} fill="none" stroke="#d97706" strokeWidth={2.4} />
          <circle cx={xToPx(distRatio)} cy={yToPx(metrics.mono)} r={4} fill="#0284c7" />
          <circle cx={xToPx(distRatio)} cy={yToPx(metrics.dipole)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            距離倍率 r / r₀
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            E / E(r₀)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：靜電遠場近似（r ≫ d）；近場（r ~ d）須用兩點電荷精確疊加，振盪偶極子在輻射區則由 1/r 電磁波主導。
      </p>
    </div>
  );
};
