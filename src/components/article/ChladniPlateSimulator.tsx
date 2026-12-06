import React, { useEffect, useRef, useState } from 'react';

export const ChladniPlateSimulator: React.FC = () => {
  const [m, setM] = useState<number>(3);
  const [n, setN] = useState<number>(5);
  const [alphaDeg, setAlphaDeg] = useState<number>(45);
  const [sandThreshold, setSandThreshold] = useState<number>(0.09);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const alpha = (alphaDeg * Math.PI) / 180;
    const ca = Math.cos(alpha);
    const sa = Math.sin(alpha);
    const maxAmp = Math.abs(ca) + Math.abs(sa) || 1;

    for (let py = 0; py < size; py++) {
      const y = py / (size - 1);
      const cmY = Math.cos(m * Math.PI * y);
      const cnY = Math.cos(n * Math.PI * y);
      for (let px = 0; px < size; px++) {
        const x = px / (size - 1);
        const val = (ca * Math.cos(m * Math.PI * x) * cnY + sa * Math.cos(n * Math.PI * x) * cmY) / maxAmp;
        const absVal = Math.abs(val);
        const idx = (py * size + px) * 4;

        if (absVal < sandThreshold) {
          // Sand accumulated on nodal lines
          const intensity = 1 - absVal / sandThreshold;
          data[idx] = Math.round(215 + 40 * intensity);
          data[idx + 1] = Math.round(205 + 45 * intensity);
          data[idx + 2] = Math.round(170 + 70 * intensity);
          data[idx + 3] = 255;
        } else if (val > 0) {
          data[idx] = Math.round(18 + 38 * absVal);
          data[idx + 1] = Math.round(32 + 78 * absVal);
          data[idx + 2] = Math.round(62 + 125 * absVal);
          data[idx + 3] = 255;
        } else {
          data[idx] = Math.round(52 + 115 * absVal);
          data[idx + 1] = Math.round(22 + 32 * absVal);
          data[idx + 2] = Math.round(48 + 65 * absVal);
          data[idx + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [m, n, alphaDeg, sandThreshold]);

  const freqIndex = m * m + n * n;

  return (
    <div className="my-8 rounded-2xl border border-slate-200/80 bg-slate-950 p-5 text-slate-100 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-semibold text-white">
            克拉德尼二維方板駐波與節線模擬器（理想餘弦基底示意）
          </h4>
          <p className="text-xs text-slate-400">
            亮白線條為振幅趨近零之節線（細沙聚攏帶）· 藍／紅區分別代表正負相位波腹
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setM(3);
              setN(5);
              setAlphaDeg(0);
            }}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
          >
            純棋盤格 (α=0°)
          </button>
          <button
            type="button"
            onClick={() => {
              setM(3);
              setN(5);
              setAlphaDeg(45);
            }}
            className="rounded-lg border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-900/60"
          >
            對稱星芒 (α=45°)
          </button>
          <button
            type="button"
            onClick={() => {
              setM(3);
              setN(5);
              setAlphaDeg(-45);
            }}
            className="rounded-lg border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-900/60"
          >
            反對稱花瓣 (α=-45°)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-2">
        <div className="flex justify-center rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <canvas
            ref={canvasRef}
            width={220}
            height={220}
            className="h-56 w-56 rounded-lg border border-slate-700"
          />
        </div>

        <div className="space-y-3">
          <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
            <div className="mb-1 flex justify-between">
              <span className="text-slate-300">模態整數 m</span>
              <span className="font-mono text-sky-400">{m}</span>
            </div>
            <input
              type="range"
              min={1}
              max={8}
              step={1}
              value={m}
              onChange={(e) => setM(parseInt(e.target.value, 10))}
              className="w-full accent-sky-500"
            />
          </label>

          <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
            <div className="mb-1 flex justify-between">
              <span className="text-slate-300">模態整數 n</span>
              <span className="font-mono text-emerald-400">{n}</span>
            </div>
            <input
              type="range"
              min={1}
              max={8}
              step={1}
              value={n}
              onChange={(e) => setN(parseInt(e.target.value, 10))}
              className="w-full accent-emerald-500"
            />
          </label>

          <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
            <div className="mb-1 flex justify-between">
              <span className="text-slate-300">簡併疊加角 α</span>
              <span className="font-mono text-amber-300">{alphaDeg}°</span>
            </div>
            <input
              type="range"
              min={-90}
              max={90}
              step={5}
              value={alphaDeg}
              onChange={(e) => setAlphaDeg(parseInt(e.target.value, 10))}
              className="w-full accent-amber-500"
            />
          </label>

          <label className="block rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
            <div className="mb-1 flex justify-between">
              <span className="text-slate-300">沙粒停駐閾值 |u|</span>
              <span className="font-mono text-rose-400">{sandThreshold.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.03}
              max={0.2}
              step={0.01}
              value={sandThreshold}
              onChange={(e) => setSandThreshold(parseFloat(e.target.value))}
              className="w-full accent-rose-500"
            />
          </label>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">模態對 (m, n)</div>
          <div className="font-mono text-sm font-semibold text-white">
            ({m}, {n})
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">相對頻率指標 (m² + n²)</div>
          <div className="font-mono text-sm font-semibold text-sky-300">{freqIndex}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] text-slate-400">疊加對稱狀態</div>
          <div className="font-mono text-sm font-semibold text-amber-300">
            {m === n ? '非簡併 (m=n)' : alphaDeg === 0 || Math.abs(alphaDeg) === 90 ? '純網格' : '簡併重連'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChladniPlateSimulator;
