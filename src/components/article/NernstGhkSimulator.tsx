import React, { useMemo, useState } from 'react';

const R_GAS = 8.3145;
const FARADAY = 96485.33;
const K_IN = 140;
const NA_IN = 15;
const NA_OUT = 145;
const CL_IN = 10;
const CL_OUT = 110;

function computeGhkMv(tempC: number, kOut: number, pNa: number, pCl: number): number {
  const rtOverF = ((R_GAS * (tempC + 273.15)) / FARADAY) * 1000;
  const num = 1.0 * kOut + pNa * NA_OUT + pCl * CL_IN;
  const den = 1.0 * K_IN + pNa * NA_IN + pCl * CL_OUT;
  return rtOverF * Math.log(num / den);
}

function computeNernstK(tempC: number, kOut: number): number {
  const rtOverF = ((R_GAS * (tempC + 273.15)) / FARADAY) * 1000;
  return rtOverF * Math.log(kOut / K_IN);
}

export const NernstGhkSimulator: React.FC = () => {
  const [kOut, setKOut] = useState<number>(5);
  const [pNa, setPNa] = useState<number>(0.04);
  const [pCl, setPCl] = useState<number>(0.45);
  const [tempC, setTempC] = useState<number>(37);

  const vm = computeGhkMv(tempC, kOut, pNa, pCl);
  const ek = computeNernstK(tempC, kOut);
  const rtOverF = ((R_GAS * (tempC + 273.15)) / FARADAY) * 1000;
  const ena = rtOverF * Math.log(NA_OUT / NA_IN);

  const w = 440;
  const h = 210;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const logMin = Math.log10(2);
  const logMax = Math.log10(100);
  const toX = (k: number) => padL + ((Math.log10(k) - logMin) / (logMax - logMin)) * plotW;
  const toY = (mv: number) => padT + ((65 - mv) / 185) * plotH; // +65 mV top to -120 mV bottom

  const { ghkPath, nernstPath } = useMemo(() => {
    const gPts: string[] = [];
    const nPts: string[] = [];
    for (let i = 0; i <= 60; i++) {
      const k = Math.pow(10, logMin + (i / 60) * (logMax - logMin));
      const vGhk = computeGhkMv(tempC, k, pNa, pCl);
      const vEk = computeNernstK(tempC, k);
      gPts.push(`${i === 0 ? 'M' : 'L'}${toX(k).toFixed(1)},${toY(vGhk).toFixed(1)}`);
      nPts.push(`${i === 0 ? 'M' : 'L'}${toX(k).toFixed(1)},${toY(vEk).toFixed(1)}`);
    }
    return { ghkPath: gPts.join(' '), nernstPath: nPts.join(' ') };
  }, [tempC, pNa, pCl]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            能斯特平衡與 GHK 多離子靜止膜電位模擬器
          </h4>
          <p className="text-xs text-slate-400">
            對數 [K⁺]_o 掃描（2–100 mM）· 藍線：GHK 膜電位 V_m · 黃虛線：純鉀能斯特直線 E_K
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setKOut(5);
              setPNa(0.04);
              setPCl(0.45);
              setTempC(37);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            正常靜止態
          </button>
          <button
            type="button"
            onClick={() => {
              setKOut(12);
              setPNa(0.04);
              setPCl(0.45);
            }}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            高血鉀去極化 (12 mM)
          </button>
          <button
            type="button"
            onClick={() => {
              setKOut(5);
              setPNa(20);
              setPCl(0.45);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            動作電位鈉湧入 (P_Na=20)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[50, 0, -50, -100].map((tick) => (
            <g key={tick}>
              <line x1={padL} y1={toY(tick)} x2={w - padR} y2={toY(tick)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(tick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {tick} mV
              </text>
            </g>
          ))}
          <path d={nernstPath} fill="none" stroke="#fbbf24" strokeWidth="1.6" strokeDasharray="4 3" />
          <path d={ghkPath} fill="none" stroke="#38bdf8" strokeWidth="2.4" />
          <circle cx={toX(kOut)} cy={toY(vm)} r="4.5" fill="#f43f5e" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            細胞外鉀濃度 [K⁺]_o (對數刻度 2 – 100 mM)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">細胞外 [K⁺]_o</span>
            <span className="font-mono text-sky-400">{kOut.toFixed(1)} mM</span>
          </div>
          <input
            type="range"
            min={2}
            max={100}
            step={0.5}
            value={kOut}
            onChange={(e) => setKOut(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">相對鈉滲透率 P_Na / P_K</span>
            <span className="font-mono text-rose-400">{pNa.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={20}
            step={0.02}
            value={pNa}
            onChange={(e) => setPNa(parseFloat(e.target.value))}
            className="w-full accent-rose-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">相對氯滲透率 P_Cl / P_K</span>
            <span className="font-mono text-emerald-400">{pCl.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.05}
            value={pCl}
            onChange={(e) => setPCl(parseFloat(e.target.value))}
            className="w-full accent-emerald-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">GHK 膜電位 V_m</div>
          <div className="font-mono text-sm font-semibold text-rose-400">{vm.toFixed(1)} mV</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">純鉀能斯特 E_K</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{ek.toFixed(1)} mV</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">純鈉能斯特 E_Na</div>
          <div className="font-mono text-sm font-semibold text-sky-300">+{ena.toFixed(1)} mV</div>
        </div>
      </div>
    </div>
  );
};

export default NernstGhkSimulator;
