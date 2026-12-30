import React, { useState, useMemo } from 'react';

const V_SRC = 12.0; // V
const R_OHM = 6.0; // Ohm
const I_MAX = V_SRC / R_OHM; // 2.00 A
const TAU_MS = 50.0; // ms (L = 0.30 H)

export const RlCircuitSimulator: React.FC = () => {
  const [timeMs, setTimeMs] = useState<number>(50.0); // 0 to 250 step 5 ms

  const metrics = useMemo(() => {
    const ratio = timeMs / TAU_MS;
    const expTerm = Math.exp(-ratio);
    const currentA = I_MAX * (1 - expTerm);
    const pct = (1 - expTerm) * 100;
    const vInd = V_SRC * expTerm;
    return { ratio, currentA, pct, vInd };
  }, [timeMs]);

  // SVG plot: I(t) (0 to 2.2 A) vs t (0 to 250 ms)
  const w = 350;
  const h = 170;
  const padL = 42;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxT = 250;
  const maxI = 2.2;

  const xToPx = (t: number) => padL + (t / maxT) * plotW;
  const yToPx = (iVal: number) => padT + plotH - (iVal / maxI) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let t = 0; t <= maxT; t += 5) {
      const iVal = I_MAX * (1 - Math.exp(-t / TAU_MS));
      pts.push(`${t === 0 ? 'M' : 'L'} ${xToPx(t).toFixed(1)} ${yToPx(iVal).toFixed(1)}`);
    }
    return pts.join(' ');
  }, []);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            串聯 RL 電路電流爬升模擬器（V = 12.0 V、R = 6.0 Ω、L = 0.30 H，τ = 50.0 ms）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            滑動時間 t，觀察電流 I(t) 趨近穩態 2.00 A 與電感電壓 V_L(t) 指數衰減
          </p>
        </div>
        <button
          type="button"
          onClick={() => setTimeMs(50.0)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設 1τ
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: '1τ (50 ms)', t: 50 },
          { label: '2τ (100 ms)', t: 100 },
          { label: '3τ (150 ms)', t: 150 },
          { label: '5τ (250 ms)', t: 250 },
        ].map((p) => (
          <button
            key={p.t}
            type="button"
            onClick={() => setTimeMs(p.t)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              timeMs === p.t ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="rl-time" className="font-medium text-stone-700">
            經過時間 t（{metrics.ratio.toFixed(1)} τ）
          </label>
          <span className="font-mono font-semibold text-stone-900">{timeMs.toFixed(0)} ms</span>
        </div>
        <input
          id="rl-time"
          type="range"
          min={0}
          max={250}
          step={5}
          value={timeMs}
          onChange={(e) => setTimeMs(parseFloat(e.target.value))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>0 ms</span>
          <span>250 ms (5τ)</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">瞬時電流 I(t)</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.currentA.toFixed(3)} A
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">穩態達成率</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.pct.toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">電感電壓 V_L(t)</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.vInd.toFixed(2)} V
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          電流 I(t) = 2.00(1 − e^(−t/τ)) 隨時間爬升（虛線為穩態 2.00 A）
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line
            x1={padL}
            y1={yToPx(I_MAX)}
            x2={padL + plotW}
            y2={yToPx(I_MAX)}
            stroke="#94a3b8"
            strokeWidth={1.2}
            strokeDasharray="4 3"
          />
          {[0, 1.0, 2.0].map((val) => {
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
          {[0, 50, 100, 150, 250].map((tt) => {
            const px = xToPx(tt);
            return (
              <g key={tt}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {tt}
                </text>
              </g>
            );
          })}
          <path d={curvePath} fill="none" stroke="#d97706" strokeWidth={2.2} />
          <circle cx={xToPx(timeMs)} cy={yToPx(metrics.currentA)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            時間 t (ms)
          </text>
          <text
            x={12}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 12 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            I (A)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：理想線性電感（無磁芯飽和）與定值總電阻 R；直流感性負載於適當拓撲常採反向並聯續流二極體，或依電路選用合適箝位／吸收保護。
      </p>
    </div>
  );
};
