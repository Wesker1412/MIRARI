import React, { useState } from 'react';

const RHO_WATER = 1000; // kg/m^3
const P1_KPA = 150.0; // kPa (absolute)
const PV_KPA = 2.3; // 20°C water vapor pressure (absolute, kPa)

export const BernoulliVenturiSimulator: React.FC = () => {
  const [v1, setV1] = useState<number>(2.0);
  const [ratio, setRatio] = useState<number>(0.5);

  const v2 = v1 / (ratio * ratio);
  const dpKpa = (0.5 * RHO_WATER * (v2 * v2 - v1 * v1)) / 1000;
  const p2Kpa = P1_KPA - dpKpa;
  const isCavitation = p2Kpa <= PV_KPA;

  const h1 = 56;
  const h2 = Math.max(16, h1 * ratio);
  const cy = 72;

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            文氏管白努利壓降與氣穴門檻模擬器（理想不可壓縮水平管）
          </h4>
          <p className="text-xs text-slate-400">
            水 ρ = 1,000 kg/m³ · 入口絕對靜壓 P₁ = 150.0 kPa (abs) · 20°C 水飽和蒸氣壓警示線 P_v = 2.3 kPa (abs)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setV1(2.0);
              setRatio(0.5);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            標準基準 (v₁=2.0, D₂/D₁=0.50)
          </button>
          <button
            type="button"
            onClick={() => {
              setV1(4.5);
              setRatio(0.5);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            高流速氣穴警示 (v₁=4.5)
          </button>
          <button
            type="button"
            onClick={() => {
              setV1(2.0);
              setRatio(1.0);
            }}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            等徑直管 (D₂/D₁=1.00)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox="0 0 440 150" className="h-auto w-full">
          {/* Venturi pipe profile */}
          <path
            d={`M 20 ${cy - h1 / 2} L 120 ${cy - h1 / 2} L 185 ${cy - h2 / 2} L 255 ${cy - h2 / 2} L 320 ${cy - h1 / 2} L 420 ${cy - h1 / 2}
                L 420 ${cy + h1 / 2} L 320 ${cy + h1 / 2} L 255 ${cy + h2 / 2} L 185 ${cy + h2 / 2} L 120 ${cy + h1 / 2} L 20 ${cy + h1 / 2} Z`}
            fill={isCavitation ? '#7f1d1d' : '#0c4a6e'}
            fillOpacity="0.45"
            stroke={isCavitation ? '#f43f5e' : '#38bdf8'}
            strokeWidth="2"
          />
          <text x={70} y={cy + 4} textAnchor="middle" fill="#bae6fd" fontSize="10.5">
            v₁ = {v1.toFixed(1)} m/s
          </text>
          <text x={220} y={cy + 4} textAnchor="middle" fill="#fde68a" fontSize="10.5" fontWeight="bold">
            v₂ = {v2.toFixed(2)} m/s
          </text>
          <text x={370} y={cy + 4} textAnchor="middle" fill="#bae6fd" fontSize="10.5">
            P₁ = 150.0 kPa (abs)
          </text>
          <text x={220} y={136} textAnchor="middle" fill={isCavitation ? '#fb7185' : '#94a3b8'} fontSize="10">
            {isCavitation
              ? p2Kpa < 0
                ? '警示：單相模型外推 P₂ < 0（非實壓）且低於 2.3 kPa 絕對蒸氣壓，屬氣穴風險警示'
                : '警示：理想模型 P₂ 低於 2.3 kPa 絕對蒸氣壓，屬氣穴風險警示（不保證瞬間沸騰）'
              : `喉部絕對靜壓 P₂ = ${p2Kpa.toFixed(1)} kPa (abs)（壓降 ΔP = ${dpKpa.toFixed(1)} kPa）`}
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">入口流速 v₁</span>
            <span className="font-mono text-sky-400">{v1.toFixed(1)} m/s</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={5.0}
            step={0.1}
            value={v1}
            onChange={(e) => setV1(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">喉部直徑比 D₂ / D₁</span>
            <span className="font-mono text-amber-300">{ratio.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.35}
            max={1.0}
            step={0.05}
            value={ratio}
            onChange={(e) => setRatio(parseFloat(e.target.value))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">喉部流速 v₂</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{v2.toFixed(2)} m/s</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">文氏壓降 ΔP</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{dpKpa.toFixed(1)} kPa</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">
            {p2Kpa < 0 ? '單相外推 P₂ (非實壓)' : '理想絕對靜壓 P₂'}
          </div>
          <div className="font-mono text-sm font-semibold text-rose-400">
            {p2Kpa < 0 ? `${p2Kpa.toFixed(1)} kPa (外推)` : `${p2Kpa.toFixed(1)} kPa (abs)`}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">模型判定</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {isCavitation ? '氣穴風險警示' : '單相穩態'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default BernoulliVenturiSimulator;
