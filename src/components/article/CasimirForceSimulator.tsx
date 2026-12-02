import React, { useState, useEffect, useRef, useMemo } from 'react';

// Physical constants (CODATA)
const HBAR = 1.054571817e-34; // J·s
const C_LIGHT = 2.99792458e8; // m/s
// Casimir prefactor: pi^2 * hbar * c / 240 ≈ 1.3001e-27 N·m^2
const CASIMIR_PREFACTOR = (Math.PI * Math.PI * HBAR * C_LIGHT) / 240;
// Lamoreaux (1997, erratum 1998) spherical lens radius of curvature: 12.5 cm = 0.125 m
const LAMOREAUX_SPHERE_R = 0.125;

export const CasimirForceSimulator: React.FC = () => {
  // Plate separation d in micrometers (0.15 um to 6.0 um)
  const [distanceUm, setDistanceUm] = useState<number>(1.0);
  // Plate surface area in mm^2 (0.1 to 10.0 mm^2)
  const [areaMm2, setAreaMm2] = useState<number>(1.0);
  // Cutoff wavelength scale factor for visual mode illustration
  const [showExcludedModes, setShowExcludedModes] = useState<boolean>(true);

  const modeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const curveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<number>(0);

  const physics = useMemo(() => {
    const dMeters = distanceUm * 1e-6;
    const areaMeters2 = areaMm2 * 1e-6;

    // Parallel plate Casimir pressure magnitude: |F/A| = pi^2 hbar c / (240 d^4)
    const pressurePa = CASIMIR_PREFACTOR / Math.pow(dMeters, 4);
    const forcePlateN = pressurePa * areaMeters2;

    // Proximity Force Approximation (PFA) for sphere-plate geometry (Lamoreaux 1997):
    // F_sp = - pi^3 hbar c R / (360 d^3)
    const forceSpherePlateN =
      (Math.pow(Math.PI, 3) * HBAR * C_LIGHT * LAMOREAUX_SPHERE_R) / (360 * Math.pow(dMeters, 3));

    // Fundamental standing-wave cutoff wavelength inside gap: lambda_1 = 2d
    const fundamentalLambdaUm = 2 * distanceUm;
    const inLamoreauxRange = distanceUm >= 0.6 && distanceUm <= 6.0;

    return {
      dMeters,
      pressurePa,
      forcePlateN,
      forceSpherePlateN,
      fundamentalLambdaUm,
      inLamoreauxRange,
    };
  }, [distanceUm, areaMm2]);

  // Animate Vacuum Standing Waves & Radiation Pressure Imbalance
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const drawModes = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      phaseRef.current += dt * 3.2;

      const canvas = modeCanvasRef.current;
      if (!canvas) {
        rafId = requestAnimationFrame(drawModes);
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafId = requestAnimationFrame(drawModes);
        return;
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      ctx.fillStyle = '#070b14';
      ctx.fillRect(0, 0, w, h);

      // Map distanceUm (0.15..6.0) onto visual pixel gap (34px..230px) using smooth log scale
      const minLog = Math.log10(0.15);
      const maxLog = Math.log10(6.0);
      const fracGap = (Math.log10(distanceUm) - minLog) / (maxLog - minLog);
      const gapPx = 36 + fracGap * 195;

      const centerX = w / 2;
      const plateThick = 14;
      const leftPlateX = centerX - gapPx / 2 - plateThick;
      const rightPlateX = centerX + gapPx / 2;
      const gapLeft = leftPlateX + plateThick;
      const gapRight = rightPlateX;
      const plateTop = 44;
      const plateBottom = h - 40;

      // Exterior continuous vacuum field modes (left and right of plates)
      const exteriorWaves = [
        { k: 0.022, amp: 14, color: 'rgba(56, 189, 248, 0.35)', y: 88, label: '長波長真空模 (λ > 2d)' },
        { k: 0.042, amp: 11, color: 'rgba(129, 140, 248, 0.35)', y: 145, label: '中波模' },
        { k: 0.078, amp: 9, color: 'rgba(45, 212, 191, 0.38)', y: 205, label: '短波模' },
        { k: 0.135, amp: 7, color: 'rgba(192, 132, 252, 0.35)', y: 262, label: '高頻零點漲落' },
      ];

      exteriorWaves.forEach((wave, idx) => {
        // Left exterior wave
        ctx.strokeStyle = wave.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let px = 12; px <= leftPlateX; px += 2) {
          const py = wave.y + Math.sin(px * wave.k - phaseRef.current * (1 + idx * 0.25)) * wave.amp;
          if (px === 12) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Right exterior wave
        ctx.beginPath();
        for (let px = gapRight + plateThick; px <= w - 12; px += 2) {
          const py = wave.y + Math.sin(px * wave.k + phaseRef.current * (1 + idx * 0.25)) * wave.amp;
          if (px === gapRight + plateThick) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      });

      // Draw excluded long-wavelength modes inside cavity if toggled (ghosted red dashed)
      if (showExcludedModes) {
        ctx.save();
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let px = gapLeft; px <= gapRight; px += 2) {
          // A mode with lambda > 2d cannot vanish at both conducting walls!
          const u = (px - gapLeft) / gapPx;
          const py = 88 + Math.sin(u * Math.PI * 0.65 + 0.5) * 14 * Math.cos(phaseRef.current);
          if (px === gapLeft) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Draw allowed discrete standing modes inside cavity: lambda_n = 2d / n
      // How many modes fit visually depends on gap (more modes allowed at larger d)
      const maxAllowedDisplay = Math.max(1, Math.min(5, Math.round(1 + fracGap * 4)));
      const modeColors = ['#38bdf8', '#818cf8', '#2dd4bf', '#c084fc', '#fbbf24'];

      for (let n = 1; n <= maxAllowedDisplay; n++) {
        const yBase = 118 + (n - 1) * 38;
        if (yBase > plateBottom - 16) break;

        ctx.strokeStyle = modeColors[(n - 1) % modeColors.length];
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        const amp = (13 / Math.sqrt(n)) * Math.cos(phaseRef.current * (1 + n * 0.35));
        for (let px = gapLeft; px <= gapRight; px += 2) {
          const u = (px - gapLeft) / gapPx;
          const py = yBase + Math.sin(n * Math.PI * u) * amp;
          if (px === gapLeft) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        ctx.fillStyle = modeColors[(n - 1) % modeColors.length];
        ctx.font = '10px monospace';
        ctx.fillText(`n=${n}`, gapLeft + 4, yBase - 10);
      }

      // Draw Conducting Metal Plates
      const plateGradLeft = ctx.createLinearGradient(leftPlateX, 0, leftPlateX + plateThick, 0);
      plateGradLeft.addColorStop(0, '#475569');
      plateGradLeft.addColorStop(0.5, '#cbd5e1');
      plateGradLeft.addColorStop(1, '#64748b');
      ctx.fillStyle = plateGradLeft;
      ctx.fillRect(leftPlateX, plateTop, plateThick, plateBottom - plateTop);

      const plateGradRight = ctx.createLinearGradient(rightPlateX, 0, rightPlateX + plateThick, 0);
      plateGradRight.addColorStop(0, '#64748b');
      plateGradRight.addColorStop(0.5, '#cbd5e1');
      plateGradRight.addColorStop(1, '#475569');
      ctx.fillStyle = plateGradRight;
      ctx.fillRect(rightPlateX, plateTop, plateThick, plateBottom - plateTop);

      // Draw net inward Casimir radiation pressure arrows pushing plates together
      const arrowScale = Math.min(48, Math.max(12, 14 + (1 - fracGap) * 34));
      const drawArrow = (xStart: number, xEnd: number, yPos: number, color: string) => {
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(xStart, yPos);
        ctx.lineTo(xEnd, yPos);
        ctx.stroke();

        const dir = xEnd > xStart ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(xEnd, yPos);
        ctx.lineTo(xEnd - dir * 8, yPos - 5);
        ctx.lineTo(xEnd - dir * 8, yPos + 5);
        ctx.closePath();
        ctx.fill();
      };

      drawArrow(leftPlateX - arrowScale - 6, leftPlateX - 4, h / 2 - 18, '#fbbf24');
      drawArrow(leftPlateX - arrowScale - 6, leftPlateX - 4, h / 2 + 18, '#fbbf24');
      drawArrow(rightPlateX + plateThick + arrowScale + 6, rightPlateX + plateThick + 4, h / 2 - 18, '#fbbf24');
      drawArrow(rightPlateX + plateThick + arrowScale + 6, rightPlateX + plateThick + 4, h / 2 + 18, '#fbbf24');

      // Labels & Gap dimension line
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(gapLeft, plateBottom + 14);
      ctx.lineTo(gapRight, plateBottom + 14);
      ctx.stroke();

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`d = ${distanceUm.toFixed(2)} μm`, centerX, plateBottom + 29);

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('腔內離散駐波 λₙ = 2d/n（長波被邊界切斷）', centerX, 22);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.fillText('板外連續模態', 16, 22);
      ctx.textAlign = 'right';
      ctx.fillText('板外連續模態', w - 16, 22);
      ctx.textAlign = 'left';

      rafId = requestAnimationFrame(drawModes);
    };

    rafId = requestAnimationFrame(drawModes);
    return () => cancelAnimationFrame(rafId);
  }, [distanceUm, showExcludedModes]);

  // Draw Log-Log 1/d^4 Casimir Pressure Curve & Lamoreaux 1997 window
  useEffect(() => {
    const canvas = curveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, w, h);

    const padL = 56;
    const padR = 22;
    const padT = 34;
    const padB = 42;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const dMinLog = Math.log10(0.15);
    const dMaxLog = Math.log10(6.0);
    // Pressure range: at d=0.15 um -> ~2.57 Pa; at d=6 um -> ~1.0e-6 Pa
    const pMinLog = -6.2;
    const pMaxLog = 0.8;

    const xForD = (dUm: number) =>
      padL + ((Math.log10(dUm) - dMinLog) / (dMaxLog - dMinLog)) * plotW;
    const yForP = (pPa: number) => {
      const lg = Math.max(pMinLog, Math.min(pMaxLog, Math.log10(pPa)));
      return padT + plotH - ((lg - pMinLog) / (pMaxLog - pMinLog)) * plotH;
    };

    // Highlight Lamoreaux (1997) measurement range: 0.6 to 6.0 um
    const lamLeft = xForD(0.6);
    const lamRight = xForD(6.0);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
    ctx.fillRect(lamLeft, padT, lamRight - lamLeft, plotH);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(lamLeft, padT, lamRight - lamLeft, plotH);

    ctx.fillStyle = '#6ee7b7';
    ctx.font = '10px monospace';
    ctx.fillText('Lamoreaux (1997) 扭秤量測區間 0.6–6 μm', lamLeft + 6, padT + 14);

    // Grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    [-6, -4, -2, 0].forEach((exp) => {
      const py = yForP(Math.pow(10, exp));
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

    [0.2, 0.6, 1, 2, 6].forEach((dTick) => {
      const px = xForD(dTick);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.beginPath();
      ctx.moveTo(px, padT);
      ctx.lineTo(px, h - padB);
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${dTick}`, px, h - padB + 15);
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

    // Theoretical Casimir curve |P| ~ d^-4
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const lgD = dMinLog + (i / 120) * (dMaxLog - dMinLog);
      const dUm = Math.pow(10, lgD);
      const dM = dUm * 1e-6;
      const pVal = CASIMIR_PREFACTOR / Math.pow(dM, 4);
      const px = xForD(dUm);
      const py = yForP(pVal);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Current operating point marker
    const curX = xForD(distanceUm);
    const curY = yForP(physics.pressurePa);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(curX, padT);
    ctx.lineTo(curX, h - padB);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(curX, curY, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('平行導板卡西米爾壓強 |F/A| ∝ d⁻⁴（雙對數圖）', padL + 4, 18);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('導板間距 d (μm · 對數坐標)', padL + plotW / 2, h - 8);
    ctx.textAlign = 'left';
  }, [distanceUm, physics.pressurePa]);

  const formatSci = (val: number) => {
    if (val >= 0.01 && val < 1000) return val.toFixed(3);
    const exp = Math.floor(Math.log10(val));
    const mant = val / Math.pow(10, exp);
    return `${mant.toFixed(2)}×10^${exp}`;
  };

  return (
    <div className="my-8 w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3 sm:p-5 shadow-2xl">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-700/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-sky-400 animate-pulse" />
            <span className="text-xs font-mono font-semibold uppercase tracking-wider text-sky-300">
              量子電動力學真空效應 · 卡西米爾輻射壓模擬器
            </span>
          </div>
          <h3 className="mt-1 font-serif text-base sm:text-lg font-bold text-slate-100">
            真空零點模態裁切與 1/d⁴ 吸引壓強即時模擬
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            拉近導板間距 d，觀察腔內離散駐波模式被邊界切斷排除，並對照 Lamoreaux（1997）0.6–6 μm 扭秤實測區間
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDistanceUm(0.6)}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
          >
            Lamoreaux 下限 (0.6 μm)
          </button>
          <button
            type="button"
            onClick={() => setDistanceUm(0.2)}
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer"
          >
            奈米暴增區 (0.2 μm)
          </button>
        </div>
      </div>

      {/* Dual Canvas */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={modeCanvasRef} width={540} height={320} className="w-full h-auto block rounded-lg" />
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-1.5">
          <canvas ref={curveCanvasRef} width={540} height={320} className="w-full h-auto block rounded-lg" />
        </div>
      </div>

      {/* Sliders */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">金屬導板間距 d</span>
            <span className="font-mono font-bold text-sky-400 shrink-0">
              {distanceUm.toFixed(2)} μm
            </span>
          </div>
          <input
            type="range"
            min={0.15}
            max={6.0}
            step={0.05}
            value={distanceUm}
            onChange={(e) => setDistanceUm(parseFloat(e.target.value))}
            className="mt-2 w-full accent-sky-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>0.15 μm (強吸引)</span>
            <span className="text-emerald-400">0.6–6 μm 扭秤區間</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-300">平行導板有效面積 A</span>
            <span className="font-mono font-bold text-amber-400 shrink-0">
              {areaMm2.toFixed(1)} mm²
            </span>
          </div>
          <input
            type="range"
            min={0.1}
            max={10.0}
            step={0.1}
            value={areaMm2}
            onChange={(e) => setAreaMm2(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-500 cursor-pointer"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-500">
            <span>0.1 mm² (MEMS 微機電)</span>
            <span>10.0 mm²</span>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">顯示被切斷之長波虛線</span>
            <span className="font-mono text-rose-300">{showExcludedModes ? '開啟' : '隱藏'}</span>
          </div>
          <button
            type="button"
            onClick={() => setShowExcludedModes((v) => !v)}
            className={`mt-2 w-full rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
              showExcludedModes
                ? 'bg-rose-600/80 text-white hover:bg-rose-500'
                : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {showExcludedModes ? '隱藏板內禁止模態 (λ > 2d)' : '顯示板內禁止模態 (λ > 2d)'}
          </button>
          <div className="mt-1 text-[10px] text-slate-500">
            基頻截止波長 λ₁ = 2d = {physics.fundamentalLambdaUm.toFixed(2)} μm
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">平行板卡西米爾壓強 |F/A|</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-sky-400">
            {formatSci(physics.pressurePa)} Pa
          </div>
          <div className="text-[10px] text-slate-500">正比於 d⁻⁴（距離減半，壓強暴增 16 倍）</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">平行導板總吸引力 |F|</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-amber-300">
            {formatSci(physics.forcePlateN)} N
          </div>
          <div className="text-[10px] text-slate-500">面積 A = {areaMm2.toFixed(1)} mm² 條件</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">Lamoreaux 球－板等效引力</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-emerald-400">
            {formatSci(physics.forceSpherePlateN)} N
          </div>
          <div className="text-[10px] text-slate-500">
            {physics.inLamoreauxRange ? '處於 1997 扭秤實測區間內' : '超出 0.6–6 μm 原始區間'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
          <div className="text-[11px] text-slate-400">腔內最大駐波波長 λ₁</div>
          <div className="mt-1 font-mono text-base sm:text-lg font-bold text-purple-300">
            {physics.fundamentalLambdaUm.toFixed(2)} μm
          </div>
          <div className="text-[10px] text-slate-500">超過 λ₁ 之縱向真空電磁模被排除</div>
        </div>
      </div>

      {/* Scientific Caveat Box */}
      <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200/90 space-y-1">
        <div className="font-bold text-amber-300">
          理想導板公式與真實實驗修正說明
        </div>
        <p className="leading-relaxed">
          左側駐波動畫為電磁模態裁切的一維直覺示意；曲線與數值卡片嚴格依據 Casimir（1948）零溫理想完全導板公式 F/A = -π²ℏc / (240 d⁴) 與鄰近力近似（PFA）球－板公式（取 Lamoreaux 經 1998 年勘誤修正之透鏡曲率半徑 R = 12.5 cm）。真實實驗需額外納入真實金屬電漿頻率／有限電導率修正、表面粗糙度，以及微米以上距離（約 ≥ 3 μm）不可忽略的有限溫度熱漲落貢獻與靜電殘餘電位補償。
        </p>
      </div>
    </div>
  );
};
