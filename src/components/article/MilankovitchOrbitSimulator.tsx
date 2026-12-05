import React, { useMemo, useState } from 'react';

interface OrbitalPoint {
  kyr: number; // -400 to 0
  ecc: number;
  oblDeg: number;
  prec: number;
  q65n: number;
  iceVol: number;
}

function computeMilankovitchSeries(
  useEcc: boolean,
  useObl: boolean,
  usePrec: boolean,
  albedoFeedback: number
): OrbitalPoint[] {
  const pts: OrbitalPoint[] = [];
  let ice = 0.45;
  for (let kyr = -400; kyr <= 0; kyr += 2) {
    const ecc = useEcc
      ? 0.028 + 0.018 * Math.cos((2 * Math.PI * (kyr + 20)) / 100) + 0.008 * Math.cos((2 * Math.PI * kyr) / 405)
      : 0.0167;
    const oblDeg = useObl ? 23.3 + 1.15 * Math.cos((2 * Math.PI * (kyr + 10)) / 41) : 23.44;
    const prec = usePrec
      ? ecc * (0.75 * Math.sin((2 * Math.PI * kyr) / 23) + 0.25 * Math.sin((2 * Math.PI * kyr) / 19))
      : 0;

    // 65°N summer solstice insolation approximation (W/m^2) centered around ~485 W/m^2
    const q65n = 485 + 16.5 * (oblDeg - 23.3) - 920 * prec + 120 * (ecc - 0.028);

    // Asymmetric ice-sheet growth (slow) vs deglaciation (fast) with albedo feedback
    const threshold = 486 - albedoFeedback * 14 * (ice - 0.5);
    const deltaQ = threshold - q65n;
    const rate = deltaQ > 0 ? deltaQ * 0.0011 : deltaQ * 0.0028 * (1 + 0.8 * albedoFeedback);
    ice = Math.min(1, Math.max(0.05, ice + rate * 2));

    pts.push({ kyr, ecc, oblDeg, prec, q65n, iceVol: ice });
  }
  return pts;
}

export const MilankovitchOrbitSimulator: React.FC = () => {
  const [useEcc, setUseEcc] = useState<boolean>(true);
  const [useObl, setUseObl] = useState<boolean>(true);
  const [usePrec, setUsePrec] = useState<boolean>(true);
  const [albedoFeedback, setAlbedoFeedback] = useState<number>(1.0);
  const [selectedKyr, setSelectedKyr] = useState<number>(-20);

  const series = useMemo(
    () => computeMilankovitchSeries(useEcc, useObl, usePrec, albedoFeedback),
    [useEcc, useObl, usePrec, albedoFeedback]
  );

  const current = useMemo(() => {
    return series.reduce((best, p) =>
      Math.abs(p.kyr - selectedKyr) < Math.abs(best.kyr - selectedKyr) ? p : best
    );
  }, [series, selectedKyr]);

  const toX = (kyr: number) => 36 + ((kyr + 400) / 400) * 380;
  const toYQ = (q: number) => 95 - ((q - 420) / 130) * 78;
  const toYIce = (v: number) => 190 - v * 68;

  const qPath = series
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toX(p.kyr).toFixed(1)},${toYQ(p.q65n).toFixed(1)}`)
    .join(' ');
  const icePath = series
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toX(p.kyr).toFixed(1)},${toYIce(p.iceVol).toFixed(1)}`)
    .join(' ');

  // Exaggerated orbital ellipse for visual clarity
  const rx = 68;
  const ry = rx * Math.sqrt(1 - Math.min(0.65, current.ecc * 9) ** 2);
  const focusOffset = Math.sqrt(Math.max(0, rx * rx - ry * ry));

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            米蘭科維奇軌道日射與冰量機制模擬器（教學示意）
          </h4>
          <p className="text-xs text-slate-400">
            合成正弦週期與簡化冰量規則示意 · 非實際天文曆表或過去 40 萬年古氣候重建
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            onClick={() => setUseEcc((v) => !v)}
            className={`rounded-lg border px-2.5 py-1 ${
              useEcc
                ? 'border-amber-500/70 bg-amber-950/60 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            偏心率 100 kyr {useEcc ? '✓' : '✕'}
          </button>
          <button
            type="button"
            onClick={() => setUseObl((v) => !v)}
            className={`rounded-lg border px-2.5 py-1 ${
              useObl
                ? 'border-sky-500/70 bg-sky-950/60 text-sky-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            傾角 41 kyr {useObl ? '✓' : '✕'}
          </button>
          <button
            type="button"
            onClick={() => setUsePrec((v) => !v)}
            className={`rounded-lg border px-2.5 py-1 ${
              usePrec
                ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            歲差 23 kyr {usePrec ? '✓' : '✕'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="mb-1 text-xs text-slate-400">地球軌道與傾角示意（誇張顯示）</div>
          <svg viewBox="0 0 200 200" className="h-auto w-full">
            <ellipse
              cx={100}
              cy={100}
              rx={rx}
              ry={ry}
              fill="none"
              stroke="#475569"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            <circle cx={100 - focusOffset} cy={100} r="10" fill="#fbbf24" />
            <circle cx={100 + rx} cy={100} r="7" fill="#38bdf8" />
            {/* Axial tilt line */}
            <line
              x1={100 + rx - 12 * Math.sin((current.oblDeg * Math.PI) / 180)}
              y1={100 - 12 * Math.cos((current.oblDeg * Math.PI) / 180)}
              x2={100 + rx + 12 * Math.sin((current.oblDeg * Math.PI) / 180)}
              y2={100 + 12 * Math.cos((current.oblDeg * Math.PI) / 180)}
              stroke="#f8fafc"
              strokeWidth="1.8"
            />
            <text x={100} y={188} textAnchor="middle" fill="#94a3b8" fontSize="10">
              e = {current.ecc.toFixed(4)} · ε = {current.oblDeg.toFixed(2)}°
            </text>
          </svg>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 lg:col-span-2">
          <div className="mb-1 flex justify-between text-xs text-slate-400">
            <span>上：示意 65°N 夏至日射 (W/m²) · 下：簡化冰量指標 V(t)</span>
            <span>示意進度：{current.kyr + 400} kyr</span>
          </div>
          <svg viewBox="0 0 430 210" className="h-auto w-full">
            <line x1={36} y1={102} x2={416} y2={102} stroke="#1e293b" />
            <path d={qPath} fill="none" stroke="#fbbf24" strokeWidth="1.8" />
            <path d={icePath} fill="none" stroke="#38bdf8" strokeWidth="2.0" />
            <line
              x1={toX(current.kyr)}
              y1={12}
              x2={toX(current.kyr)}
              y2={195}
              stroke="#f43f5e"
              strokeDasharray="3 3"
            />
            <text x={36} y={206} fill="#64748b" fontSize="9">
              0 kyr (示意起點)
            </text>
            <text x={226} y={206} textAnchor="middle" fill="#64748b" fontSize="9">
              200 kyr (示意)
            </text>
            <text x={416} y={206} textAnchor="end" fill="#64748b" fontSize="9">
              400 kyr (非實際年代)
            </text>
          </svg>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">示意時間軸（0–400 kyr 週期示範，非實際年代）</span>
            <span className="font-mono text-rose-400">{selectedKyr + 400} kyr</span>
          </div>
          <input
            type="range"
            min={-400}
            max={0}
            step={2}
            value={selectedKyr}
            onChange={(e) => setSelectedKyr(parseInt(e.target.value, 10))}
            className="w-full accent-rose-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">冰雪反照率非線性反饋強度</span>
            <span className="font-mono text-sky-400">{albedoFeedback.toFixed(1)}×</span>
          </div>
          <input
            type="range"
            min={0.0}
            max={2.0}
            step={0.1}
            value={albedoFeedback}
            onChange={(e) => setAlbedoFeedback(parseFloat(e.target.value))}
            className="w-full accent-sky-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">65°N 夏至日射</div>
          <div className="font-mono text-sm font-semibold text-amber-300">
            {current.q65n.toFixed(1)} W/m²
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">全球冰量指標</div>
          <div className="font-mono text-sm font-semibold text-sky-300">
            {(current.iceVol * 100).toFixed(0)}%
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">示意氣候態（教學模型）</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {current.iceVol > 0.65 ? '冰期（高冰量）' : current.iceVol < 0.3 ? '間冰期（溫暖）' : '過渡期'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default MilankovitchOrbitSimulator;
