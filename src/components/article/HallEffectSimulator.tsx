import React, { useState, useMemo } from 'react';

const Q_E = 1.602176634e-19; // C
const CURRENT_A = 1.0; // A
const THICKNESS_M = 1.0e-3; // 1.00 mm

export const HallEffectSimulator: React.FC = () => {
  const [carrierType, setCarrierType] = useState<'n' | 'p'>('n');
  const [bField, setBField] = useState<number>(0.5); // T, 0.10 to 1.50 step 0.05
  const [nExp, setNExp] = useState<number>(22.0); // log10(n in m^-3), 21.5 to 23.5 step 0.1

  const metrics = useMemo(() => {
    const nVal = Math.pow(10, nExp);
    const sign = carrierType === 'p' ? 1 : -1;
    const vhVolts = (sign * CURRENT_A * bField) / (nVal * Q_E * THICKNESS_M);
    const vhMv = vhVolts * 1e3;
    return { nVal, vhMv };
  }, [carrierType, bField, nExp]);

  // SVG plot: |V_H| (mV) vs B (T) for current nVal
  const w = 340;
  const h = 165;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxB = 1.5;
  const maxAt15 = (CURRENT_A * maxB) / (metrics.nVal * Q_E * THICKNESS_M) * 1e3;
  const yMax = Math.max(50, Math.ceil((maxAt15 * 1.15) / 50) * 50);

  const xToPx = (b: number) => padL + (b / maxB) * plotW;
  const yToPx = (mv: number) => padT + plotH - (mv / yMax) * plotH;

  const currX = xToPx(bField);
  const currY = yToPx(Math.abs(metrics.vhMv));

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            霍爾電壓與載子極性互動模擬器（固定 I = 1.00 A、t = 1.00 mm）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            約定 I 沿 +x、B 沿 +z 且量測 V_H = V(−y)−V(+y)；單一主導載子近似下觀察 V_H = IB/(nqt)
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCarrierType('n');
            setBField(0.5);
            setNExp(22.0);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設預設
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        <button
          type="button"
          onClick={() => setCarrierType('n')}
          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
            carrierType === 'n' ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
          }`}
        >
          n 型（電子，負號）
        </button>
        <button
          type="button"
          onClick={() => setCarrierType('p')}
          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
            carrierType === 'p' ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
          }`}
        >
          p 型（電洞，正號）
        </button>
        <button
          type="button"
          onClick={() => {
            setCarrierType('n');
            setBField(0.5);
            setNExp(22.0);
          }}
          className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
        >
          摻雜矽 0.50 T（預設）
        </button>
        <button
          type="button"
          onClick={() => {
            setCarrierType('n');
            setBField(1.0);
            setNExp(22.0);
          }}
          className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
        >
          磁場加倍 1.00 T
        </button>
        <button
          type="button"
          onClick={() => {
            setCarrierType('p');
            setBField(0.5);
            setNExp(23.0);
          }}
          className="rounded-full bg-sky-50 border border-sky-200 px-3 py-1 text-xs font-medium text-sky-900 hover:bg-sky-100"
        >
          重摻雜 p 型 10²³ m⁻³
        </button>
      </div>

      {/* Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
        <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="hall-b" className="font-medium text-stone-700">
              均勻磁場 B
            </label>
            <span className="font-mono font-semibold text-stone-900">{bField.toFixed(2)} T</span>
          </div>
          <input
            id="hall-b"
            type="range"
            min={0.1}
            max={1.5}
            step={0.05}
            value={bField}
            onChange={(e) => setBField(parseFloat(e.target.value))}
            className="w-full accent-stone-900"
          />
          <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
            <span>0.10 T</span>
            <span>1.50 T</span>
          </div>
        </div>

        <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="hall-nexp" className="font-medium text-stone-700">
              載子濃度指數 log₁₀(n / m⁻³)
            </label>
            <span className="font-mono font-semibold text-stone-900">10^{nExp.toFixed(1)} m⁻³</span>
          </div>
          <input
            id="hall-nexp"
            type="range"
            min={21.5}
            max={23.5}
            step={0.1}
            value={nExp}
            onChange={(e) => setNExp(parseFloat(e.target.value))}
            className="w-full accent-stone-900"
          />
          <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
            <span>10^21.5</span>
            <span>10^23.5 m⁻³</span>
          </div>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">霍爾電壓 V_H</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.vhMv >= 0 ? '+' : ''}
            {metrics.vhMv.toFixed(1)} mV
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">橫向極性</div>
          <div className="text-base sm:text-lg font-bold text-stone-900 mt-0.5">
            {carrierType === 'n' ? '負極性 (n 型)' : '正極性 (p 型)'}
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">純銅基準對照</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-600 mt-0.5">
            0.037 μV
          </div>
        </div>
      </div>

      {/* Plot */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3">
        <div className="text-xs font-medium text-stone-600 mb-1 text-center">
          霍爾電壓量值 |V_H| 隨磁場強度 B 線性變化（當前 n = 10^{nExp.toFixed(1)} m⁻³）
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
          {[0, yMax / 2, yMax].map((val) => {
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
          {[0, 0.5, 1.0, 1.5].map((bt) => {
            const px = xToPx(bt);
            return (
              <g key={bt}>
                <line x1={px} y1={padT + plotH} x2={px} y2={padT + plotH + 3} stroke="#a8a29e" strokeWidth={1} />
                <text x={px} y={padT + plotH + 13} textAnchor="middle" className="fill-stone-500 text-[9px] font-mono">
                  {bt.toFixed(1)}
                </text>
              </g>
            );
          })}
          <line
            x1={xToPx(0)}
            y1={yToPx(0)}
            x2={xToPx(maxB)}
            y2={yToPx(maxAt15)}
            stroke={carrierType === 'n' ? '#0284c7' : '#d97706'}
            strokeWidth={2.2}
          />
          <circle cx={currX} cy={currY} r={4.5} fill="#0f172a" />
          <text x={padL + plotW / 2} y={h - 3} textAnchor="middle" className="fill-stone-500 text-[9px]">
            磁場強度 B (T)
          </text>
          <text
            x={13}
            y={padT + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 13 ${padT + plotH / 2})`}
            className="fill-stone-500 text-[9px]"
          >
            |V_H| (mV)
          </text>
        </svg>
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：單一載子、均勻漂移速度且忽略幾何短路效應之古典霍爾模型；純銅（n ≈ 8.47×10²⁸ m⁻³）在 0.50 T 下僅約 0.037 μV，故實際磁場感測器多採半導體。
      </p>
    </div>
  );
};
