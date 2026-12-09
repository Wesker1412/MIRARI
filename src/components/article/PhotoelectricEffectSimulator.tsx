import React, { useState } from 'react';

interface MetalSpec {
  id: 'sodium' | 'cesium' | 'copper';
  name: string;
  phiEv: number;
}

const METALS: Record<MetalSpec['id'], MetalSpec> = {
  sodium: { id: 'sodium', name: '鈉 Na (2.28 eV)', phiEv: 2.28 },
  cesium: { id: 'cesium', name: '銫 Cs (2.14 eV)', phiEv: 2.14 },
  copper: { id: 'copper', name: '銅 Cu (4.70 eV)', phiEv: 4.7 },
};

const HC_EV_NM = 1239.841984;

export const PhotoelectricEffectSimulator: React.FC = () => {
  const [metalId, setMetalId] = useState<MetalSpec['id']>('sodium');
  const [lambdaNm, setLambdaNm] = useState<number>(400);
  const [intensity, setIntensity] = useState<number>(50);

  const spec = METALS[metalId];
  const ePhoton = HC_EV_NM / lambdaNm;
  const kMax = Math.max(0, ePhoton - spec.phiEv);
  const emitted = ePhoton > spec.phiEv;
  const cutoffNm = HC_EV_NM / spec.phiEv;
  const photocurrent = emitted ? intensity : 0;

  // Plot K_max vs photon energy E (1.5 to 6.5 eV)
  const w = 440;
  const h = 195;
  const padL = 46;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const toX = (e: number) => padL + ((e - 1.5) / 5.0) * plotW;
  const toY = (k: number) => padT + (1 - k / 4.5) * plotH;

  const x0 = Math.max(padL, toX(spec.phiEv));
  const xEnd = toX(6.5);
  const yEnd = toY(Math.max(0, 6.5 - spec.phiEv));

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            愛因斯坦光電效應與遏止電位模擬器（單光子線性模型）
          </h4>
          <p className="text-xs text-slate-400">
            K_max = hν − φ · 截止波長 λ₀ = {cutoffNm.toFixed(1)} nm · 橫軸為 hν 時斜率為 1（對頻率 ν 為 h）
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setMetalId('sodium');
              setLambdaNm(400);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            鈉 + 400 nm 紫光
          </button>
          <button
            type="button"
            onClick={() => {
              setMetalId('sodium');
              setLambdaNm(600);
            }}
            className="rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-900/60"
          >
            600 nm 橘紅光（低於門檻）
          </button>
          <button
            type="button"
            onClick={() => {
              setMetalId('copper');
              setLambdaNm(250);
            }}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            銅 Cu + 250 nm 紫外
          </button>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        {(Object.keys(METALS) as MetalSpec['id'][]).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setMetalId(id)}
            className={`rounded-lg border px-2.5 py-1 ${
              metalId === id
                ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            {METALS[id].name}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full">
          {[0, 1, 2, 3, 4].map((kTick) => (
            <g key={kTick}>
              <line x1={padL} y1={toY(kTick)} x2={w - padR} y2={toY(kTick)} stroke="#1e293b" />
              <text x={padL - 6} y={toY(kTick) + 3} textAnchor="end" fill="#64748b" fontSize="9">
                {kTick} eV
              </text>
            </g>
          ))}
          <line x1={x0} y1={toY(0)} x2={xEnd} y2={yEnd} stroke="#38bdf8" strokeWidth="2.4" />
          <circle
            cx={Math.min(w - padR, Math.max(padL, toX(ePhoton)))}
            cy={emitted ? toY(kMax) : toY(0)}
            r="4.5"
            fill={emitted ? '#34d399' : '#f43f5e'}
          />
          {!emitted && (
            <text
              x={Math.min(w - padR - 44, Math.max(padL + 44, toX(ePhoton)))}
              y={toY(0) - 10}
              textAnchor="middle"
              fill="#fb7185"
              fontSize="9.5"
            >
              低於門檻（未發射）
            </text>
          )}
          <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize="10">
            單光子能量 hν = hc/λ (1.5 – 6.5 eV，直線斜率 dK_max/d(hν) = 1)
          </text>
        </svg>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">入射光波長 λ</span>
            <span className="font-mono text-sky-400">{lambdaNm} nm</span>
          </div>
          <input
            type="range"
            min={200}
            max={700}
            step={5}
            value={lambdaNm}
            onChange={(e) => setLambdaNm(parseInt(e.target.value, 10))}
            className="w-full accent-sky-500"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
          <div className="mb-1 flex justify-between">
            <span className="text-slate-300">相對光強（每秒光子數）</span>
            <span className="font-mono text-amber-300">{intensity}%</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={intensity}
            onChange={(e) => setIntensity(parseInt(e.target.value, 10))}
            className="w-full accent-amber-500"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">單光子能量 E</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{ePhoton.toFixed(2)} eV</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">最大動能 K_max</div>
          <div className="font-mono text-sm font-semibold text-emerald-300">
            {emitted ? `${kMax.toFixed(2)} eV` : '未發射（不適用）'}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">遏止電位 V₀</div>
          <div className="font-mono text-sm font-semibold text-amber-300">
            {emitted ? `${kMax.toFixed(2)} V` : '未發射（不適用）'}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">相對光電流</div>
          <div className="font-mono text-sm font-semibold text-rose-400">
            {emitted ? `${photocurrent}%` : '0%（未達門檻）'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PhotoelectricEffectSimulator;
