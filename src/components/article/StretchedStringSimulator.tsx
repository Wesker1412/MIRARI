import React, { useState, useMemo } from 'react';

const LENGTH_M = 0.65; // m
const MU_KG_M = 0.001; // 1.00 g/m

export const StretchedStringSimulator: React.FC = () => {
  const [tensionN, setTensionN] = useState<number>(36.0); // 16 to 160 step 4
  const [harmonicN, setHarmonicN] = useState<number>(1); // 1 to 4

  const metrics = useMemo(() => {
    const waveSpeed = Math.sqrt(tensionN / MU_KG_M);
    const f1 = waveSpeed / (2 * LENGTH_M);
    const fn = harmonicN * f1;
    const lambdaCm = ((2 * LENGTH_M) / harmonicN) * 100;
    return { waveSpeed, f1, fn, lambdaCm };
  }, [tensionN, harmonicN]);

  // SVG standing wave envelope
  const w = 350;
  const h = 130;
  const padL = 24;
  const padR = 24;
  const midY = 65;
  const amp = 40;
  const spanW = w - padL - padR;

  const { upperPath, lowerPath, nodes } = useMemo(() => {
    const up: string[] = [];
    const lo: string[] = [];
    for (let i = 0; i <= 100; i++) {
      const frac = i / 100;
      const x = padL + frac * spanW;
      const s = Math.sin(harmonicN * Math.PI * frac);
      up.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${(midY - amp * s).toFixed(1)}`);
      lo.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${(midY + amp * s).toFixed(1)}`);
    }
    const nds: number[] = [];
    for (let k = 0; k <= harmonicN; k++) {
      nds.push(padL + (k / harmonicN) * spanW);
    }
    return { upperPath: up.join(' '), lowerPath: lo.join(' '), nodes: nds };
  }, [harmonicN]);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            繃緊琴弦駐波與泛音模擬器（L = 0.650 m、μ = 1.00 g/m）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            調整張力 T 與諧波階數 n，驗證張力增為四倍時基頻恰升為兩倍（高一個八度）
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setTensionN(36.0);
            setHarmonicN(1);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設 36 N
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: 'T = 36 N（基準）', t: 36 },
          { label: 'T = 64 N', t: 64 },
          { label: 'T = 100 N', t: 100 },
          { label: 'T = 144 N（4×張力）', t: 144 },
        ].map((p) => (
          <button
            key={p.t}
            type="button"
            onClick={() => setTensionN(p.t)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              tensionN === p.t ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {p.label}
          </button>
        ))}
        {[1, 2, 3, 4].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setHarmonicN(n)}
            className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
              harmonicN === n
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100'
            }`}
          >
            n = {n}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="string-tension" className="font-medium text-stone-700">
            琴弦張力 T
          </label>
          <span className="font-mono font-semibold text-stone-900">{tensionN.toFixed(1)} N</span>
        </div>
        <input
          id="string-tension"
          type="range"
          min={16}
          max={160}
          step={4}
          value={tensionN}
          onChange={(e) => setTensionN(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>16 N</span>
          <span>160 N</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">橫波波速 v</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.waveSpeed.toFixed(1)} m/s
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">第 {harmonicN} 諧波頻率</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.fn.toFixed(2)} Hz
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">駐波波長 λ_{harmonicN}</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.lambdaCm.toFixed(1)} cm
          </div>
        </div>
      </div>

      {/* Standing wave visual */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          兩端固定駐波的兩個相反相位極端瞬時形狀（n = {harmonicN}，共 {harmonicN + 1} 個波節）
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={midY} x2={w - padR} y2={midY} stroke="#d6d3d1" strokeWidth={1} strokeDasharray="4 3" />
          <path d={lowerPath} fill="none" stroke="#94a3b8" strokeWidth={1.6} strokeDasharray="4 3" />
          <path d={upperPath} fill="none" stroke="#d97706" strokeWidth={2.4} />
          {nodes.map((nx, idx) => (
            <circle key={idx} cx={nx} cy={midY} r={4} fill="#0f172a" />
          ))}
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：均勻柔軟、兩端完全固定且小振幅近似之理想琴弦；真實金屬弦具抗彎剛度，高階泛音會略高於嚴格整數倍（非諧性）。
      </p>
    </div>
  );
};
