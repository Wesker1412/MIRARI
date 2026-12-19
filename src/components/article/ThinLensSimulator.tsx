import React, { useState } from 'react';

export const ThinLensSimulator: React.FC = () => {
  const [f, setF] = useState<number>(10);
  const [dObj, setDObj] = useState<number>(15);

  const atFocus = Math.abs(dObj - f) < 0.05;
  const dImg = atFocus ? null : 1 / (1 / f - 1 / dObj);
  const mag = dImg === null ? null : -dImg / dObj;

  const imageNature =
    dImg === null
      ? '平行光（無限遠成像）'
      : dImg > 0
        ? `倒立實像（${Math.abs(mag || 0).toFixed(2)}×）`
        : `正立虛像（${Math.abs(mag || 0).toFixed(2)}×）`;

  const lensX = 190;
  const axisY = 105;
  const scale = 4.2;
  const objX = Math.max(25, lensX - dObj * scale);
  const objH = 30;
  const imgX = dImg === null ? null : Math.min(355, Math.max(25, lensX + dImg * scale));
  const imgH = mag === null ? 0 : Math.max(-65, Math.min(65, objH * mag));

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">薄凸透鏡成像與放大率模擬器（近軸近似）</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button type="button" onClick={() => { setF(10); setDObj(5); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            0.5f 放大鏡 (5 cm)
          </button>
          <button type="button" onClick={() => { setF(10); setDObj(10); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            焦點處 (10 cm)
          </button>
          <button type="button" onClick={() => { setF(10); setDObj(15); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            1.5f 投影 (15 cm)
          </button>
          <button type="button" onClick={() => { setF(10); setDObj(20); }} className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100">
            2f 等大 (20 cm)
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>焦距 f</span>
            <span className="font-mono font-semibold">{f.toFixed(1)} cm</span>
          </span>
          <input type="range" min={5} max={15} step={1} value={f} onChange={(e) => setF(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>物距 d_o</span>
            <span className="font-mono font-semibold">{dObj.toFixed(1)} cm</span>
          </span>
          <input type="range" min={3} max={35} step={0.5} value={dObj} onChange={(e) => setDObj(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">像距 d_i</div>
          <div className="font-mono text-base font-bold text-indigo-700">
            {dImg === null ? '∞（無有限像）' : `${dImg > 0 ? '+' : ''}${dImg.toFixed(1)} cm`}
          </div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">橫向放大率 m</div>
          <div className="font-mono text-base font-bold text-amber-600">
            {mag === null ? '未定義' : `${mag > 0 ? '+' : ''}${mag.toFixed(2)}×`}
          </div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">成像性質</div>
          <div className="text-sm font-bold text-emerald-700">{imageNature}</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="15" y1={axisY} x2="365" y2={axisY} stroke="#94a3b8" strokeWidth="1" />
        <ellipse cx={lensX} cy={axisY} rx="6" ry="70" fill="#e0f2fe" stroke="#0284c7" strokeWidth="2" />
        <circle cx={lensX - f * scale} cy={axisY} r="3" fill="#dc2626" />
        <circle cx={lensX + f * scale} cy={axisY} r="3" fill="#dc2626" />
        <text x={lensX - f * scale} y={axisY + 14} textAnchor="middle" fontSize="10" fill="#dc2626">F</text>
        <text x={lensX + f * scale} y={axisY + 14} textAnchor="middle" fontSize="10" fill="#dc2626">F′</text>

        <line x1={objX} y1={axisY} x2={objX} y2={axisY - objH} stroke="#1d4ed8" strokeWidth="3" />
        <text x={objX} y={axisY - objH - 6} textAnchor="middle" fontSize="10" fill="#1d4ed8">物體</text>

        <line x1={objX} y1={axisY - objH} x2={lensX} y2={axisY - objH} stroke="#f59e0b" strokeWidth="1.5" />
        {imgX !== null && dImg !== null && (
          <>
            <line
              x1={lensX}
              y1={axisY - objH}
              x2={dImg > 0 ? imgX : 355}
              y2={dImg > 0 ? axisY - imgH : axisY - objH + ((355 - lensX) / (f * scale)) * objH}
              stroke="#f59e0b"
              strokeWidth="1.5"
            />
            <line
              x1={imgX}
              y1={axisY}
              x2={imgX}
              y2={axisY - imgH}
              stroke={dImg > 0 ? '#059669' : '#7c3aed'}
              strokeWidth="3"
              strokeDasharray={dImg > 0 ? undefined : '4 3'}
            />
            <text x={imgX} y={axisY - imgH + (imgH > 0 ? -6 : 12)} textAnchor="middle" fontSize="10" fill={dImg > 0 ? '#059669' : '#7c3aed'}>
              {dImg > 0 ? '實像' : '虛像'}
            </text>
          </>
        )}
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：當 d_o = f 時出射光線平行，不產生有限距離實像或虛像。此為近軸近似理想薄透鏡示意圖。
      </p>
    </div>
  );
};
