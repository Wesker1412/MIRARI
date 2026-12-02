import React, { useState, useEffect, useRef, useMemo } from 'react';

/**
 * SolarCoronaAlfvenSimulator
 * 簡化 1D 徑向磁流體模型（Parker 恆溫日冕太陽風加速 + 單極磁通守恆 B ∝ r⁻² + 質量通量守恆 ρ v r² = const）：
 *   - 太陽風速 v_sw(r) 隨徑向距離 r 加速趨近漸近風速
 *   - 阿爾文波速 v_A(r) = B(r) / √(μ₀ ρ(r)) 隨 r 增加而下降
 *   - 阿爾文馬赫數 M_A(r) = v_sw(r) / v_A(r)
 *   - 阿爾文臨界表面呈非球對稱波紋狀（反映日冕冕流帶與低密度通道的徑向起伏）
 * 僅用於呈現亞阿爾文日冕與超阿爾文太陽風分界的定性物理，非三維完整 MHD 數值模擬。
 */

interface RadialSample {
  r: number; // in R_sun
  vSw: number; // km/s
  vA: number; // km/s
  machA: number;
}

const R_MIN = 8;
const R_MAX = 34;

export const SolarCoronaAlfvenSimulator: React.FC = () => {
  const [probeR, setProbeR] = useState<number>(17.2); // 預設位於 18.8 R_sun 臨界表面內側
  const [fieldScale, setFieldScale] = useState<number>(1.0); // 相對基準磁場強度 B / B_ref
  const [densityScale, setDensityScale] = useState<number>(1.0); // 相對基準電漿密度 n / n_ref
  const [switchbackAmp, setSwitchbackAmp] = useState<number>(0.65); // 磁力線折返幅度
  const [isAutoOrbit, setIsAutoOrbit] = useState<boolean>(true);

  const coronaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const profileCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<number>(0);

  // 徑向太陽風與阿爾文波速簡化物理剖面
  const evalAtR = useMemo(() => {
    return (r: number, thetaRad = 0) => {
      // 太陽風加速剖面（類 Parker 跨音速加速：在 5-30 R_sun 間從 ~160 km/s 加速到 ~430 km/s）
      const vSw = 450 * (1 - 0.78 * Math.exp(-(r - 4.5) / 11.5));

      // 日冕非均勻波紋調制（冕流帶密度較高、低密度磁通通道密度較低）
      const streamerMod = 1 + 0.24 * Math.cos(3 * thetaRad + 0.5) + 0.14 * Math.sin(5 * thetaRad);
      const effectiveDensity = densityScale * streamerMod;

      // 由質量通量守恆 ρ v_sw r² = const 與磁通守恆 B r² = const，推得 v_A ∝ B / √ρ ∝ (1 / r) * √(v_sw / n_eff)
      // 校準參數使 fieldScale=1, densityScale=1, theta=0 時 M_A = 1 落在 ~18.8 R_sun（呼應 PSP 第八次飛掠觀測）
      const vA =
        (338 * fieldScale / Math.sqrt(Math.max(0.25, effectiveDensity))) *
        Math.pow(18.8 / r, 1.0) *
        Math.sqrt(vSw / 322);

      const machA = vSw / Math.max(1e-6, vA);
      return { vSw, vA, machA };
    };
  }, [fieldScale, densityScale]);

  // 計算沿探測器方位角 (theta = 0) 的完整徑向剖面與臨界半徑 r_A
  const radialProfile = useMemo(() => {
    const samples: RadialSample[] = [];
    let rAlfven = R_MAX;
    let found = false;

    for (let i = 0; i <= 130; i++) {
      const r = R_MIN + (i / 130) * (R_MAX - R_MIN);
      const { vSw, vA, machA } = evalAtR(r, 0);
      samples.push({ r, vSw, vA, machA });
      if (!found && machA >= 1.0) {
        if (i > 0) {
          const prev = samples[i - 1];
          const frac = (1.0 - prev.machA) / Math.max(1e-6, machA - prev.machA);
          rAlfven = prev.r + frac * (r - prev.r);
        } else {
          rAlfven = r;
        }
        found = true;
      }
    }
    return { samples, rAlfven };
  }, [evalAtR]);

  const currentTelemetry = useMemo(() => {
    const { vSw, vA, machA } = evalAtR(probeR, 0);
    const isSubAlfvenic = machA < 1.0;
    const ramToMagRatio = machA * machA; // ρ v² / (B² / μ₀) = M_A²
    return { vSw, vA, machA, isSubAlfvenic, ramToMagRatio };
  }, [evalAtR, probeR]);

  // 自動軌道動畫（在 11 R_sun 到 28 R_sun 間週期性掠過阿爾文表面）
  useEffect(() => {
    if (!isAutoOrbit) return;
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      phaseRef.current += dt * 0.72;
      const nextR = 19.5 - 7.5 * Math.cos(phaseRef.current);
      setProbeR(Number(nextR.toFixed(2)));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isAutoOrbit]);

  // 繪製面板一：日冕徑向分層與波紋狀阿爾文臨界表面
  useEffect(() => {
    const canvas = coronaCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const cssW = 460;
    const cssH = 310;
    if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
      canvas.width = cssW * dpr;
      canvas.height = cssH * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 深空背景
    ctx.fillStyle = '#050814';
    ctx.fillRect(0, 0, cssW, cssH);

    // 將太陽中心置於左側，方便右側呈現 8~34 R_sun 徑向穿越空間
    const sunX = 48;
    const sunY = cssH / 2;
    const scalePxPerRsun = (cssW - sunX - 24) / R_MAX; // ~11.4 px / R_sun

    // 繪製日冕背景同心參考圓環 (10, 20, 30 R_sun)
    [10, 20, 30].forEach((rVal) => {
      const radPx = rVal * scalePxPerRsun;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(sunX, sunY, radPx, -Math.PI * 0.48, Math.PI * 0.48);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${rVal} R☉`, sunX + radPx, cssH - 12);
    });

    // 計算並填充亞阿爾文磁壓主導日冕區域 (M_A < 1)
    const boundaryPts: Array<{ x: number; y: number; r: number }> = [];
    const angleSteps = 90;
    for (let i = 0; i <= angleSteps; i++) {
      const theta = -Math.PI * 0.48 + (i / angleSteps) * (Math.PI * 0.96);
      // 數值求解當前方位角 theta 的 M_A(r, theta) = 1 交點
      let rCross = 18.8;
      let lo = 6;
      let hi = 36;
      for (let iter = 0; iter < 14; iter++) {
        const mid = 0.5 * (lo + hi);
        if (evalAtR(mid, theta).machA < 1.0) lo = mid;
        else hi = mid;
      }
      rCross = 0.5 * (lo + hi);
      const radPx = rCross * scalePxPerRsun;
      boundaryPts.push({
        x: sunX + radPx * Math.cos(theta),
        y: sunY + radPx * Math.sin(theta),
        r: rCross,
      });
    }

    // 亞阿爾文磁化日冕半透明填充
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(sunX, sunY);
    boundaryPts.forEach((pt) => ctx.lineTo(pt.x, pt.y));
    ctx.closePath();
    const coronaGrad = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 260);
    coronaGrad.addColorStop(0, 'rgba(251, 146, 60, 0.42)');
    coronaGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.16)');
    coronaGrad.addColorStop(1, 'rgba(56, 189, 248, 0.05)');
    ctx.fillStyle = coronaGrad;
    ctx.fill();
    ctx.restore();

    // 繪製開放磁力線與折返（Switchbacks）特徵
    const fieldAngles = [-0.58, -0.35, -0.14, 0.0, 0.18, 0.4, 0.6];
    const tAnim = phaseRef.current;

    fieldAngles.forEach((baseTheta, idx) => {
      ctx.beginPath();
      const isCentral = idx === 3;
      ctx.strokeStyle = isCentral
        ? 'rgba(250, 204, 21, 0.72)'
        : 'rgba(125, 211, 252, 0.35)';
      ctx.lineWidth = isCentral ? 1.6 : 1.1;

      const steps = 65;
      for (let s = 0; s <= steps; s++) {
        const r = 2.0 + (s / steps) * (R_MAX - 1.5);
        const { machA } = evalAtR(r, baseTheta);
        // 帕克螺旋微彎 + 超阿爾文區域的 S 型磁力線折返 (Switchbacks)
        const parkerLag = 0.008 * r;
        const switchbackZone = Math.max(0, Math.min(1, (machA - 0.85) * 1.4));
        const sbPhase = r * 0.65 - tAnim * 2.2 + idx * 1.3;
        const kink =
          switchbackAmp *
          switchbackZone *
          0.11 *
          Math.sin(sbPhase) *
          Math.exp(-Math.pow(Math.sin(sbPhase * 0.5), 2));

        const theta = baseTheta - parkerLag + kink;
        const rDisplay = r + switchbackAmp * switchbackZone * 1.15 * Math.cos(sbPhase);
        const px = sunX + rDisplay * scalePxPerRsun * Math.cos(theta);
        const py = sunY + rDisplay * scalePxPerRsun * Math.sin(theta);

        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    });

    // 繪製波紋狀阿爾文臨界表面 (M_A = 1)
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.shadowColor = 'rgba(56, 189, 248, 0.75)';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    boundaryPts.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    ctx.restore();

    // 標註阿爾文臨界表面
    const labelIdx = 18;
    if (boundaryPts[labelIdx]) {
      ctx.fillStyle = '#7dd3fc';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        `阿爾文臨界表面 (M_A = 1)`,
        Math.min(cssW - 150, boundaryPts[labelIdx].x + 8),
        Math.max(24, boundaryPts[labelIdx].y - 10)
      );
    }

    // 繪製太陽本體 (1 R_sun，比例略放大以便可視化光球與日冕輝光)
    const sunRadiusPx = 14;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 34);
    sunGlow.addColorStop(0, '#fffbeb');
    sunGlow.addColorStop(0.4, '#f59e0b');
    sunGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunRadiusPx, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fef3c7';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('太陽', sunX, sunY + 30);

    // 繪製帕克太陽探測器 (PSP) 位置與阿爾文波通訊圓錐意象
    const pspX = sunX + probeR * scalePxPerRsun;
    const pspY = sunY;
    const { isSubAlfvenic } = currentTelemetry;

    // 畫出從 PSP 發出的阿爾文波前：若 M_A < 1，波前能往太陽方向回傳；若 M_A > 1，波前被太陽風吹向下游
    ctx.save();
    const waveR = 18;
    const driftPx = currentTelemetry.machA * 12;
    ctx.strokeStyle = isSubAlfvenic ? 'rgba(52, 211, 153, 0.7)' : 'rgba(251, 113, 133, 0.7)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(pspX + driftPx, pspY, waveR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // PSP 隔熱盾與本體
    ctx.save();
    ctx.translate(pspX, pspY);
    // 防護罩 (面向太陽左側)
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-5, -8, 3, 16);
    // 探測器主體
    ctx.fillStyle = isSubAlfvenic ? '#34d399' : '#fb7185';
    ctx.beginPath();
    ctx.moveTo(-2, -5);
    ctx.lineTo(9, 0);
    ctx.lineTo(-2, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = isSubAlfvenic ? '#6ee7b7' : '#fda4af';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`PSP (${probeR.toFixed(1)} R☉)`, pspX, pspY - 24);

    // 區域文字標籤
    ctx.font = '10.5px sans-serif';
    ctx.fillStyle = '#7dd3fc';
    ctx.textAlign = 'left';
    ctx.fillText('亞阿爾文區 (磁壓主導)', 14, 20);
    ctx.fillStyle = '#fda4af';
    ctx.textAlign = 'right';
    ctx.fillText('超阿爾文太陽風 (流體動壓主導)', cssW - 14, 20);
  }, [probeR, fieldScale, densityScale, switchbackAmp, evalAtR, currentTelemetry]);

  // 繪製面板二：徑向速度 v_sw(r)、v_A(r) 與馬赫數 M_A(r) 剖面圖
  useEffect(() => {
    const canvas = profileCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const cssW = 460;
    const cssH = 310;
    if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
      canvas.width = cssW * dpr;
      canvas.height = cssH * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#050814';
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 48;
    const padR = 44;
    const padT = 32;
    const padB = 34;
    const plotW = cssW - padL - padR;
    const plotH = cssH - padT - padB;

    const vMax = 900; // km/s
    const mMax = 3.0; // M_A

    const xOf = (r: number) => padL + ((r - R_MIN) / (R_MAX - R_MIN)) * plotW;
    const yOfV = (v: number) => padT + plotH * (1 - Math.min(vMax, Math.max(0, v)) / vMax);
    const yOfM = (m: number) => padT + plotH * (1 - Math.min(mMax, Math.max(0, m)) / mMax);

    // 水平格線
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    [0, 300, 600, 900].forEach((vTick) => {
      const y = yOfV(vTick);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(cssW - padR, y);
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${vTick}`, padL - 6, y + 3);
    });

    // 右軸 M_A = 1 基準線
    const yMach1 = yOfM(1.0);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, yMach1);
    ctx.lineTo(cssW - padR, yMach1);
    ctx.stroke();
    ctx.setLineDash([]);

    [0, 1, 2, 3].forEach((mTick) => {
      const y = yOfM(mTick);
      ctx.fillStyle = mTick === 1 ? '#38bdf8' : '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${mTick}.0`, cssW - padR + 6, y + 3);
    });

    const { samples, rAlfven } = radialProfile;

    // 標出亞阿爾文區域背景色帶
    const xCrit = Math.max(padL, Math.min(cssW - padR, xOf(rAlfven)));
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.fillRect(padL, padT, xCrit - padL, plotH);

    // 繪製 v_sw(r) 曲線 (橘金)
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    samples.forEach((s, idx) => {
      const x = xOf(s.r);
      const y = yOfV(s.vSw);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // 繪製 v_A(r) 曲線 (天藍)
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    samples.forEach((s, idx) => {
      const x = xOf(s.r);
      const y = yOfV(s.vA);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // 繪製 M_A(r) 曲線 (翡翠綠虛實線)
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    samples.forEach((s, idx) => {
      const x = xOf(s.r);
      const y = yOfM(s.machA);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // 標示 r_A 臨界交叉點
    if (rAlfven >= R_MIN && rAlfven <= R_MAX) {
      const crossV = evalAtR(rAlfven, 0).vSw;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(xCrit, yOfV(crossV), 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#7dd3fc';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`r_A ≈ ${rAlfven.toFixed(1)} R☉`, xCrit, padT + 14);
    }

    // 繪製 PSP 當前徑向垂直游標
    const xProbe = xOf(probeR);
    ctx.strokeStyle = currentTelemetry.isSubAlfvenic ? '#34d399' : '#fb7185';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(xProbe, padT);
    ctx.lineTo(xProbe, padT + plotH);
    ctx.stroke();

    ctx.fillStyle = currentTelemetry.isSubAlfvenic ? '#34d399' : '#fb7185';
    ctx.beginPath();
    ctx.arc(xProbe, yOfM(currentTelemetry.machA), 4.5, 0, Math.PI * 2);
    ctx.fill();

    // 軸標籤與圖例
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('速度 (km/s)', 8, 18);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#34d399';
    ctx.fillText('M_A = v_sw / v_A', cssW - 8, 18);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    [10, 15, 20, 25, 30].forEach((rTick) => {
      ctx.fillText(`${rTick}`, xOf(rTick), padT + plotH + 14);
    });
    ctx.fillText('日心徑向距離 r (太陽半徑 R☉)', padL + plotW / 2, cssH - 6);

    // 右上簡潔圖例
    ctx.textAlign = 'left';
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('— 太陽風速 v_sw', padL + 8, padT + 14);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('— 阿爾文波速 v_A', padL + 8, padT + 28);
    ctx.fillStyle = '#34d399';
    ctx.fillText('— 阿爾文馬赫數 M_A', padL + 8, padT + 42);
  }, [probeR, radialProfile, evalAtR, currentTelemetry]);

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* 標題列 */}
      <div className="flex flex-col gap-2 border-b border-slate-700/80 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="text-base sm:text-lg font-bold tracking-wide text-sky-300">
            帕克太陽探測器：日冕阿爾文臨界表面與馬赫數剖面模擬器
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            模擬日心距 8–34 R☉ 的太陽風加速、波紋狀臨界表面穿越與磁力線折返（Switchbacks）特徵變化
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              currentTelemetry.isSubAlfvenic
                ? 'border-emerald-500/40 bg-emerald-950/70 text-emerald-300'
                : 'border-rose-500/40 bg-rose-950/70 text-rose-300'
            }`}
          >
            {currentTelemetry.isSubAlfvenic ? '亞阿爾文日冕 (M_A < 1)' : '超阿爾文太陽風 (M_A > 1)'}
          </span>
          <button
            type="button"
            onClick={() => setIsAutoOrbit((v) => !v)}
            className="rounded-lg bg-sky-600 px-3 py-1 text-xs font-semibold text-white hover:bg-sky-500"
          >
            {isAutoOrbit ? '暫停掠日' : '自動掠日'}
          </button>
        </div>
      </div>

      {/* 雙 Canvas 面板 */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/80 p-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-bold text-amber-300">日冕切面與阿爾文波紋邊界</span>
            <span className="font-mono text-[11px] text-slate-400">
              臨界交點 r_A ≈ {radialProfile.rAlfven.toFixed(1)} R☉
            </span>
          </div>
          <div className="min-w-0 overflow-hidden rounded-lg border border-slate-800/80 bg-slate-950">
            <canvas ref={coronaCanvasRef} className="block w-full h-auto" />
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/80 p-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-bold text-sky-300">徑向速度與馬赫數剖面 (θ = 0°)</span>
            <span className="font-mono text-[11px] text-slate-400">
              v_A = B / √(μ₀ρ)
            </span>
          </div>
          <div className="min-w-0 overflow-hidden rounded-lg border border-slate-800/80 bg-slate-950">
            <canvas ref={profileCanvasRef} className="block w-full h-auto" />
          </div>
        </div>
      </div>

      {/* 遙測數值面板 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] text-slate-400">日心徑向距離 r</div>
          <div className="mt-0.5 font-mono text-base sm:text-lg font-bold text-amber-300">
            {probeR.toFixed(1)} R☉
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] text-slate-400">太陽風速 / 阿爾文波速</div>
          <div className="mt-0.5 font-mono text-sm sm:text-base font-bold text-sky-300">
            {Math.round(currentTelemetry.vSw)} / {Math.round(currentTelemetry.vA)} km/s
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] text-slate-400">阿爾文馬赫數 M_A</div>
          <div
            className={`mt-0.5 font-mono text-base sm:text-lg font-bold ${
              currentTelemetry.isSubAlfvenic ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {currentTelemetry.machA.toFixed(2)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] text-slate-400">動壓 / 磁壓比 (M_A²)</div>
          <div className="mt-0.5 font-mono text-base sm:text-lg font-bold text-purple-300">
            {currentTelemetry.ramToMagRatio.toFixed(2)}
          </div>
        </div>
      </div>

      {/* 控制滑桿 */}
      <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="min-w-0">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>探測器日心距 r</span>
            <span className="font-mono font-bold text-amber-300">{probeR.toFixed(1)} R☉</span>
          </div>
          <input
            type="range"
            min={9}
            max={32}
            step={0.2}
            value={probeR}
            onChange={(e) => {
              setIsAutoOrbit(false);
              setProbeR(parseFloat(e.target.value));
            }}
            className="mt-2 w-full accent-amber-400"
          />
          <div className="mt-1 text-[11px] text-slate-400">PSP 第 8 次飛掠於 18.8 R☉ 進入日冕</div>
        </div>

        <div className="min-w-0">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>日冕磁場強度倍率</span>
            <span className="font-mono font-bold text-sky-300">{fieldScale.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.6}
            max={1.5}
            step={0.05}
            value={fieldScale}
            onChange={(e) => setFieldScale(parseFloat(e.target.value))}
            className="mt-2 w-full accent-sky-400"
          />
          <div className="mt-1 text-[11px] text-slate-400">磁場越強，v_A 越高，臨界表面向外推展</div>
        </div>

        <div className="min-w-0">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>日冕電漿密度倍率</span>
            <span className="font-mono font-bold text-emerald-300">{densityScale.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={1.8}
            step={0.05}
            value={densityScale}
            onChange={(e) => setDensityScale(parseFloat(e.target.value))}
            className="mt-2 w-full accent-emerald-400"
          />
          <div className="mt-1 text-[11px] text-slate-400">低密度磁通通道會讓 r_A 局部向外凸起</div>
        </div>

        <div className="min-w-0">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>磁力線折返幅度</span>
            <span className="font-mono font-bold text-purple-300">{(switchbackAmp * 100).toFixed(0)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={switchbackAmp}
            onChange={(e) => setSwitchbackAmp(parseFloat(e.target.value))}
            className="mt-2 w-full accent-purple-400"
          />
          <div className="mt-1 text-[11px] text-slate-400">越過表面後 Switchbacks S 型反轉顯著增強</div>
        </div>
      </div>

      {/* 模型簡化邊界 */}
      <div className="mt-4 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-400">
        <span className="font-semibold text-slate-300">模型簡化邊界：</span>
        本模擬器採用簡化一維徑向穩定太陽風剖面與磁通／質量通量守恆（B ∝ r⁻²、ρ·v_sw·r² = const）近似計算阿爾文波速 v_A(r)，並以角向餘弦調制示意冕流帶造成的表面波紋與低密度通道局部凸起；實際日冕包含多溫度雙流體效應、非徑向磁通管膨脹與瞬態日冕物質拋射（CME），因此數值僅用於呈現 M_A = 1 物理分界機制，非實際遙測反演。
      </div>
    </div>
  );
};
