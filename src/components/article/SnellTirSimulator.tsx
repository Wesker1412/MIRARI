import React, { useState } from 'react';

interface MediumPair {
  id: 'glass-air' | 'water-air' | 'fiber';
  label: string;
  n1: number;
  n2: number;
}

const PAIRS: Record<MediumPair['id'], MediumPair> = {
  'glass-air': { id: 'glass-air', label: '玻璃 → 空氣 (1.50 → 1.00)', n1: 1.5, n2: 1.0 },
  'water-air': { id: 'water-air', label: '水 → 空氣 (1.333 → 1.00)', n1: 1.333, n2: 1.0 },
  fiber: { id: 'fiber', label: '光纖纖芯 → 包層 (1.48 → 1.46)', n1: 1.48, n2: 1.46 },
};

export const SnellTirSimulator: React.FC = () => {
  const [pairId, setPairId] = useState<MediumPair['id']>('glass-air');
  const [theta1Deg, setTheta1Deg] = useState<number>(30);

  const pair = PAIRS[pairId];
  const criticalDeg = (Math.asin(pair.n2 / pair.n1) * 180) / Math.PI;
  const sin2 = (pair.n1 / pair.n2) * Math.sin((theta1Deg * Math.PI) / 180);
  const isTir = sin2 > 1.0;
  const theta2Deg = isTir ? null : (Math.asin(Math.min(1, sin2)) * 180) / Math.PI;
  const na = Math.sqrt(Math.max(0, pair.n1 * pair.n1 - pair.n2 * pair.n2));

  const cx = 220;
  const cy = 96;
  const len = 78;
  const rad1 = (theta1Deg * Math.PI) / 180;
  const inX = cx - len * Math.sin(rad1);
  const inY = cy + len * Math.cos(rad1);
  const refX = cx + len * Math.sin(rad1);
  const refY = cy + len * Math.cos(rad1);

  const rad2 = theta2Deg !== null ? (theta2Deg * Math.PI) / 180 : 0;
  const trX = cx + len * Math.sin(rad2);
  const trY = cy - len * Math.cos(rad2);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            史奈爾定律與全內反射 (TIR) 模擬器
          </h4>
          <p className="text-xs text-slate-400">
            n₁ sinθ₁ = n₂ sinθ₂ · 臨界角 θ_c = {criticalDeg.toFixed(1)}° · 數值孔徑 NA = {na.toFixed(3)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setPairId('glass-air');
              setTheta1Deg(30);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            玻璃 30°（折射）
          </button>
          <button
            type="button"
            onClick={() => {
              setPairId('glass-air');
              setTheta1Deg(45);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            玻璃 45°（全內反射）
          </button>
          <button
            type="button"
            onClick={() => {
              setPairId('fiber');
              setTheta1Deg(82);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            光纖纖芯 (1.48 → 1.46, 入射角 82°)
          </button>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        {(Object.keys(PAIRS) as MediumPair['id'][]).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setPairId(id)}
            className={`rounded-lg border px-2.5 py-1 ${
              pairId === id
                ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            {PAIRS[id].label}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox="0 0 440 192" className="h-auto w-full">
          {/* Upper medium n2 */}
          <rect x="0" y="0" width="440" height={cy} fill="#0f172a" />
          {/* Lower medium n1 */}
          <rect x="0" y={cy} width="440" height={192 - cy} fill="#1e293b" fillOpacity="0.65" />
          {/* Interface & normal */}
          <line x1="0" y1={cy} x2="440" y2={cy} stroke="#475569" strokeWidth="1.5" />
          <line x1={cx} y1="10" x2={cx} y2="182" stroke="#64748b" strokeDasharray="4 3" />

          {/* Incident ray */}
          <line x1={inX} y1={inY} x2={cx} y2={cy} stroke="#fbbf24" strokeWidth="2.5" />
          {/* Reflected ray */}
          <line
            x1={cx}
            y1={cy}
            x2={refX}
            y2={refY}
            stroke={isTir ? '#f43f5e' : '#94a3b8'}
            strokeWidth={isTir ? '2.8' : '1.4'}
          />
          {/* Refracted ray */}
          {!isTir && <line x1={cx} y1={cy} x2={trX} y2={trY} stroke="#38bdf8" strokeWidth="2.5" />}

          <text x="14" y="20" fill="#94a3b8" fontSize="10">
            光疏介質 n₂ = {pair.n2}
          </text>
          <text x="14" y="180" fill="#cbd5e1" fontSize="10">
            光密介質 n₁ = {pair.n1}
          </text>
          <text x="426" y="20" textAnchor="end" fill={isTir ? '#fb7185' : '#38bdf8'} fontSize="10">
            {isTir ? '全內反射 (TIR)：無穿透折射光線' : `折射角 θ₂ = ${theta2Deg!.toFixed(1)}°`}
          </text>
        </svg>
      </div>

      <div className="mt-4">
        <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">入射角 θ₁（相對法線，距介面 {(90 - theta1Deg).toFixed(1)}°）</span>
            <span className="font-mono text-amber-300">{theta1Deg.toFixed(1)}°</span>
          </div>
          <input
            type="range"
            min={5}
            max={88}
            step={1}
            value={theta1Deg}
            onChange={(e) => setTheta1Deg(parseInt(e.target.value, 10))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">臨界角 θ_c</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{criticalDeg.toFixed(1)}°</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">折射角 θ₂</div>
          <div className="font-mono text-sm font-semibold text-sky-300">
            {isTir ? '無（全內反射）' : `${theta2Deg!.toFixed(1)}°`}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">介面狀態</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {isTir ? '全內反射 (TIR)' : '折射 + 部分反射'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SnellTirSimulator;
