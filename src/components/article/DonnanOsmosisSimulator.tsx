import React, { useState, useEffect, useRef, useMemo } from 'react';

type CellScenario = 'passive_donnan' | 'living_pump_leak' | 'ouabain_failure';

const R_GAS = 8.3144626; // J/(mol*K)
const T_KELVIN = 310.15; // 37 C body temperature
const FARADAY = 96485.332; // C/mol
const RT_OVER_F_MV = (R_GAS * T_KELVIN * 1000) / FARADAY; // ~26.73 mV
const KPA_PER_MOSM = (R_GAS * T_KELVIN) / 1000; // ~2.579 kPa per mmol/L

interface MembraneSolution {
  naIn: number;
  kIn: number;
  clIn: number;
  naOut: number;
  kOut: number;
  clOut: number;
  proteinIn: number;
  organicIn: number;
  xCharge: number;
  vmMv: number;
  donnanRatio: number;
  osmIn: number;
  osmOut: number;
  deltaOsm: number;
  deltaPiKpa: number;
}

function solveMembraneState(
  proteinMmol: number,
  valenceAbs: number,
  cOutMmol: number,
  pumpFraction: number,
  includeCytoplasmicOrganics: boolean
): MembraneSolution {
  // Extracellular bath: Na_o = 96.7% of C_o, K_o = 3.3% of C_o, Cl_o = C_o
  const naOut = cOutMmol * (145 / 150);
  const kOut = cOutMmol * (5 / 150);
  const clOut = cOutMmol;
  const xCharge = proteinMmol * valenceAbs;
  const organicIn = includeCytoplasmicOrganics ? 134.0 : 0.0;

  // Pump-leak exponential chemical-potential offset parameters:
  // At pumpFraction = 0: gamma = 0, delta = 0 => exact passive Gibbs-Donnan equilibrium!
  // At pumpFraction = 1: active 3Na+/2K+ ATPase excludes Na+ (gamma = 5.1) & concentrates K+ (delta = 0.7)
  const gamma = 5.1 * pumpFraction;
  const delta = 0.7 * pumpFraction;

  // Solve electroneutrality f(u) = Na_o * exp(-u - gamma) + K_o * exp(-u + delta) - Cl_o * exp(u) - X = 0
  // where u = F * Vm / (R * T). f(u) is strictly monotonically decreasing on (-inf, +inf).
  let lo = -8.0;
  let hi = 4.0;
  const evalF = (u: number) =>
    naOut * Math.exp(-u - gamma) + kOut * Math.exp(-u + delta) - clOut * Math.exp(u) - xCharge;

  for (let iter = 0; iter < 54; iter++) {
    const mid = 0.5 * (lo + hi);
    if (evalF(mid) > 0) lo = mid;
    else hi = mid;
  }
  const uSol = 0.5 * (lo + hi);

  const naIn = naOut * Math.exp(-uSol - gamma);
  const kIn = kOut * Math.exp(-uSol + delta);
  const clIn = clOut * Math.exp(uSol);
  const vmMv = uSol * RT_OVER_F_MV;
  const donnanRatio = clOut / Math.max(1e-6, clIn);

  const osmIn = naIn + kIn + clIn + proteinMmol + organicIn;
  const osmOut = naOut + kOut + clOut;
  const deltaOsm = osmIn - osmOut;
  const deltaPiKpa = deltaOsm * KPA_PER_MOSM;

  return {
    naIn,
    kIn,
    clIn,
    naOut,
    kOut,
    clOut,
    proteinIn: proteinMmol,
    organicIn,
    xCharge,
    vmMv,
    donnanRatio,
    osmIn,
    osmOut,
    deltaOsm,
    deltaPiKpa,
  };
}

export const DonnanOsmosisSimulator: React.FC = () => {
  const [proteinMmol, setProteinMmol] = useState<number>(5.0);
  const [valenceAbs, setValenceAbs] = useState<number>(28);
  const [cOutMmol, setCOutMmol] = useState<number>(150);
  const [pumpPercent, setPumpPercent] = useState<number>(0);
  const [includeOrganics, setIncludeOrganics] = useState<boolean>(false);

  const leftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rightCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const sol = useMemo(
    () => solveMembraneState(proteinMmol, valenceAbs, cOutMmol, pumpPercent / 100, includeOrganics),
    [proteinMmol, valenceAbs, cOutMmol, pumpPercent, includeOrganics]
  );

  const applyPreset = (scenario: CellScenario) => {
    if (scenario === 'passive_donnan') {
      setProteinMmol(5.0);
      setValenceAbs(28);
      setCOutMmol(150);
      setPumpPercent(0);
      setIncludeOrganics(false);
    } else if (scenario === 'living_pump_leak') {
      setProteinMmol(5.0);
      setValenceAbs(28);
      setCOutMmol(150);
      setPumpPercent(100);
      setIncludeOrganics(true);
    } else {
      setProteinMmol(5.0);
      setValenceAbs(28);
      setCOutMmol(150);
      setPumpPercent(0);
      setIncludeOrganics(true);
    }
  };

  // Left Canvas: Two-compartment Osmolarity Stacked Bars & Cell Swelling Meter
  useEffect(() => {
    const canvas = leftCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);

    const padL = 56;
    const padR = 165;
    const padT = 42;
    const padB = 42;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const yMax = Math.max(480, Math.ceil((Math.max(sol.osmIn, sol.osmOut) + 40) / 50) * 50);
    const yForOsm = (osm: number) => padT + (1 - osm / yMax) * plotH;

    // Grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    const stepTick = yMax > 600 ? 150 : 100;
    for (let t = 0; t <= yMax; t += stepTick) {
      const py = yForOsm(t);
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(padL + plotW, py);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${t}`, padL - 6, py + 3);
    }
    ctx.textAlign = 'left';

    // Extracellular reference line across bar zone
    const pyOut = yForOsm(sol.osmOut);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, pyOut);
    ctx.lineTo(padL + plotW, pyOut);
    ctx.stroke();
    ctx.setLineDash([]);

    const drawStackedBar = (
      xCenter: number,
      barW: number,
      segments: { label: string; value: number; color: string }[],
      title: string,
      total: number
    ) => {
      let acc = 0;
      const x0 = xCenter - barW / 2;
      for (const seg of segments) {
        if (seg.value <= 0.1) continue;
        const yBottom = yForOsm(acc);
        const yTop = yForOsm(acc + seg.value);
        const segH = Math.max(1, yBottom - yTop);
        ctx.fillStyle = seg.color;
        ctx.fillRect(x0, yTop, barW, segH);
        ctx.strokeStyle = '#090d16';
        ctx.lineWidth = 1;
        ctx.strokeRect(x0, yTop, barW, segH);

        if (segH >= 15) {
          ctx.fillStyle = '#090d16';
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`${seg.label} ${seg.value.toFixed(0)}`, xCenter, yTop + segH / 2 + 3);
        }
        acc += seg.value;
      }

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${total.toFixed(1)}`, xCenter, yForOsm(total) - 7);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '10px monospace';
      ctx.fillText(title, xCenter, h - padB + 15);
      ctx.textAlign = 'left';
    };

    drawStackedBar(
      padL + plotW * 0.28,
      78,
      [
        { label: 'P⁻', value: sol.proteinIn, color: '#fbbf24' },
        { label: 'Org', value: sol.organicIn, color: '#a78bfa' },
        { label: 'Cl⁻', value: sol.clIn, color: '#f472b6' },
        { label: 'K⁺', value: sol.kIn, color: '#34d399' },
        { label: 'Na⁺', value: sol.naIn, color: '#fb923c' },
      ],
      '細胞內 (mOsm/L)',
      sol.osmIn
    );

    drawStackedBar(
      padL + plotW * 0.72,
      78,
      [
        { label: 'Cl⁻', value: sol.clOut, color: '#f472b6' },
        { label: 'K⁺', value: sol.kOut, color: '#34d399' },
        { label: 'Na⁺', value: sol.naOut, color: '#fb923c' },
      ],
      '細胞外 (mOsm/L)',
      sol.osmOut
    );

    // Right-side Cell Volume / Osmotic Swelling Gauge
    const cx = w - 82;
    const cy = padT + plotH * 0.45;
    const baseR = 34;
    const swellScale = Math.max(0.78, Math.min(1.55, 1 + sol.deltaOsm / 350));
    const r = baseR * swellScale;
    const isBurstRisk = sol.deltaOsm > 12;
    const isBalanced = Math.abs(sol.deltaOsm) <= 12;

    // Outer osmotic halo
    ctx.beginPath();
    ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
    ctx.fillStyle = isBurstRisk
      ? 'rgba(244, 63, 94, 0.14)'
      : isBalanced
      ? 'rgba(52, 211, 153, 0.14)'
      : 'rgba(56, 189, 248, 0.14)';
    ctx.fill();

    // Cell membrane
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = isBurstRisk ? '#fb7185' : isBalanced ? '#34d399' : '#38bdf8';
    ctx.setLineDash(isBurstRisk ? [5, 3] : []);
    ctx.stroke();
    ctx.setLineDash([]);

    // Protein macromolecules inside cell
    ctx.fillStyle = '#fbbf24';
    const dots = [
      [-10, -8],
      [9, -11],
      [-7, 10],
      [11, 8],
      [0, 0],
    ];
    dots.forEach(([dx, dy]) => {
      ctx.beginPath();
      ctx.arc(cx + dx * 0.85, cy + dy * 0.85, 4.2, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = isBurstRisk ? '#fda4af' : isBalanced ? '#6ee7b7' : '#7dd3fc';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      isBurstRisk ? '⚠ 吸水膨脹破裂風險' : isBalanced ? '✓ 滲透壓動態平衡' : '低滲透淨水外流',
      cx,
      cy + 66
    );
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText(`ΔΠ = ${sol.deltaPiKpa >= 0 ? '+' : ''}${sol.deltaPiKpa.toFixed(1)} kPa`, cx, cy + 82);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('雙室滲透粒子總量對比與細胞脹破狀態', 14, 20);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText('mOsm/L', 8, padT - 10);
  }, [sol]);

  // Right Canvas: Osmotic Excess & Donnan Potential vs Impermeable Charge X
  useEffect(() => {
    const canvas = rightCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);

    const padL = 56;
    const padR = 22;
    const padT = 38;
    const padB = 42;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const xMax = 260;
    const yMin = -160;
    const yMax = 550;
    const xForX = (xVal: number) => padL + (xVal / xMax) * plotW;
    const yForPi = (pi: number) => padT + ((yMax - pi) / (yMax - yMin)) * plotH;

    // Grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    [-100, 0, 100, 200, 300, 400, 500].forEach((tick) => {
      const py = yForPi(tick);
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(w - padR, py);
      ctx.stroke();

      ctx.fillStyle = tick === 0 ? '#34d399' : '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${tick}`, padL - 6, py + 3);
    });

    [0, 50, 100, 150, 200, 250].forEach((xt) => {
      const px = xForX(xt);
      ctx.beginPath();
      ctx.moveTo(px, padT);
      ctx.lineTo(px, h - padB);
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${xt}`, px, h - padB + 14);
    });
    ctx.textAlign = 'left';

    // Zero osmotic balance line
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, yForPi(0));
    ctx.lineTo(w - padR, yForPi(0));
    ctx.stroke();
    ctx.setLineDash([]);

    // Pure Donnan reference curve (pump = 0)
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.8)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) {
      const xScan = (i / 100) * xMax;
      const pScan = xScan / Math.max(1, valenceAbs);
      const res = solveMembraneState(pScan, valenceAbs, cOutMmol, 0, includeOrganics);
      const px = xForX(xScan);
      const py = yForPi(Math.max(yMin, Math.min(yMax, res.deltaPiKpa)));
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Active pump-leak curve at current pumpPercent
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) {
      const xScan = (i / 100) * xMax;
      const pScan = xScan / Math.max(1, valenceAbs);
      const res = solveMembraneState(pScan, valenceAbs, cOutMmol, pumpPercent / 100, includeOrganics);
      const px = xForX(xScan);
      const py = yForPi(Math.max(yMin, Math.min(yMax, res.deltaPiKpa)));
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Current operating point
    const curX = xForX(Math.min(xMax, sol.xCharge));
    const curY = yForPi(Math.max(yMin, Math.min(yMax, sol.deltaPiKpa)));
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(curX, curY, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Legend
    ctx.fillStyle = '#fda4af';
    ctx.font = '10px monospace';
    ctx.fillText('--- 被動唐南平衡 (ΔΠ 永遠 > 0)', padL + 8, padT + 15);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`— 當前幫浦狀態 (${pumpPercent}% ATPase)`, padL + 8, padT + 30);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('滲透壓差 ΔΠ (kPa) 隨不可透負電荷密度 X 的變化', 14, 20);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('不可透巨分子負電荷密度 X = |z_P|[P]_i (mEq/L)', padL + plotW / 2, h - 8);
    ctx.textAlign = 'left';
  }, [valenceAbs, cOutMmol, pumpPercent, includeOrganics, sol.xCharge, sol.deltaPiKpa]);

  return (
    <div className="my-8 w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3 sm:p-5 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-400 animate-pulse" />
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-amber-300">
              電化學與細胞滲透 · Donnan Equilibrium
            </span>
          </div>
          <h3 className="mt-1 font-serif text-base sm:text-lg font-bold text-slate-100">
            唐南膜平衡與幫浦－漏洩（Pump–Leak）滲透穩態求解器
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            精確求解半透膜電中性與化學勢平衡，比較純被動唐南膨脹危機與 Na⁺/K⁺-ATPase 主動幫浦救命機制
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIncludeOrganics((v) => !v)}
          className="shrink-0 rounded-lg border border-purple-500/40 bg-purple-500/15 px-3 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-500/25 cursor-pointer"
        >
          {includeOrganics ? '胞質模型：含生理有機滲透質 (134 mOsm)' : '胞質模型：純蛋白質雙室 (0 mOsm)'}
        </button>
      </div>

      {/* Presets */}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => applyPreset('passive_donnan')}
          className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
            pumpPercent === 0 && !includeOrganics
              ? 'bg-rose-500 text-slate-950 shadow'
              : 'border border-slate-700 bg-slate-950/70 text-slate-300 hover:bg-slate-800'
          }`}
        >
          純被動唐南雙室 (泵浦 0%)
        </button>
        <button
          type="button"
          onClick={() => applyPreset('living_pump_leak')}
          className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
            pumpPercent === 100 && includeOrganics
              ? 'bg-emerald-500 text-slate-950 shadow'
              : 'border border-slate-700 bg-slate-950/70 text-slate-300 hover:bg-slate-800'
          }`}
        >
          活細胞幫浦－漏洩穩態 (泵浦 100%)
        </button>
        <button
          type="button"
          onClick={() => applyPreset('ouabain_failure')}
          className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
            pumpPercent === 0 && includeOrganics
              ? 'bg-amber-500 text-slate-950 shadow'
              : 'border border-slate-700 bg-slate-950/70 text-slate-300 hover:bg-slate-800'
          }`}
        >
          ATP 耗竭／中毒腫脹 (泵浦失效)
        </button>
      </div>

      {/* Dual Canvas */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={leftCanvasRef} width={540} height={310} className="w-full h-auto block rounded-lg" />
        </div>
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={rightCanvasRef} width={540} height={310} className="w-full h-auto block rounded-lg" />
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">Na⁺/K⁺-ATPase 幫浦活性</span>
            <span className="font-mono font-bold text-emerald-400 shrink-0">{pumpPercent}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={pumpPercent}
            onChange={(e) => setPumpPercent(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-emerald-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>0% (純唐南平衡)</span>
            <span>100% (活細胞)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">不可透蛋白質濃度 [P]_i</span>
            <span className="font-mono font-bold text-amber-400 shrink-0">{proteinMmol.toFixed(1)} mM</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={10.0}
            step={0.5}
            value={proteinMmol}
            onChange={(e) => setProteinMmol(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>0.5 mM</span>
            <span>10.0 mM</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">蛋白淨負電荷價數 |z_P|</span>
            <span className="font-mono font-bold text-purple-400 shrink-0">-{valenceAbs}</span>
          </div>
          <input
            type="range"
            min={4}
            max={40}
            step={2}
            value={valenceAbs}
            onChange={(e) => setValenceAbs(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-purple-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>-4</span>
            <span>X = {sol.xCharge.toFixed(0)} mEq/L</span>
            <span>-40</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">外界電解質濃度 C_o</span>
            <span className="font-mono font-bold text-sky-400 shrink-0">{cOutMmol} mM</span>
          </div>
          <input
            type="range"
            min={80}
            max={200}
            step={5}
            value={cOutMmol}
            onChange={(e) => setCOutMmol(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-sky-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>80 mM (低張)</span>
            <span>150 mM</span>
            <span>200 mM</span>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">膜電位 V_m (37°C)</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-amber-300">
            {sol.vmMv.toFixed(1)} mV
          </div>
          <div className="text-[10px] text-slate-500">
            {pumpPercent === 0 ? '純唐南被動負電位' : '主動幫浦極化跨膜電位'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">氯離子分配比 [Cl⁻]_o / [Cl⁻]_i</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-pink-400">
            {sol.donnanRatio.toFixed(2)}×
          </div>
          <div className="text-[10px] text-slate-500">
            [Cl⁻]_i = {sol.clIn.toFixed(1)} mM（外 {sol.clOut.toFixed(0)} mM）
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">淨滲透壓差 ΔΠ</div>
          <div
            className={`mt-1 font-mono text-base sm:text-lg font-bold ${
              sol.deltaPiKpa > 30 ? 'text-rose-400' : Math.abs(sol.deltaPiKpa) <= 30 ? 'text-emerald-400' : 'text-sky-400'
            }`}
          >
            {sol.deltaPiKpa >= 0 ? `+${sol.deltaPiKpa.toFixed(1)}` : sol.deltaPiKpa.toFixed(1)} kPa
          </div>
          <div className="text-[10px] text-slate-500">
            ΔOsm = {sol.deltaOsm >= 0 ? '+' : ''}{sol.deltaOsm.toFixed(1)} mOsm/L
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">胞內陽離子分配 (K⁺ / Na⁺)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {sol.kIn.toFixed(0)} / {sol.naIn.toFixed(0)} mM
          </div>
          <div className="text-[10px] text-slate-500">
            高鉀低鈉僅存在於耗能幫浦開啟時
          </div>
        </div>
      </div>

      {/* Scientific Boundary Box */}
      <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200/90 space-y-1">
        <div className="font-bold text-amber-300">
          熱力學與生物物理邊界說明
        </div>
        <p className="leading-relaxed">
          本求解器採用理想稀薄溶液（活度係數 γ = 1）、剛性定容瞬時快照（未對細胞膨脹稀釋體積 V(t) 進行動態回饋）與單價主要離子近似。在被動唐南極限（幫浦 0%）下，由算術－幾何平均不等式嚴格保證 √(X² + 4C_o²) − 2C_o &gt; 0，故動物細胞必因水分內流而面臨滲透脹破；唯有持續消耗 ATP 驅動 Na⁺/K⁺-ATPase，才能將胞內 Cl⁻ 與 Na⁺ 壓低至非平衡穩態並維持體積恆定（植物與細菌細胞則額外依靠堅硬細胞壁抵抗膨壓）。
        </p>
      </div>
    </div>
  );
};
