import React, { useState, useMemo } from 'react';

const FC_HZ = 1 / (2 * Math.PI * 1000 * 100e-9); // 1591.5494 Hz (R=1k, C=100nF)

export const RcLowPassSimulator: React.FC = () => {
  const [freqRatio, setFreqRatio] = useState<number>(1.0); // f/fc, 0.1 to 10.0 step 0.1

  const metrics = useMemo(() => {
    const fHz = freqRatio * FC_HZ;
    const gain = 1 / Math.sqrt(1 + freqRatio * freqRatio);
    const gainDb = 20 * Math.log10(gain);
    const phaseDeg = (-Math.atan(freqRatio) * 180) / Math.PI;
    return { fHz, gain, gainDb, phaseDeg };
  }, [freqRatio]);

  // SVG Bode magnitude plot: dB (-22 to +2) vs log10(f/fc) (-1 to +1)
  const w = 350;
  const h = 170;
  const padL = 46;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minLog = -1; // 0.1
  const maxLog = 1; // 10.0
  const minDb = -22;
  const maxDb = 2;

  const xToPx = (ratio: number) => padL + ((Math.log10(ratio) - minLog) / (maxLog - minLog)) * plotW;
  const yToPx = (db: number) => padT + plotH - ((db - minDb) / (maxDb - minDb)) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 80; i++) {
      const logR = minLog + (i / 80) * (maxLog - minLog);
      const r = Math.pow(10, logR);
      const db = 20 * Math.log10(1 / Math.sqrt(1 + r * r));
      pts.push(`${i === 0 ? 'M' : 'L'} ${xToPx(r).toFixed(1)} ${yToPx(db).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            一階 RC 低通濾波器頻率響應模擬器（R = 1.00 kΩ、C = 100 nF，f_c = 1,591.55 Hz）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            調整輸入頻率比 f/f_c，觀察無負載增益 |H|、分貝衰減與相位滯後
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFreqRatio(1.0)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設 f_c
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: '0.1 f_c（通帶）', r: 0.1 },
          { label: '1.0 f_c（−3 dB 截止）', r: 1.0 },
          { label: '2.0 f_c（過渡帶）', r: 2.0 },
          { label: '10.0 f_c（十倍頻阻帶）', r: 10.0 },
        ].map((p) => (
          <button
            key={p.r}
            type="button"
            onClick={() => setFreqRatio(p.r)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              Math.abs(freqRatio - p.r) < 0.01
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
          <label htmlFor="rc-ratio" className="font-medium text-stone-700">
            頻率比 f / f_c（實際頻率 {metrics.fHz.toFixed(1)} Hz）
          </label>
          <span className="font-mono font-semibold text-stone-900">{freqRatio.toFixed(1)}×</span>
        </div>
        <input
          id="rc-ratio"
          type="range"
          min={0.1}
          max={10.0}
          step={0.1}
          value={freqRatio}
          onChange={(e) => setFreqRatio(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>0.1×</span>
          <span>10.0×</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">振幅增益 |H|</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.gain.toFixed(4)}
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">分貝增益</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.gainDb.toFixed(2)} dB
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">相位滯後 φ</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.phaseDeg.toFixed(1)}°
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          波德增益圖：20 log₁₀|H(f)|（dB）對 log₁₀(f/f_c)
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          {[0, -10, -20].map((val) => {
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
          {[0.1, 1.0, 10.0].map((rt) => {
            const px = xToPx(rt);
            return (
              <g key={rt}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {rt}×
                </text>
              </g>
            );
          })}
          <path d={curvePath} fill="none" stroke="#d97706" strokeWidth={2.2} />
          <circle cx={xToPx(freqRatio)} cy={yToPx(metrics.gainDb)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            頻率比 f / f_c（對數刻度）
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            增益 (dB)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：理想無負載一階 RC 低通濾波器，忽略後級負載阻抗與元件寄生電感／ESR。
      </p>
    </div>
  );
};
