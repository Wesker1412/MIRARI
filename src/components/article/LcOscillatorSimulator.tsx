import React, { useState, useMemo } from 'react';

const L_H = 1.0e-3; // 1.00 mH

export const LcOscillatorSimulator: React.FC = () => {
  const [capNf, setCapNf] = useState<number>(100); // 10 to 1000 step 10 nF

  const metrics = useMemo(() => {
    const cF = capNf * 1e-9;
    const f0Khz = 1 / (2 * Math.PI * Math.sqrt(L_H * cF)) / 1e3;
    const periodUs = (1 / (f0Khz * 1e3)) * 1e6;
    const zChar = Math.sqrt(L_H / cF); // characteristic impedance sqrt(L/C) in Ohm
    return { f0Khz, periodUs, zChar };
  }, [capNf]);

  // SVG plot: f0 (0 to 55 kHz) vs C (10 to 1000 nF)
  const w = 350;
  const h = 170;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minC = 10;
  const maxC = 1000;
  const maxF = 55; // covers C=10 nF -> 50.329 kHz cleanly

  const xToPx = (c: number) => padL + ((c - minC) / (maxC - minC)) * plotW;
  const yToPx = (f: number) => padT + plotH - (f / maxF) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 99; i++) {
      const c = minC + (i / 99) * (maxC - minC);
      const fKhz = 1 / (2 * Math.PI * Math.sqrt(L_H * c * 1e-9)) / 1e3;
      pts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(c).toFixed(1)} ${yToPx(fKhz).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            理想無阻尼 LC 振盪器模擬器（固定 L = 1.00 mH）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            調整電容 C，觀察諧振頻率 f₀ = 1/(2π√(LC)) 隨 1/√C 下降與振盪週期 T 變化
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCapNf(100)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設 100 nF
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: '10 nF', c: 10 },
          { label: '100 nF（基準）', c: 100 },
          { label: '400 nF（4×C → ½f₀）', c: 400 },
          { label: '1,000 nF (1.0 μF)', c: 1000 },
        ].map((p) => (
          <button
            key={p.c}
            type="button"
            onClick={() => setCapNf(p.c)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              capNf === p.c ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="lc-cap" className="font-medium text-stone-700">
            電容量 C
          </label>
          <span className="font-mono font-semibold text-stone-900">{capNf} nF</span>
        </div>
        <input
          id="lc-cap"
          type="range"
          min={minC}
          max={maxC}
          step={10}
          value={capNf}
          onChange={(e) => setCapNf(parseInt(e.target.value, 10))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>10 nF</span>
          <span>1,000 nF</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">諧振頻率 f₀</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.f0Khz.toFixed(3)} kHz
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">振盪週期 T</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.periodUs.toFixed(2)} μs
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">特徵阻抗 √(L/C)</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.zChar.toFixed(1)} Ω
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          諧振頻率 f₀（kHz）隨電容 C（nF）按 1/√C 下降
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          {[0, 25, 50].map((val) => {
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
          {[10, 400, 700, 1000].map((ct) => {
            const px = xToPx(ct);
            return (
              <g key={ct}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {ct}
                </text>
              </g>
            );
          })}
          <path d={curvePath} fill="none" stroke="#d97706" strokeWidth={2.2} />
          <circle cx={xToPx(capNf)} cy={yToPx(metrics.f0Khz)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            電容量 C (nF)
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            f₀ (kHz)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：初始充電且 I(0)=0 之理想無阻尼 LC 迴路；常係數欠阻尼 RLC 呈指數衰減、阻尼過大不振盪，等幅振盪須適當能量補充。
      </p>
    </div>
  );
};
