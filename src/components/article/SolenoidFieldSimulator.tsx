import React, { useState, useMemo } from 'react';

const MU0 = 4 * Math.PI * 1e-7; // T·m/A

export const SolenoidFieldSimulator: React.FC = () => {
  const [turnsPerM, setTurnsPerM] = useState<number>(1000); // 500 to 4000 step 100
  const [currentA, setCurrentA] = useState<number>(1.0); // 0.5 to 5.0 step 0.1

  const metrics = useMemo(() => {
    const bTesla = MU0 * turnsPerM * currentA;
    const bMt = bTesla * 1e3;
    const nI = turnsPerM * currentA;
    return { bMt, nI };
  }, [turnsPerM, currentA]);

  // SVG plot: B (mT) vs I (A) for current turnsPerM
  const w = 340;
  const h = 165;
  const padL = 46;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxI = 5.0;
  const maxBAt5 = MU0 * turnsPerM * maxI * 1e3;
  const yMax = Math.max(8, Math.ceil((maxBAt5 * 1.15) / 4) * 4);

  const xToPx = (iVal: number) => padL + (iVal / maxI) * plotW;
  const yToPx = (bVal: number) => padT + plotH - (bVal / yMax) * plotH;

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            理想空心長螺線管磁場模擬器（B = μ₀nI）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            調整單位長度匝數 n 與電流 I，觀察管內均勻磁場 B 與乘積 nI 的線性關係
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setTurnsPerM(1000);
            setCurrentA(1.0);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設預設
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { label: '基準 (n=1000, I=1.0 A)', n: 1000, i: 1.0 },
          { label: '五倍電流 (n=1000, I=5.0 A)', n: 1000, i: 5.0 },
          { label: '高匝密 (n=2000, I=5.0 A)', n: 2000, i: 5.0 },
          { label: '等乘積 (n=4000, I=2.5 A)', n: 4000, i: 2.5 },
        ].map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              setTurnsPerM(p.n);
              setCurrentA(p.i);
            }}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              turnsPerM === p.n && Math.abs(currentA - p.i) < 0.01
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
            <label htmlFor="solenoid-n" className="font-medium text-stone-700">
              單位長度匝數 n
            </label>
            <span className="font-mono font-semibold text-stone-900">{turnsPerM} 匝/m</span>
          </div>
          <input
            id="solenoid-n"
            type="range"
            min={500}
            max={4000}
            step={100}
            value={turnsPerM}
            onChange={(e) => setTurnsPerM(parseInt(e.target.value, 10))}
            className="w-full accent-stone-900"
          />
          <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
            <span>500 /m</span>
            <span>4000 /m</span>
          </div>
        </div>

        <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="solenoid-i" className="font-medium text-stone-700">
              線圈電流 I
            </label>
            <span className="font-mono font-semibold text-stone-900">{currentA.toFixed(1)} A</span>
          </div>
          <input
            id="solenoid-i"
            type="range"
            min={0.5}
            max={5.0}
            step={0.1}
            value={currentA}
            onChange={(e) => setCurrentA(parseFloat(e.target.value))}
            className="w-full accent-stone-900"
          />
          <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
            <span>0.5 A</span>
            <span>5.0 A</span>
          </div>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">管內磁場 B</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.bMt.toFixed(3)} mT
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">安匝密度 nI</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.nI.toFixed(0)} A/m
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">長線圈端面軸心約值</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {(metrics.bMt / 2).toFixed(3)} mT
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          管內磁場 B 隨電流 I 線性變化（固定 n = {turnsPerM} 匝/m）
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#a8a29e" strokeWidth={1} />
          {[0, yMax / 2, yMax].map((val) => {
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
          {[0, 1, 2.5, 5].map((it) => {
            const px = xToPx(it);
            return (
              <g key={it}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {it.toFixed(1)}
                </text>
              </g>
            );
          })}
          <line x1={xToPx(0)} y1={yToPx(0)} x2={xToPx(maxI)} y2={yToPx(maxBAt5)} stroke="#d97706" strokeWidth={2.2} />
          <circle cx={xToPx(currentA)} cy={yToPx(metrics.bMt)} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            電流 I (A)
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            B (mT)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：均勻密繞空心且 L ≫ R 的長細線圈近似（μ₀ ≈ 4π×10⁻⁷ T·m/A）；此近似下端面軸心磁場約為中段的一半，非所有有限長線圈整個開口處皆減半，且插入鐵芯會引入磁滯與飽和非線性。
      </p>
    </div>
  );
};
