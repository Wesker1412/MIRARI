import React, { useState, useEffect, useRef, useMemo } from 'react';

type GasId = 'Ar' | 'Ne' | 'He';

const GAS_TARGETS: Record<GasId, { nameZh: string; ipEv: number }> = {
  Ar: { nameZh: '氬氣 Ar', ipEv: 15.76 },
  Ne: { nameZh: '氖氣 Ne', ipEv: 21.56 },
  He: { nameZh: '氦氣 He', ipEv: 24.59 },
};

// Solve classical recollision phase phi_r > phi_i where x_tilde(phi_r) = 0
// x_tilde(phi) = cos(phi) - cos(phi_i) + (phi - phi_i) * sin(phi_i)
function solveTrajectory(phiIDeg: number, upEv: number, ipEv: number) {
  const phiI = (phiIDeg * Math.PI) / 180;
  const xAt = (phi: number) => Math.cos(phi) - Math.cos(phiI) + (phi - phiI) * Math.sin(phiI);
  const vAt = (phi: number) => -Math.sin(phi) + Math.sin(phiI);

  let phiR: number | null = null;
  if (phiIDeg > 0.2 && phiIDeg < 89.5) {
    const step = 0.02;
    let prevPhi = phiI + 0.08;
    let prevX = xAt(prevPhi);
    for (let phi = prevPhi + step; phi <= phiI + 2 * Math.PI + 0.5; phi += step) {
      const curX = xAt(phi);
      // Returning from negative excursion (prevX <= 0 and curX >= 0)
      if (prevX <= 0 && curX >= 0) {
        let lo = prevPhi;
        let hi = phi;
        for (let iter = 0; iter < 30; iter++) {
          const mid = 0.5 * (lo + hi);
          if (xAt(mid) <= 0) lo = mid;
          else hi = mid;
        }
        phiR = 0.5 * (lo + hi);
        break;
      }
      prevPhi = phi;
      prevX = curX;
    }
  }

  const endPhi = phiR !== null ? phiR : phiI + 1.55 * Math.PI;
  const points: { phi: number; x: number; eField: number }[] = [];
  const nPts = 160;
  for (let i = 0; i <= nPts; i++) {
    const phi = phiI + (i / nPts) * (endPhi - phiI);
    points.push({
      phi,
      x: xAt(phi),
      eField: Math.cos(phi),
    });
  }

  const returnV = phiR !== null ? vAt(phiR) : 0;
  const returnKineticEv = phiR !== null ? 2 * upEv * returnV * returnV : 0;
  const photonEnergyEv = phiR !== null ? ipEv + returnKineticEv : 0;
  const excursionTimeFrac = phiR !== null ? (phiR - phiI) / (2 * Math.PI) : 0;

  let branchLabel = '未回撞逃逸 (φ_i ≤ 0°)';
  if (phiR !== null) {
    if (Math.abs(phiIDeg - 18) <= 2.5) {
      branchLabel = '截止臨界軌道 (Cutoff Caustic ≈ 18°)';
    } else if (phiIDeg > 18) {
      branchLabel = '短軌道 (Short Trajectory)';
    } else {
      branchLabel = '長軌道 (Long Trajectory)';
    }
  }

  return {
    phiI,
    phiR,
    points,
    returnKineticEv,
    photonEnergyEv,
    excursionTimeFrac,
    branchLabel,
  };
}

export const AttosecondHhgSimulator: React.FC = () => {
  const [gasId, setGasId] = useState<GasId>('Ar');
  const [intensity14, setIntensity14] = useState<number>(2.0); // x 10^14 W/cm^2
  const [wavelengthNm, setWavelengthNm] = useState<number>(800); // nm
  const [phiIDeg, setPhiIDeg] = useState<number>(18); // degrees
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [animProgress, setAnimProgress] = useState<number>(0.72);

  const trajCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const specCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const gas = GAS_TARGETS[gasId];

  const physics = useMemo(() => {
    const lambdaUm = wavelengthNm / 1000;
    // U_p (eV) = 9.337e-14 * I (W/cm^2) * lambda(um)^2
    const upEv = 9.337 * intensity14 * lambdaUm * lambdaUm;
    const hbarOmegaEv = 1.23984 / lambdaUm;
    const cycleFs = wavelengthNm / 299.792458; // optical period in fs
    const cutoffEv = gas.ipEv + 3.173 * upEv;
    const maxHarmonicOrder = Math.floor(cutoffEv / hbarOmegaEv);

    const activeTraj = solveTrajectory(phiIDeg, upEv, gas.ipEv);
    const shortRef = solveTrajectory(32, upEv, gas.ipEv);
    const longRef = solveTrajectory(8, upEv, gas.ipEv);

    // Quiver amplitude alpha_0 in nanometers:
    // alpha_0 = e E_0 / (m_e omega^2) = sqrt(2 U_p / m_e) / omega
    // With U_p in eV, lambda in um: alpha_0 (nm) ≈ 0.0994 * sqrt(U_p) * lambda_um
    const alpha0Nm = 0.0994 * Math.sqrt(upEv) * lambdaUm;

    return {
      upEv,
      hbarOmegaEv,
      cycleFs,
      cutoffEv,
      maxHarmonicOrder,
      alpha0Nm,
      activeTraj,
      shortRef,
      longRef,
    };
  }, [gas.ipEv, intensity14, wavelengthNm, phiIDeg]);

  // Smooth animation loop for the active electron along its trajectory
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dtSec = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      setAnimProgress((prev) => {
        const next = prev + dtSec * 0.42;
        return next > 1.0 ? 0.0 : next;
      });
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Render Trajectory + Laser Electric Field Canvas
  useEffect(() => {
    const canvas = trajCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    const padL = 52;
    const padR = 24;
    const padT = 40;
    const padB = 38;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const phiMin = -0.35 * Math.PI;
    const phiMax = 2.05 * Math.PI;
    const px = (phi: number) => padL + ((phi - phiMin) / (phiMax - phiMin)) * plotW;

    // Top band: Laser field E(t), Bottom band: Electron displacement x(t)/alpha_0
    const midY = padT + plotH * 0.52;
    const yScaleX = plotH * 0.22; // 1 unit of x/alpha_0

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('強場三步古典軌跡：電場加速 E₀ cos(ωt) 與電子回撞位移 x(t) / α₀', 16, 22);

    // Ion core plane x = 0
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, midY);
    ctx.lineTo(padL + plotW, midY);
    ctx.stroke();
    ctx.fillStyle = '#fda4af';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('母離子核 x=0', padL - 6, midY + 3);

    // Draw background laser electric field E(phi) = cos(phi)
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i <= 200; i++) {
      const phi = phiMin + (i / 200) * (phiMax - phiMin);
      const x = px(phi);
      const y = midY - Math.cos(phi) * (plotH * 0.38);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Reference Short Trajectory (32 deg)
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    physics.shortRef.points.forEach((pt, idx) => {
      const x = px(pt.phi);
      const y = midY - pt.x * yScaleX;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Reference Long Trajectory (8 deg)
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.35)';
    ctx.beginPath();
    physics.longRef.points.forEach((pt, idx) => {
      const x = px(pt.phi);
      const y = midY - pt.x * yScaleX;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // Active Trajectory
    const { points, phiI, phiR } = physics.activeTraj;
    const trajColor = phiR === null ? '#fb7185' : phiIDeg > 18 ? '#22d3ee' : '#c084fc';
    ctx.strokeStyle = trajColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    points.forEach((pt, idx) => {
      const x = px(pt.phi);
      const y = Math.max(padT + 8, Math.min(padT + plotH - 8, midY - pt.x * yScaleX));
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Ionization point marker
    const xBirth = px(phiI);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(xBirth, midY, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`1. 隧道電離 ${phiIDeg}°`, xBirth, midY + 16);

    // Recollision point marker & flash
    if (phiR !== null) {
      const xRec = px(phiR);
      const flashAlpha = animProgress > 0.88 ? 0.9 : 0.35;
      ctx.fillStyle = `rgba(52, 211, 153, ${flashAlpha})`;
      ctx.beginPath();
      ctx.arc(xRec, midY, animProgress > 0.88 ? 11 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6ee7b7';
      ctx.fillText(`3. 回撞釋放諧波 (${((phiR * 180) / Math.PI).toFixed(0)}°)`, xRec, midY - 12);
    }

    // Animated electron dot along trajectory
    const idxNow = Math.min(points.length - 1, Math.floor(animProgress * (points.length - 1)));
    const curPt = points[idxNow];
    if (curPt) {
      const ex = px(curPt.phi);
      const ey = Math.max(padT + 8, Math.min(padT + plotH - 8, midY - curPt.x * yScaleX));
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = trajColor;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Legend
    ctx.textAlign = 'left';
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('─ 雷射電場 E(t)', padL + 8, padT + 14);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('--- 短軌道參考 (32°)', padL + 115, padT + 14);
    ctx.fillStyle = '#c084fc';
    ctx.fillText('--- 長軌道參考 (8°)', padL + 235, padT + 14);

    // X-axis phase ticks
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    [0, 90, 180, 270, 360].forEach((deg) => {
      const x = px((deg * Math.PI) / 180);
      ctx.fillText(`${deg}°`, x, padT + plotH + 15);
    });
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText('雷射電場相位 ωt（一完整光週期 T = ' + physics.cycleFs.toFixed(2) + ' fs）', padL + plotW / 2, H - 8);
  }, [physics, phiIDeg, animProgress]);

  // Render HHG Plateau & Cutoff Spectrum Canvas
  useEffect(() => {
    const canvas = specCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    const padL = 52;
    const padR = 24;
    const padT = 38;
    const padB = 38;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const maxEnergyPlot = Math.max(85, physics.cutoffEv * 1.25);
    const ex = (ev: number) => padL + (ev / maxEnergyPlot) * plotW;

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('高次諧波輻射能譜 (HHG Plateau) 與截止定律 E_max = I_p + 3.17 U_p', 16, 22);

    // Draw odd harmonic comb peaks
    const { hbarOmegaEv, cutoffEv } = physics;
    const minLog = -4.5;
    const maxLog = 0.2;
    const iy = (logInt: number) => {
      const clamped = Math.max(minLog, Math.min(maxLog, logInt));
      return padT + plotH - ((clamped - minLog) / (maxLog - minLog)) * plotH;
    };

    // Horizontal log-scale grid
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    [-4, -3, -2, -1, 0].forEach((lv) => {
      const y = iy(lv);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`10^${lv}`, padL - 6, y + 3);
    });

    // Plot odd harmonic bars q = 1, 3, 5, ...
    const maxQ = Math.floor(maxEnergyPlot / hbarOmegaEv);
    for (let q = 1; q <= maxQ; q += 2) {
      const energy = q * hbarOmegaEv;
      let logStrength = -1.35;
      if (energy < gas.ipEv) {
        // Perturbative drop
        logStrength = -0.1 - 1.2 * (energy / gas.ipEv);
      } else if (energy <= cutoffEv) {
        // Flat HHG plateau with slight quantum interference modulation
        logStrength = -1.35 + 0.14 * Math.sin(q * 0.7);
      } else {
        // Exponential cutoff drop past Ip + 3.17 Up
        const excess = (energy - cutoffEv) / Math.max(4, 0.14 * cutoffEv);
        logStrength = -1.35 - 1.65 * excess;
      }

      if (logStrength > minLog) {
        const x = ex(energy);
        const yTop = iy(logStrength);
        const yBot = padT + plotH;
        ctx.strokeStyle = energy <= cutoffEv ? '#38bdf8' : 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = maxQ > 70 ? 1.5 : 2.5;
        ctx.beginPath();
        ctx.moveTo(x, yBot);
        ctx.lineTo(x, yTop);
        ctx.stroke();
      }
    }

    // Cutoff Marker E_max = Ip + 3.17 Up
    const xCut = ex(cutoffEv);
    ctx.strokeStyle = '#34d399';
    ctx.setLineDash([5, 3]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xCut, padT);
    ctx.lineTo(xCut, padT + plotH);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#6ee7b7';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = xCut > padL + plotW * 0.7 ? 'right' : 'left';
    ctx.fillText(
      `E_max = ${cutoffEv.toFixed(1)} eV (q≈${physics.maxHarmonicOrder})`,
      xCut + (xCut > padL + plotW * 0.7 ? -6 : 6),
      padT + 14
    );

    // Selected trajectory emitted photon energy marker
    if (physics.activeTraj.phiR !== null) {
      const eEmit = physics.activeTraj.photonEnergyEv;
      const xEmit = ex(eEmit);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(xEmit, padT + 22);
      ctx.lineTo(xEmit, padT + plotH);
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.font = '10px monospace';
      ctx.textAlign = xEmit > padL + plotW * 0.75 ? 'right' : 'left';
      ctx.fillText(`當前軌道光子 ${eEmit.toFixed(1)} eV`, xEmit + (xEmit > padL + plotW * 0.75 ? -5 : 5), padT + 34);
    }

    // X-axis ticks
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    const stepEv = maxEnergyPlot > 140 ? 30 : 20;
    for (let ev = 0; ev <= maxEnergyPlot; ev += stepEv) {
      ctx.fillText(`${ev}`, ex(ev), padT + plotH + 15);
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText('輻射高次諧波光子能量 ħΩ (eV)   |   氣體游離能 I_p = ' + gas.ipEv.toFixed(2) + ' eV', padL + plotW / 2, H - 8);
  }, [physics, gas.ipEv]);

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              強場三步模型與高次諧波截止能譜模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              實時解析電離相位 φ_i 下的電子牛頓回撞軌跡，對比短軌道／長軌道與 E_max = I_p + 3.17 U_p 平台截止
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center self-start rounded-full border border-cyan-500/45 bg-cyan-950/60 px-2.5 py-1 font-mono text-[11px] font-semibold text-cyan-300">
            {physics.activeTraj.branchLabel}
          </span>
        </div>

        {/* Gas Target & Trajectory Presets */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(['Ar', 'Ne', 'He'] as GasId[]).map((gid) => (
            <button
              key={gid}
              type="button"
              onClick={() => setGasId(gid)}
              className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${
                gasId === gid
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {GAS_TARGETS[gid].nameZh} ({GAS_TARGETS[gid].ipEv} eV)
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPhiIDeg(32)}
            className="rounded-lg border border-sky-600/45 bg-sky-950/40 px-2.5 py-1.5 font-medium text-sky-300 hover:bg-sky-900/50"
          >
            短軌道 (32°)
          </button>
          <button
            type="button"
            onClick={() => setPhiIDeg(18)}
            className="rounded-lg border border-emerald-600/45 bg-emerald-950/40 px-2.5 py-1.5 font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            3.17 U_p 極值 (18°)
          </button>
          <button
            type="button"
            onClick={() => setPhiIDeg(8)}
            className="rounded-lg border border-purple-600/45 bg-purple-950/40 px-2.5 py-1.5 font-medium text-purple-300 hover:bg-purple-900/50"
          >
            長軌道 (8°)
          </button>
          <button
            type="button"
            onClick={() => setPhiIDeg(-5)}
            className="rounded-lg border border-rose-600/45 bg-rose-950/40 px-2.5 py-1.5 font-medium text-rose-300 hover:bg-rose-900/50"
          >
            未回撞 (-5°)
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="ml-auto rounded-lg bg-cyan-600 px-3 py-1.5 font-semibold text-white hover:bg-cyan-500"
          >
            {isPlaying ? '⏸ 暫停電子' : '▶ 播放軌跡'}
          </button>
        </div>
      </div>

      {/* Canvases */}
      <div className="mt-4 grid grid-cols-1 gap-4">
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas ref={trajCanvasRef} width={760} height={240} className="block h-auto w-full rounded-lg" />
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas ref={specCanvasRef} width={760} height={225} className="block h-auto w-full rounded-lg" />
        </div>
      </div>

      {/* Controls */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">電離相位 φ_i</span>
            <span className="font-mono font-bold text-cyan-300">{phiIDeg}°</span>
          </div>
          <input
            type="range"
            min={-10}
            max={75}
            step={1}
            value={phiIDeg}
            onChange={(e) => setPhiIDeg(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-cyan-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>−10° (逃逸)</span>
            <span>18° (極值)</span>
            <span>75° (短軌)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">雷射峰值強度 I₀</span>
            <span className="font-mono font-bold text-amber-300">{intensity14.toFixed(1)}×10¹⁴ W/cm²</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={4.0}
            step={0.1}
            value={intensity14}
            onChange={(e) => setIntensity14(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.5</span>
            <span>2.0 (典型 Ti:S)</span>
            <span>4.0</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">驅動波長 λ</span>
            <span className="font-mono font-bold text-emerald-300">{wavelengthNm} nm</span>
          </div>
          <input
            type="range"
            min={500}
            max={1400}
            step={20}
            value={wavelengthNm}
            onChange={(e) => setWavelengthNm(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-emerald-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>500 nm</span>
            <span>800 nm</span>
            <span>1400 nm (中紅外)</span>
          </div>
        </div>
      </div>

      {/* Live Metrics */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">有質動力能 U_p</div>
          <div className="mt-1 font-mono text-base font-bold text-amber-300">
            {physics.upEv.toFixed(2)} eV
          </div>
          <div className="text-[10px] text-slate-500">振盪幅度 α₀ ≈ {physics.alpha0Nm.toFixed(2)} nm</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">理論截止能量 E_max</div>
          <div className="mt-1 font-mono text-base font-bold text-emerald-300">
            {physics.cutoffEv.toFixed(1)} eV
          </div>
          <div className="text-[10px] text-slate-500">最高階次 q_max ≈ {physics.maxHarmonicOrder}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">當前軌道回撞光子</div>
          <div className="mt-1 font-mono text-base font-bold text-cyan-300">
            {physics.activeTraj.phiR !== null
              ? `${physics.activeTraj.photonEnergyEv.toFixed(1)} eV`
              : '無回撞'}
          </div>
          <div className="text-[10px] text-slate-500">
            動能 E_k = {physics.activeTraj.returnKineticEv.toFixed(1)} eV
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">自由電子漂泊時長</div>
          <div className="mt-1 font-mono text-base font-bold text-slate-200">
            {physics.activeTraj.phiR !== null
              ? `${(physics.activeTraj.excursionTimeFrac * physics.cycleFs * 1000).toFixed(0)} as`
              : '永久逃逸'}
          </div>
          <div className="text-[10px] text-slate-500">單週期 T = {(physics.cycleFs * 1000).toFixed(0)} as</div>
        </div>
      </div>

      <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-400">
        <div>
          <strong className="text-slate-200">物理判讀：</strong>
          唯有在雷射峰後（0° &lt; φ_i &lt; 90°）穿隧脫逃的電子，才會在電場反轉後被拉回母離子並於 φ_i ≈ 18° 處達成最大回撞動能 3.17 U_p；將波長拉長至 1200–1400 nm 時 U_p ∝ I λ² 急遽倍增，可將截止能推向數百電子伏特的軟 X 光區。
        </div>
        <div>
          <strong className="text-slate-300">模型簡化邊界：</strong>
          採用 Corkum 1993 強場近似（SFA）單電子線性極化古典牛頓軌道，忽略離子庫侖尾勢對連續態之微擾、多電子通道干擾及宏觀氣室相位匹配（Phase Matching）對長短軌道之空間篩選。
        </div>
      </div>
    </div>
  );
};
