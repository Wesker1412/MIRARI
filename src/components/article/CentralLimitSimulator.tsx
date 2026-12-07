import React, { useMemo, useState } from 'react';

type DistId = 'exponential' | 'uniform' | 'bimodal' | 'cauchy';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleOne(dist: DistId, rng: () => number): number {
  const u = Math.max(1e-7, Math.min(1 - 1e-7, rng()));
  if (dist === 'uniform') return u;
  if (dist === 'exponential') return -Math.log(1 - u);
  if (dist === 'bimodal') return (rng() < 0.5 ? -1 : 1) + (rng() - 0.5) * 0.4;
  return Math.tan(Math.PI * (u - 0.5));
}

function getMoments(dist: DistId): { mu: number; sigma: number } | null {
  if (dist === 'uniform') return { mu: 0.5, sigma: Math.sqrt(1 / 12) };
  if (dist === 'exponential') return { mu: 1.0, sigma: 1.0 };
  if (dist === 'bimodal') return { mu: 0.0, sigma: Math.sqrt(1 + 0.16 / 12) };
  return null;
}

export const CentralLimitSimulator: React.FC = () => {
  const [dist, setDist] = useState<DistId>('exponential');
  const [nSum, setNSum] = useState<number>(1);
  const [seed, setSeed] = useState<number>(20261207);

  const { bins, maxDensity, outlierPct } = useMemo(() => {
    const rng = mulberry32(seed + nSum * 31);
    const trials = 2000;
    const numBins = 40;
    const minX = -4;
    const maxX = 4;
    const binW = (maxX - minX) / numBins;
    const counts = new Array<number>(numBins).fill(0);
    const moments = getMoments(dist);
    let outliers = 0;

    for (let t = 0; t < trials; t++) {
      let sum = 0;
      for (let k = 0; k < nSum; k++) {
        sum += sampleOne(dist, rng);
      }
      const mean = sum / nSum;
      const val = moments ? (mean - moments.mu) / (moments.sigma / Math.sqrt(nSum)) : mean;
      if (val < minX || val >= maxX) {
        outliers++;
      } else {
        const idx = Math.floor((val - minX) / binW);
        counts[idx]++;
      }
    }

    const densities = counts.map((c) => c / (trials * binW));
    const maxD = Math.max(0.45, ...densities);
    return { bins: densities, maxDensity: maxD, outlierPct: (outliers / trials) * 100 };
  }, [dist, nSum, seed]);

  const w = 440;
  const h = 210;
  const padL = 36;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const toX = (z: number) => padL + ((z + 4) / 8) * plotW;
  const toY = (d: number) => padT + (1 - Math.min(maxDensity, d) / maxDensity) * plotH;

  const normalPath = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 80; i++) {
      const z = -4 + (i / 80) * 8;
      const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
      pts.push(`${i === 0 ? 'M' : 'L'}${toX(z).toFixed(1)},${toY(pdf).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [maxDensity]);

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            中央極限定理收斂與柯西重尾失效模擬器（2,000 組抽樣）
          </h4>
          <p className="text-xs text-slate-400">
            藍色直方圖：{dist === 'cauchy' ? '未標準化樣本平均 X̄_n' : '標準化樣本平均 Z_n'} · 紅線：標準常態 N(0, 1)
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSeed((s) => s + 97)}
          className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
        >
          重新抽樣
        </button>
      </div>

      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        {(
          [
            ['exponential', '指數偏態 (λ=1)'],
            ['uniform', '均勻分佈 [0,1]'],
            ['bimodal', '雙峰 U 形 (±1)'],
            ['cauchy', '柯西重尾 (變異數未定義，CLT 失效)'],
          ] as [DistId, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setDist(id)}
            className={`rounded-lg border px-2.5 py-1 ${
              dist === id
                ? id === 'cauchy'
                  ? 'border-rose-500/70 bg-rose-950/60 text-rose-200'
                  : 'border-sky-500/70 bg-sky-950/60 text-sky-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          <line x1={padL} y1={h - padB} x2={w - padR} y2={h - padB} stroke="#334155" />
          {bins.map((d, idx) => {
            const zLeft = -4 + idx * 0.2;
            const x = toX(zLeft);
            const barW = (0.2 / 8) * plotW - 1;
            const y = toY(d);
            return (
              <rect
                key={idx}
                x={x}
                y={y}
                width={Math.max(1, barW)}
                height={Math.max(0, h - padB - y)}
                fill={dist === 'cauchy' ? '#f59e0b' : '#38bdf8'}
                fillOpacity="0.65"
              />
            );
          })}
          <path d={normalPath} fill="none" stroke="#f43f5e" strokeWidth="2.2" />
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            {dist === 'cauchy' ? '樣本平均 X̄_n（顯示區間 [-4, 4]）' : '標準化分數 Z_n（顯示區間 [-4, 4]）'}
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">每組相加獨立樣本數 n</span>
            <span className="font-mono text-sky-400">n = {nSum}</span>
          </div>
          <input
            type="range"
            min={1}
            max={30}
            step={1}
            value={nSum}
            onChange={(e) => setNSum(parseInt(e.target.value, 10))}
            className="w-full accent-sky-500"
          />
        </label>

        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
            <div className="text-[11px] text-slate-400">超出 [-4, 4] 離群比例</div>
            <div className="font-mono text-sm font-semibold text-amber-300">
              {outlierPct.toFixed(1)}%
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5">
            <div className="text-[11px] text-slate-400">收斂狀態</div>
            <div className="font-mono text-sm font-semibold text-emerald-300">
              {dist === 'cauchy' ? '不收斂 (變異數未定義)' : nSum >= 10 ? '近似 N(0,1)' : '收斂中'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CentralLimitSimulator;
