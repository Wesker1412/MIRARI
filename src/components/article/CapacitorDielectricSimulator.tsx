import React, { useState, useMemo } from 'react';

const C0_NF = 10.0; // nF
const V0_V = 100.0; // V
const U0_UJ = 0.5 * C0_NF * 1e-9 * V0_V * V0_V * 1e6; // 50.00 uJ

export const CapacitorDielectricSimulator: React.FC = () => {
  const [mode, setMode] = useState<'constV' | 'constQ'>('constV');
  const [kappa, setKappa] = useState<number>(4.0); // 1.0 to 6.0 step 0.2

  const metrics = useMemo(() => {
    const capNf = C0_NF * kappa;
    const voltageV = mode === 'constV' ? V0_V : V0_V / kappa;
    const chargeUc = (capNf * 1e-9 * voltageV) * 1e6;
    const energyUj = mode === 'constV' ? U0_UJ * kappa : U0_UJ / kappa;
    return { capNf, voltageV, chargeUc, energyUj };
  }, [mode, kappa]);

  // SVG plot: U (uJ) vs kappa (1.0 to 6.0) for both modes
  const w = 350;
  const h = 170;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minK = 1.0;
  const maxK = 6.0;
  const maxU = 320; // covers k=6 -> 300 uJ cleanly

  const xToPx = (k: number) => padL + ((k - minK) / (maxK - minK)) * plotW;
  const yToPx = (u: number) => padT + plotH - (u / maxU) * plotH;

  const constVPath = `M ${xToPx(1).toFixed(1)} ${yToPx(U0_UJ).toFixed(1)} L ${xToPx(6).toFixed(1)} ${yToPx(U0_UJ * 6).toFixed(1)}`;
  const constQPath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 50; i++) {
      const k = minK + (i / 50) * (maxK - minK);
      pts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(k).toFixed(1)} ${yToPx(U0_UJ / k).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            平行板電容器介電質能量模擬器（C₀ = 10.0 nF、V₀ = 100.0 V）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            比較接電源（定電壓 U = κU₀）與斷電源（定電荷 U = U₀/κ）的靜電能演化
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setMode('constV');
            setKappa(4.0);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設預設
        </button>
      </div>

      {/* Mode & Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        <button
          type="button"
          onClick={() => setMode('constV')}
          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
            mode === 'constV' ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
          }`}
        >
          定電壓（接電源）
        </button>
        <button
          type="button"
          onClick={() => setMode('constQ')}
          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
            mode === 'constQ' ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
          }`}
        >
          定電荷（斷電源）
        </button>
        {[
          { label: '真空 κ = 1.0', k: 1.0 },
          { label: '聚乙烯 κ = 2.0', k: 2.0 },
          { label: '石英／玻璃 κ = 4.0', k: 4.0 },
          { label: '雲母 κ = 6.0', k: 6.0 },
        ].map((p) => (
          <button
            key={p.k}
            type="button"
            onClick={() => setKappa(p.k)}
            className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="cap-kappa" className="font-medium text-stone-700">
            相對介電常數 κ
          </label>
          <span className="font-mono font-semibold text-stone-900">κ = {kappa.toFixed(1)}</span>
        </div>
        <input
          id="cap-kappa"
          type="range"
          min={minK}
          max={maxK}
          step={0.2}
          value={kappa}
          onChange={(e) => setKappa(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>1.0（真空）</span>
          <span>6.0（雲母）</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">電容量 C</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.capNf.toFixed(1)} nF
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">極板電壓 V</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.voltageV.toFixed(1)} V
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">極板電荷 Q</div>
          <div className="text-base sm:text-lg font-bold font-mono text-emerald-700 mt-0.5">
            {metrics.chargeUc.toFixed(3)} μC
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">儲存靜電能 U</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.energyUj.toFixed(2)} μJ
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          靜電能 U 隨介電常數 κ 變化（橘線：定電壓｜藍線：定電荷）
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
          {[0, maxU / 2, maxU].map((val) => {
            const py = yToPx(val);
            return (
              <g key={val}>
                <line x1={padL - 3} y1={py} x2={padL} y2={py} stroke="#a8a29e" strokeWidth={1} />
                <text x={padL - 6} y={py + 3} textAnchor="end" className="fill-stone-500 text-[9px] font-mono">
                  {val.toFixed(0)}
                </text>
              </g>
            );
          })}
          {[1, 2, 4, 6].map((kt) => {
            const px = xToPx(kt);
            return (
              <g key={kt}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {kt.toFixed(1)}
                </text>
              </g>
            );
          })}
          <path d={constVPath} fill="none" stroke="#d97706" strokeWidth={mode === 'constV' ? 2.5 : 1.3} opacity={mode === 'constV' ? 1 : 0.45} />
          <path d={constQPath} fill="none" stroke="#0284c7" strokeWidth={mode === 'constQ' ? 2.5 : 1.3} opacity={mode === 'constQ' ? 1 : 0.45} />
          <circle cx={xToPx(kappa)} cy={yToPx(metrics.energyUj)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            相對介電常數 κ
          </text>
          <text
            x={12}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 12 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            U (μJ)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：假設均勻線性無損耗介電質完全填滿平行板間隙，且忽略邊緣場與介電崩潰極限。
      </p>
    </div>
  );
};
