import React, { useMemo, useState } from 'react';

const BODIES = [
  { id: 'earth', name: '地球', gm: 3.9860044e14, rKm: 6371.0 },
  { id: 'moon', name: '月球', gm: 4.9048695e12, rKm: 1737.4 },
  { id: 'mars', name: '火星', gm: 4.282837e13, rKm: 3389.5 },
  { id: 'jupiter', name: '木星', gm: 1.2668653e17, rKm: 69911.0 },
];

export const EscapeVelocitySimulator: React.FC = () => {
  const [bodyId, setBodyId] = useState<string>('earth');
  const [radiusRatio, setRadiusRatio] = useState<number>(1.0);

  const body = BODIES.find((b) => b.id === bodyId) || BODIES[0];
  const rM = body.rKm * 1000 * radiusRatio;
  const ve = Math.sqrt((2 * body.gm) / rM) / 1000;
  const vc = Math.sqrt(body.gm / rM) / 1000;
  const veSurf = Math.sqrt((2 * body.gm) / (body.rKm * 1000)) / 1000;

  const yMax = Math.ceil(veSurf * 1.15);

  const { vePath, vcPath } = useMemo(() => {
    const p1: string[] = [];
    const p2: string[] = [];
    for (let i = 0; i <= 50; i++) {
      const rr = 1 + (i / 50) * 4;
      const v1 = Math.sqrt((2 * body.gm) / (body.rKm * 1000 * rr)) / 1000;
      const v2 = v1 / Math.SQRT2;
      const x = 48 + ((rr - 1) / 4) * 310;
      const y1 = 175 - (v1 / yMax) * 145;
      const y2 = 175 - (v2 / yMax) * 145;
      p1.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y1.toFixed(1)}`);
      p2.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y2.toFixed(1)}`);
    }
    return { vePath: p1.join(' '), vcPath: p2.join(' ') };
  }, [body, yMax]);

  const curX = 48 + ((radiusRatio - 1) / 4) * 310;
  const curY = 175 - (ve / yMax) * 145;

  return (
    <div className="my-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-slate-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-semibold text-slate-900">孤立球體逃逸速度與圓軌道速度模擬器</h4>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {BODIES.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => { setBodyId(b.id); setRadiusRatio(1.0); }}
              className={`rounded-md border px-2 py-1 ${bodyId === b.id ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white'}`}
            >
              {b.name}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-4 text-sm">
        <label className="flex flex-col gap-1">
          <span className="flex justify-between">
            <span>出發距心半徑倍數 r / R（{body.name} R = {body.rKm.toLocaleString()} km）</span>
            <span className="font-mono font-semibold">{radiusRatio.toFixed(2)} R</span>
          </span>
          <input type="range" min={1.0} max={5.0} step={0.1} value={radiusRatio} onChange={(e) => setRadiusRatio(Number(e.target.value))} className="w-full accent-indigo-600" />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">逃逸速度 v_e</div>
          <div className="font-mono text-base font-bold text-indigo-700">{ve.toFixed(3)} km/s</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">圓軌道速度 v_c</div>
          <div className="font-mono text-base font-bold text-sky-700">{vc.toFixed(3)} km/s</div>
        </div>
        <div className="rounded-lg bg-white p-2.5 border border-slate-200">
          <div className="text-xs text-slate-500">比值 v_e / v_c</div>
          <div className="font-mono text-base font-bold text-emerald-700">1.4142 (√2)</div>
        </div>
      </div>

      <svg viewBox="0 0 380 205" className="w-full h-auto rounded-lg bg-white border border-slate-200">
        <line x1="48" y1="175" x2="358" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <line x1="48" y1="30" x2="48" y2="175" stroke="#94a3b8" strokeWidth="1" />
        <path d={vePath} fill="none" stroke="#4f46e5" strokeWidth="2.5" />
        <path d={vcPath} fill="none" stroke="#0284c7" strokeWidth="2" strokeDasharray="4 3" />
        <circle cx={curX} cy={curY} r="5" fill="#d97706" stroke="#ffffff" strokeWidth="1.5" />
        <text x="203" y="196" textAnchor="middle" fontSize="11" fill="#475569">出發距心半徑 r / R</text>
        <text x="14" y="102" textAnchor="middle" fontSize="11" fill="#475569" transform="rotate(-90 14 102)">速度 (km/s)</text>
        <text x="48" y="188" textAnchor="middle" fontSize="10" fill="#64748b">1R</text>
        <text x="203" y="188" textAnchor="middle" fontSize="10" fill="#64748b">3R</text>
        <text x="358" y="188" textAnchor="middle" fontSize="10" fill="#64748b">5R</text>
        <text x="42" y="178" textAnchor="end" fontSize="10" fill="#64748b">0</text>
        <text x="42" y="106" textAnchor="end" fontSize="10" fill="#64748b">{(yMax / 2).toFixed(0)}</text>
        <text x="42" y="34" textAnchor="end" fontSize="10" fill="#64748b">{yMax}</text>
      </svg>

      <p className="mt-2.5 text-xs text-slate-500">
        註：實線為無動力拋體逃逸速度 v_e，虛線為圓軌道速度 v_c（孤立無大氣、無自轉球體模型）。
      </p>
    </div>
  );
};
