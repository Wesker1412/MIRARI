import React, { useState, useEffect, useRef, useMemo } from 'react';

type ZonedStage = 'storage' | 'shuttle_in' | 'transversal_cnot' | 'readout';

const STAGE_ORDER: ZonedStage[] = ['storage', 'shuttle_in', 'transversal_cnot', 'readout'];

const STAGE_LABELS: Record<ZonedStage, { title: string; badge: string; desc: string }> = {
  storage: {
    title: '① 儲存區待機 (Storage)',
    badge: '光學晶格低串擾駐留',
    desc: '兩組邏輯區塊（控制與目標）各自駐留於空間隔離的儲存區，遠離雷德堡雷射脈衝，維持相干記憶。',
  },
  shuttle_in: {
    title: '② AOD 光鑷物理穿梭 (Shuttle)',
    badge: '無佈線拓撲重構',
    desc: '聲光偏轉器（AOD）動態光鑷夾取兩組 d×d 原子陣列，沿著並行軌道搬運至中央糾纏區並交錯配對。',
  },
  transversal_cnot: {
    title: '③ 橫向 CNOT 編織 (Transversal)',
    badge: '成對雷德堡阻塞並行門',
    desc: '全域 420/1013 nm 雷德堡脈衝同步照射糾纏區，使每對第 i 號原子並行完成 CZ/CNOT，單顆物理錯誤不致跨原子擴散。',
  },
  readout: {
    title: '④ 讀出與後選擇／初階前饋',
    badge: '編碼測量與錯誤偵測',
    desc: '原子穿梭回儲存區或進入讀出區進行螢光成像，透過穩定子奇偶檢驗進行後選擇與初階前饋；非連續多輪即時主動糾錯循環。',
  },
};

export const NeutralAtomLogicalSimulator: React.FC = () => {
  const [distance, setDistance] = useState<3 | 5 | 7>(5);
  const [physicalErrorRate, setPhysicalErrorRate] = useState<number>(0.005); // 0.50% (cf. ~99.5% Rydberg CZ fidelity)
  const [shuttleLossRate, setShuttleLossRate] = useState<number>(0.0015); // 0.15% shuttle / storage dephasing
  const [stage, setStage] = useState<ZonedStage>('transversal_cnot');
  const [autoPlay, setAutoPlay] = useState<boolean>(true);

  const zoneCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scaleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animPhaseRef = useRef<number>(0);

  // Effective per-qubit error per transversal gate round and surface-code threshold
  const pThreshold = 0.0095; // ~0.95% schematic transversal circuit threshold

  const metrics = useMemo(() => {
    const pEff = physicalErrorRate + shuttleLossRate;
    const suppressionFactor = pThreshold / Math.max(1e-5, pEff);
    const isBelowThreshold = pEff < pThreshold;

    const calcLogicalError = (dVal: number, pVal: number) => {
      // Phenomenological below-threshold scaling: eps_L ~ 0.03 * (p / p_th)^((d+1)/2), capped at 0.5
      const raw = 0.028 * Math.pow(pVal / pThreshold, (dVal + 1) / 2);
      return Math.min(0.5, Math.max(1e-6, raw));
    };

    const currentLogicalError = calcLogicalError(distance, pEff);
    const baselinePhysicalCnot = Math.min(0.5, pEff);
    const gainRatio = baselinePhysicalCnot / currentLogicalError;

    // Surface code physical atoms for 2 logical blocks (data + ancilla per block)
    const dataPerBlock = distance * distance;
    const totalAtomsTwoSurfaceBlocks = 2 * (2 * dataPerBlock - 1);

    // Reference from Bluvstein et al. (2024): 280 physical Rb atoms total;
    // [[8,3,2]] 3D color code packs 3 logical qubits per 8 data atoms -> up to 48 logical qubits
    const highRateMaxLogical = 48;

    return {
      pEff,
      suppressionFactor,
      isBelowThreshold,
      currentLogicalError,
      baselinePhysicalCnot,
      gainRatio,
      dataPerBlock,
      totalAtomsTwoSurfaceBlocks,
      highRateMaxLogical,
      curvePoints: [3, 5, 7].map((dVal) => ({
        d: dVal as 3 | 5 | 7,
        logicalErr: calcLogicalError(dVal, pEff),
        lowNoiseErr: calcLogicalError(dVal, 0.005),
        highNoiseErr: calcLogicalError(dVal, 0.013),
      })),
    };
  }, [distance, physicalErrorRate, shuttleLossRate]);

  // Auto-cycle stages smoothly when autoPlay is active
  useEffect(() => {
    if (!autoPlay) return;
    const timer = window.setInterval(() => {
      setStage((prev) => {
        const idx = STAGE_ORDER.indexOf(prev);
        return STAGE_ORDER[(idx + 1) % STAGE_ORDER.length];
      });
    }, 2800);
    return () => window.clearInterval(timer);
  }, [autoPlay]);

  // Draw Zoned Architecture Canvas with animated optical tweezer shuttling
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const drawZones = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      animPhaseRef.current = (animPhaseRef.current + dt * 2.2) % (Math.PI * 2);

      const canvas = zoneCanvasRef.current;
      if (!canvas) {
        rafId = requestAnimationFrame(drawZones);
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafId = requestAnimationFrame(drawZones);
        return;
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Dark lab vacuum chamber background
      ctx.fillStyle = '#070b14';
      ctx.fillRect(0, 0, w, h);

      // Subtle optical lattice grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
      ctx.lineWidth = 1;
      for (let gx = 20; gx < w; gx += 24) {
        ctx.beginPath();
        ctx.moveTo(gx, 10);
        ctx.lineTo(gx, h - 10);
        ctx.stroke();
      }
      for (let gy = 20; gy < h; gy += 24) {
        ctx.beginPath();
        ctx.moveTo(10, gy);
        ctx.lineTo(w - 10, gy);
        ctx.stroke();
      }

      // Three horizontal zones: Storage (top), Entangling (middle), Readout (bottom)
      const padX = 16;
      const zoneW = w - padX * 2;
      const storageRect = { x: padX, y: 14, w: zoneW, h: 98 };
      const entangleRect = { x: padX, y: 124, w: zoneW, h: 120 };
      const readoutRect = { x: padX, y: 256, w: zoneW, h: 90 };

      // 1. Storage Zone
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.strokeStyle = stage === 'storage' ? 'rgba(56, 189, 248, 0.7)' : 'rgba(51, 65, 85, 0.7)';
      ctx.lineWidth = stage === 'storage' ? 1.8 : 1;
      ctx.beginPath();
      ctx.roundRect(storageRect.x, storageRect.y, storageRect.w, storageRect.h, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#7dd3fc';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('儲存區 STORAGE ZONE · 靜態 SLM 光鑷陣列（無雷德堡串擾）', storageRect.x + 12, storageRect.y + 18);

      // 2. Entangling Zone
      const isRydbergActive = stage === 'transversal_cnot';
      const pulseGlow = isRydbergActive ? 0.16 + 0.08 * Math.sin(animPhaseRef.current * 2) : 0.06;
      ctx.fillStyle = `rgba(124, 58, 237, ${pulseGlow})`;
      ctx.strokeStyle = isRydbergActive
        ? 'rgba(192, 132, 252, 0.95)'
        : stage === 'shuttle_in'
          ? 'rgba(251, 191, 36, 0.65)'
          : 'rgba(71, 85, 105, 0.65)';
      ctx.lineWidth = isRydbergActive ? 2 : 1.2;
      ctx.beginPath();
      ctx.roundRect(entangleRect.x, entangleRect.y, entangleRect.w, entangleRect.h, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isRydbergActive ? '#e9d5ff' : '#c084fc';
      ctx.font = 'bold 11px monospace';
      ctx.fillText(
        isRydbergActive
          ? '糾纏區 ENTANGLING ZONE · 全域雷德堡脈衝同步照射（橫向 CNOT 進行中）'
          : '糾纏區 ENTANGLING ZONE · 全域 420/1013 nm 雷德堡雷射區',
        entangleRect.x + 12,
        entangleRect.y + 18
      );

      // 3. Readout Zone
      const isReadout = stage === 'readout';
      ctx.fillStyle = isReadout ? 'rgba(16, 185, 129, 0.13)' : 'rgba(15, 23, 42, 0.72)';
      ctx.strokeStyle = isReadout ? 'rgba(52, 211, 153, 0.9)' : 'rgba(51, 65, 85, 0.7)';
      ctx.lineWidth = isReadout ? 1.8 : 1;
      ctx.beginPath();
      ctx.roundRect(readoutRect.x, readoutRect.y, readoutRect.w, readoutRect.h, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isReadout ? '#6ee7b7' : '#34d399';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('讀出區 READOUT ZONE · 螢光攝影與奇偶穩定子後選擇／初階前饋', readoutRect.x + 12, readoutRect.y + 18);

      // Compute block positions based on stage
      // Control block |C>_L and Target block |T>_L
      const d = distance;
      const cellSpacing = d === 3 ? 16 : d === 5 ? 12 : 9.5;
      const blockSpan = (d - 1) * cellSpacing;

      const oscillation = 0.5 + 0.5 * Math.sin(animPhaseRef.current);
      let ctrlCenterX = w * 0.34;
      let ctrlCenterY = storageRect.y + 58;
      let targCenterX = w * 0.66;
      let targCenterY = storageRect.y + 58;

      if (stage === 'shuttle_in') {
        ctrlCenterX = w * 0.34 + (w * 0.47 - w * 0.34) * oscillation;
        ctrlCenterY = storageRect.y + 58 + (entangleRect.y + 68 - (storageRect.y + 58)) * oscillation;
        targCenterX = w * 0.66 + (w * 0.53 - w * 0.66) * oscillation;
        targCenterY = storageRect.y + 58 + (entangleRect.y + 68 - (storageRect.y + 58)) * oscillation;
      } else if (stage === 'transversal_cnot') {
        // Interleaved pairing inside Entangling Zone!
        ctrlCenterX = w * 0.47;
        ctrlCenterY = entangleRect.y + 68;
        targCenterX = w * 0.53;
        targCenterY = entangleRect.y + 68;
      } else if (stage === 'readout') {
        ctrlCenterX = w * 0.36;
        ctrlCenterY = readoutRect.y + 52;
        targCenterX = w * 0.64;
        targCenterY = readoutRect.y + 52;
      }

      // Draw static background "spectator" Rb storage blocks (up to 48 logical qubits concept)
      ctx.fillStyle = 'rgba(148, 163, 184, 0.32)';
      for (let b = 0; b < 6; b++) {
        const bx = storageRect.x + 28 + (b < 3 ? b * 36 : w - 165 + (b - 3) * 36);
        const by = storageRect.y + 44;
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            ctx.beginPath();
            ctx.arc(bx + c * 6, by + r * 6, 1.6, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Draw AOD Optical Tweezer Shuttle Trails
      if (stage === 'shuttle_in' || stage === 'transversal_cnot' || stage === 'readout') {
        ctx.save();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
        ctx.lineWidth = 1.3;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(w * 0.34, storageRect.y + 58);
        ctx.lineTo(ctrlCenterX, ctrlCenterY);
        ctx.moveTo(w * 0.66, storageRect.y + 58);
        ctx.lineTo(targCenterX, targCenterY);
        ctx.stroke();
        ctx.restore();
      }

      // Draw Control and Target logical blocks
      const drawLogicalBlock = (
        cx: number,
        cy: number,
        color: string,
        glow: string,
        label: string,
        offsetX: number
      ) => {
        const startX = cx - blockSpan / 2 + offsetX;
        const startY = cy - blockSpan / 2;

        // AOD moving bounding box
        ctx.strokeStyle = glow;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(startX - 9, startY - 9, blockSpan + 18, blockSpan + 18);

        for (let r = 0; r < d; r++) {
          for (let c = 0; c < d; c++) {
            const qx = startX + c * cellSpacing;
            const qy = startY + r * cellSpacing;

            // Tweezer spot halo
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(qx, qy, d === 7 ? 3.2 : 4.4, 0, Math.PI * 2);
            ctx.fill();

            // Rubidium atom core
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(qx, qy, d === 7 ? 2.0 : 2.7, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        ctx.fillStyle = color;
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(label, cx + offsetX, startY - 14);
        ctx.textAlign = 'left';
      };

      // During transversal CNOT, interleave target slightly right of each control atom to show pairwise Rydberg blockade
      const pairShift = stage === 'transversal_cnot' ? 6 : 0;
      const leftOffset = stage === 'transversal_cnot' ? -blockSpan * 0.12 : 0;
      const rightOffset = stage === 'transversal_cnot' ? blockSpan * 0.12 + pairShift : 0;

      if (stage === 'transversal_cnot') {
        // Draw pairwise Rydberg blockade interaction links between corresponding physical qubits i <-> i
        for (let r = 0; r < d; r++) {
          for (let c = 0; c < d; c++) {
            const q1x = ctrlCenterX - blockSpan / 2 + leftOffset + c * cellSpacing;
            const q1y = ctrlCenterY - blockSpan / 2 + r * cellSpacing;
            const q2x = targCenterX - blockSpan / 2 + rightOffset + c * cellSpacing;
            const q2y = targCenterY - blockSpan / 2 + r * cellSpacing;

            ctx.strokeStyle = 'rgba(232, 121, 249, 0.8)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(q1x, q1y);
            ctx.lineTo(q2x, q2y);
            ctx.stroke();
          }
        }
      }

      drawLogicalBlock(
        ctrlCenterX,
        ctrlCenterY,
        '#38bdf8',
        'rgba(56, 189, 248, 0.25)',
        `控制邏輯位元 |C⟩_L (d=${d})`,
        leftOffset
      );
      drawLogicalBlock(
        targCenterX,
        targCenterY,
        '#fbbf24',
        'rgba(251, 191, 36, 0.25)',
        `目標邏輯位元 |T⟩_L (d=${d})`,
        rightOffset
      );

      if (stage === 'readout') {
        // Fluorescence readout photons upward toward camera
        ctx.fillStyle = 'rgba(52, 211, 153, 0.75)';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('✦ 偵測並篩除錯誤軌跡（Post-selection）＋初階前饋校準', w / 2, readoutRect.y + readoutRect.h - 8);
        ctx.textAlign = 'left';
      }

      rafId = requestAnimationFrame(drawZones);
    };

    rafId = requestAnimationFrame(drawZones);
    return () => cancelAnimationFrame(rafId);
  }, [distance, stage]);

  // Draw Code Distance Scaling Log-Plot Canvas
  useEffect(() => {
    const canvas = scaleCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, w, h);

    const padL = 56;
    const padR = 24;
    const padT = 32;
    const padB = 42;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    // Y range: log10(error) from -5 (10^-5) to -0.3 (~0.5)
    const minLog = -4.5;
    const maxLog = -0.3;

    const xForD = (dVal: number) => padL + ((dVal - 3) / 4) * plotW;
    const yForErr = (err: number) => {
      const lg = Math.max(minLog, Math.min(maxLog, Math.log10(err)));
      const frac = (lg - minLog) / (maxLog - minLog);
      return padT + plotH - frac * plotH;
    };

    // Gridlines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    [-4, -3, -2, -1].forEach((exp) => {
      const py = yForErr(Math.pow(10, exp));
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(w - padR, py);
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`10^${exp}`, padL - 6, py + 3);
    });
    ctx.textAlign = 'left';

    // Axes
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, h - padB);
    ctx.lineTo(w - padR, h - padB);
    ctx.stroke();

    // Baseline physical two-qubit gate error p_eff horizontal dashed line
    const baseY = yForErr(metrics.baselinePhysicalCnot);
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, baseY);
    ctx.lineTo(w - padR, baseY);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText(
      `單一物理雙位元基準 p_eff = ${(metrics.baselinePhysicalCnot * 100).toFixed(2)}%`,
      padL + 8,
      Math.max(padT + 14, baseY - 6)
    );

    // Reference high-noise curve (above threshold)
    ctx.save();
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.4)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    metrics.curvePoints.forEach((pt, idx) => {
      const px = xForD(pt.d);
      const py = yForErr(pt.highNoiseErr);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();

    // Active logical error scaling curve
    ctx.strokeStyle = metrics.isBelowThreshold ? '#10b981' : '#f43f5e';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    metrics.curvePoints.forEach((pt, idx) => {
      const px = xForD(pt.d);
      const py = yForErr(pt.logicalErr);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Points & d labels
    metrics.curvePoints.forEach((pt) => {
      const px = xForD(pt.d);
      const py = yForErr(pt.logicalErr);
      const isSelected = pt.d === distance;

      ctx.fillStyle = isSelected ? '#fbbf24' : metrics.isBelowThreshold ? '#34d399' : '#fb7185';
      ctx.beginPath();
      ctx.arc(px, py, isSelected ? 6.5 : 4.5, 0, Math.PI * 2);
      ctx.fill();

      if (isSelected) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      ctx.fillStyle = isSelected ? '#fbbf24' : '#cbd5e1';
      ctx.font = isSelected ? 'bold 11px monospace' : '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`d=${pt.d}`, px, h - padB + 16);
      ctx.fillText(`${(pt.logicalErr * 100).toFixed(3)}%`, px, Math.max(padT + 14, py - 10));
    });
    ctx.textAlign = 'left';

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('橫向 CNOT 邏輯錯誤率縮放曲線 (log₁₀ ε_L vs. 碼距 d)', padL + 4, 18);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('表面碼碼距 Code Distance d（d×d 資料原子陣列）', padL + plotW / 2, h - 8);
    ctx.textAlign = 'left';
  }, [distance, metrics]);

  return (
    <div className="my-8 w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3 sm:p-5 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-purple-400 animate-pulse" />
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-purple-300">
              可重構中性原子處理器 · 2024 Nature 架構模擬
            </span>
          </div>
          <h3 className="mt-1 font-serif text-base sm:text-lg font-bold text-slate-100">
            分區光鑷穿梭、橫向 CNOT 與碼距 d = 3, 5, 7 錯誤壓制模擬器
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            模擬 Bluvstein 等人（2024）分區儲存／糾纏／讀出架構，觀察無佈線光鑷搬運如何實現低串擾橫向邏輯門
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAutoPlay((v) => !v)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              autoPlay
                ? 'bg-purple-600 text-white hover:bg-purple-500'
                : 'border border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {autoPlay ? '⏸ 暫停自動輪播' : '▶ 自動演示穿梭'}
          </button>
        </div>
      </div>

      {/* Stage Stepper */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
        {STAGE_ORDER.map((sKey) => {
          const active = stage === sKey;
          return (
            <button
              key={sKey}
              type="button"
              onClick={() => {
                setAutoPlay(false);
                setStage(sKey);
              }}
              className={`rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${
                active
                  ? 'border-purple-400 bg-purple-500/20 text-purple-100'
                  : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              <div className="text-[11px] font-bold leading-tight">{STAGE_LABELS[sKey].title}</div>
              <div className="mt-0.5 text-[10px] opacity-80">{STAGE_LABELS[sKey].badge}</div>
            </button>
          );
        })}
      </div>

      <div className="mt-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-300">
        {STAGE_LABELS[stage].desc}
      </div>

      {/* Dual Canvases */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-7 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={zoneCanvasRef} width={600} height={360} className="w-full h-auto block rounded-lg" />
        </div>
        <div className="lg:col-span-5 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={scaleCanvasRef} width={440} height={360} className="w-full h-auto block rounded-lg" />
        </div>
      </div>

      {/* Controls */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Slider 1: Physical Error Rate */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">雷德堡 CZ 物理誤差 p_CZ</span>
            <span className="font-mono font-bold text-cyan-400 shrink-0">
              {(physicalErrorRate * 100).toFixed(2)}%
            </span>
          </div>
          <input
            type="range"
            min={0.002}
            max={0.014}
            step={0.0005}
            value={physicalErrorRate}
            onChange={(e) => setPhysicalErrorRate(parseFloat(e.target.value))}
            className="mt-2 w-full accent-cyan-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>0.20% (極高保真)</span>
            <span className="text-amber-400">實驗基準 ~0.50%</span>
            <span>1.40% (超閾值)</span>
          </div>
        </div>

        {/* Slider 2: Shuttle Coherence Loss */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">光鑷搬運退相干損耗</span>
            <span className="font-mono font-bold text-amber-400 shrink-0">
              {(shuttleLossRate * 100).toFixed(2)}%
            </span>
          </div>
          <input
            type="range"
            min={0.0}
            max={0.005}
            step={0.0005}
            value={shuttleLossRate}
            onChange={(e) => setShuttleLossRate(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>0.00% (無損搬運)</span>
            <span>0.50% (加熱／加速失相)</span>
          </div>
        </div>

        {/* Distance Buttons */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">表面碼區塊碼距 d</span>
            <span className="font-mono text-purple-300">d = {distance}</span>
          </div>
          <div className="mt-2 flex gap-2">
            {([3, 5, 7] as const).map((dVal) => (
              <button
                key={dVal}
                type="button"
                onClick={() => setDistance(dVal)}
                className={`flex-1 rounded-lg py-1.5 text-xs font-mono font-bold transition cursor-pointer ${
                  distance === dVal
                    ? 'bg-purple-600 text-white shadow'
                    : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                d = {dVal}
              </button>
            ))}
          </div>
          <div className="mt-1 text-[10px] text-slate-500">
            單對邏輯區塊含 {metrics.totalAtomsTwoSurfaceBlocks} 顆物理原子（資料＋輔助）
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">等效單原子誤差 p_eff</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-cyan-400">
            {(metrics.pEff * 100).toFixed(2)}%
          </div>
          <div className="text-[10px] text-slate-500">
            {metrics.isBelowThreshold ? '低於閾值 (~0.95%)：編碼有效' : '高於閾值：誤差反增'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">橫向邏輯錯誤率 ε_L</div>
          <div
            className={`mt-1 font-mono text-base sm:text-lg font-bold ${
              metrics.isBelowThreshold ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {(metrics.currentLogicalError * 100).toFixed(3)}%
          </div>
          <div className="text-[10px] text-slate-500">
            相較物理基準：{metrics.gainRatio >= 1 ? `壓低 ${metrics.gainRatio.toFixed(1)}×` : '劣於物理位元'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">壓制因子 Λ (p_th / p_eff)</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-amber-300">
            Λ = {metrics.suppressionFactor.toFixed(2)}
          </div>
          <div className="text-[10px] text-slate-500">
            {metrics.suppressionFactor > 1 ? '碼距每加 2，錯誤率再降 Λ 倍' : '無法隨碼距擴展壓低錯誤'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">280 原子硬體容量對照</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-purple-300">
            最高 {metrics.highRateMaxLogical} 邏輯位元
          </div>
          <div className="text-[10px] text-slate-500">
            以高編碼率 [[8,3,2]] 色碼達成（非 d=7 表面碼）
          </div>
        </div>
      </div>

      {/* Scientific Caveat Box */}
      <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200/90 space-y-1">
        <div className="font-bold text-amber-300">
          模型簡化與實驗階段邊界說明
        </div>
        <p className="leading-relaxed">
          本模擬器採用現象學閾值縮放律示意橫向 CNOT 的碼距壓制趨勢，而非完整主方程或穩定子電路蒙地卡羅模擬。同時需誠實界定：Bluvstein 等人（2024）以最多 280 顆銣原子展示的 48 個邏輯位元（採用 [[8,3,2]] 三維色碼）與 d = 3, 5, 7 表面碼橫向門，主要屬於「編碼後單輪／淺層橫向門、讀取後選擇（Post-selection）與初階前饋（Feed-forward）」階段，尚未實現深層任意電路中不間斷的多輪即時主動糾錯循環。
        </p>
      </div>
    </div>
  );
};
