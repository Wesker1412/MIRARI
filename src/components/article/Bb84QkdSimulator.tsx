import React, { useMemo, useState } from 'react';

type Basis = '+' | '×';

interface PhotonRecord {
  index: number;
  aliceBit: 0 | 1;
  aliceBasis: Basis;
  eveIntercepted: boolean;
  eveBasis: Basis | null;
  bobBasis: Basis;
  bobBit: 0 | 1;
  sifted: boolean;
  error: boolean;
}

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

function simulateBb84(numPhotons: number, eveRate: number, seed: number): {
  records: PhotonRecord[];
  siftedCount: number;
  errorCount: number;
  qber: number;
  theoryQber: number;
} {
  const rng = mulberry32(seed);
  const records: PhotonRecord[] = [];
  let siftedCount = 0;
  let errorCount = 0;

  for (let i = 0; i < numPhotons; i++) {
    const aliceBit: 0 | 1 = rng() < 0.5 ? 0 : 1;
    const aliceBasis: Basis = rng() < 0.5 ? '+' : '×';
    const eveIntercepted = rng() < eveRate;

    let stateBit: 0 | 1 = aliceBit;
    let stateBasis: Basis = aliceBasis;
    let eveBasis: Basis | null = null;

    if (eveIntercepted) {
      eveBasis = rng() < 0.5 ? '+' : '×';
      if (eveBasis !== stateBasis) {
        stateBit = rng() < 0.5 ? 0 : 1;
        stateBasis = eveBasis;
      }
    }

    const bobBasis: Basis = rng() < 0.5 ? '+' : '×';
    const bobBit: 0 | 1 = bobBasis === stateBasis ? stateBit : rng() < 0.5 ? 0 : 1;

    const sifted = aliceBasis === bobBasis;
    const error = sifted && aliceBit !== bobBit;
    if (sifted) siftedCount++;
    if (error) errorCount++;

    records.push({
      index: i + 1,
      aliceBit,
      aliceBasis,
      eveIntercepted,
      eveBasis,
      bobBasis,
      bobBit,
      sifted,
      error,
    });
  }

  const qber = siftedCount > 0 ? errorCount / siftedCount : 0;
  return { records, siftedCount, errorCount, qber, theoryQber: 0.25 * eveRate };
}

export const Bb84QkdSimulator: React.FC = () => {
  const [numPhotons, setNumPhotons] = useState<number>(96);
  const [evePct, setEvePct] = useState<number>(0);
  const [seed, setSeed] = useState<number>(20261206);

  const sim = useMemo(
    () => simulateBb84(numPhotons, evePct / 100, seed),
    [numPhotons, evePct, seed]
  );

  const previewRows = sim.records.slice(0, 16);
  const barMaxW = 260;

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            BB84 單光子偏振密鑰分發與伊芙竊聽模擬器
          </h4>
          <p className="text-xs text-slate-400">
            理想無雜訊單光子通道 · 即時統計篩選密鑰與 QBER 理論值 p_Eve / 4
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setEvePct(0)}
            className="rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/60"
          >
            無竊聽 (0%)
          </button>
          <button
            type="button"
            onClick={() => setEvePct(50)}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            半數攔截 (50%)
          </button>
          <button
            type="button"
            onClick={() => setEvePct(100)}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            全面攔截 (100%)
          </button>
          <button
            type="button"
            onClick={() => setSeed((s) => s + 137)}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            重新發送光子批次
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="mb-2 text-xs text-slate-400">實測 QBER vs 理論預測（11% 為經典單向安全門檻）</div>
          <svg viewBox="0 0 340 120" className="h-auto w-full">
            <line x1={65} y1={16} x2={65} y2={95} stroke="#334155" />
            <line x1={65 + (0.11 / 0.35) * barMaxW} y1={14} x2={65 + (0.11 / 0.35) * barMaxW} y2={98} stroke="#f59e0b" strokeDasharray="3 3" />
            <text x={65 + (0.11 / 0.35) * barMaxW} y={11} textAnchor="middle" fill="#fbbf24" fontSize="9">
              11% 門檻
            </text>

            <text x={60} y={40} textAnchor="end" fill="#cbd5e1" fontSize="10">
              實測 QBER
            </text>
            <rect
              x={65}
              y={28}
              width={Math.min(barMaxW, (sim.qber / 0.35) * barMaxW)}
              height={16}
              rx={3}
              fill={sim.qber > 0.11 ? '#f43f5e' : '#34d399'}
            />
            <text x={70 + Math.min(barMaxW, (sim.qber / 0.35) * barMaxW)} y={40} fill="#f8fafc" fontSize="10">
              {(sim.qber * 100).toFixed(1)}%
            </text>

            <text x={60} y={76} textAnchor="end" fill="#94a3b8" fontSize="10">
              理論值
            </text>
            <rect
              x={65}
              y={64}
              width={Math.min(barMaxW, (sim.theoryQber / 0.35) * barMaxW)}
              height={16}
              rx={3}
              fill="#38bdf8"
            />
            <text x={70 + Math.min(barMaxW, (sim.theoryQber / 0.35) * barMaxW)} y={76} fill="#cbd5e1" fontSize="10">
              {(sim.theoryQber * 100).toFixed(1)}%
            </text>
          </svg>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="mb-1 text-xs text-slate-400">前 16 顆光子傳送與基底篩選明細</div>
          <div className="overflow-x-auto">
            <table className="w-full text-center font-mono text-[11px]">
              <thead className="text-slate-400">
                <tr>
                  <th className="py-1">#</th>
                  <th>Alice</th>
                  <th>Eve</th>
                  <th>Bob</th>
                  <th>篩選</th>
                </tr>
              </thead>
              <tbody>
                {previewRows.map((r) => (
                  <tr
                    key={r.index}
                    className={
                      r.error
                        ? 'bg-rose-950/60 text-rose-300'
                        : r.sifted
                          ? 'bg-emerald-950/30 text-emerald-200'
                          : 'text-slate-500'
                    }
                  >
                    <td>{r.index}</td>
                    <td>
                      {r.aliceBasis} ({r.aliceBit})
                    </td>
                    <td>{r.eveIntercepted ? r.eveBasis : '—'}</td>
                    <td>
                      {r.bobBasis} ({r.bobBit})
                    </td>
                    <td>{r.error ? '誤碼!' : r.sifted ? '保留' : '丟棄'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">發送光子總數 N</span>
            <span className="font-mono text-sky-400">{numPhotons} 顆</span>
          </div>
          <input
            type="range"
            min={24}
            max={256}
            step={8}
            value={numPhotons}
            onChange={(e) => setNumPhotons(parseInt(e.target.value, 10))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">伊芙攔截重發比例 p_Eve</span>
            <span className="font-mono text-rose-400">{evePct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={evePct}
            onChange={(e) => setEvePct(parseInt(e.target.value, 10))}
            className="w-full accent-rose-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">篩選密鑰長度</div>
          <div className="font-mono text-sm font-semibold text-white">
            {sim.siftedCount} / {numPhotons}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">偵測到誤碼數</div>
          <div className="font-mono text-sm font-semibold text-rose-400">{sim.errorCount}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">實測 QBER</div>
          <div className="font-mono text-sm font-semibold text-amber-300">
            {(sim.qber * 100).toFixed(1)}%
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">通道安全判定</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {sim.qber > 0.11 ? '中止密鑰（疑遭竊聽）' : '通過門檻'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Bb84QkdSimulator;
