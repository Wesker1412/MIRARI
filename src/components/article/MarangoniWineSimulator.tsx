import React, { useEffect, useMemo, useRef, useState } from 'react';

interface FilmNode {
  zMm: number;
  hUm: number;
  abvLocal: number;
  gammaMnM: number;
  tauPa: number;
}

interface TearDrop {
  zMm: number;
  radiusPx: number;
  speedMmS: number;
}

const Z_MAX_MM = 32.0;
const N_GRID = 65;
const DZ_MM = Z_MAX_MM / (N_GRID - 1);
const DZ_M = DZ_MM * 1e-3;
const GAMMA_WATER = 72.8; // mN/m (20 °C)
const GAMMA_ETHANOL = 22.3; // mN/m (20 °C)
const MU_PA_S = 1.45e-3; // 酒水混合物有效黏度 (Pa·s)
const RHO_G = 9600; // N/m^3

function surfaceTensionMnM(abvPct: number): number {
  const w = Math.max(0, Math.min(1, abvPct / 100));
  // 20 °C 乙醇-水溶液經驗表面張力曲線 (雙親分子優先吸附介面使低濃度時張力陡降)
  return GAMMA_ETHANOL + (GAMMA_WATER - GAMMA_ETHANOL) / (1 + 10.5 * w);
}

function solveFilmEvolution(
  abvPct: number,
  evapRate: number,
  covered: boolean,
  targetTimeS: number
): {
  nodes: FilmNode[];
  frontHeightMm: number;
  maxRimUm: number;
  maxTauPa: number;
  gammaBulk: number;
  gammaRim: number;
  tears: TearDrop[];
  regime: 'none' | 'climbing' | 'tearing' | 'suppressed';
} {
  const gammaBulk = surfaceTensionMnM(abvPct);
  const hUm = new Float64Array(N_GRID);
  const abvArr = new Float64Array(N_GRID);
  const gammaArr = new Float64Array(N_GRID);
  const tauArr = new Float64Array(N_GRID);

  // 初始彎月面與極薄潤濕前驅液膜 (t = 0)
  for (let i = 0; i < N_GRID; i++) {
    const z = i * DZ_MM;
    hUm[i] = 2.0 + 58.0 * Math.exp(-z / 1.9);
    abvArr[i] = abvPct;
    gammaArr[i] = surfaceTensionMnM(abvArr[i]);
  }

  const totalSteps = Math.max(1, Math.round(targetTimeS * 12));
  const dt = targetTimeS / totalSteps;
  const effectiveEvap = covered ? 0 : evapRate;
  const tears: TearDrop[] = [];

  for (let step = 0; step < totalSteps; step++) {
    const tNow = (step + 1) * dt;

    // 1. 計算液膜沿高度的乙醇揮發與表面張力分布
    for (let i = 0; i < N_GRID; i++) {
      const z = i * DZ_MM;
      if (i <= 2) {
        abvArr[i] = abvPct; // 底部杯體酒液補充槽維持原始濃度
      } else if (covered) {
        // 加蓋後蒸氣飽和，濃度差擴散與重力回流使梯度迅速消退
        const relax = Math.exp(-tNow / 3.5);
        abvArr[i] = abvPct * (1 - 0.12 * relax * Math.min(1, z / 20));
      } else {
        // 薄液膜表面積對體積比大，高處乙醇優先揮發，隨時間建立張力梯度
        const buildUp = 1 - Math.exp(-tNow / 2.2);
        const hFactor = Math.max(0.35, Math.min(2.2, 16.0 / Math.max(5.0, hUm[i])));
        const decay = Math.exp(-0.078 * effectiveEvap * hFactor * buildUp * (z - 1.0));
        abvArr[i] = abvPct * decay;
      }
      gammaArr[i] = surfaceTensionMnM(abvArr[i]);
    }

    // 2. 馬朗戈尼剪應力 τ = dγ/dz (1 mN/m ÷ 1 mm = 1 Pa)
    for (let i = 0; i < N_GRID; i++) {
      if (i === 0) {
        tauArr[i] = Math.max(0, (gammaArr[1] - gammaArr[0]) / DZ_MM);
      } else if (i === N_GRID - 1) {
        tauArr[i] = Math.max(0, (gammaArr[i] - gammaArr[i - 1]) / DZ_MM);
      } else {
        tauArr[i] = Math.max(0, (gammaArr[i + 1] - gammaArr[i - 1]) / (2 * DZ_MM));
      }
    }

    // 3. 1D 薄膜潤滑對流擴散通量步進: dh/dt + d/dz ( h^2 τ / 2μ - ρg h^3 / 3μ ) = D_cap d²h/dz²
    const nextH = new Float64Array(hUm);
    const flux = new Float64Array(N_GRID);
    for (let i = 0; i < N_GRID - 1; i++) {
      const hMidM = 0.5 * (hUm[i] + hUm[i + 1]) * 1e-6;
      const tauMid = 0.5 * (tauArr[i] + tauArr[i + 1]);
      // 限制前緣向上延展，高於 26 mm 處受親水邊界平滑截斷
      const wallPin = i * DZ_MM > 25.5 ? Math.max(0, 1 - (i * DZ_MM - 25.5) / 5.0) : 1.0;
      const qMarangoni = ((hMidM * hMidM * tauMid) / (2 * MU_PA_S)) * wallPin;
      const qGravity = (RHO_G * hMidM * hMidM * hMidM) / (3 * MU_PA_S);
      const qCapDiff = -3.8e-9 * ((hUm[i + 1] - hUm[i]) * 1e-6) / DZ_M;
      // 將極大數值時間步做 CFL 溫和限幅保證數值穩定
      const qNet = qMarangoni - qGravity + qCapDiff;
      flux[i] = qNet;
    }

    for (let i = 2; i < N_GRID - 1; i++) {
      const divQ = (flux[i] - flux[i - 1]) / DZ_M;
      const dhUm = -divQ * dt * 1e6;
      const clampedDh = Math.max(-4.5, Math.min(4.5, dhUm));
      nextH[i] = Math.max(1.8, Math.min(48.0, hUm[i] + clampedDh));
    }
    nextH[0] = 60.0;
    nextH[1] = 38.0;

    for (let i = 0; i < N_GRID; i++) {
      hUm[i] = nextH[i];
    }
  }

  // 統計液峰高度、最高液脊厚度與最大剪應力
  let frontHeightMm = 2.0;
  let maxRimUm = 0;
  let maxRimIdx = 3;
  let maxTauPa = 0;
  for (let i = 4; i < N_GRID; i++) {
    const z = i * DZ_MM;
    if (hUm[i] > 4.2 && z > frontHeightMm) {
      frontHeightMm = z;
    }
    if (hUm[i] > maxRimUm) {
      maxRimUm = hUm[i];
      maxRimIdx = i;
    }
    if (tauArr[i] > maxTauPa) {
      maxTauPa = tauArr[i];
    }
  }

  const gammaRim = gammaArr[Math.min(N_GRID - 1, Math.round(frontHeightMm / DZ_MM))];

  // 當液脊厚度突破臨界瑞利－泰勒重力失穩門檻且持續蒸發時，周期性產生下墜酒淚液滴
  let regime: 'none' | 'climbing' | 'tearing' | 'suppressed' = 'none';
  if (covered) {
    regime = abvPct < 1 ? 'none' : 'suppressed';
  } else if (abvPct < 1 || maxTauPa < 0.08) {
    regime = 'none';
  } else if (maxRimUm >= 11.5 && frontHeightMm >= 8.0) {
    regime = 'tearing';
    const rimZ = Math.max(8.0, Math.min(26.0, maxRimIdx * DZ_MM));
    for (let d = 0; d < 3; d++) {
      const cycle = ((targetTimeS * 0.42 + d * 0.34) % 1);
      const dropZ = Math.max(1.5, rimZ - cycle * (rimZ - 1.5));
      tears.push({
        zMm: dropZ,
        radiusPx: 4.5 + Math.min(3.5, (maxRimUm - 10) * 0.25),
        speedMmS: 3.2 + d * 0.5,
      });
    }
  } else {
    regime = 'climbing';
  }

  const nodes: FilmNode[] = [];
  for (let i = 0; i < N_GRID; i++) {
    nodes.push({
      zMm: i * DZ_MM,
      hUm: hUm[i],
      abvLocal: abvArr[i],
      gammaMnM: gammaArr[i],
      tauPa: tauArr[i],
    });
  }

  return {
    nodes,
    frontHeightMm,
    maxRimUm,
    maxTauPa,
    gammaBulk,
    gammaRim,
    tears,
    regime,
  };
}

export const MarangoniWineSimulator: React.FC = () => {
  const [abvPct, setAbvPct] = useState<number>(14);
  const [evapRate, setEvapRate] = useState<number>(1.0);
  const [covered, setCovered] = useState<boolean>(false);
  const [timeS, setTimeS] = useState<number>(18.0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - last) / 1000;
      last = now;
      setTimeS((prev) => {
        const next = prev + elapsed * 3.5;
        if (next >= 30.0) {
          setIsPlaying(false);
          return 30.0;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const sim = useMemo(
    () => solveFilmEvolution(abvPct, evapRate, covered, timeS),
    [abvPct, evapRate, covered, timeS]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, W, H);

    // ─── 左側面板：高腳杯內壁側視圖 + 薄膜攀升與酒淚墜落 ───
    const lx = 18;
    const ly = 18;
    const lw = 415;
    const lh = H - 36;

    ctx.fillStyle = '#060d1f';
    ctx.fillRect(lx, ly, lw, lh);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.strokeRect(lx, ly, lw, lh);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('1. 高腳杯內壁側視剖面：薄膜逆重力攀升與酒淚形成', lx + 12, ly + 22);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10.5px sans-serif';
    ctx.fillText(
      covered
        ? '杯口已加蓋：氣相蒸氣飽和，乙醇濃度差與表面張力梯度消失'
        : '杯口開放：薄液膜乙醇優先蒸發 → 頂部表面張力高於底部',
      lx + 12,
      ly + 39
    );

    // 玻璃杯壁與液面基準座標
    const wallBaseX = lx + 92;
    const wallTopY = ly + 68;
    const wallBotY = ly + lh - 46;
    const wallH = wallBotY - wallTopY;

    const zToY = (zMm: number) => wallBotY - (zMm / Z_MAX_MM) * (wallH - 12);

    // 若加蓋，繪製杯口覆蓋玻璃蓋與飽和水汽分子意象
    if (covered) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.32)';
      ctx.fillRect(wallBaseX - 18, wallTopY - 12, lw - 100, 9);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(wallBaseX - 18, wallTopY - 12, lw - 100, 9);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '10.5px sans-serif';
      ctx.fillText('玻璃封蓋（乙醇蒸氣達飽和平衡）', wallBaseX + 35, wallTopY - 18);
    } else if (abvPct >= 1) {
      // 開放狀態下繪製上方蒸發乙醇分子箭頭
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
      ctx.lineWidth = 1.3;
      [0, 1, 2, 3].forEach((k) => {
        const vx = wallBaseX + 35 + k * 55;
        const vy = wallTopY + 55 + ((k * 23) % 50);
        ctx.beginPath();
        ctx.moveTo(vx, vy + 18);
        ctx.quadraticCurveTo(vx + 7, vy + 9, vx, vy);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(vx - 3, vy + 5);
        ctx.lineTo(vx, vy);
        ctx.lineTo(vx + 3, vy + 5);
        ctx.stroke();
      });
      ctx.fillStyle = '#fbbf24';
      ctx.font = '10.5px sans-serif';
      ctx.fillText('乙醇快速揮發 ↗', wallBaseX + 165, wallTopY + 34);
    }

    // 玻璃杯壁實體 (左側直立)
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.fillRect(wallBaseX - 16, wallTopY, 16, wallH + 22);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(wallBaseX, wallTopY);
    ctx.lineTo(wallBaseX, wallBotY + 22);
    ctx.stroke();

    // 底部酒液池 (依 ABV 調整色澤：0% 純水清藍，有酒精呈葡萄酒寶石紅/琥珀)
    const wineColor =
      abvPct < 1
        ? 'rgba(56, 189, 248, 0.55)'
        : abvPct <= 22
          ? 'rgba(190, 18, 60, 0.65)'
          : 'rgba(217, 119, 6, 0.62)';
    const wineEdge =
      abvPct < 1 ? '#38bdf8' : abvPct <= 22 ? '#fb7185' : '#fbbf24';

    ctx.fillStyle = wineColor;
    ctx.fillRect(wallBaseX, wallBotY, lw - 126, 26);

    // 繪製放大的液膜厚度輪廓 h(z) (1 μm -> 2.1 px 視覺放大)
    const filmScalePx = 2.0;
    ctx.fillStyle = wineColor;
    ctx.beginPath();
    ctx.moveTo(wallBaseX, wallBotY);
    sim.nodes.forEach((n) => {
      const py = zToY(n.zMm);
      const px = wallBaseX + n.hUm * filmScalePx;
      ctx.lineTo(px, py);
    });
    ctx.lineTo(wallBaseX, zToY(Z_MAX_MM));
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = wineEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    sim.nodes.forEach((n, idx) => {
      const py = zToY(n.zMm);
      const px = wallBaseX + n.hUm * filmScalePx;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // 繪製馬朗戈尼表面剪應力 τ = dγ/dz 向上拉扯箭頭
    if (!covered && sim.maxTauPa > 0.08) {
      ctx.strokeStyle = '#34d399';
      ctx.fillStyle = '#34d399';
      ctx.lineWidth = 2;
      for (let i = 6; i < N_GRID - 8; i += 8) {
        const node = sim.nodes[i];
        if (node.zMm > sim.frontHeightMm + 1) continue;
        const ay = zToY(node.zMm);
        const ax = wallBaseX + node.hUm * filmScalePx + 14;
        const len = Math.min(26, 8 + node.tauPa * 4.5);
        ctx.beginPath();
        ctx.moveTo(ax, ay + len * 0.5);
        ctx.lineTo(ax, ay - len * 0.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ax - 3.5, ay - len * 0.5 + 5);
        ctx.lineTo(ax, ay - len * 0.5);
        ctx.lineTo(ax + 3.5, ay - len * 0.5 + 5);
        ctx.stroke();
      }
      ctx.font = '10.5px sans-serif';
      ctx.fillText('Marangoni 向上剪應力 τ = dγ/dz', wallBaseX + 90, zToY(sim.frontHeightMm * 0.55));
    }

    // 繪製瑞利－泰勒重力下墜「酒淚」液滴
    sim.tears.forEach((drop) => {
      const dy = zToY(drop.zMm);
      const dx = wallBaseX + 26;
      ctx.fillStyle = wineEdge;
      ctx.beginPath();
      ctx.arc(dx, dy, drop.radiusPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();

      // 重力向下小箭頭
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.8)';
      ctx.beginPath();
      ctx.moveTo(dx + 12, dy - 6);
      ctx.lineTo(dx + 12, dy + 8);
      ctx.stroke();
    });

    // 高度標尺與液峰標記
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.setLineDash([4, 3]);
    const frontY = zToY(sim.frontHeightMm);
    ctx.beginPath();
    ctx.moveTo(wallBaseX, frontY);
    ctx.lineTo(wallBaseX + 235, frontY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '10.5px monospace';
    ctx.fillText(`液峰高度 z_front = ${sim.frontHeightMm.toFixed(1)} mm`, wallBaseX + 102, frontY - 6);

    // ─── 右側上：酒精濃度 ABV(z) 與表面張力 γ(z) 剖面 ───
    const rx = 450;
    const ry1 = 18;
    const rw = W - rx - 18;
    const rh1 = 186;

    ctx.fillStyle = '#060d1f';
    ctx.fillRect(rx, ry1, rw, rh1);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.strokeRect(rx, ry1, rw, rh1);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11.5px sans-serif';
    ctx.fillText('2. 沿壁面高度 z 的酒精衰減與表面張力爬升 γ(z)', rx + 12, ry1 + 20);

    const pX0 = rx + 42;
    const pW = rw - 64;
    const pY0 = ry1 + 36;
    const pH = rh1 - 60;
    const zToPx = (zMm: number) => pX0 + (zMm / Z_MAX_MM) * pW;
    const gammaToPy = (g: number) => pY0 + pH - ((g - 20) / (76 - 20)) * pH;

    // 網格
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
    [30, 50, 72.8].forEach((gVal) => {
      const py = gammaToPy(gVal);
      ctx.beginPath();
      ctx.moveTo(pX0, py);
      ctx.lineTo(pX0 + pW, py);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '9.5px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${gVal.toFixed(0)}`, pX0 - 5, py + 3);
    });
    ctx.textAlign = 'left';

    // 表面張力曲線 γ(z)
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    sim.nodes.forEach((n, idx) => {
      const px = zToPx(n.zMm);
      const py = gammaToPy(n.gammaMnM);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // 當地酒精濃度虛線 (縮放到相同圖框 0..45%)
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    sim.nodes.forEach((n, idx) => {
      const px = zToPx(n.zMm);
      const py = pY0 + pH - (Math.min(45, n.abvLocal) / 45) * pH;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#34d399';
    ctx.font = '10px sans-serif';
    ctx.fillText('實線: 表面張力 γ(z) [mN/m]', pX0 + 6, pY0 + 12);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('虛線: 局部酒精濃度 ABV(z)', pX0 + 175, pY0 + 12);

    // ─── 右側下：液膜厚度 h(z) 與馬朗戈尼剪應力 τ(z) ───
    const ry2 = 216;
    const rh2 = H - ry2 - 18;

    ctx.fillStyle = '#060d1f';
    ctx.fillRect(rx, ry2, rw, rh2);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.strokeRect(rx, ry2, rw, rh2);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11.5px sans-serif';
    ctx.fillText('3. 潤滑液膜厚度 h(z) [μm] 與剪應力 τ = dγ/dz [Pa]', rx + 12, ry2 + 20);

    const p2Y0 = ry2 + 36;
    const p2H = rh2 - 60;
    const hToPy = (hVal: number) => p2Y0 + p2H - (Math.min(50, hVal) / 50) * p2H;
    const tauToPy = (tVal: number) => p2Y0 + p2H - (Math.min(6, tVal) / 6) * p2H;

    // 臨界酒淚失穩參考線
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.45)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pX0, hToPy(11.5));
    ctx.lineTo(pX0 + pW, hToPy(11.5));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#fca5a5';
    ctx.font = '9.5px sans-serif';
    ctx.fillText('酒淚失穩成滴厚度參考線', pX0 + pW - 125, hToPy(11.5) - 4);

    // 液膜厚度曲線
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    sim.nodes.forEach((n, idx) => {
      const px = zToPx(n.zMm);
      const py = hToPy(n.hUm);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // 剪應力曲線
    ctx.strokeStyle = '#a78bfa';
    ctx.lineWidth = 2;
    ctx.beginPath();
    sim.nodes.forEach((n, idx) => {
      const px = zToPx(n.zMm);
      const py = tauToPy(n.tauPa);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    [0, 8, 16, 24, 32].forEach((zMark) => {
      ctx.textAlign = 'center';
      ctx.fillText(`${zMark}mm`, zToPx(zMark), p2Y0 + p2H + 14);
    });
    ctx.textAlign = 'left';

    ctx.fillStyle = '#38bdf8';
    ctx.font = '10px sans-serif';
    ctx.fillText('藍線: 液膜厚度 h(z)', pX0 + 6, p2Y0 + 12);
    ctx.fillStyle = '#a78bfa';
    ctx.fillText('紫線: 剪應力 τ(z)', pX0 + 125, p2Y0 + 12);
  }, [sim, abvPct, covered]);

  const regimeBadge =
    sim.regime === 'tearing'
      ? { text: '瑞利－泰勒失穩：持續成滴落淚', cls: 'border-rose-500/45 bg-rose-950/60 text-rose-300' }
      : sim.regime === 'climbing'
        ? { text: '馬朗戈尼向上攀升累積液脊中', cls: 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300' }
        : sim.regime === 'suppressed'
          ? { text: '加蓋蒸發抑制：梯度歸零並回流', cls: 'border-amber-500/45 bg-amber-950/60 text-amber-300' }
          : { text: '無表面張力梯度：零攀升（純水對照）', cls: 'border-sky-500/45 bg-sky-950/60 text-sky-300' };

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* 標題與狀態列 */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              吉布斯－馬朗戈尼酒淚介面流體實驗室
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              即時演算乙醇差異揮發、表面張力梯度 τ = dγ/dz 與重力排水之間的薄膜潤滑平衡
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${regimeBadge.cls}`}
          >
            {regimeBadge.text}
          </span>
        </div>

        {/* 酒精濃度預設與覆蓋開關 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setAbvPct(0);
              setCovered(false);
              setTimeS(18);
              setIsPlaying(false);
            }}
            className="rounded-lg border border-sky-600/40 bg-sky-950/40 px-2.5 py-1.5 font-medium text-sky-300 hover:bg-sky-900/50"
          >
            純水 0% ABV (零爬升)
          </button>
          <button
            type="button"
            onClick={() => {
              setAbvPct(14);
              setCovered(false);
              setTimeS(18);
              setIsPlaying(false);
            }}
            className="rounded-lg border border-rose-600/40 bg-rose-950/40 px-2.5 py-1.5 font-medium text-rose-300 hover:bg-rose-900/50"
          >
            葡萄酒 14% ABV
          </button>
          <button
            type="button"
            onClick={() => {
              setAbvPct(40);
              setCovered(false);
              setTimeS(18);
              setIsPlaying(false);
            }}
            className="rounded-lg border border-amber-600/40 bg-amber-950/40 px-2.5 py-1.5 font-medium text-amber-300 hover:bg-amber-900/50"
          >
            高濃度烈酒 40% ABV
          </button>

          <button
            type="button"
            onClick={() => setCovered((c) => !c)}
            className={`rounded-lg border px-2.5 py-1.5 font-semibold transition ${
              covered
                ? 'border-purple-500/50 bg-purple-950/50 text-purple-300'
                : 'border-emerald-500/50 bg-emerald-950/50 text-emerald-300'
            }`}
          >
            {covered ? '杯口蓋子：已加蓋（蒸發抑制）' : '杯口蓋子：開放蒸發'}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isPlaying && timeS >= 29.5) setTimeS(0.5);
              setIsPlaying((p) => !p);
            }}
            className="rounded-lg border border-cyan-500/50 bg-cyan-950/50 px-2.5 py-1.5 font-semibold text-cyan-300 hover:bg-cyan-900/50"
          >
            {isPlaying ? '⏸ 暫停演化' : '▶ 播放攀升演化'}
          </button>
        </div>
      </div>

      {/* 主畫布 */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
        <canvas
          ref={canvasRef}
          width={920}
          height={420}
          className="block w-full h-auto rounded-lg"
        />
      </div>

      {/* 物理量讀數卡 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">酒液底部表面張力 γ_bulk</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {sim.gammaBulk.toFixed(1)} mN/m
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">上緣薄膜表面張力 γ_rim</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {sim.gammaRim.toFixed(1)} mN/m
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">最大馬朗戈尼應力 τ_max</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-purple-300">
            {sim.maxTauPa.toFixed(2)} Pa
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">攀升液峰高度 z_front</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-cyan-300">
            {sim.frontHeightMm.toFixed(1)} mm
          </div>
        </div>
      </div>

      {/* 互動滑桿 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">酒精體積濃度 ABV</span>
            <span className="font-mono font-bold text-rose-300">{abvPct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={45}
            step={1}
            value={abvPct}
            onChange={(e) => setAbvPct(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-rose-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0% (純水)</span>
            <span>14% (葡萄酒)</span>
            <span>45% (烈酒)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">環境蒸發強度因子</span>
            <span className="font-mono font-bold text-amber-300">{evapRate.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.2}
            max={2.0}
            step={0.05}
            value={evapRate}
            onChange={(e) => setEvapRate(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.2× (潮濕低風)</span>
            <span>2.0× (乾燥強蒸發)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">晃杯後經過時間 t</span>
            <span className="font-mono font-bold text-cyan-300">{timeS.toFixed(1)} s</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={30.0}
            step={0.5}
            value={timeS}
            onChange={(e) => {
              setIsPlaying(false);
              setTimeS(parseFloat(e.target.value));
            }}
            className="mt-2 w-full accent-cyan-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.5 s</span>
            <span>30.0 s (準穩態落淚)</span>
          </div>
        </div>
      </div>

      {/* 模型簡化邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：本模擬器採一維薄液膜潤滑近似方程，耦合唯象乙醇選擇性蒸發衰減剖面與 20 °C 乙醇-水表面張力經驗曲線，並以臨界液脊厚度示意瑞利－泰勒重力成滴門檻；真實酒杯內壁尚包含周向三維液滴指狀失穩、氣相自然對流與蒸發潛熱冷卻造成之局部熱毛細對流修正。
        </p>
      </div>
    </div>
  );
};
