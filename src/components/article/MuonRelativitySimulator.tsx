import React, { useState } from 'react';

const C_LIGHT = 2.99792458e8; // m/s
const TAU0_S = 2.197e-6; // s

export const MuonRelativitySimulator: React.FC = () => {
  const [beta, setBeta] = useState<number>(0.995);
  const [heightKm, setHeightKm] = useState<number>(10);

  const gamma = 1 / Math.sqrt(1 - beta * beta);
  const v = beta * C_LIGHT;
  const hMeters = heightKm * 1000;

  const tauLabUs = gamma * TAU0_S * 1e6;
  const tEarthUs = (hMeters / v) * 1e6;
  const hContractedKm = heightKm / gamma;
  const tMuonUs = ((hContractedKm * 1000) / v) * 1e6;

  const survRel = Math.exp(-hMeters / (gamma * v * TAU0_S));
  const survClass = Math.exp(-hMeters / (v * TAU0_S));

  const contractedBarH = Math.max(8, (1 / gamma) * 130);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            宇宙射線渺子雙參考系（時間膨脹 vs 長度收縮）模擬器
          </h4>
          <p className="text-xs text-slate-400">
            恆定速率理想模型（τ₀ = 2.197 μs，忽略大氣電離能量損失）· 驗證雙系存活率完全等價
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setBeta(0.995);
              setHeightKm(10);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            經典基準 (β=0.995)
          </button>
          <button
            type="button"
            onClick={() => {
              setBeta(0.5);
              setHeightKm(10);
            }}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            低速對照 (β=0.50)
          </button>
          <button
            type="button"
            onClick={() => {
              setBeta(0.999);
              setHeightKm(10);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            高能極限 (β=0.999)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="mb-2 text-xs font-medium text-sky-300">
            地球參考系：時間膨脹（壽命拉長 γ 倍）
          </div>
          <svg viewBox="0 0 260 175" className="h-auto w-full">
            <rect x={28} y={18} width={66} height={130} rx={4} fill="#0c4a6e" fillOpacity="0.45" stroke="#38bdf8" />
            <text x={61} y={86} textAnchor="middle" fill="#bae6fd" fontSize="10">
              H = {heightKm.toFixed(1)} km
            </text>
            <line x1={18} y1={148} x2={242} y2={148} stroke="#64748b" strokeWidth="2" />
            <circle cx={61} cy={24} r="5" fill="#f43f5e" />
            <text x={112} y={48} fill="#cbd5e1" fontSize="10">
              膨脹壽命 γτ₀ = {tauLabUs.toFixed(2)} μs
            </text>
            <text x={112} y={74} fill="#cbd5e1" fontSize="10">
              飛行時間 t = {tEarthUs.toFixed(2)} μs
            </text>
            <text x={112} y={106} fill="#34d399" fontSize="11" fontWeight="bold">
              存活率 = {(survRel * 100).toFixed(1)}%
            </text>
            <text x={112} y={130} fill="#94a3b8" fontSize="9.5">
              古典預測：{survClass < 1e-4 ? `${(survClass * 100).toExponential(2)}%` : `${(survClass * 100).toFixed(2)}%`}
            </text>
          </svg>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="mb-2 text-xs font-medium text-amber-300">
            渺子靜止系：長度收縮（大氣壓扁 1/γ）
          </div>
          <svg viewBox="0 0 260 175" className="h-auto w-full">
            <rect
              x={28}
              y={148 - contractedBarH}
              width={66}
              height={contractedBarH}
              rx={4}
              fill="#78350f"
              fillOpacity="0.5"
              stroke="#fbbf24"
            />
            <text x={61} y={142 - contractedBarH} textAnchor="middle" fill="#fde68a" fontSize="9.5">
              H&apos; = {hContractedKm.toFixed(2)} km
            </text>
            <line x1={18} y1={148} x2={242} y2={148} stroke="#64748b" strokeWidth="2" />
            <circle cx={61} cy={148 - contractedBarH} r="5" fill="#f43f5e" />
            <text x={112} y={48} fill="#cbd5e1" fontSize="10">
              固有壽命 τ₀ = 2.20 μs
            </text>
            <text x={112} y={74} fill="#cbd5e1" fontSize="10">
              固有時間 t&apos; = {tMuonUs.toFixed(2)} μs
            </text>
            <text x={112} y={106} fill="#34d399" fontSize="11" fontWeight="bold">
              存活率 = {(survRel * 100).toFixed(1)}%
            </text>
            <text x={112} y={130} fill="#94a3b8" fontSize="9.5">
              雙系比值 t/γτ₀ = t&apos;/τ₀ = {(tMuonUs / 2.197).toFixed(2)}
            </text>
          </svg>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">渺子速率 β = v / c</span>
            <span className="font-mono text-rose-400">
              {beta.toFixed(4)}c (γ = {gamma.toFixed(2)})
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={0.9995}
            step={0.0005}
            value={beta}
            onChange={(e) => setBeta(parseFloat(e.target.value))}
            className="w-full accent-rose-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">高空生成高度 H</span>
            <span className="font-mono text-sky-400">{heightKm.toFixed(1)} km</span>
          </div>
          <input
            type="range"
            min={5}
            max={20}
            step={0.5}
            value={heightKm}
            onChange={(e) => setHeightKm(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>
      </div>
    </div>
  );
};

export default MuonRelativitySimulator;
