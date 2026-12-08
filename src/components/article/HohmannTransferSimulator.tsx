import React, { useState } from 'react';

const MU_SUN = 1.3271244e11; // km^3 / s^2
const AU_KM = 1.495978707e8; // km

export const HohmannTransferSimulator: React.FC = () => {
  const [r2Au, setR2Au] = useState<number>(1.524);
  const r1Au = 1.0;

  const r1 = r1Au * AU_KM;
  const r2 = r2Au * AU_KM;
  const aT = 0.5 * (r1 + r2);

  const v1 = Math.sqrt(MU_SUN / r1);
  const v2 = Math.sqrt(MU_SUN / r2);
  const vt1 = Math.sqrt(MU_SUN * (2 / r1 - 1 / aT));
  const vt2 = Math.sqrt(MU_SUN * (2 / r2 - 1 / aT));

  const dv1 = Math.abs(vt1 - v1);
  const dv2 = Math.abs(v2 - vt2);
  const dvTotal = dv1 + dv2;
  const tTransDays = (Math.PI * Math.sqrt((aT * aT * aT) / MU_SUN)) / 86400;
  const ratio = Math.max(r2Au / r1Au, r1Au / r2Au);
  const biEllipticBetter = ratio > 11.94;

  // Visual scaling (log-compressed for large r2 so both orbits stay visible)
  const maxR = Math.max(r1Au, r2Au);
  const scale = (r: number) => 22 + (Math.log(1 + r * 3) / Math.log(1 + maxR * 3)) * 66;
  const R1 = scale(r1Au);
  const R2 = scale(r2Au);
  const aVis = (R1 + R2) / 2;
  const cVis = Math.abs(R2 - R1) / 2;
  const bVis = Math.sqrt(Math.max(100, aVis * aVis - cVis * cVis));
  const ellipseCx = r2Au >= r1Au ? 110 - cVis : 110 + cVis;

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            霍曼雙脈衝轉移軌道模擬器（共面正圓理想模型）
          </h4>
          <p className="text-xs text-slate-400">
            起點 r₁ = 1.000 AU（地球軌道）· 即時以活力公式計算 Δv₁、Δv₂ 與半橢圓航時
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setR2Au(1.524)}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            地球 → 火星 (1.524 AU)
          </button>
          <button
            type="button"
            onClick={() => setR2Au(0.723)}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            地球 → 金星 (0.723 AU)
          </button>
          <button
            type="button"
            onClick={() => setR2Au(15.0)}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            遠距外行星 (15.0 AU)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-2">
        <div className="flex justify-center rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <svg viewBox="0 0 220 200" className="h-52 w-56">
            <circle cx={110} cy={100} r={R1} fill="none" stroke="#38bdf8" strokeWidth="1.4" strokeDasharray="3 3" />
            <circle cx={110} cy={100} r={R2} fill="none" stroke="#f43f5e" strokeWidth="1.4" strokeDasharray="3 3" />
            <ellipse
              cx={ellipseCx}
              cy={100}
              rx={aVis}
              ry={bVis}
              fill="none"
              stroke="#34d399"
              strokeWidth="2.2"
            />
            <circle cx={110} cy={100} r="8" fill="#fbbf24" />
            <circle cx={110 + R1} cy={100} r="4.5" fill="#38bdf8" />
            <circle cx={110 - R2} cy={100} r="4.5" fill="#f43f5e" />
            <text x={110} y={192} textAnchor="middle" fill="#94a3b8" fontSize="9.5">
              藍：起點圓 · 紅：目標圓 · 綠：霍曼切向橢圓
            </text>
          </svg>
        </div>

        <div className="space-y-3">
          <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
            <div className="mb-1 flex justify-between">
              <span className="text-slate-300">目標圓軌道半徑 r₂</span>
              <span className="font-mono text-rose-400">{r2Au.toFixed(3)} AU</span>
            </div>
            <input
              type="range"
              min={0.4}
              max={20.0}
              step={0.05}
              value={r2Au}
              onChange={(e) => setR2Au(parseFloat(e.target.value))}
              className="w-full accent-rose-500"
            />
          </label>

          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
              <div className="text-[11px] text-slate-400">首次點火 Δv₁</div>
              <div className="font-mono text-sm font-semibold text-sky-300">
                {dv1.toFixed(2)} km/s
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
              <div className="text-[11px] text-slate-400">入軌點火 Δv₂</div>
              <div className="font-mono text-sm font-semibold text-emerald-300">
                {dv2.toFixed(2)} km/s
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
              <div className="text-[11px] text-slate-400">總速度增量 Δv</div>
              <div className="font-mono text-sm font-semibold text-rose-400">
                {dvTotal.toFixed(2)} km/s
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
              <div className="text-[11px] text-slate-400">單程航時 T_trans</div>
              <div className="font-mono text-sm font-semibold text-amber-300">
                {tTransDays.toFixed(1)} 天
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2 text-center text-xs">
            <span className="text-slate-400">半徑比 r_外/r_內 = {ratio.toFixed(2)}：</span>
            <span className={biEllipticBetter ? 'font-semibold text-amber-300' : 'text-emerald-300'}>
              {biEllipticBetter
                ? '超過 11.94（中繼遠點足夠大時三脈衝雙橢圓可能更省 Δv）'
                : '共面圓軌道雙脈衝內霍曼轉移為全域最優'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default HohmannTransferSimulator;
