import React, { useEffect, useMemo, useRef, useState } from 'react';

interface ChamberPoint {
  t: number;
  o2Baseline: number;
  o2ElectrolysisOnly: number;
  o2ArtifactOnly: number;
  o2Net: number;
  o2UncappedIdeal: number;
  h2Produced: number;
  n2Leaked: number;
}

const AMBIENT_O2 = 175.0; // μmol/L (典型深海 4,000 m 環境溶氧基準)
const RESP_RATE = 0.48; // μmol/(L·h) 典型深海沉積物群落耗氧率 (SCOC)
const E_THERMO = 1.23; // V 標準水分解熱力學平衡電位
const MAX_HOURS = 48;
const BATTERY_CAPACITY_O2 = 95.0; // μmol/L 假設有限礦物氧化還原庫存上限

function simulateChamber(
  vEff: number,
  etaOer: number,
  artifactPct: number,
  poisoned: boolean
): {
  points: ChamberPoint[];
  vThreshold: number;
  overvoltage: number;
} {
  const vThreshold = E_THERMO + etaOer;
  const overvoltage = Math.max(0, vEff - vThreshold);
  // 若超過有效熱力學+過電位門檻，假設非線性 Butler–Volmer 風格產氧速率，但受有限礦物電池容量指數衰減約束
  const kElectrolysisInit = overvoltage > 0 ? 7.2 * Math.pow(overvoltage, 1.35) : 0;
  const respActive = poisoned ? 0.03 : RESP_RATE; // HgCl2 毒化後生物耗氧幾乎歸零

  // 殘留微氣泡在 ~40 MPa 深海高壓下溶入水相 (O2:N2 空氣溶解擴散近似)
  const bubbleO2Total = (artifactPct / 100) * 115.0;
  const tauDissolve = 11.5; // h

  const points: ChamberPoint[] = [];
  const steps = 96;
  const dt = MAX_HOURS / steps;

  let o2Net = AMBIENT_O2;
  let o2ElectrolysisAcc = 0;
  let o2UncappedAcc = 0;
  let remainingCapacity = BATTERY_CAPACITY_O2;

  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    const o2Baseline = Math.max(0, AMBIENT_O2 - RESP_RATE * t);
    const bubbleReleased = bubbleO2Total * (1 - Math.exp(-t / tauDissolve));
    const n2Leaked = bubbleReleased * 3.2; // 大氣中 N2/O2 溶解貢獻比

    if (i > 0) {
      const capFactor = Math.max(0, remainingCapacity / BATTERY_CAPACITY_O2);
      const dO2Elec = kElectrolysisInit * capFactor * dt;
      const clampedElec = Math.min(remainingCapacity, dO2Elec);
      remainingCapacity -= clampedElec;
      o2ElectrolysisAcc += clampedElec;
      o2UncappedAcc += kElectrolysisInit * dt;

      const dBubble =
        bubbleO2Total *
        (Math.exp(-(t - dt) / tauDissolve) - Math.exp(-t / tauDissolve));
      o2Net = Math.max(0, o2Net - respActive * dt + clampedElec + dBubble);
    }

    points.push({
      t,
      o2Baseline,
      o2ElectrolysisOnly: AMBIENT_O2 + o2ElectrolysisAcc,
      o2ArtifactOnly: AMBIENT_O2 + bubbleReleased,
      o2Net,
      o2UncappedIdeal: Math.max(0, AMBIENT_O2 - respActive * t + o2UncappedAcc),
      h2Produced: o2ElectrolysisAcc * 2.0, // 2 H2O -> 2 H2 + O2 化學計量 2:1
      n2Leaked,
    });
  }

  return { points, vThreshold, overvoltage };
}

export const AbyssalDarkOxygenSimulator: React.FC = () => {
  const [vEff, setVEff] = useState<number>(0.95);
  const [etaOer, setEtaOer] = useState<number>(0.35);
  const [artifactPct, setArtifactPct] = useState<number>(0);
  const [poisoned, setPoisoned] = useState<boolean>(false);
  const [currentHour, setCurrentHour] = useState<number>(48);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const elapsedSec = (now - last) / 1000;
      last = now;
      setCurrentHour((prev) => {
        const next = prev + elapsedSec * 12;
        if (next >= MAX_HOURS) {
          setIsPlaying(false);
          return MAX_HOURS;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const sim = useMemo(
    () => simulateChamber(vEff, etaOer, artifactPct, poisoned),
    [vEff, etaOer, artifactPct, poisoned]
  );

  const currentSample = useMemo(() => {
    const idx = Math.min(
      sim.points.length - 1,
      Math.max(0, Math.round((currentHour / MAX_HOURS) * (sim.points.length - 1)))
    );
    return sim.points[idx];
  }, [sim.points, currentHour]);

  const deltaO2 = currentSample.o2Net - AMBIENT_O2;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // 深海背景漸層
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#020617');
    bgGrad.addColorStop(1, '#081326');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // ─── 左側面板：深海底棲培育艙示意與電壓門檻儀表 ───
    const leftX = 18;
    const leftY = 18;
    const leftW = 330;
    const leftH = H - 36;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(leftX, leftY, leftW, leftH);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('CCZ 4,000 m 底棲培育艙物理檢驗', leftX + 12, leftY + 22);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px monospace';
    ctx.fillText(
      poisoned ? '控制組: HgCl₂ 抑制生物呼吸' : '自然組: 含底棲微生物耗氧',
      leftX + 12,
      leftY + 40
    );

    // 繪製培育艙方框與沉積物底泥
    const chX = leftX + 42;
    const chY = leftY + 58;
    const chW = 246;
    const chH = 152;

    // 水體色調依溶氧變化
    const o2Alpha = Math.min(0.35, Math.max(0.06, (currentSample.o2Net - 120) / 450));
    ctx.fillStyle = `rgba(14, 165, 233, ${o2Alpha.toFixed(3)})`;
    ctx.fillRect(chX, chY, chW, chH - 36);

    // 沉積物底泥
    ctx.fillStyle = '#3b2f26';
    ctx.fillRect(chX, chY + chH - 36, chW, 36);

    // 培育艙壓克力外框
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.strokeRect(chX, chY, chW, chH);

    // 繪製 3 顆多金屬結核
    const nodules = [
      { cx: chX + 62, cy: chY + chH - 38, r: 21 },
      { cx: chX + 124, cy: chY + chH - 42, r: 25 },
      { cx: chX + 186, cy: chY + chH - 37, r: 19 },
    ];
    nodules.forEach((n) => {
      const grad = ctx.createRadialGradient(n.cx - 5, n.cy - 6, 3, n.cx, n.cy, n.r);
      grad.addColorStop(0, '#78716c');
      grad.addColorStop(0.6, '#334155');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(n.cx, n.cy, n.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle =
        sim.overvoltage > 0 ? 'rgba(52, 211, 153, 0.7)' : 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });

    // 若未滅菌，繪製沉積物耗氧箭頭
    if (!poisoned) {
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.75)';
      ctx.lineWidth = 1.5;
      [chX + 35, chX + 95, chX + 155, chX + 215].forEach((ax) => {
        ctx.beginPath();
        ctx.moveTo(ax, chY + chH - 58);
        ctx.lineTo(ax, chY + chH - 38);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ax - 4, chY + chH - 43);
        ctx.lineTo(ax, chY + chH - 37);
        ctx.lineTo(ax + 4, chY + chH - 43);
        ctx.stroke();
      });
    }

    // 若超越門檻，繪製假定電解 O2 與 2 H2 氣泡
    if (sim.overvoltage > 0) {
      const bubbleCount = Math.min(12, Math.max(3, Math.round(sim.overvoltage * 12)));
      for (let b = 0; b < bubbleCount; b++) {
        const bx = chX + 55 + ((b * 37) % 140);
        const phase = ((currentHour * 0.6 + b * 0.23) % 1) * 72;
        const by = chY + chH - 52 - phase;
        ctx.fillStyle = b % 3 === 0 ? '#34d399' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(bx, by, b % 3 === 0 ? 3.2 : 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#34d399';
      ctx.font = '10px monospace';
      ctx.fillText('假定電解: O₂ + 2H₂', chX + 8, chY + 16);
    }

    // 若開啟殘留氣泡／壓差偽訊號
    if (artifactPct > 0) {
      const shrink = Math.exp(-currentHour / 11.5);
      const rBubble = 4 + (artifactPct / 100) * 10 * (0.25 + 0.75 * shrink);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(chX + chW - 26, chY + 22, rBubble, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('頂蓋殘留氣泡壓溶入', chX + chW - 44, chY + 25);
      ctx.textAlign = 'left';
    }

    // 電位門檻能量尺度條 (0.0 V -> 2.1 V)
    const barX = leftX + 20;
    const barY = leftY + 242;
    const barW = leftW - 40;
    const barH = 18;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.strokeStyle = '#334155';
    ctx.strokeRect(barX, barY, barW, barH);

    const vMaxScale = 2.1;
    const xVEff = barX + Math.min(1, vEff / vMaxScale) * barW;
    const xThermo = barX + (E_THERMO / vMaxScale) * barW;
    const xThresh = barX + Math.min(1, sim.vThreshold / vMaxScale) * barW;

    ctx.fillStyle = sim.overvoltage > 0 ? '#10b981' : '#f59e0b';
    ctx.fillRect(barX, barY + 2, xVEff - barX, barH - 4);

    // 標示 1.23 V 熱力學底線與 1.23+η 門檻
    ctx.strokeStyle = '#f87171';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xThermo, barY - 6);
    ctx.lineTo(xThermo, barY + barH + 6);
    ctx.stroke();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xThresh, barY - 6);
    ctx.lineTo(xThresh, barY + barH + 6);
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '11px monospace';
    ctx.fillText(`實測/設定電位 V_eff = ${vEff.toFixed(2)} V`, barX, barY - 12);
    ctx.fillStyle = '#fca5a5';
    ctx.font = '10px monospace';
    ctx.fillText('1.23V 理論', xThermo - 22, barY + barH + 18);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText(`${sim.vThreshold.toFixed(2)}V 含過電位`, Math.min(barX + barW - 78, xThresh + 4), barY + barH + 30);

    // 狀態判定摘要框
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(barX, leftY + 302, barW, 64);
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.6)';
    ctx.strokeRect(barX, leftY + 302, barW, 64);
    ctx.fillStyle = sim.overvoltage > 0 ? '#34d399' : '#fbbf24';
    ctx.font = 'bold 11px sans-serif';
    const verdict =
      sim.overvoltage > 0
        ? '串聯電位超越熱力學門檻（假定產氧啟動，但仍受電池容量限制）'
        : vEff <= 1.0
          ? '低於 1.23 V 熱力學門檻：單靠單顆電位無法持續電解海水'
          : '高於 1.23 V 但未克服析氧過電位：電解反應受阻';
    ctx.fillText(verdict.slice(0, 26), barX + 10, leftY + 324);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10.5px sans-serif';
    ctx.fillText(verdict.slice(26) || '若溶氧仍上升，必須排查氣泡殘留或實驗艙擾動偽訊號', barX + 10, leftY + 344);

    // ─── 右側面板：溶氧時間演化曲線與化學計量比 ───
    const gx = 376;
    const gy = 36;
    const gw = W - gx - 24;
    const gh = 264;

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.strokeRect(gx, gy, gw, gh);

    const o2Min = 130;
    const o2Max = 350;
    const toX = (t: number) => gx + (t / MAX_HOURS) * gw;
    const toY = (o2: number) =>
      gy + gh - ((Math.min(o2Max, Math.max(o2Min, o2)) - o2Min) / (o2Max - o2Min)) * gh;

    // 網格線
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.5)';
    ctx.lineWidth = 1;
    [150, 175, 200, 250, 300].forEach((val) => {
      const py = toY(val);
      ctx.beginPath();
      ctx.moveTo(gx, py);
      ctx.lineTo(gx + gw, py);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${val}`, gx - 6, py + 3);
    });
    ctx.textAlign = 'left';

    [0, 12, 24, 36, 48].forEach((hr) => {
      const px = toX(hr);
      ctx.beginPath();
      ctx.moveTo(px, gy);
      ctx.lineTo(px, gy + gh);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${hr}h`, px, gy + gh + 15);
    });
    ctx.textAlign = 'left';

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('培育艙溶氧濃度 [O₂](t) 時間序列對照 (μmol/L)', gx, gy - 12);

    // 參考文獻通報上升區間帶 (Sweetman et al. 2024 報告極值意象區)
    ctx.fillStyle = 'rgba(251, 191, 36, 0.08)';
    ctx.beginPath();
    ctx.moveTo(toX(0), toY(175));
    ctx.lineTo(toX(48), toY(315));
    ctx.lineTo(toX(48), toY(195));
    ctx.lineTo(toX(0), toY(175));
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(251, 191, 36, 0.65)';
    ctx.font = '10px sans-serif';
    ctx.fillText('Sweetman 2024 報告上升區間參考帶', gx + gw - 185, toY(278));

    // 1. 傳統底棲耗氧對照曲線 (虛線)
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    sim.points.forEach((pt, idx) => {
      const px = toX(pt.t);
      const py = toY(pt.o2Baseline);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // 2. 若電解開啟，繪製無容量上限理論參考線 (點線) 凸顯能量守恆差異
    if (sim.overvoltage > 0) {
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      sim.points.forEach((pt, idx) => {
        const px = toX(pt.t);
        const py = toY(pt.o2UncappedIdeal);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 3. 實際淨溶氧模型曲線 (實線，繪製至 currentHour)
    ctx.strokeStyle = deltaO2 >= 0 ? '#34d399' : '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    let started = false;
    sim.points.forEach((pt) => {
      if (pt.t > currentHour + 0.01) return;
      const px = toX(pt.t);
      const py = toY(pt.o2Net);
      if (!started) {
        ctx.moveTo(px, py);
        started = true;
      } else {
        ctx.lineTo(px, py);
      }
    });
    ctx.stroke();

    // 當前時間點標記
    const curPx = toX(currentSample.t);
    const curPy = toY(currentSample.o2Net);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(curPx, curPy, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = deltaO2 >= 0 ? '#10b981' : '#0ea5e9';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 右下方：H2 vs N2 化學計量鑑別儀表
    const stX = gx;
    const stY = gy + gh + 32;
    const stW = gw;
    const stH = H - stY - 18;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(stX, stY, stW, stH);
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.55)';
    ctx.strokeRect(stX, stY, stW, stH);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(
      `氣體化學計量鑑別 (t = ${currentSample.t.toFixed(1)} h)：真電解應伴隨 2:1 H₂，氣泡滲漏則伴隨 N₂ 同步上升`,
      stX + 10,
      stY + 18
    );

    const barMaxVal = 280;
    const drawMiniBar = (label: string, val: number, color: string, bx: number, by: number) => {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10.5px monospace';
      ctx.fillText(label, bx, by);
      const trackX = bx + 86;
      const trackW = 140;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(trackX, by - 9, trackW, 10);
      ctx.fillStyle = color;
      ctx.fillRect(trackX, by - 9, Math.min(1, val / barMaxVal) * trackW, 10);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(`+${val.toFixed(1)} μmol/L`, trackX + trackW + 8, by);
    };

    drawMiniBar('電解產 H₂:', currentSample.h2Produced, '#34d399', stX + 10, stY + 42);
    drawMiniBar('氣泡溶 N₂:', currentSample.n2Leaked, '#fbbf24', stX + 10, stY + 62);
  }, [sim, currentSample, currentHour, vEff, artifactPct, poisoned, deltaO2]);

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* 標題與科學爭議狀態列 */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              深海「暗氧」培育艙氧氣平衡與偽訊號檢驗實驗室
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              對照 0.95 V 結核表面電位、1.23 V 水電解熱力學門檻、過電位及氣泡溶入控制組
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              deltaO2 > 5
                ? sim.overvoltage > 0 && artifactPct === 0
                  ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
                  : 'border-amber-500/45 bg-amber-950/60 text-amber-300'
                : 'border-sky-500/45 bg-sky-950/60 text-sky-300'
            }`}
          >
            {deltaO2 > 5
              ? sim.overvoltage > 0 && artifactPct === 0
                ? `假定淨產氧 ΔO₂ = +${deltaO2.toFixed(1)} μmol/L`
                : `偽訊號/混合淨增 ΔO₂ = +${deltaO2.toFixed(1)} μmol/L`
              : `底棲淨耗氧 ΔO₂ = ${deltaO2.toFixed(1)} μmol/L`}
          </span>
        </div>

        {/* 預設實驗情境與播放控制 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setVEff(0.95);
              setEtaOer(0.35);
              setArtifactPct(0);
              setPoisoned(false);
              setCurrentHour(48);
              setIsPlaying(false);
            }}
            className="rounded-lg border border-amber-600/40 bg-amber-950/40 px-2.5 py-1.5 font-medium text-amber-300 hover:bg-amber-900/50"
          >
            單顆結核上限 (0.95 V)
          </button>
          <button
            type="button"
            onClick={() => {
              setVEff(1.7);
              setEtaOer(0.35);
              setArtifactPct(0);
              setPoisoned(false);
              setCurrentHour(48);
              setIsPlaying(false);
            }}
            className="rounded-lg border border-emerald-600/40 bg-emerald-950/40 px-2.5 py-1.5 font-medium text-emerald-300 hover:bg-emerald-900/50"
          >
            假定串聯跨越門檻 (1.70 V)
          </button>
          <button
            type="button"
            onClick={() => {
              setVEff(0.95);
              setEtaOer(0.35);
              setArtifactPct(65);
              setPoisoned(true);
              setCurrentHour(48);
              setIsPlaying(false);
            }}
            className="rounded-lg border border-rose-600/40 bg-rose-950/40 px-2.5 py-1.5 font-medium text-rose-300 hover:bg-rose-900/50"
          >
            氣泡／壓差偽訊號檢驗
          </button>
          <button
            type="button"
            onClick={() => {
              setVEff(0.65);
              setEtaOer(0.35);
              setArtifactPct(0);
              setPoisoned(false);
              setCurrentHour(48);
              setIsPlaying(false);
            }}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
          >
            純底棲耗氧對照
          </button>

          <button
            type="button"
            onClick={() => setPoisoned((p) => !p)}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
              poisoned
                ? 'border-purple-500/50 bg-purple-950/50 text-purple-300'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {poisoned ? 'HgCl₂ 滅菌控制組：開啟' : '生物呼吸：自然活性'}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isPlaying && currentHour >= MAX_HOURS - 0.2) setCurrentHour(0);
              setIsPlaying((p) => !p);
            }}
            className="rounded-lg border border-cyan-500/50 bg-cyan-950/50 px-2.5 py-1.5 font-semibold text-cyan-300 hover:bg-cyan-900/50"
          >
            {isPlaying ? '⏸ 暫停培養' : '▶ 播放 48h 培養'}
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

      {/* 關鍵指標讀數卡 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">當前淨溶氧 [O₂]</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-cyan-300">
            {currentSample.o2Net.toFixed(1)} μmol/L
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">傳統純耗氧基準</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-slate-200">
            {currentSample.o2Baseline.toFixed(1)} μmol/L
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">有效分解門檻 (1.23+η)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-rose-300">
            {sim.vThreshold.toFixed(2)} V
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">應伴隨產氫 ΔH₂</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            +{currentSample.h2Produced.toFixed(1)} μmol/L
          </div>
        </div>
      </div>

      {/* 互動滑桿 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">結核有效電位 V_eff</span>
            <span className="font-mono font-bold text-emerald-300">{vEff.toFixed(2)} V</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.05}
            value={vEff}
            onChange={(e) => setVEff(parseFloat(e.target.value))}
            className="mt-2 w-full accent-emerald-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.50 V</span>
            <span>0.95 V 實測上限</span>
            <span>2.00 V</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">析氧動力過電位 η</span>
            <span className="font-mono font-bold text-rose-300">{etaOer.toFixed(2)} V</span>
          </div>
          <input
            type="range"
            min={0.0}
            max={0.6}
            step={0.05}
            value={etaOer}
            onChange={(e) => setEtaOer(parseFloat(e.target.value))}
            className="mt-2 w-full accent-rose-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0.00 V (無損理想)</span>
            <span>0.60 V (海水實務)</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">氣泡／壓差偽訊號</span>
            <span className="font-mono font-bold text-amber-300">{artifactPct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={artifactPct}
            onChange={(e) => setArtifactPct(parseInt(e.target.value, 10))}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0% (無殘留氣泡)</span>
            <span>100% 強擾動</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">培育艙時間 t</span>
            <span className="font-mono font-bold text-cyan-300">{currentHour.toFixed(1)} h</span>
          </div>
          <input
            type="range"
            min={0}
            max={48}
            step={0.5}
            value={currentHour}
            onChange={(e) => {
              setIsPlaying(false);
              setCurrentHour(parseFloat(e.target.value));
            }}
            className="mt-2 w-full accent-cyan-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>0 h (封艙)</span>
            <span>48 h (回收)</span>
          </div>
        </div>
      </div>

      {/* 模型簡化邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          模型簡化邊界註記：本模擬器採一維質量平衡與唯象電化學門檻模型（以標準水分解電位 1.23 V 疊加可調過電位 η 與有限礦物電容量上限為約束），並非完整的三維海底流場與多離子海水熱力學傳輸求解器；深海多金屬結核是否真能在原位持續產氧，目前學界仍在進行獨立重複實驗檢驗，尚未成為定論。
        </p>
      </div>
    </div>
  );
};
