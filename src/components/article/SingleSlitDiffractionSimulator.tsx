import React, { useMemo, useState } from 'react';

const DIST_MM = 1000; // D = 1.00 m

export const SingleSlitDiffractionSimulator: React.FC = () => {
  const [slitUm, setSlitUm] = useState<number>(50);
  const [lambdaNm, setLambdaNm] = useState<number>(500);

  const sinTheta1 = (lambdaNm / 1000) / slitUm;
  const theta1Rad = Math.asin(Math.min(0.99, sinTheta1));
  const theta1Deg = (theta1Rad * 180) / Math.PI;
  const centralWidthMm = 2 * DIST_MM * Math.tan(theta1Rad);

  const w = 440;
  const h = 195;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxXMm = 35;

  const toX = (xMm: number) => padL + ((xMm + maxXMm) / (2 * maxXMm)) * plotW;
  const toY = (iNorm: number) => padT + (1 - iNorm) * plotH;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 140; i++) {
      const xMm = -maxXMm + (i / 140) * (2 * maxXMm);
      const sinT = xMm / Math.sqrt(xMm * xMm + DIST_MM * DIST_MM);
      const beta = (Math.PI * slitUm * sinT) / (lambdaNm / 1000);
      const intensity = Math.abs(beta) < 1e-6 ? 1 : Math.pow(Math.sin(beta) / beta, 2);
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(xMm).toFixed(1)},${toY(intensity).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [slitUm, lambdaNm]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            遠場單縫夫朗和斐繞射模擬器（屏距 D = 1.00 m）
          </h4>
          <p className="text-xs text-slate-400">
            I(θ)/I₀ = (sinβ / β)² · 第一暗紋 a sinθ₁ = λ（狹縫越窄、中央亮紋越寬）
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setSlitUm(25);
              setLambdaNm(500);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            窄縫 (25 μm)
          </button>
          <button
            type="button"
            onClick={() => {
              setSlitUm(50);
              setLambdaNm(500);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            預設基準 (50 μm)
          </button>
          <button
            type="button"
            onClick={() => {
              setSlitUm(100);
              setLambdaNm(500);
            }}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            寬縫 (100 μm)
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 0.5, 1].map((tick) => (
            <g key={tick}>
              <line x1={padL} y1={toY(tick)} x2={w - padR} y2={toY(tick)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(tick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {tick.toFixed(1)}
              </text>
            </g>
          ))}
          <path d={curvePath} fill="none" stroke="#34d399" strokeWidth="2.2" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            螢幕位置 x (−35 mm 至 +35 mm，縱軸為相對光強 I/I₀)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">狹縫寬度 a</span>
            <span className="font-mono text-sky-400">{slitUm} μm</span>
          </div>
          <input
            type="range"
            min={20}
            max={120}
            step={5}
            value={slitUm}
            onChange={(e) => setSlitUm(parseInt(e.target.value, 10))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">入射光波長 λ</span>
            <span className="font-mono text-emerald-300">{lambdaNm} nm</span>
          </div>
          <input
            type="range"
            min={400}
            max={650}
            step={10}
            value={lambdaNm}
            onChange={(e) => setLambdaNm(parseInt(e.target.value, 10))}
            className="w-full accent-emerald-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">第一暗紋角 θ₁</div>
          <div className="font-mono text-sm font-semibold text-amber-300">{theta1Deg.toFixed(3)}°</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">中央亮紋全寬 W</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{centralWidthMm.toFixed(1)} mm</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">波長／縫寬比 λ/a</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {((lambdaNm / 1000) / slitUm).toFixed(4)}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SingleSlitDiffractionSimulator;
