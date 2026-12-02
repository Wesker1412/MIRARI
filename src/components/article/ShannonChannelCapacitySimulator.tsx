import React, { useState, useEffect, useRef, useMemo } from 'react';

/**
 * ShannonChannelCapacitySimulator
 * 雙面板高維通道編碼模擬器：
 *   1. 面板一：N 維訊號空間球體裝填（Sphere Packing）剖面 + 正規化 χ_N 雜訊球殼徑向機率密度分布
 *   2. 面板二：香農通道容量極限曲線 C = B log₂(1 + S/N) 與有限區塊長度（Finite-Blocklength Dispersion）錯誤率曲線
 * 採用 Polyanskiy–Poor–Verdú 有限區塊色散漸近近似估計區塊錯誤率 P_B，並以單通道高斯隨機向量模擬呈現即時封包傳輸對比。
 */

// 標準常態互補累積分佈 Q(x) ≈ 0.5 * erfc(x / sqrt(2))
function erfcApprox(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const ans =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))
    );
  return x >= 0 ? ans : 2 - ans;
}

function qFunction(x: number): number {
  return 0.5 * erfcApprox(x / Math.SQRT2);
}

// Stirling 近似計算對數 Gamma ln Γ(z)，用於繪製任意維度 N 的 χ_N 球殼機率密度
function logGamma(z: number): number {
  const c = [
    76.180091729471,
    -86.505320329417,
    24.014098240831,
    -1.2317395724502,
    0.00120865097387,
    -0.00000539523938,
  ];
  let y = z;
  let tmp = z + 5.5;
  tmp -= (z + 0.5) * Math.log(tmp);
  let ser = 1.00000000019001;
  for (let j = 0; j < 6; j++) {
    y += 1;
    ser += c[j] / y;
  }
  return -tmp + Math.log((2.506628274631 * ser) / z);
}

// 正規化雜訊半徑 u = ||z|| / sqrt(N * N0) 的機率密度 f_N(u)
function normalizedNoiseRadiusPdf(u: number, dimN: number): number {
  if (u <= 0) return 0;
  const k = dimN / 2;
  const logPdf =
    Math.log(2) +
    k * Math.log(k) +
    (dimN - 1) * Math.log(u) -
    k * u * u -
    logGamma(k);
  return Math.exp(Math.max(-60, Math.min(20, logPdf)));
}

export const ShannonChannelCapacitySimulator: React.FC = () => {
  const [snrDb, setSnrDb] = useState<number>(6.0); // dB (-4 to 18)
  const [bandwidthMhz, setBandwidthMhz] = useState<number>(10); // B (MHz)
  const [rateMbps, setRateMbps] = useState<number>(16.0); // R (Mbps)
  const [blockDimN, setBlockDimN] = useState<number>(64); // 區塊長度（實維度 N = 2BT）
  const [trialSeed, setTrialSeed] = useState<number>(1);

  const sphereCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const capacityCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const metrics = useMemo(() => {
    const snrLinear = Math.pow(10, snrDb / 10);
    const capacityMbps = bandwidthMhz * Math.log2(1 + snrLinear);
    const cPerDim = 0.5 * Math.log2(1 + snrLinear); // bits / real dimension
    const rPerDim = rateMbps / (2 * bandwidthMhz); // bits / real dimension

    // 通道色散 V(SNR) (bits² / real dimension), Polyanskiy-Poor-Verdu 精確公式
    const log2e = Math.LOG2E;
    const vDisp =
      ((snrLinear * (snrLinear + 2)) / (2 * Math.pow(snrLinear + 1, 2))) *
      log2e *
      log2e;

    // 有限區塊長度區塊錯誤率 (BLER) 與近似位元錯誤率 (BER)
    const zArg = (Math.sqrt(blockDimN) * (cPerDim - rPerDim)) / Math.sqrt(Math.max(1e-6, vDisp));
    const blockErrorProb = Math.max(1e-7, Math.min(0.9999, qFunction(zArg)));
    // 隨機編碼中發生區塊錯誤時，錯解碼字平均翻轉約一半位元（僅為幾何直覺示意）
    const bitErrorEst = Math.min(0.5, blockErrorProb * 0.5);

    // 球體裝填密度比較 (2^(N(r - c)))，僅於 log 尺度呈現
    const log2PackingRatio = blockDimN * (rPerDim - cPerDim);
    // 高維雜訊球殼相對寬度 σ_r / μ_r ≈ 1 / √(2N)
    const shellRelativeWidth = 1 / Math.sqrt(2 * blockDimN);

    const isBelowCapacity = rateMbps <= capacityMbps;
    const loadRatio = rateMbps / Math.max(1e-6, capacityMbps);

    // 隨機抽樣 20 筆模擬傳輸封包結果
    let seed =
      (Math.round((snrDb + 10) * 31) +
        Math.round(rateMbps * 17) +
        blockDimN * 13 +
        trialSeed * 197) >>>
      0;
    const packetOutcomes: boolean[] = [];
    for (let i = 0; i < 20; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const u = (seed & 0xfffffff) / 0x10000000;
      packetOutcomes.push(u >= blockErrorProb);
    }

    return {
      snrLinear,
      capacityMbps,
      cPerDim,
      rPerDim,
      blockErrorProb,
      bitErrorEst,
      log2PackingRatio,
      shellRelativeWidth,
      isBelowCapacity,
      loadRatio,
      packetOutcomes,
    };
  }, [snrDb, bandwidthMhz, rateMbps, blockDimN, trialSeed]);

  // 繪製面板一：高維球體裝填剖面 + 正規化雜訊球殼徑向密度
  useEffect(() => {
    const canvas = sphereCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const cssW = 460;
    const cssH = 340;
    if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
      canvas.width = cssW * dpr;
      canvas.height = cssH * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#050814';
    ctx.fillRect(0, 0, cssW, cssH);

    // === 上半區 (y: 0..195): 高維訊號球體裝填 2D 投影示意 ===
    const cx = cssW * 0.5;
    const cy = 104;
    const totalSphereR = 76; // 總接收能量半徑 √(N(S+N0))
    const snrFactor = Math.sqrt(1 / (1 + metrics.snrLinear));
    const noiseSphereR = Math.max(10, Math.min(totalSphereR * 0.85, totalSphereR * snrFactor));
    // 隨維度 N 增加，球殼厚度與視覺重疊度反映 R vs C
    const shellThickness = Math.max(1.5, noiseSphereR * metrics.shellRelativeWidth * 2.2);

    // 總接收能量球外圈
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(cx, cy, totalSphereR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(30, 41, 59, 0.25)';
    ctx.beginPath();
    ctx.arc(cx, cy, totalSphereR, 0, Math.PI * 2);
    ctx.fill();

    // 在接收球內擺放若干碼字球（當 R < C 且 N 夠大時清晰分離，R > C 時擁擠重疊）
    const numShowSpheres = 9;
    const overlapSpread = metrics.isBelowCapacity
      ? 1.0 - Math.min(0.42, (1 - metrics.loadRatio) * 0.55)
      : 0.48;
    const packRingR = Math.max(8, (totalSphereR - noiseSphereR * 0.7) * overlapSpread);

    for (let i = 0; i < numShowSpheres; i++) {
      const ang = (i / numShowSpheres) * Math.PI * 2 + 0.3;
      const ring = i === 0 ? 0 : packRingR * (i % 2 === 0 ? 0.92 : 0.62);
      const sx = cx + ring * Math.cos(ang);
      const sy = cy + ring * Math.sin(ang);
      const isTarget = i === 1;

      // 解碼球殼（薄殼隨 N 變薄）
      ctx.fillStyle = isTarget
        ? metrics.isBelowCapacity
          ? 'rgba(52, 211, 153, 0.16)'
          : 'rgba(244, 63, 94, 0.20)'
        : metrics.isBelowCapacity
        ? 'rgba(56, 189, 248, 0.08)'
        : 'rgba(251, 113, 133, 0.12)';
      ctx.beginPath();
      ctx.arc(sx, sy, noiseSphereR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isTarget
        ? metrics.isBelowCapacity
          ? 'rgba(52, 211, 153, 0.85)'
          : 'rgba(251, 113, 133, 0.9)'
        : metrics.isBelowCapacity
        ? 'rgba(56, 189, 248, 0.45)'
        : 'rgba(251, 113, 133, 0.45)';
      ctx.lineWidth = isTarget ? Math.max(1.2, shellThickness * 0.35) : 1.0;
      ctx.beginPath();
      ctx.arc(sx, sy, noiseSphereR, 0, Math.PI * 2);
      ctx.stroke();

      // 中心碼字點
      ctx.fillStyle = isTarget ? '#fbbf24' : '#7dd3fc';
      ctx.beginPath();
      ctx.arc(sx, sy, isTarget ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // 在目標碼字周圍撒上幾個模擬接收向量點（其徑向分佈寬度反比於 √N）
    const targetAng = (1 / numShowSpheres) * Math.PI * 2 + 0.3;
    const tx = cx + packRingR * 0.62 * Math.cos(targetAng);
    const ty = cy + packRingR * 0.62 * Math.sin(targetAng);
    let pSeed = (blockDimN * 97 + trialSeed * 53) >>> 0;
    for (let k = 0; k < 10; k++) {
      pSeed = (Math.imul(pSeed, 1664525) + 1013904223) >>> 0;
      const a = ((pSeed & 0xffff) / 0xffff) * Math.PI * 2;
      pSeed = (Math.imul(pSeed, 1664525) + 1013904223) >>> 0;
      const g = ((pSeed & 0xffff) / 0xffff - 0.5) * 2;
      const rSamp = noiseSphereR * (1 + g * metrics.shellRelativeWidth * 2.4);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(tx + rSamp * Math.cos(a), ty + rSamp * Math.sin(a), 1.7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`高維訊號球體裝填 (維度 N = ${blockDimN})`, 14, 18);

    ctx.fillStyle = metrics.isBelowCapacity ? '#6ee7b7' : '#fda4af';
    ctx.font = 'bold 10.5px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(
      metrics.isBelowCapacity ? 'R ≤ C：球體可分離裝填' : 'R > C：球體幾何重疊碰撞',
      cssW - 14,
      18
    );

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`總能量球 R_tot = √(N(S+N₀))`, 14, cy + 68);
    ctx.textAlign = 'right';
    ctx.fillText(`雜訊球殼寬度 ≈ 1/√(2N) = ${(metrics.shellRelativeWidth * 100).toFixed(1)}%`, cssW - 14, cy + 68);

    // === 下半區 (y: 205..330): 正規化雜訊半徑 χ_N / √N 球殼集中密度 ===
    const plotL = 44;
    const plotR = 16;
    const plotT = 212;
    const plotB = 28;
    const plotW = cssW - plotL - plotR;
    const plotH = cssH - plotT - plotB;

    const uMin = 0.0;
    const uMax = 2.0;
    const xOfU = (u: number) => plotL + ((u - uMin) / (uMax - uMin)) * plotW;

    // 計算當前 N 與參考 N=2 的最大峰值以自適應縱軸（保留固定比較感）
    const samplesCur: Array<{ u: number; p: number }> = [];
    const samplesN2: Array<{ u: number; p: number }> = [];
    let maxPdf = 2.5;
    for (let i = 0; i <= 140; i++) {
      const u = 0.02 + (i / 140) * (uMax - 0.02);
      const pCur = normalizedNoiseRadiusPdf(u, blockDimN);
      const p2 = normalizedNoiseRadiusPdf(u, 2);
      samplesCur.push({ u, p: pCur });
      samplesN2.push({ u, p: p2 });
      if (pCur > maxPdf) maxPdf = pCur;
    }
    const yOfP = (p: number) => plotT + plotH * (1 - Math.min(1, p / (maxPdf * 1.08)));

    // 參考線 u = 1.0（理論集中半徑）
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(xOfU(1.0), plotT);
    ctx.lineTo(xOfU(1.0), plotT + plotH);
    ctx.stroke();
    ctx.setLineDash([]);

    // 基準線與 N=2 對照曲線
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    samplesN2.forEach((pt, idx) => {
      const x = xOfU(pt.u);
      const y = yOfP(pt.p);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // 當前 N 曲線與半透明填充
    ctx.fillStyle = 'rgba(56, 189, 248, 0.20)';
    ctx.beginPath();
    ctx.moveTo(xOfU(samplesCur[0].u), plotT + plotH);
    samplesCur.forEach((pt) => ctx.lineTo(xOfU(pt.u), yOfP(pt.p)));
    ctx.lineTo(xOfU(samplesCur[samplesCur.length - 1].u), plotT + plotH);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    samplesCur.forEach((pt, idx) => {
      const x = xOfU(pt.u);
      const y = yOfP(pt.p);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // X 軸
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotL, plotT + plotH);
    ctx.lineTo(cssW - plotR, plotT + plotH);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    [0, 0.5, 1.0, 1.5, 2.0].forEach((uTick) => {
      ctx.fillText(uTick.toFixed(1), xOfU(uTick), plotT + plotH + 12);
    });
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText('正規化雜訊半徑 ||z|| / √(N·N₀)  （N 越大越集中於 1.0 薄殼）', plotL + plotW / 2, cssH - 4);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('— N = 2 (寬散)', plotL + 4, plotT + 12);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`— N = ${blockDimN} (集中)`, plotL + 4, plotT + 25);
  }, [blockDimN, metrics, trialSeed]);

  // 繪製面板二：香農極限曲線 C = B log2(1+S/N) 與有限區塊錯誤率對 N
  useEffect(() => {
    const canvas = capacityCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const cssW = 460;
    const cssH = 340;
    if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
      canvas.width = cssW * dpr;
      canvas.height = cssH * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#050814';
    ctx.fillRect(0, 0, cssW, cssH);

    // === 上半區 (y: 26..186): 香農容量曲線 C(SNR) ===
    const padL = 48;
    const padR = 16;
    const topY = 26;
    const topH = 152;
    const plotW = cssW - padL - padR;

    const snrMin = -4;
    const snrMax = 18;
    const maxCapPlot = bandwidthMhz * Math.log2(1 + Math.pow(10, snrMax / 10));
    const yScaleMax = Math.max(maxCapPlot * 1.05, rateMbps * 1.15);

    const xOfSnr = (db: number) => padL + ((db - snrMin) / (snrMax - snrMin)) * plotW;
    const yOfRate = (r: number) => topY + topH * (1 - Math.min(1, Math.max(0, r / yScaleMax)));

    // 可達區域填充 (R <= C)
    ctx.fillStyle = 'rgba(52, 211, 153, 0.10)';
    ctx.beginPath();
    ctx.moveTo(xOfSnr(snrMin), topY + topH);
    for (let i = 0; i <= 80; i++) {
      const db = snrMin + (i / 80) * (snrMax - snrMin);
      const cap = bandwidthMhz * Math.log2(1 + Math.pow(10, db / 10));
      ctx.lineTo(xOfSnr(db), yOfRate(cap));
    }
    ctx.lineTo(xOfSnr(snrMax), topY + topH);
    ctx.closePath();
    ctx.fill();

    // 不可達區域提示
    ctx.fillStyle = 'rgba(244, 63, 94, 0.06)';
    ctx.beginPath();
    ctx.moveTo(xOfSnr(snrMin), topY);
    ctx.lineTo(xOfSnr(snrMax), topY);
    for (let i = 80; i >= 0; i--) {
      const db = snrMin + (i / 80) * (snrMax - snrMin);
      const cap = bandwidthMhz * Math.log2(1 + Math.pow(10, db / 10));
      ctx.lineTo(xOfSnr(db), yOfRate(cap));
    }
    ctx.closePath();
    ctx.fill();

    // 格線
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.15)';
    ctx.lineWidth = 1;
    [0, 0.5, 1.0].forEach((f) => {
      const y = topY + topH * (1 - f);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(cssW - padR, y);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.round(yScaleMax * f)}`, padL - 6, y + 3);
    });

    // 香農容量極限曲線
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const db = snrMin + (i / 80) * (snrMax - snrMin);
      const cap = bandwidthMhz * Math.log2(1 + Math.pow(10, db / 10));
      const x = xOfSnr(db);
      const y = yOfRate(cap);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 當前作業點 (SNR, R)
    const opX = xOfSnr(snrDb);
    const opY = yOfRate(rateMbps);
    const capY = yOfRate(metrics.capacityMbps);

    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(opX, topY);
    ctx.lineTo(opX, topY + topH);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(opX, capY, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = metrics.isBelowCapacity ? '#38bdf8' : '#fb7185';
    ctx.beginPath();
    ctx.arc(opX, opY, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`香農通道容量曲線 C = B log₂(1 + S/N)  (B = ${bandwidthMhz} MHz)`, padL, 16);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    [-4, 0, 4, 8, 12, 16].forEach((dbTick) => {
      ctx.fillText(`${dbTick}dB`, xOfSnr(dbTick), topY + topH + 12);
    });

    // === 下半區 (y: 214..330): 區塊錯誤率 log10(P_B) 隨維度 N 變化 ===
    const botT = 214;
    const botH = 98;
    const nMin = 2;
    const nMax = 256;
    const xOfN = (n: number) => padL + ((n - nMin) / (nMax - nMin)) * plotW;
    const logPMin = -6;
    const logPMax = 0;
    const yOfLogP = (lp: number) =>
      botT + botH * (1 - (Math.max(logPMin, Math.min(logPMax, lp)) - logPMin) / (logPMax - logPMin));

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    [-6, -4, -2, 0].forEach((lp) => {
      const y = yOfLogP(lp);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(cssW - padR, y);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '9.5px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`10^${lp}`, padL - 5, y + 3);
    });

    // 繪製 P_B(N) 曲線
    const log2e = Math.LOG2E;
    const vDisp =
      ((metrics.snrLinear * (metrics.snrLinear + 2)) /
        (2 * Math.pow(metrics.snrLinear + 1, 2))) *
      log2e *
      log2e;
    ctx.strokeStyle = metrics.isBelowCapacity ? '#34d399' : '#fb7185';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i <= 90; i++) {
      const nVal = nMin + (i / 90) * (nMax - nMin);
      const z = (Math.sqrt(nVal) * (metrics.cPerDim - metrics.rPerDim)) / Math.sqrt(Math.max(1e-6, vDisp));
      const pVal = Math.max(1e-7, Math.min(0.9999, qFunction(z)));
      const x = xOfN(nVal);
      const y = yOfLogP(Math.log10(pVal));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 當前區塊長度 N 標點
    const curNX = xOfN(blockDimN);
    const curNY = yOfLogP(Math.log10(metrics.blockErrorProb));
    ctx.fillStyle = metrics.isBelowCapacity ? '#34d399' : '#fb7185';
    ctx.beginPath();
    ctx.arc(curNX, curNY, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('區塊錯誤率 P_B 隨區塊長度 N 的演化', padL + 4, botT + 11);
    ctx.textAlign = 'center';
    [2, 64, 128, 192, 256].forEach((nTick) => {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '9.5px monospace';
      ctx.fillText(`${nTick}`, xOfN(nTick), botT + botH + 11);
    });
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.fillText('編碼區塊長度 N（維度數）', padL + plotW / 2, cssH - 4);
  }, [snrDb, bandwidthMhz, rateMbps, blockDimN, metrics]);

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* 標題列 */}
      <div className="flex flex-col gap-2 border-b border-slate-700/80 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="text-base sm:text-lg font-bold tracking-wide text-emerald-300">
            香農通道容量與高維球體裝填實驗室：R &lt; C 時為何能趨近零錯誤？
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            同時觀察高維雜訊球殼隨維度 N 集中成極薄肥皂泡殼，以及編碼速率跨越香農極限 C 時的錯誤率劇變
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              metrics.isBelowCapacity
                ? 'border-emerald-500/40 bg-emerald-950/70 text-emerald-300'
                : 'border-rose-500/40 bg-rose-950/70 text-rose-300'
            }`}
          >
            {metrics.isBelowCapacity ? '可達區域 (R ≤ C)' : '超載碰撞 (R > C)'}
          </span>
          <button
            type="button"
            onClick={() => setTrialSeed((s) => s + 1)}
            className="rounded-lg bg-emerald-700 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-600"
          >
            重抽封包測試
          </button>
        </div>
      </div>

      {/* 雙面板 Canvas */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/80 p-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-bold text-sky-300">面板一：高維球體裝填與雜訊球殼集中</span>
            <span className="font-mono text-[11px] text-slate-400">
              log₂(裝填比) = {metrics.log2PackingRatio.toFixed(1)}
            </span>
          </div>
          <div className="min-w-0 overflow-hidden rounded-lg border border-slate-800/80 bg-slate-950">
            <canvas ref={sphereCanvasRef} className="block w-full h-auto" />
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/80 p-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-bold text-emerald-300">面板二：香農極限曲線與即時誤碼率</span>
            <span className="font-mono text-[11px] text-slate-400">
              R / C = {(metrics.loadRatio * 100).toFixed(0)}%
            </span>
          </div>
          <div className="min-w-0 overflow-hidden rounded-lg border border-slate-800/80 bg-slate-950">
            <canvas ref={capacityCanvasRef} className="block w-full h-auto" />
          </div>
        </div>
      </div>

      {/* 遙測指標 + 20 個模擬封包指示條 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] text-slate-400">香農極限容量 C</div>
          <div className="mt-0.5 font-mono text-base sm:text-lg font-bold text-emerald-300">
            {metrics.capacityMbps.toFixed(1)} Mbps
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] text-slate-400">當前傳輸碼率 R</div>
          <div
            className={`mt-0.5 font-mono text-base sm:text-lg font-bold ${
              metrics.isBelowCapacity ? 'text-sky-300' : 'text-rose-300'
            }`}
          >
            {rateMbps.toFixed(1)} Mbps
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] text-slate-400">估計區塊錯誤率 P_B</div>
          <div
            className={`mt-0.5 font-mono text-base sm:text-lg font-bold ${
              metrics.blockErrorProb < 0.01 ? 'text-emerald-300' : 'text-amber-300'
            }`}
          >
            {metrics.blockErrorProb < 0.001
              ? metrics.blockErrorProb.toExponential(1)
              : `${(metrics.blockErrorProb * 100).toFixed(2)}%`}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5">
          <div className="text-[11px] text-slate-400">20 筆模擬封包解碼</div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {metrics.packetOutcomes.map((ok, i) => (
              <span
                key={i}
                title={ok ? '正確解碼' : '雜訊越界碰撞'}
                className={`inline-block h-2.5 w-2.5 rounded-sm ${
                  ok ? 'bg-emerald-400' : 'bg-rose-500'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* 參數控制區 */}
      <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="min-w-0">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>訊雜比 SNR (dB)</span>
            <span className="font-mono font-bold text-emerald-300">
              {snrDb.toFixed(1)} dB ({metrics.snrLinear.toFixed(1)}×)
            </span>
          </div>
          <input
            type="range"
            min={-4}
            max={18}
            step={0.5}
            value={snrDb}
            onChange={(e) => setSnrDb(parseFloat(e.target.value))}
            className="mt-2 w-full accent-emerald-400"
          />
          <div className="mt-1 text-[11px] text-slate-400">決定總能量球與雜訊球的半徑比 √(1+S/N)</div>
        </div>

        <div className="min-w-0">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>通道頻寬 B (MHz)</span>
            <span className="font-mono font-bold text-cyan-300">{bandwidthMhz} MHz</span>
          </div>
          <input
            type="range"
            min={2}
            max={20}
            step={1}
            value={bandwidthMhz}
            onChange={(e) => setBandwidthMhz(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-cyan-400"
          />
          <div className="mt-1 text-[11px] text-slate-400">每秒提供的正交訊號維度數為 2B</div>
        </div>

        <div className="min-w-0">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>目標傳輸碼率 R</span>
            <span
              className={`font-mono font-bold ${
                metrics.isBelowCapacity ? 'text-sky-300' : 'text-rose-300'
              }`}
            >
              {rateMbps.toFixed(1)} Mbps
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={60}
            step={0.5}
            value={rateMbps}
            onChange={(e) => setRateMbps(parseFloat(e.target.value))}
            className="mt-2 w-full accent-sky-400"
          />
          <div className="mt-1 text-[11px] text-slate-400">碼率越高，裝入同一接收球的碼字球越擁擠</div>
        </div>

        <div className="min-w-0">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>編碼區塊長度 N (維度)</span>
            <span className="font-mono font-bold text-amber-300">N = {blockDimN}</span>
          </div>
          <input
            type="range"
            min={2}
            max={256}
            step={2}
            value={blockDimN}
            onChange={(e) => setBlockDimN(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-amber-400"
          />
          <div className="mt-1 text-[11px] text-slate-400">N 越大，雜訊球殼越薄，錯誤率隨之陡降</div>
        </div>
      </div>

      {/* 模型簡化邊界 */}
      <div className="mt-4 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-400">
        <span className="font-semibold text-slate-300">模型簡化邊界：</span>
        本模擬器假設理想連續時間可加性高斯白雜訊（AWGN）通道與平均功率限制，並以有限區塊色散（Channel Dispersion）高斯近似法估算隨機碼簿的區塊錯誤率 P_B，同時以二維投影示意 N 維球體裝填幾何；實際通訊系統（如 5G NR LDPC 或 Polar 碼）受限於有限星座點調變（如 QAM）、通道衰落與解碼演算法複雜度，可達速率通常略低於理論香農極限。
      </div>
    </div>
  );
};
