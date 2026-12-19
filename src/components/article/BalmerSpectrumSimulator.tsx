import React, { useState } from 'react';

const R_H = 1.09677583e7;
const HC_EV_NM = 1239.841984;

const BALMER_LINES = [
  { ni: 3, name: 'Hα', color: '#ef4444' },
  { ni: 4, name: 'Hβ', color: '#06b6d4' },
  { ni: 5, name: 'Hγ', color: '#6366f1' },
  { ni: 6, name: 'Hδ', color: '#7c3aed' },
];

function calcTransition(ni: number, nf: number) {
  const invLam = R_H * (1 / (nf * nf) - 1 / (ni * ni));
  const lamNm = 1e9 / invLam;
  const energyEv = HC_EV_NM / lamNm;
  return { lamNm, energyEv };
}

export const BalmerSpectrumSimulator: React.FC = () => {
  const [nf, setNf] = useState<number>(2);
  const [ni, setNi] = useState<number>(3);

  const safeNi = Math.max(nf + 1, ni);
  const { lamNm, energyEv } = calcTransition(safeNi, nf);
  const region = lamNm < 380 ? '紫外線（UV）' : lamNm <= 750 ? '可見光' : '紅外線（IR）';

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">氫原子芮得柏光譜模擬器（真空波長）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            { f: 1, label: '來曼系 (n_f=1)' },
            { f: 2, label: '巴耳末系 (n_f=2)' },
            { f: 3, label: '帕申系 (n_f=3)' },
          ].map((s) => (
            <button
              key={s.f}
              type="button"
              onClick={() => { setNf(s.f); setNi(s.f + 1); }}
              className={`rounded-md border px-2 py-1 ${nf === s.f ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white'}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>初態主量子數 n_i（躍遷 {safeNi} → {nf}）</span>
            <span className="font-mono font-semibold">n_i = {safeNi}</span>
          </span>
          <input
            type="range"
            min={nf + 1}
            max={nf + 5}
            step={1}
            value={safeNi}
            onChange={(e) => setNi(Number(e.target.value))}
            className="w-full accent-indigo-600"
          />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">真空波長 λ</div>
          <div className="font-mono text-lg font-bold text-indigo-700">{lamNm.toFixed(2)} nm</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">光子能量 E</div>
          <div className="font-mono text-lg font-bold text-amber-600">{energyEv.toFixed(3)} eV</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">電磁波段</div>
          <div className="text-sm font-bold text-emerald-700">{region}</div>
        </div>
      </div>

      <svg viewBox="0 0 380 120" className="w-full h-auto rounded-lg bg-slate-950 border border-slate-700">
        <text x="190" y="20" textAnchor="middle" fontSize="11" fill="#cbd5e1">巴耳末系四條代表性可見譜線示例（Hα–Hδ，真空波長）</text>
        {BALMER_LINES.map((line) => {
          const { lamNm: l } = calcTransition(line.ni, 2);
          const x = 30 + ((l - 380) / 370) * 320;
          const active = nf === 2 && safeNi === line.ni;
          return (
            <g key={line.name}>
              <line x1={x} y1="30" x2={x} y2="90" stroke={line.color} strokeWidth={active ? 4.5 : 2.5} opacity={active ? 1 : 0.7} />
              <text x={x} y="106" textAnchor="middle" fontSize="10" fill={active ? '#ffffff' : '#94a3b8'}>
                {line.name}
              </text>
            </g>
          );
        })}
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：圖中僅標示 Hα–Hδ 四條代表性可見譜線示例（n_i = 7 以上較弱譜線靠近紫端並收斂至約 364.7 nm 極限）；數值採用 R_H = 1.09677583 × 10⁷ m⁻¹ 計算真空波長，未含精細結構與空氣折射率修正。
      </p>
    </div>
  );
};
