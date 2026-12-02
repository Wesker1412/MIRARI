import React, { useState, useEffect, useRef, useMemo } from 'react';

type FilmComposition = 'la_pure' | 'la_pr_doped';

interface NickelateStateMetrics {
  effectiveStrainPct: number;
  relaxFactor: number;
  bondAngleDeg: number;
  interlayerHoppingRatio: number;
  bondingBandShiftEv: number;
  tDwK: number;
  tcOnsetK: number;
  tcZeroK: number;
  phaseLabel: string;
  phaseTone: 'sc_zero' | 'sc_onset' | 'dw' | 'normal';
}

function computeNickelateMetrics(
  nominalStrainPct: number,
  thicknessUc: number,
  composition: FilmComposition,
  tempK: number
): NickelateStateMetrics {
  // 應變鬆弛：在臨界相干厚度 (約 3 u.c.) 內幾乎完全保持基板外延應變，超過後依指數鬆弛回塊材
  const relaxFactor =
    thicknessUc <= 3 ? 1.0 : Math.exp(-(thicknessUc - 3) / 3.8);
  const effectiveStrainPct = nominalStrainPct * relaxFactor;

  // 頂點氧 Ni-O-Ni 鍵角：常壓塊材約 168°，受面內壓應變拉直趨近 180°
  const rawAngle = 168.0 - 5.4 * effectiveStrainPct;
  const bondAngleDeg = Math.min(180.0, Math.max(162.0, rawAngle));

  // 層間 d_z2 躍遷振幅隨鍵角接近 180° 而顯著增強 (正比於橋接氧 p_z - d_z2 交疊)
  const angleNorm = (bondAngleDeg - 162.0) / 18.0; // 0 ~ 1
  const interlayerHoppingRatio = 0.52 + 0.48 * Math.pow(angleNorm, 1.35);

  // d_z2 成鍵帶頂相對於費米能階 E_F 的能量位移 (eV)：未應變時位於 E_F 下方，壓應變後上移跨越 E_F
  const bondingBandShiftEv = -0.14 + 0.34 * angleNorm;

  // 競爭密度波序 (SDW/CDW) 轉變溫度：常壓塊材約 135 K，隨壓應變抑制
  const compStrain = Math.max(0, -effectiveStrainPct);
  const tensilePenalty = Math.max(0, effectiveStrainPct) * 28;
  const tDwK = Math.max(
    0,
    Math.min(165, 135 + tensilePenalty - 54 * compStrain - 7.5 * compStrain * compStrain)
  );

  // 超導起始轉變溫度 Tc,onset 圓頂：需壓應變跨越門檻 (~ -0.85%) 壓低競爭序並打通層間通道
  const optimalStrain = composition === 'la_pr_doped' ? 2.02 : 1.92;
  const peakTcOnset = composition === 'la_pr_doped' ? 46.5 : 41.5;
  const peakTcZero = composition === 'la_pr_doped' ? 18.0 : 4.5;

  let tcOnsetK = 0;
  let tcZeroK = 0;
  if (compStrain > 0.78) {
    const u = (compStrain - optimalStrain) / 0.88;
    const dome = Math.exp(-u * u * 1.18);
    const thresholdFactor = Math.min(1, (compStrain - 0.78) / 0.45);
    tcOnsetK = peakTcOnset * dome * thresholdFactor;
    tcZeroK = peakTcZero * dome * Math.pow(thresholdFactor, 1.35);
  }

  let phaseLabel = '正常順磁金屬態';
  let phaseTone: NickelateStateMetrics['phaseTone'] = 'normal';
  if (tcZeroK > 0.5 && tempK <= tcZeroK) {
    phaseLabel = '常壓薄膜零電阻超導態 (R = 0)';
    phaseTone = 'sc_zero';
  } else if (tcOnsetK > 1.0 && tempK <= tcOnsetK) {
    phaseLabel = '超導起始轉變與相漲落區間';
    phaseTone = 'sc_onset';
  } else if (tDwK > 5 && tempK <= tDwK) {
    phaseLabel = '電荷／自旋密度波競爭態 (CDW/SDW)';
    phaseTone = 'dw';
  }

  return {
    effectiveStrainPct,
    relaxFactor,
    bondAngleDeg,
    interlayerHoppingRatio,
    bondingBandShiftEv,
    tDwK,
    tcOnsetK,
    tcZeroK,
    phaseLabel,
    phaseTone,
  };
}

function normalizedResistanceAtTemp(
  tempK: number,
  metrics: NickelateStateMetrics
): number {
  const linearNormal = 0.22 + 0.78 * (tempK / 150);
  // 密度波轉變產生輕微電阻抬升／轉折
  let dwBump = 0;
  if (metrics.tDwK > 5 && tempK < metrics.tDwK) {
    const x = (metrics.tDwK - tempK) / Math.max(20, metrics.tDwK);
    dwBump = 0.24 * Math.min(1, x) * (1 - 0.15 * x);
  }
  const rNormal = linearNormal + dwBump;

  if (metrics.tcOnsetK <= 1.0) {
    return rNormal;
  }
  if (tempK >= metrics.tcOnsetK) {
    return rNormal;
  }
  if (metrics.tcZeroK > 0.5 && tempK <= metrics.tcZeroK) {
    return 0;
  }
  const span = Math.max(2, metrics.tcOnsetK - Math.max(0.5, metrics.tcZeroK));
  const frac = (tempK - Math.max(0.5, metrics.tcZeroK)) / span;
  const smooth = frac * frac * (3 - 2 * frac);
  return rNormal * smooth;
}

export const NickelateThinFilmSimulator: React.FC = () => {
  const [nominalStrainPct, setNominalStrainPct] = useState<number>(-1.9);
  const [thicknessUc, setThicknessUc] = useState<number>(3);
  const [tempK, setTempK] = useState<number>(28);
  const [composition, setComposition] = useState<FilmComposition>('la_pr_doped');

  const crystalCanvasRef = useRef<HTMLCanvasElement>(null);
  const phaseCanvasRef = useRef<HTMLCanvasElement>(null);

  const metrics = useMemo(
    () => computeNickelateMetrics(nominalStrainPct, thicknessUc, composition, tempK),
    [nominalStrainPct, thicknessUc, composition, tempK]
  );

  const currentR = useMemo(
    () => normalizedResistanceAtTemp(tempK, metrics),
    [tempK, metrics]
  );

  // 繪製左側：雙層 NiO6 八面體晶格應變、頂點氧鍵角與 dz2 軌域交疊
  useEffect(() => {
    const canvas = crystalCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    // 標題列
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('雙層 NiO₆ 八面體外延應變與 d_z² 軌域耦合視圖', 16, 24);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px monospace';
    ctx.fillText(
      `有效面內應變 ε_ab = ${metrics.effectiveStrainPct.toFixed(2)}%   |   Ni–O–Ni 鍵角 θ = ${metrics.bondAngleDeg.toFixed(1)}°`,
      16,
      42
    );

    // 左半部區域繪製兩對雙層 NiO2 八面體剖面 (x: 20..350)
    const cx = 185;
    const baseSubY = 328;
    const strainScaleX = 1 + metrics.effectiveStrainPct * 0.032; // 壓應變橫向收縮
    const colSpacing = 112 * strainScaleX;
    const tiltRad = ((180 - metrics.bondAngleDeg) * Math.PI) / 180;

    // 繪製基板 (SrLaAlO4)
    const subTop = baseSubY;
    const subGrad = ctx.createLinearGradient(0, subTop, 0, H);
    subGrad.addColorStop(0, '#1e293b');
    subGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = subGrad;
    ctx.fillRect(20, subTop, 330, H - subTop - 10);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(20, subTop);
    ctx.lineTo(350, subTop);
    ctx.stroke();

    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      metrics.effectiveStrainPct < -0.5
        ? '外延壓應變基板 (如 SrLaAlO₄, 晶格 a_sub < a_bulk)'
        : '鬆弛／無應變參考基底 (接近常壓塊材晶格)',
      cx,
      subTop + 22
    );

    // 畫面內壓應變箭頭
    if (metrics.effectiveStrainPct < -0.2) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      const drawHArrow = (xStart: number, xEnd: number, y: number) => {
        ctx.beginPath();
        ctx.moveTo(xStart, y);
        ctx.lineTo(xEnd, y);
        ctx.stroke();
        const dir = xEnd > xStart ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(xEnd, y);
        ctx.lineTo(xEnd - dir * 7, y - 4);
        ctx.lineTo(xEnd - dir * 7, y + 4);
        ctx.closePath();
        ctx.fillStyle = '#fbbf24';
        ctx.fill();
      };
      drawHArrow(32, 74, subTop - 16);
      drawHArrow(338, 296, subTop - 16);
      ctx.fillStyle = '#fbbf24';
      ctx.font = '10px sans-serif';
      ctx.fillText('面內壓縮', 53, subTop - 24);
      ctx.fillText('面內壓縮', 317, subTop - 24);
    }

    // 繪製雙層八面體 (左柱 & 右柱)
    const yMid = 195;
    const halfLayerSep = 54;
    const columns = [cx - colSpacing / 2, cx + colSpacing / 2];

    columns.forEach((colX, idx) => {
      const sign = idx === 0 ? -1 : 1;
      const dxApex = sign * Math.sin(tiltRad * 1.45) * 26;
      const niTop = { x: colX + dxApex * 0.45, y: yMid - halfLayerSep };
      const niBot = { x: colX + dxApex * 0.45, y: yMid + halfLayerSep };
      const oBridge = { x: colX - dxApex * 0.9, y: yMid };
      const oOuterTop = { x: colX - dxApex * 0.7, y: niTop.y - 42 };
      const oOuterBot = { x: colX - dxApex * 0.7, y: niBot.y + 42 };

      // 繪製八面體陰影多邊形
      const drawOctahedron = (
        ni: { x: number; y: number },
        topO: { x: number; y: number },
        botO: { x: number; y: number }
      ) => {
        const w = 32 * strainScaleX;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.48)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(topO.x, topO.y);
        ctx.lineTo(ni.x + w, ni.y);
        ctx.lineTo(botO.x, botO.y);
        ctx.lineTo(ni.x - w, ni.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 水平 O-Ni-O 鍵
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.beginPath();
        ctx.moveTo(ni.x - w, ni.y);
        ctx.lineTo(ni.x + w, ni.y);
        ctx.stroke();

        // 平面氧原子
        [ni.x - w, ni.x + w].forEach((ox) => {
          ctx.fillStyle = '#f87171';
          ctx.beginPath();
          ctx.arc(ox, ni.y, 4.2, 0, Math.PI * 2);
          ctx.fill();
        });
      };

      drawOctahedron(niTop, oOuterTop, oBridge);
      drawOctahedron(niBot, oBridge, oOuterBot);

      // 繪製 d_z2 軌域花瓣與層間雜化輝光
      const overlapAlpha = 0.25 + 0.65 * (metrics.interlayerHoppingRatio - 0.5) * 2;
      const lobeLen = 28 + 11 * (metrics.interlayerHoppingRatio - 0.5) * 2;
      const drawDz2 = (ni: { x: number; y: number }, dir: number) => {
        ctx.save();
        ctx.translate(ni.x, ni.y);
        const tilt = Math.atan2(oBridge.y - ni.y, oBridge.x - ni.x) - (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
        ctx.rotate(tilt * 0.5);
        ctx.fillStyle = `rgba(34, 211, 238, ${Math.min(0.85, overlapAlpha)})`;
        ctx.beginPath();
        ctx.ellipse(0, dir * (lobeLen * 0.55), 8.5, lobeLen * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
        ctx.beginPath();
        ctx.ellipse(0, -dir * (lobeLen * 0.42), 7.5, lobeLen * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
        // 環狀腰帶 (d_z2 torus)
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 14, 4.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      };

      drawDz2(niTop, 1);
      drawDz2(niBot, -1);

      // Ni-O-Ni 頂點氧連接橋與超導庫珀對光束
      ctx.strokeStyle =
        metrics.phaseTone === 'sc_zero'
          ? '#34d399'
          : metrics.phaseTone === 'sc_onset'
            ? '#38bdf8'
            : '#f59e0b';
      ctx.lineWidth = 2.2 + 2.5 * ((metrics.bondAngleDeg - 162) / 18);
      ctx.beginPath();
      ctx.moveTo(niTop.x, niTop.y);
      ctx.lineTo(oBridge.x, oBridge.y);
      ctx.lineTo(niBot.x, niBot.y);
      ctx.stroke();

      // 頂點氧原子 (Apical Oxygen)
      [oOuterTop, oBridge, oOuterBot].forEach((op, oIdx) => {
        ctx.fillStyle = oIdx === 1 ? '#fbbf24' : '#ef4444';
        ctx.beginPath();
        ctx.arc(op.x, op.y, oIdx === 1 ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fill();
        if (oIdx === 1) {
          ctx.strokeStyle = '#fef3c7';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      });

      // 鎳原子 (Ni)
      [niTop, niBot].forEach((ni) => {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(ni.x, ni.y, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      });

      // 右柱標示角度 θ
      if (idx === 1) {
        ctx.fillStyle = '#fde68a';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`θ=${metrics.bondAngleDeg.toFixed(1)}°`, oBridge.x + 12, oBridge.y + 4);
      }
    });

    // 圖例
    ctx.textAlign = 'left';
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('● Ni 離子', 24, 66);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('● 頂點氧 (Apical O)', 92, 66);
    ctx.fillStyle = '#22d3ee';
    ctx.fillText('▮ d_z² 垂直軌域交疊', 208, 66);

    // 右半部：能帶與 dz2 成鍵/反鍵分裂示意 (x: 365..545)
    const bandBoxX = 368;
    const bandBoxY = 66;
    const bandBoxW = 176;
    const bandBoxH = 296;
    ctx.fillStyle = '#0b1220';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.fillRect(bandBoxX, bandBoxY, bandBoxW, bandBoxH);
    ctx.strokeRect(bandBoxX, bandBoxY, bandBoxW, bandBoxH);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('d_z² 層間成鍵－反鍵能帶', bandBoxX + bandBoxW / 2, bandBoxY + 20);

    // 費米能階 E_F 虛線
    const efY = bandBoxY + 135;
    ctx.strokeStyle = '#94a3b8';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(bandBoxX + 14, efY);
    ctx.lineTo(bandBoxX + bandBoxW - 14, efY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'right';
    ctx.fillText('E_F', bandBoxX + bandBoxW - 16, efY - 5);

    // 成鍵態 (Bonding γ) 拋物線與反鍵態拋物線
    const pxPerEv = 220;
    const bondingTopY = efY - metrics.bondingBandShiftEv * pxPerEv;
    const splittingPx = 68 + 64 * ((metrics.bondAngleDeg - 162) / 18);
    const antibondingBotY = bondingTopY - splittingPx;

    // 繪製 Bonding band (往下彎曲的電洞型 γ 口袋)
    ctx.strokeStyle = metrics.bondingBandShiftEv > 0 ? '#34d399' : '#64748b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let dx = -56; dx <= 56; dx += 2) {
      const x = bandBoxX + bandBoxW / 2 + dx;
      const y = bondingTopY + (dx * dx) * 0.022;
      if (dx === -56) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 繪製 Antibonding band (往上彎曲)
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let dx = -56; dx <= 56; dx += 2) {
      const x = bandBoxX + bandBoxW / 2 + dx;
      const y = antibondingBotY - (dx * dx) * 0.018;
      if (dx === -56) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 標示是否跨越費米能階
    ctx.textAlign = 'center';
    ctx.font = '10px sans-serif';
    if (metrics.bondingBandShiftEv > 0) {
      ctx.fillStyle = '#34d399';
      ctx.fillText('γ 成鍵帶已跨越 E_F', bandBoxX + bandBoxW / 2, bandBoxY + 242);
      ctx.fillStyle = '#a7f3d0';
      ctx.fillText('雙層自旋單重態配對開啟', bandBoxX + bandBoxW / 2, bandBoxY + 258);
    } else {
      ctx.fillStyle = '#f87171';
      ctx.fillText('γ 成鍵帶仍沉在 E_F 下方', bandBoxX + bandBoxW / 2, bandBoxY + 242);
      ctx.fillStyle = '#fca5a5';
      ctx.fillText('層間雜化不足 · 無常壓超導', bandBoxX + bandBoxW / 2, bandBoxY + 258);
    }
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '10px monospace';
    ctx.fillText(
      `t_⊥ 相對強度: ${(metrics.interlayerHoppingRatio * 100).toFixed(0)}%`,
      bandBoxX + bandBoxW / 2,
      bandBoxY + 280
    );
  }, [metrics]);

  // 繪製右側：外延應變-溫度相圖 + 即時電阻溫度曲線 R(T)
  useEffect(() => {
    const canvas = phaseCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    // 上半部：外延應變 vs 溫度相圖 (y: 16..228)
    const padL = 52;
    const padR = 20;
    const topY = 34;
    const phaseH = 180;
    const plotW = W - padL - padR;

    const minStrain = -2.5; // 最強壓應變
    const maxStrain = 0.5;  // 張應變
    const maxT = 160;

    const sx = (eps: number) =>
      padL + ((maxStrain - eps) / (maxStrain - minStrain)) * plotW; // 左張應變 -> 右強壓應變
    const ty = (t: number) => topY + phaseH - (Math.min(maxT, Math.max(0, t)) / maxT) * phaseH;

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('常壓外延應變－溫度相圖 (1 atm) 與電阻轉變曲線', 16, 22);

    // 背景格線
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    [0, 40, 80, 120, 160].forEach((t) => {
      const y = ty(t);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${t}K`, padL - 6, y + 3);
    });

    // McMillan 常規聲子極限參考線 (~39 K)
    const mcmY = ty(39);
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.55)';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, mcmY);
    ctx.lineTo(padL + plotW, mcmY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#f472b6';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('McMillan 常規聲子極限 (~39 K)', padL + 6, mcmY - 5);

    // 繪製密度波競爭序區域與曲線
    ctx.beginPath();
    ctx.moveTo(sx(maxStrain), ty(0));
    for (let i = 0; i <= 120; i++) {
      const eps = maxStrain - (i / 120) * (maxStrain - minStrain);
      const m = computeNickelateMetrics(eps, 1, composition, 10);
      ctx.lineTo(sx(eps), ty(m.tDwK));
    }
    ctx.lineTo(sx(minStrain), ty(0));
    ctx.closePath();
    ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
    ctx.fill();

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const eps = maxStrain - (i / 120) * (maxStrain - minStrain);
      const m = computeNickelateMetrics(eps, 1, composition, 10);
      const px = sx(eps);
      const py = ty(m.tDwK);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // 繪製超導 Tc,onset 圓頂
    ctx.beginPath();
    ctx.moveTo(sx(maxStrain), ty(0));
    for (let i = 0; i <= 120; i++) {
      const eps = maxStrain - (i / 120) * (maxStrain - minStrain);
      const m = computeNickelateMetrics(eps, 1, composition, 10);
      ctx.lineTo(sx(eps), ty(m.tcOnsetK));
    }
    ctx.lineTo(sx(minStrain), ty(0));
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.fill();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const eps = maxStrain - (i / 120) * (maxStrain - minStrain);
      const m = computeNickelateMetrics(eps, 1, composition, 10);
      const px = sx(eps);
      const py = ty(m.tcOnsetK);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // 繪製零電阻 Tc,zero 圓頂
    ctx.beginPath();
    ctx.moveTo(sx(maxStrain), ty(0));
    for (let i = 0; i <= 120; i++) {
      const eps = maxStrain - (i / 120) * (maxStrain - minStrain);
      const m = computeNickelateMetrics(eps, 1, composition, 10);
      ctx.lineTo(sx(eps), ty(m.tcZeroK));
    }
    ctx.lineTo(sx(minStrain), ty(0));
    ctx.closePath();
    ctx.fillStyle = 'rgba(52, 211, 153, 0.34)';
    ctx.fill();

    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const eps = maxStrain - (i / 120) * (maxStrain - minStrain);
      const m = computeNickelateMetrics(eps, 1, composition, 10);
      const px = sx(eps);
      const py = ty(m.tcZeroK);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // X 軸應變刻度
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    [0.5, 0, -0.5, -1.0, -1.5, -2.0, -2.5].forEach((eps) => {
      ctx.fillText(`${eps.toFixed(1)}%`, sx(eps), topY + phaseH + 14);
    });
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText('有效面內應變 ε_ab  (右方為更強外延壓應變)', padL + plotW / 2, topY + phaseH + 28);

    // 當前工作點十字準星
    const curX = sx(metrics.effectiveStrainPct);
    const curY = ty(tempK);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(curX, topY);
    ctx.lineTo(curX, topY + phaseH);
    ctx.moveTo(padL, curY);
    ctx.lineTo(padL + plotW, curY);
    ctx.stroke();

    ctx.fillStyle =
      metrics.phaseTone === 'sc_zero'
        ? '#34d399'
        : metrics.phaseTone === 'sc_onset'
          ? '#38bdf8'
          : metrics.phaseTone === 'dw'
            ? '#fbbf24'
            : '#f8fafc';
    ctx.beginPath();
    ctx.arc(curX, curY, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 下半部：電阻-溫度曲線 R(T) (y: 262..354)
    const rTop = 264;
    const rH = 88;
    ctx.fillStyle = '#0b1220';
    ctx.strokeStyle = '#1e293b';
    ctx.fillRect(padL, rTop, plotW, rH);
    ctx.strokeRect(padL, rTop, plotW, rH);

    const rx = (t: number) => padL + (t / 150) * plotW;
    const ry = (r: number) => rTop + rH - 8 - Math.min(1.25, Math.max(0, r)) * (rH - 22);

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let t = 1; t <= 150; t += 1) {
      const r = normalizedResistanceAtTemp(t, metrics);
      const px = rx(t);
      const py = ry(r);
      if (t === 1) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // 標註 R(T) 當前溫度點
    const rPtX = rx(Math.min(150, tempK));
    const rPtY = ry(currentR);
    ctx.fillStyle = metrics.phaseTone === 'sc_zero' ? '#34d399' : '#f43f5e';
    ctx.beginPath();
    ctx.arc(rPtX, rPtY, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('R(T) / R(150 K)', padL + 8, rTop + 14);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(
      `T = ${tempK} K  →  R/R₁₅₀ = ${currentR.toFixed(3)}`,
      padL + plotW - 8,
      rTop + 14
    );
    ctx.fillStyle = '#64748b';
    ctx.font = '9px monospace';
    ctx.textAlign = 'center';
    [0, 30, 60, 90, 120, 150].forEach((t) => {
      ctx.fillText(`${t}K`, rx(t), rTop + rH + 12);
    });
  }, [metrics, tempK, composition, currentR]);

  const applyPreset = (preset: 'bulk' | 'ko_la' | 'zhou_pr' | 'thick_relaxed') => {
    if (preset === 'bulk') {
      setNominalStrainPct(0);
      setThicknessUc(12);
      setComposition('la_pure');
      setTempK(40);
    } else if (preset === 'ko_la') {
      setNominalStrainPct(-1.9);
      setThicknessUc(3);
      setComposition('la_pure');
      setTempK(18);
    } else if (preset === 'zhou_pr') {
      setNominalStrainPct(-2.0);
      setThicknessUc(2);
      setComposition('la_pr_doped');
      setTempK(16);
    } else {
      setNominalStrainPct(-2.0);
      setThicknessUc(10);
      setComposition('la_pr_doped');
      setTempK(28);
    }
  };

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* 標題與相態指示 */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              雙層鎳酸鹽常壓薄膜應變－能帶與超導圓頂模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              調節基板外延壓應變 ε_ab 與薄膜厚度，即時觀察頂點氧鍵角拉直、d_z² 能帶跨越費米面與常壓 T_c 圓頂演化
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              metrics.phaseTone === 'sc_zero'
                ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
                : metrics.phaseTone === 'sc_onset'
                  ? 'border-sky-500/45 bg-sky-950/60 text-sky-300'
                  : metrics.phaseTone === 'dw'
                    ? 'border-amber-500/45 bg-amber-950/60 text-amber-300'
                    : 'border-slate-600 bg-slate-800 text-slate-300'
            }`}
          >
            {metrics.phaseLabel}
          </span>
        </div>

        {/* 成分切換與情境預設 */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">薄膜成分：</span>
          <button
            type="button"
            onClick={() => setComposition('la_pure')}
            className={`rounded-md px-2.5 py-1 font-medium transition ${
              composition === 'la_pure'
                ? 'bg-sky-500/25 text-sky-300 ring-1 ring-sky-400/50'
                : 'bg-slate-950 text-slate-400 hover:text-slate-200'
            }`}
          >
            純 La₃Ni₂O₇ 薄膜 (Ko 2025)
          </button>
          <button
            type="button"
            onClick={() => setComposition('la_pr_doped')}
            className={`rounded-md px-2.5 py-1 font-medium transition ${
              composition === 'la_pr_doped'
                ? 'bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/50'
                : 'bg-slate-950 text-slate-400 hover:text-slate-200'
            }`}
          >
            Pr 摻雜 (La,Pr)₃Ni₂O₇ 薄膜 (Zhou 2025)
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => applyPreset('bulk')}
            className="rounded-lg border border-slate-700/80 bg-slate-950/80 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
          >
            常壓塊材 (無應變)
          </button>
          <button
            type="button"
            onClick={() => applyPreset('ko_la')}
            className="rounded-lg border border-sky-600/40 bg-sky-950/40 px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-900/50"
          >
            La₃Ni₂O₇/SrLaAlO₄
          </button>
          <button
            type="button"
            onClick={() => applyPreset('zhou_pr')}
            className="rounded-lg border border-emerald-600/40 bg-emerald-950/40 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            Pr 摻雜 &gt;40 K 薄膜
          </button>
          <button
            type="button"
            onClick={() => applyPreset('thick_relaxed')}
            className="rounded-lg border border-amber-600/40 bg-amber-950/40 px-2.5 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-900/50"
          >
            厚膜應變鬆弛退化
          </button>
        </div>
      </div>

      {/* 雙視圖 Canvas */}
      <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas
            ref={crystalCanvasRef}
            width={560}
            height={380}
            className="block w-full h-auto rounded-lg"
          />
        </div>
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas
            ref={phaseCanvasRef}
            width={560}
            height={380}
            className="block w-full h-auto rounded-lg"
          />
        </div>
      </div>

      {/* 關鍵物理讀數 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">Ni–O–Ni 層間鍵角 θ</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {metrics.bondAngleDeg.toFixed(1)}°
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">起始超導 T_c,onset</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-sky-300">
            {metrics.tcOnsetK > 1 ? `${metrics.tcOnsetK.toFixed(1)} K` : '無超導'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">零電阻溫度 T_c,zero</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {metrics.tcZeroK > 0.5 ? `${metrics.tcZeroK.toFixed(1)} K` : '未達零電阻'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">密度波競爭序 T_DW</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-rose-300">
            {metrics.tDwK > 5 ? `${metrics.tDwK.toFixed(0)} K` : '已遭壓制'}
          </div>
        </div>
      </div>

      {/* 滑桿控制列 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">基板名義應變 ε_ab</span>
            <span className="font-mono font-bold text-cyan-300">
              {nominalStrainPct.toFixed(1)}%
            </span>
          </div>
          <input
            type="range"
            min={-2.5}
            max={0.5}
            step={0.1}
            value={nominalStrainPct}
            onChange={(e) => setNominalStrainPct(parseFloat(e.target.value))}
            className="mt-2 w-full accent-cyan-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>−2.5% (強壓縮)</span>
            <span>0%</span>
            <span>+0.5% (拉伸)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">薄膜厚度 (晶胞層數)</span>
            <span className="font-mono font-bold text-amber-300">
              {thicknessUc} u.c. ({(metrics.relaxFactor * 100).toFixed(0)}% 相干)
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={12}
            step={1}
            value={thicknessUc}
            onChange={(e) => setThicknessUc(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>1 u.c. (極薄界面)</span>
            <span>12 u.c. (應變鬆弛)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">量測溫度 T</span>
            <span className="font-mono font-bold text-emerald-300">
              {tempK} K
            </span>
          </div>
          <input
            type="range"
            min={2}
            max={150}
            step={1}
            value={tempK}
            onChange={(e) => setTempK(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>2 K (液氦)</span>
            <span>77 K (液氮)</span>
            <span>150 K</span>
          </div>
        </div>
      </div>

      {/* 簡化模型邊界聲明 */}
      <div className="mt-4 space-y-2 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-300">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] text-slate-400">
          模型簡化邊界註記：本模擬器為現象學應變－能帶耦合模型，依據 Ko et al. (2025) 與 Zhou et al. (2025) 實驗趨勢參數化呈現外延壓應變對層間鍵角、密度波競爭序與常壓薄膜 T_c 圓頂之影響；實際薄膜極度依賴臭氧退火氧化學計量、Sr/Pr 陽離子分佈與界面缺陷，目前常壓超導仍僅限於極薄外延薄膜，尚未實現宏觀塊材或液氮溫區（77 K）常壓零電阻。
        </p>
      </div>
    </div>
  );
};
