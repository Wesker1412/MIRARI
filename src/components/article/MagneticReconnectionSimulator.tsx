import React, { useState, useEffect, useRef, useMemo } from 'react';

/**
 * MagneticReconnectionSimulator
 * 對比三種磁重聯定常標度模型：
 *   1. Sweet–Parker 電阻性狹長電流片：v_in / v_A = S^(-1/2), δ / L = S^(-1/2)
 *   2. Petschek 慢震波 X 點模型：v_in / v_A ≈ π / (8 ln S)
 *   3. 霍爾無碰撞 X 點（當 δ_SP < d_i 時離子與電子解耦，形成四極離面磁場 B_z，速率躍升至 ~0.1 v_A）
 * 僅呈現二維穩態標度關係與拓樸流場特徵，未含高 S 撕裂不穩定性（Plasmoid Instability）與三維導引場效應。
 */

type ReconnectionMode = 'sweet_parker' | 'petschek' | 'hall';

interface TracerParticle {
  x: number; // -1 to 1
  y: number; // -1 to 1
  quadrant: number; // 0: top, 1: bottom
  phase: number;
}

const createInitialParticles = (): TracerParticle[] => {
  const list: TracerParticle[] = [];
  for (let i = 0; i < 44; i++) {
    const q = i % 2;
    list.push({
      x: ((i * 37) % 100) / 100 * 0.9 - 0.45,
      y: (q === 0 ? 1 : -1) * (0.12 + ((i * 53) % 85) / 100 * 0.78),
      quadrant: q,
      phase: (i * 0.27) % 1,
    });
  }
  return list;
};

export const MagneticReconnectionSimulator: React.FC = () => {
  const [logS, setLogS] = useState<number>(8.0); // Lundquist number S = 10^logS (2 to 12)
  const [diOverL, setDiOverL] = useState<number>(0.02); // 歸一化離子慣性尺度 d_i / L
  const [mode, setMode] = useState<ReconnectionMode>('sweet_parker');
  const [isRunning, setIsRunning] = useState<boolean>(true);

  const topoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scaleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<TracerParticle[]>(createInitialParticles());
  const timeRef = useRef<number>(0);

  // 計算當前參數下的物理標度數值
  const metrics = useMemo(() => {
    const S = Math.pow(10, logS);
    const deltaSP = 1 / Math.sqrt(S); // δ_SP / L = S^(-1/2)
    const rateSP = deltaSP; // v_in / v_A = S^(-1/2)
    const ratePetschek = Math.min(0.18, Math.PI / (8 * Math.log(S)));
    const isHallTriggered = deltaSP < diOverL;
    // 在 Hall 模式中，當電流片壓縮至離子慣性尺度 d_i 以下時跳變為無碰撞快速重聯 (~0.1 v_A)，否則仍受電阻性 Sweet-Parker 限制
    const rateHall = isHallTriggered
      ? 0.085 + 0.025 * Math.min(1, (diOverL - deltaSP) / Math.max(0.005, diOverL))
      : rateSP;

    const activeRate =
      mode === 'sweet_parker'
        ? rateSP
        : mode === 'petschek'
        ? ratePetschek
        : rateHall;

    const aspectRatio =
      mode === 'sweet_parker'
        ? deltaSP
        : mode === 'petschek'
        ? Math.max(0.06, Math.min(0.28, ratePetschek * 1.4))
        : isHallTriggered
        ? Math.max(0.08, diOverL * 1.6)
        : deltaSP;

    // 特徵磁能消耗時標 τ_rec / τ_A = (v_A / v_in) = 1 / activeRate
    const tauRecOverTauA = 1 / Math.max(1e-9, activeRate);

    return {
      S,
      deltaSP,
      rateSP,
      ratePetschek,
      rateHall,
      activeRate,
      aspectRatio,
      isHallTriggered,
      tauRecOverTauA,
    };
  }, [logS, diOverL, mode]);

  // 動畫主迴圈：更新電漿示蹤粒子並重繪拓樸畫布
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const drawTopology = (dt: number) => {
      const canvas = topoCanvasRef.current;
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

      const cx = cssW / 2;
      const cy = cssH / 2;
      const halfW = cssW * 0.44;
      const halfH = cssH * 0.41;

      // 1. 繪製擴散區與特殊物理結構（四極霍爾磁場 / Petschek 慢震波 / Sweet-Parker 電流片）
      if (mode === 'hall' && metrics.isHallTriggered) {
        // 四極離面霍爾磁場 B_z（四象限交替出/入紙面極性）
        const lobeRx = Math.max(42, Math.min(92, 36 + diOverL * 520));
        const lobeRy = Math.max(24, Math.min(54, 20 + diOverL * 290));
        const quads = [
          { dx: 1, dy: -1, color: 'rgba(244, 63, 94, 0.28)', label: '+B_z ⊙', textCol: '#fda4af' },
          { dx: -1, dy: -1, color: 'rgba(56, 189, 248, 0.28)', label: '-B_z ⊗', textCol: '#7dd3fc' },
          { dx: -1, dy: 1, color: 'rgba(244, 63, 94, 0.28)', label: '+B_z ⊙', textCol: '#fda4af' },
          { dx: 1, dy: 1, color: 'rgba(56, 189, 248, 0.28)', label: '-B_z ⊗', textCol: '#7dd3fc' },
        ];
        quads.forEach((q) => {
          const lx = cx + q.dx * lobeRx * 0.68;
          const ly = cy + q.dy * lobeRy * 0.68;
          const grad = ctx.createRadialGradient(lx, ly, 2, lx, ly, lobeRx * 0.72);
          grad.addColorStop(0, q.color);
          grad.addColorStop(1, 'rgba(5, 8, 20, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(lx, ly, lobeRx * 0.72, lobeRy * 0.65, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = q.textCol;
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(q.label, lx, ly + 3);
        });

        // 離子擴散區框 (d_i) 與電子擴散區 (d_e)
        const boxW = Math.max(38, Math.min(110, 32 + diOverL * 600));
        const boxH = Math.max(22, Math.min(56, 16 + diOverL * 280));
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.75)';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.4;
        ctx.strokeRect(cx - boxW, cy - boxH, boxW * 2, boxH * 2);
        ctx.setLineDash([]);

        ctx.fillStyle = '#d8b4fe';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('離子解耦區 (d_i)', cx - boxW + 4, cy - boxH - 5);

        // 內層電子擴散點
        ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
        ctx.fillRect(cx - 10, cy - 3, 20, 6);
      } else if (mode === 'petschek') {
        // Petschek 四道駐定慢模式震波楔形邊界
        const shockSlope = 0.25 + Math.min(0.28, metrics.ratePetschek * 1.3);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.11)';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx - halfW, cy - halfW * shockSlope);
        ctx.lineTo(cx - halfW, cy + halfW * shockSlope);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + halfW, cy - halfW * shockSlope);
        ctx.lineTo(cx + halfW, cy + halfW * shockSlope);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.6;
        [
          [-1, -1],
          [-1, 1],
          [1, -1],
          [1, 1],
        ].forEach(([sx, sy]) => {
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + sx * halfW, cy + sy * halfW * shockSlope);
          ctx.stroke();
        });
        ctx.setLineDash([]);

        ctx.fillStyle = '#fcd34d';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText('Petschek 慢模式震波', cx + halfW - 6, cy - halfW * shockSlope - 6);

        // 短小中心擴散區
        ctx.fillStyle = 'rgba(244, 63, 94, 0.8)';
        ctx.fillRect(cx - 14, cy - 5, 28, 10);
      } else {
        // Sweet-Parker 狹長電流片（隨 logS 增加越拉越長、越壓越薄）
        const sheetHalfLen = Math.min(halfW * 0.88, 65 + (logS - 2) * 12);
        const sheetHalfThick = Math.max(2.2, 22 * Math.pow(10, -(logS - 2) * 0.16));

        const sheetGrad = ctx.createLinearGradient(cx, cy - sheetHalfThick * 2, cx, cy + sheetHalfThick * 2);
        sheetGrad.addColorStop(0, 'rgba(244, 63, 94, 0)');
        sheetGrad.addColorStop(0.5, 'rgba(244, 63, 94, 0.78)');
        sheetGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
        ctx.fillStyle = sheetGrad;
        ctx.fillRect(cx - sheetHalfLen, cy - sheetHalfThick * 2, sheetHalfLen * 2, sheetHalfThick * 4);

        ctx.strokeStyle = '#fb7185';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(cx - sheetHalfLen, cy - sheetHalfThick, sheetHalfLen * 2, sheetHalfThick * 2);

        ctx.fillStyle = '#fda4af';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`Sweet–Parker 狹長電流片 (δ/L = ${metrics.deltaSP.toExponential(1)})`, cx, cy - sheetHalfThick - 8);
      }

      // 2. 繪製磁力線拓樸（上方 +B₀ 向右、下方 -B₀ 向左、兩側彈射出流）
      const tAnim = timeRef.current;
      const numFieldLines = 5;

      // 入流區雙曲彎折磁力線
      for (let i = 1; i <= numFieldLines; i++) {
        const frac = i / numFieldLines;
        const yBase = 14 + frac * (halfH - 18);
        const pinch = mode === 'sweet_parker' ? 0.35 : 0.72;
        const curveDip = (1 - frac) * (mode === 'sweet_parker' ? 10 : 28) * pinch;

        // 上半部 +B₀ (向右)
        ctx.strokeStyle = i === 1 ? '#38bdf8' : 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = i === 1 ? 1.8 : 1.1;
        ctx.beginPath();
        ctx.moveTo(cx - halfW, cy - yBase);
        ctx.quadraticCurveTo(cx, cy - yBase + curveDip, cx + halfW, cy - yBase);
        ctx.stroke();

        // 下半部 -B₀ (向左)
        ctx.strokeStyle = i === 1 ? '#34d399' : 'rgba(52, 211, 153, 0.45)';
        ctx.beginPath();
        ctx.moveTo(cx + halfW, cy + yBase);
        ctx.quadraticCurveTo(cx, cy + yBase - curveDip, cx - halfW, cy + yBase);
        ctx.stroke();
      }

      // 分界線 (Separatrices) 與已重聯向外彈射的 U 型磁力線
      const openingFactor =
        mode === 'sweet_parker'
          ? Math.max(0.08, 0.25 - (logS - 2) * 0.015)
          : mode === 'petschek'
          ? 0.42
          : metrics.isHallTriggered
          ? 0.48
          : 0.14;

      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - halfW, cy - halfW * openingFactor);
      ctx.lineTo(cx + halfW, cy + halfW * openingFactor);
      ctx.moveTo(cx - halfW, cy + halfW * openingFactor);
      ctx.lineTo(cx + halfW, cy - halfW * openingFactor);
      ctx.stroke();

      // 向左右噴射的已重聯彈弓磁力線 (Slingshot Field Lines)
      for (let k = 0; k < 3; k++) {
        const drift = ((tAnim * (0.4 + metrics.activeRate * 2.5) + k / 3) % 1);
        const xApex = 22 + drift * (halfW - 30);
        const ySpan = xApex * openingFactor * 1.15;

        ctx.strokeStyle = `rgba(251, 191, 36, ${0.85 * (1 - drift * 0.7)})`;
        ctx.lineWidth = 1.6;
        // 右側彈射弧
        ctx.beginPath();
        ctx.moveTo(cx + halfW, cy - ySpan * 1.35);
        ctx.quadraticCurveTo(cx + xApex * 0.7, cy, cx + halfW, cy + ySpan * 1.35);
        ctx.stroke();
        // 左側彈射弧
        ctx.beginPath();
        ctx.moveTo(cx - halfW, cy - ySpan * 1.35);
        ctx.quadraticCurveTo(cx - xApex * 0.7, cy, cx - halfW, cy + ySpan * 1.35);
        ctx.stroke();
      }

      // 3. 更新並繪製電漿示蹤粒子（垂直緩慢入流 v_in -> 水平高速噴流 v_out ≈ v_A）
      const visualInflowSpeed = Math.max(0.035, Math.min(0.65, 0.04 + Math.pow(metrics.activeRate, 0.35) * 0.75));
      const visualOutflowSpeed = 1.35;

      particlesRef.current.forEach((p) => {
        if (isRunning && dt > 0) {
          const absY = Math.abs(p.y);
          const absX = Math.abs(p.x);
          if (absY > 0.09 && absX < 0.35) {
            // 垂直入流
            p.y += (p.y > 0 ? -1 : 1) * visualInflowSpeed * dt;
            p.x += (p.x >= 0 ? 1 : -1) * 0.12 * dt;
          } else {
            // 進入重聯噴流區，沿水平 ±x 方向以阿爾文波速 v_A 噴出
            const dirX = p.x >= 0 ? 1 : -1;
            p.x += dirX * visualOutflowSpeed * dt;
            p.y *= Math.max(0, 1 - 1.8 * dt);
          }

          // 出界重置回上下入流邊界
          if (Math.abs(p.x) > 0.96) {
            p.y = (p.quadrant === 0 ? 1 : -1) * (0.68 + ((p.phase * 17) % 0.25));
            p.x = ((p.phase * 2 - 1) * 0.38);
            p.phase = (p.phase + 0.37) % 1;
          }
        }

        const px = cx + p.x * halfW;
        const py = cy - p.y * halfH;
        const inJet = Math.abs(p.y) <= 0.16 && Math.abs(p.x) >= 0.1;

        ctx.fillStyle = inJet ? '#fbbf24' : '#93c5fd';
        ctx.beginPath();
        ctx.arc(px, py, inJet ? 2.8 : 2.1, 0, Math.PI * 2);
        ctx.fill();
      });

      // 4. 磁場方向與出流箭頭標註
      ctx.fillStyle = '#7dd3fc';
      ctx.font = 'bold 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('+B₀ ──▶   入流 v_in ↓', cx, 18);

      ctx.fillStyle = '#6ee7b7';
      ctx.fillText('◀── -B₀   入流 v_in ↑', cx, cssH - 10);

      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 10.5px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('◀═ 噴流 v_A', 10, cy - 10);
      ctx.textAlign = 'right';
      ctx.fillText('噴流 v_A ═▶', cssW - 10, cy - 10);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      if (isRunning) {
        timeRef.current += dt;
      }
      drawTopology(dt);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [logS, diOverL, mode, isRunning, metrics]);

  // 繪製面板二：重聯速率 v_in / v_A 對蘭德奎斯特數 log10(S) 雙對數標度曲線
  useEffect(() => {
    const canvas = scaleCanvasRef.current;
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

    const padL = 54;
    const padR = 20;
    const padT = 32;
    const padB = 36;
    const plotW = cssW - padL - padR;
    const plotH = cssH - padT - padB;

    const sMin = 2;
    const sMax = 12;
    const yLogMin = -6.5;
    const yLogMax = -0.3;

    const xOfLogS = (ls: number) => padL + ((ls - sMin) / (sMax - sMin)) * plotW;
    const yOfLogRate = (lr: number) =>
      padT + plotH * (1 - (Math.max(yLogMin, Math.min(yLogMax, lr)) - yLogMin) / (yLogMax - yLogMin));

    // 日冕閃焰觀測速率帶 (v_in / v_A ~ 0.01 - 0.1)
    const yBandTop = yOfLogRate(-1.0);
    const yBandBot = yOfLogRate(-2.0);
    ctx.fillStyle = 'rgba(52, 211, 153, 0.10)';
    ctx.fillRect(padL, yBandTop, plotW, yBandBot - yBandTop);
    ctx.fillStyle = '#6ee7b7';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('太陽閃焰觀測快重聯區 (0.01–0.1 v_A)', cssW - padR - 4, yBandTop + 12);

    // 水平與垂直格線
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    [-6, -5, -4, -3, -2, -1].forEach((yr) => {
      const y = yOfLogRate(yr);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(cssW - padR, y);
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`10^${yr}`, padL - 6, y + 3);
    });

    [2, 4, 6, 8, 10, 12].forEach((xr) => {
      const x = xOfLogS(xr);
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`10^${xr}`, x, padT + plotH + 14);
    });

    // 1. Sweet–Parker 曲線 (v_in/v_A = S^-0.5)
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = mode === 'sweet_parker' ? 2.6 : 1.5;
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) {
      const ls = sMin + (i / 100) * (sMax - sMin);
      const lr = -0.5 * ls;
      const x = xOfLogS(ls);
      const y = yOfLogRate(lr);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 2. Petschek 曲線 (π / (8 ln S))
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = mode === 'petschek' ? 2.6 : 1.5;
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) {
      const ls = sMin + (i / 100) * (sMax - sMin);
      const Sval = Math.pow(10, ls);
      const rVal = Math.min(0.18, Math.PI / (8 * Math.log(Sval)));
      const x = xOfLogS(ls);
      const y = yOfLogRate(Math.log10(rVal));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 3. Hall 無碰撞轉折曲線 (當 S^-0.5 < d_i/L 時跳升至 ~0.1)
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = mode === 'hall' ? 2.6 : 1.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) {
      const ls = sMin + (i / 100) * (sMax - sMin);
      const dSP = Math.pow(10, -0.5 * ls);
      const rHall = dSP < diOverL ? 0.095 : dSP;
      const x = xOfLogS(ls);
      const y = yOfLogRate(Math.log10(rHall));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // 標示當前作業點
    const curX = xOfLogS(logS);
    const curY = yOfLogRate(Math.log10(metrics.activeRate));
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.beginPath();
    ctx.moveTo(curX, padT);
    ctx.lineTo(curX, padT + plotH);
    ctx.stroke();

    const dotCol =
      mode === 'sweet_parker' ? '#fb7185' : mode === 'petschek' ? '#fbbf24' : '#c084fc';
    ctx.fillStyle = dotCol;
    ctx.beginPath();
    ctx.arc(curX, curY, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 軸標題與圖例
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('無因次重聯速率 v_in / v_A', 8, 18);
    ctx.textAlign = 'center';
    ctx.fillText('蘭德奎斯特數 S = L v_A / η (從實驗室到太陽日冕)', padL + plotW / 2, cssH - 6);

    ctx.textAlign = 'left';
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#fb7185';
    ctx.fillText('— Sweet–Parker (S⁻¹/²)', padL + 8, cssH - 72);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('— Petschek (π / 8 ln S)', padL + 8, cssH - 58);
    ctx.fillStyle = '#c084fc';
    ctx.fillText('-- Hall 無碰撞跳變 (~0.1)', padL + 8, cssH - 44);
  }, [logS, diOverL, mode, metrics]);

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* 標題與模式控制 */}
      <div className="flex flex-col gap-2.5 border-b border-slate-700/80 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="text-base sm:text-lg font-bold tracking-wide text-amber-300">
            磁重聯拓樸與速率標度實驗室：Sweet–Parker 瓶頸 vs. 快速 X 點重聯
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            切換電流片與 X 點幾何，調整蘭德奎斯特數 S 與離子慣性尺度 d_i/L，檢驗為何太陽閃焰能瞬間爆發
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsRunning((v) => !v)}
          className="shrink-0 self-start rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
        >
          {isRunning ? '暫停電漿流' : '恢復電漿流'}
        </button>
      </div>

      {/* 模型切換列 */}
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {(
          [
            {
              id: 'sweet_parker',
              title: 'Sweet–Parker 狹長電流片',
              sub: 'v_in / v_A = S⁻¹/²（高 S 瓶頸）',
              activeClass: 'border-rose-400/70 bg-rose-950/70 text-rose-200',
            },
            {
              id: 'petschek',
              title: 'Petschek 慢模式震波 X 點',
              sub: 'v_in / v_A ≈ π / (8 ln S)',
              activeClass: 'border-amber-400/70 bg-amber-950/70 text-amber-200',
            },
            {
              id: 'hall',
              title: '霍爾無碰撞 X 點（四極 B_z）',
              sub: 'δ_SP < d_i 時離子解耦躍升 ~0.1',
              activeClass: 'border-purple-400/70 bg-purple-950/70 text-purple-200',
            },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setMode(item.id)}
            className={`rounded-xl border px-3 py-2 text-left transition ${
              mode === item.id
                ? item.activeClass
                : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:bg-slate-800/80'
            }`}
          >
            <div className="text-xs font-bold">{item.title}</div>
            <div className="mt-0.5 font-mono text-[11px] opacity-85">{item.sub}</div>
          </button>
        ))}
      </div>

      {/* 雙 Canvas 區域 */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/80 p-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-bold text-sky-300">二維磁力線剪斷與噴流拓樸</span>
            <span className="font-mono text-[11px] text-slate-400">出流噴速 ≈ v_A</span>
          </div>
          <div className="min-w-0 overflow-hidden rounded-lg border border-slate-800/80 bg-slate-950">
            <canvas ref={topoCanvasRef} className="block w-full h-auto" />
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/80 p-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-bold text-emerald-300">無因次重聯速率對 S 標度律</span>
            <span className="font-mono text-[11px] text-slate-400">
              S = 10^{logS.toFixed(1)}
            </span>
          </div>
          <div className="min-w-0 overflow-hidden rounded-lg border border-slate-800/80 bg-slate-950">
            <canvas ref={scaleCanvasRef} className="block w-full h-auto" />
          </div>
        </div>
      </div>

      {/* 遙測讀數 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] text-slate-400">重聯速率 v_in / v_A</div>
          <div className="mt-0.5 font-mono text-base font-bold text-amber-300">
            {metrics.activeRate >= 0.005
              ? metrics.activeRate.toFixed(3)
              : metrics.activeRate.toExponential(2)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] text-slate-400">Sweet–Parker 片厚 δ_SP / L</div>
          <div className="mt-0.5 font-mono text-base font-bold text-rose-300">
            {metrics.deltaSP >= 0.005
              ? metrics.deltaSP.toFixed(3)
              : metrics.deltaSP.toExponential(2)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] text-slate-400">能量釋放時標 (τ_rec / τ_A)</div>
          <div className="mt-0.5 font-mono text-base font-bold text-cyan-300">
            {metrics.tauRecOverTauA < 1000
              ? `${metrics.tauRecOverTauA.toFixed(1)} τ_A`
              : `${metrics.tauRecOverTauA.toExponential(1)} τ_A`}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] text-slate-400">霍爾解耦判據 (δ_SP &lt; d_i)</div>
          <div
            className={`mt-0.5 text-xs font-bold ${
              metrics.isHallTriggered ? 'text-purple-300' : 'text-slate-400'
            }`}
          >
            {metrics.isHallTriggered ? '已進入無碰撞霍爾區' : '尚處電阻性碰撞區'}
          </div>
        </div>
      </div>

      {/* 控制滑桿 */}
      <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 sm:grid-cols-2">
        <div className="min-w-0">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>蘭德奎斯特數 log₁₀(S)</span>
            <span className="font-mono font-bold text-rose-300">
              S = 10^{logS.toFixed(1)}
            </span>
          </div>
          <input
            type="range"
            min={2.0}
            max={12.0}
            step={0.2}
            value={logS}
            onChange={(e) => setLogS(parseFloat(e.target.value))}
            className="mt-2 w-full accent-rose-400"
          />
          <div className="mt-1 flex flex-wrap justify-between gap-2 text-[11px] text-slate-400">
            <span>10²–10⁴ 實驗室電漿</span>
            <span>10¹⁰–10¹² 太陽日冕（Sweet–Parker 極慢）</span>
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>離子慣性尺度 d_i / L</span>
            <span className="font-mono font-bold text-purple-300">{diOverL.toFixed(3)}</span>
          </div>
          <input
            type="range"
            min={0.005}
            max={0.1}
            step={0.005}
            value={diOverL}
            onChange={(e) => setDiOverL(parseFloat(e.target.value))}
            className="mt-2 w-full accent-purple-400"
          />
          <div className="mt-1 text-[11px] text-slate-400">
            當電流片厚 δ_SP 壓縮到小於 d_i 時，電子與離子分離並開啟快速重聯
          </div>
        </div>
      </div>

      {/* 模型簡化邊界 */}
      <div className="mt-4 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-400">
        <span className="font-semibold text-slate-300">模型簡化邊界：</span>
        本模擬器採用穩態二維不可壓縮單流體／雙流體標度近似（Sweet–Parker 的 S⁻¹/² 與 Petschek 的 π/(8 ln S)，以及基於 δ_SP &lt; d_i 判據的霍爾 ~0.1 飽和速率）；真實高 S 電漿（S &gt; 10⁴）還會觸發電漿體團撕裂不穩定性（Plasmoid Instability），把長電流片碎裂成多條次級磁島，並受三維導引磁場與動理學電子慣性項調節，因此此處顯示之速率僅為幾何標度對照。
      </div>
    </div>
  );
};
