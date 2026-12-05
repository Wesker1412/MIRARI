import React, { useMemo, useState } from 'react';

function braggIntensity(thetaDeg: number, dNm: number, lambdaNm: number, layers: number): number {
  const rad = (thetaDeg * Math.PI) / 180;
  const phi = (4 * Math.PI * dNm * Math.sin(rad)) / lambdaNm;
  const halfPhi = phi / 2;
  const denom = Math.sin(halfPhi);
  if (Math.abs(denom) < 1e-6) {
    return 1.0;
  }
  const ratio = Math.sin((layers * phi) / 2) / (layers * denom);
  return ratio * ratio;
}

export const BraggDiffractionSimulator: React.FC = () => {
  const [thetaDeg, setThetaDeg] = useState<number>(15.9);
  const [dNm, setDNm] = useState<number>(0.282);
  const [lambdaNm, setLambdaNm] = useState<number>(0.154);
  const [layers, setLayers] = useState<number>(8);

  const pathDiff = 2 * dNm * Math.sin((thetaDeg * Math.PI) / 180);
  const orderRatio = pathDiff / lambdaNm;
  const currentIntensity = braggIntensity(thetaDeg, dNm, lambdaNm, layers);

  const braggPeaks = useMemo(() => {
    const peaks: { n: number; angle: number }[] = [];
    for (let n = 1; n <= 5; n++) {
      const sinVal = (n * lambdaNm) / (2 * dNm);
      if (sinVal <= 1) {
        peaks.push({ n, angle: (Math.asin(sinVal) * 180) / Math.PI });
      }
    }
    return peaks;
  }, [dNm, lambdaNm]);

  const spectrumPath = useMemo(() => {
    const pts: string[] = [];
    for (let a = 1; a <= 89; a += 0.25) {
      const inten = braggIntensity(a, dNm, lambdaNm, layers);
      const x = 32 + ((a - 1) / 88) * 290;
      const y = 185 - inten * 155;
      pts.push(`${pts.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [dNm, lambdaNm, layers]);

  const curX = 32 + ((thetaDeg - 1) / 88) * 290;
  const curY = 185 - currentIntensity * 155;

  // Lattice diagram coordinates
  const rad = (thetaDeg * Math.PI) / 180;
  const layerGap = 44;
  const y1 = 78;
  const y2 = y1 + layerGap;
  const cx = 140;
  const rayLen = 110;
  const dx = rayLen * Math.cos(rad);
  const dy = rayLen * Math.sin(rad);
  const extraDx = layerGap * Math.sin(rad) * Math.cos(rad);
  const extraDy = layerGap * Math.sin(rad) * Math.sin(rad);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            布拉格 X 光繞射與多層晶面干涉模擬器
          </h4>
          <p className="text-xs text-slate-400">
            即時對照光程差 2d sin θ 與多層干涉光譜 I(θ) = [sin(Nφ/2) / (N sin(φ/2))]²
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setDNm(0.282);
              setLambdaNm(0.154);
              setThetaDeg(15.85);
              setLayers(10);
            }}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            NaCl (200) 一階峰
          </button>
          <button
            type="button"
            onClick={() => {
              setDNm(0.282);
              setLambdaNm(0.154);
              setThetaDeg(33.1);
              setLayers(10);
            }}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            二階峰 (n=2)
          </button>
          <button
            type="button"
            onClick={() => {
              setDNm(0.15);
              setLambdaNm(0.35);
              setThetaDeg(30);
            }}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            λ &gt; 2d 無峰極限
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="mb-1 text-xs text-slate-400">二維晶面幾何與額外光程 2d sin θ</div>
          <svg viewBox="0 0 280 210" className="h-auto w-full">
            {[0, 1, 2].map((row) => {
              const ry = y1 + row * layerGap;
              return (
                <g key={row}>
                  <line x1={20} y1={ry} x2={260} y2={ry} stroke="#334155" strokeDasharray="3 3" />
                  {[40, 90, 140, 190, 240].map((ax) => (
                    <circle key={`${row}-${ax}`} cx={ax} cy={ry} r="4.5" fill="#38bdf8" />
                  ))}
                </g>
              );
            })}
            {/* Ray 1 */}
            <line x1={cx - dx} y1={y1 - dy} x2={cx} y2={y1} stroke="#f8fafc" strokeWidth="1.8" />
            <line x1={cx} y1={y1} x2={cx + dx} y2={y1 - dy} stroke="#34d399" strokeWidth="1.8" />
            {/* Ray 2 */}
            <line x1={cx - dx} y1={y2 - dy} x2={cx} y2={y2} stroke="#94a3b8" strokeWidth="1.6" />
            <line x1={cx} y1={y2} x2={cx + dx} y2={y2 - dy} stroke="#34d399" strokeWidth="1.6" />
            {/* Highlight extra path 2d sin theta */}
            <line
              x1={cx - extraDx}
              y1={y2 - extraDy}
              x2={cx}
              y2={y2}
              stroke="#fbbf24"
              strokeWidth="3.2"
            />
            <line
              x1={cx}
              y1={y2}
              x2={cx + extraDx}
              y2={y2 - extraDy}
              stroke="#fbbf24"
              strokeWidth="3.2"
            />
            <text x={24} y={y1 + layerGap / 2 + 3} fill="#94a3b8" fontSize="10">
              d = {dNm.toFixed(3)} nm
            </text>
            <text x={140} y={196} textAnchor="middle" fill="#fbbf24" fontSize="10">
              黃色線段 = 額外光程 2d sin θ = {pathDiff.toFixed(3)} nm
            </text>
          </svg>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="mb-1 flex justify-between text-xs text-slate-400">
            <span>繞射強度光譜 I(θ)</span>
            <span>可用階數：{braggPeaks.length}</span>
          </div>
          <svg viewBox="0 0 340 210" className="h-auto w-full">
            <line x1={32} y1={185} x2={322} y2={185} stroke="#334155" />
            <line x1={32} y1={25} x2={32} y2={185} stroke="#334155" />
            <path d={spectrumPath} fill="none" stroke="#38bdf8" strokeWidth="1.8" />
            <line x1={curX} y1={25} x2={curX} y2={185} stroke="#f43f5e" strokeDasharray="3 3" />
            <circle cx={curX} cy={curY} r="4" fill="#f43f5e" />
            <text x={177} y={204} textAnchor="middle" fill="#94a3b8" fontSize="10">
              掠射角 θ (1° – 89°)
            </text>
          </svg>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">掠射角 θ</span>
            <span className="font-mono text-rose-400">{thetaDeg.toFixed(1)}°</span>
          </div>
          <input
            type="range"
            min={2}
            max={88}
            step={0.1}
            value={thetaDeg}
            onChange={(e) => setThetaDeg(parseFloat(e.target.value))}
            className="w-full accent-rose-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">晶面間距 d</span>
            <span className="font-mono text-sky-400">{dNm.toFixed(3)} nm</span>
          </div>
          <input
            type="range"
            min={0.12}
            max={0.45}
            step={0.002}
            value={dNm}
            onChange={(e) => setDNm(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">X 光波長 λ</span>
            <span className="font-mono text-amber-300">{lambdaNm.toFixed(3)} nm</span>
          </div>
          <input
            type="range"
            min={0.07}
            max={0.4}
            step={0.002}
            value={lambdaNm}
            onChange={(e) => setLambdaNm(parseFloat(e.target.value))}
            className="w-full accent-amber-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">晶面層數 N</span>
            <span className="font-mono text-emerald-400">{layers} 層</span>
          </div>
          <input
            type="range"
            min={2}
            max={24}
            step={1}
            value={layers}
            onChange={(e) => setLayers(parseInt(e.target.value, 10))}
            className="w-full accent-emerald-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">光程差 / 波長 (2d sin θ / λ)</div>
          <div className="font-mono text-sm font-semibold text-amber-300">
            {orderRatio.toFixed(3)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">歸一化繞射強度 I / I₀</div>
          <div className="font-mono text-sm font-semibold text-sky-300">
            {(currentIntensity * 100).toFixed(1)}%
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">布拉格條件狀態</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {lambdaNm > 2 * dNm
              ? 'λ > 2d 無解'
              : currentIntensity > 0.85
                ? `建設性干涉 (n≈${Math.round(orderRatio)})`
                : '相消干擾區'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default BraggDiffractionSimulator;
