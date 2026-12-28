import React, { useState, useMemo } from 'react';

const G = 9.81; // m/s^2
const LENGTH_M = 5.0; // m

interface ShapePreset {
  id: string;
  label: string;
  c: number;
}

const SHAPES: ShapePreset[] = [
  { id: 'block', label: '無摩擦滑塊 (c=0)', c: 0 },
  { id: 'sphere', label: '實心球 (c=2/5)', c: 0.4 },
  { id: 'cylinder', label: '實心圓柱 (c=1/2)', c: 0.5 },
  { id: 'hoop', label: '空心薄圓環 (c=1)', c: 1.0 },
];

export const RollingInclineSimulator: React.FC = () => {
  const [shapeId, setShapeId] = useState<string>('sphere');
  const [angleDeg, setAngleDeg] = useState<number>(30); // 10 to 60 step 5

  const activeShape = SHAPES.find((s) => s.id === shapeId) || SHAPES[1];

  const metrics = useMemo(() => {
    const rad = (angleDeg * Math.PI) / 180;
    const sinT = Math.sin(rad);
    const all = SHAPES.map((s) => {
      const a = (G * sinT) / (1 + s.c);
      const t = Math.sqrt((2 * LENGTH_M) / a);
      const v = a * t;
      return { ...s, a, t, v };
    });
    const current = all.find((x) => x.id === activeShape.id) || all[1];
    return { all, current };
  }, [activeShape, angleDeg]);

  return (
    <div className="my-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h4 className="text-base font-bold text-stone-900">
            斜面純滾動競賽模擬器（斜面長 L = 5.00 m、g = 9.81 m/s²）
          </h4>
          <p className="text-xs text-stone-500 mt-0.5">
            切換剛體形狀係數 c = I/(mR²) 與斜面傾角 θ，比較加速度 a = g sinθ / (1 + c) 與抵達時間
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShapeId('sphere');
            setAngleDeg(30);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
        >
          ↺ 重設 30° 實心球
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {SHAPES.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setShapeId(s.id)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              shapeId === s.id ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Slider */}
      <div className="rounded-xl bg-stone-50 p-3.5 border border-stone-200/70 mb-5">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <label htmlFor="rolling-angle" className="font-medium text-stone-700">
            斜面傾角 θ
          </label>
          <span className="font-mono font-semibold text-stone-900">{angleDeg}°</span>
        </div>
        <input
          id="rolling-angle"
          type="range"
          min={10}
          max={60}
          step={5}
          value={angleDeg}
          onChange={(e) => setAngleDeg(parseInt(e.target.value, 10))}
          className="w-full accent-stone-900"
        />
        <div className="flex justify-between text-[11px] text-stone-400 mt-1 font-mono">
          <span>10°</span>
          <span>60°</span>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">質心加速度 a</div>
          <div className="text-base sm:text-lg font-bold font-mono text-amber-700 mt-0.5">
            {metrics.current.a.toFixed(3)} m/s²
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">抵達底部時間 t</div>
          <div className="text-base sm:text-lg font-bold font-mono text-stone-900 mt-0.5">
            {metrics.current.t.toFixed(3)} s
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3 text-center">
          <div className="text-[11px] text-stone-500">底部末速 v</div>
          <div className="text-base sm:text-lg font-bold font-mono text-sky-700 mt-0.5">
            {metrics.current.v.toFixed(2)} m/s
          </div>
        </div>
      </div>

      {/* Comparison bars */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/40 p-3.5 space-y-2.5">
        <div className="text-xs font-medium text-stone-600 text-center">
          同傾角 {angleDeg}° 下各剛體加速度相對比較（與總質量 m 與半徑 R 無關）
        </div>
        {metrics.all.map((item) => {
          const pct = (item.a / metrics.all[0].a) * 100;
          const isSelected = item.id === shapeId;
          return (
            <div key={item.id} className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono">
                <span className={isSelected ? 'font-bold text-stone-900' : 'text-stone-600'}>{item.label}</span>
                <span className={isSelected ? 'font-bold text-amber-700' : 'text-stone-500'}>
                  {item.a.toFixed(3)} m/s² · {item.t.toFixed(3)} s
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-stone-200 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${isSelected ? 'bg-amber-600' : 'bg-stone-400'}`}
                  style={{ width: `${pct.toFixed(1)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-stone-500 mt-3 leading-relaxed">
        模型邊界：理想純滾動無打滑（需足夠靜摩擦係數 μ_s ≥ (c/(1+c))tanθ），忽略滾動阻力與空氣阻力。
      </p>
    </div>
  );
};
