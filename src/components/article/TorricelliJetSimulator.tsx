import React, { useMemo, useState } from 'react';

const G = 9.81;

export const TorricelliJetSimulator: React.FC = () => {
  const [totalH] = useState<number>(1.0);
  const [depthH, setDepthH] = useState<number>(0.5);

  const vOut = Math.sqrt(2 * G * depthH);
  const heightAboveGround = totalH - depthH;
  const tFall = Math.sqrt((2 * heightAboveGround) / G);
  const rangeR = 2 * Math.sqrt(depthH * heightAboveGround);

  const jetPath = useMemo(() => {
    const pts: string[] = [];
    const tankRightX = 95;
    const baseY = 175;
    const scalePx = 130;
    const holeY = baseY - (totalH - depthH) * scalePx;
    for (let i = 0; i <= 40; i++) {
      const f = i / 40;
      const t = f * tFall;
      const x = tankRightX + vOut * t * scalePx;
      const y = holeY + 0.5 * G * t * t * scalePx;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [totalH, depthH, vOut, tFall]);

  const baseY = 175;
  const scalePx = 130;
  const waterTopY = baseY - totalH * scalePx;
  const holeY = baseY - (totalH - depthH) * scalePx;
  const landX = 95 + rangeR * scalePx;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">托里切利噴流射程模擬器（總水深 H = 1.00 m）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[0.25, 0.5, 0.75].map((d) => (
            <button key={d} type="button" onClick={() => setDepthH(d)} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
              h = {d.toFixed(2)} m
            </button>
          ))}
        </div>
      </div>

      <div className="mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>水面下開孔深度 h（距底 {(totalH - depthH).toFixed(2)} m）</span>
            <span className="font-mono font-semibold">{depthH.toFixed(2)} m</span>
          </span>
          <input type="range" min={0.05} max={0.95} step={0.01} value={depthH} onChange={(e) => setDepthH(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">理想出流速度 v</div>
          <div className="font-mono text-base font-bold text-indigo-700">{vOut.toFixed(3)} m/s</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">理想水平射程 R</div>
          <div className="font-mono text-base font-bold text-amber-600">{rangeR.toFixed(3)} m</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">平拋落地時間 t</div>
          <div className="font-mono text-base font-bold text-emerald-700">{tFall.toFixed(3)} s</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="25" y1={baseY} x2="360" y2={baseY} stroke="#64748b" strokeWidth="2" />
        <rect x="35" y={waterTopY} width="60" height={totalH * scalePx} fill="#e0f2fe" stroke="#334155" strokeWidth="2" />
        <circle cx="95" cy={holeY} r="3.5" fill="#dc2626" />
        <path d={jetPath} fill="none" stroke="#0284c7" strokeWidth="2.5" />
        <circle cx={landX} cy={baseY} r="4.5" fill="#d97706" />
        <text x={landX} y={baseY + 16} textAnchor="middle" fontSize="10" fill="#b45309">R = {rangeR.toFixed(3)} m</text>
        <text x="65" y={waterTopY - 6} textAnchor="middle" fontSize="10" fill="#0369a1">水面 H=1.00 m</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：忽略黏滯損耗、流束收縮與空氣阻力之理想定常流模型（g = 9.81 m/s²）。
      </p>
    </div>
  );
};
