import React, { useState, useEffect, useRef, useMemo } from 'react';

type AtomicModel = 'rutherford' | 'thomson';

interface TargetElement {
  id: string;
  label: string;
  symbol: string;
  Z: number;
  atomRadiusFm: number;
}

const TARGETS: TargetElement[] = [
  { id: 'Au', label: '金箔 (Au, Z=79)', symbol: 'Au', Z: 79, atomRadiusFm: 144000 },
  { id: 'Ag', label: '銀箔 (Ag, Z=47)', symbol: 'Ag', Z: 47, atomRadiusFm: 144000 },
  { id: 'Al', label: '鋁箔 (Al, Z=13)', symbol: 'Al', Z: 13, atomRadiusFm: 143000 },
];

// e^2 / (4 * pi * eps0) = 1.4399645 MeV * fm
const KE_E2 = 1.4399645;
const Z_ALPHA = 2;
const VIEW_HALF_FM = 180; // 畫布顯示半寬 ±180 fm（飛米尺度）

interface TrajectoryResult {
  points: Array<{ x: number; y: number }>;
  angleDeg: number;
  rMinFm: number;
}

function integrateTrajectory(
  bFm: number,
  dMinFm: number,
  model: AtomicModel,
  atomRadiusFm: number
): TrajectoryResult {
  const xStart = -VIEW_HALF_FM * 1.15;
  const maxStep = 650;
  let x = xStart;
  let y = bFm;
  let vx = 1.0;
  let vy = 0.0;
  let minR = Math.hypot(x, y);

  const pts: Array<{ x: number; y: number }> = [{ x, y }];

  const accel = (px: number, py: number): [number, number] => {
    const r2 = px * px + py * py;
    const r = Math.sqrt(Math.max(1e-6, r2));
    if (model === 'rutherford') {
      // 庫侖點核排斥加速度 a = (v0^2 * d_min / 2) * r_vec / r^3
      const factor = (0.5 * dMinFm) / (r2 * r + 1e-4);
      return [factor * px, factor * py];
    }
    // 湯姆森均勻正電球模型：R_atom 內 E(r) ∝ r / R_atom^3
    if (r < atomRadiusFm) {
      const factor = (0.5 * dMinFm) / Math.pow(atomRadiusFm, 3);
      return [factor * px, factor * py];
    }
    const factor = (0.5 * dMinFm) / (r2 * r + 1e-4);
    return [factor * px, factor * py];
  };

  for (let step = 0; step < maxStep; step++) {
    const r = Math.hypot(x, y);
    if (r < minR) minR = r;

    // 接近核心時自動縮短積分步長，確保大角度雙曲線頂點精度
    const dt = Math.max(0.35, Math.min(3.5, r * 0.08));

    const [ax1, ay1] = accel(x, y);
    const x2 = x + 0.5 * dt * vx;
    const y2 = y + 0.5 * dt * vy;
    const vx2 = vx + 0.5 * dt * ax1;
    const vy2 = vy + 0.5 * dt * ay1;
    const [ax2, ay2] = accel(x2, y2);

    const x3 = x + 0.5 * dt * vx2;
    const y3 = y + 0.5 * dt * vy2;
    const vx3 = vx + 0.5 * dt * ax2;
    const vy3 = vy + 0.5 * dt * ay2;
    const [ax3, ay3] = accel(x3, y3);

    const x4 = x + dt * vx3;
    const y4 = y + dt * vy3;
    const vx4 = vx + dt * ax3;
    const vy4 = vy + dt * ay3;
    const [ax4, ay4] = accel(x4, y4);

    x += (dt / 6) * (vx + 2 * vx2 + 2 * vx3 + vx4);
    y += (dt / 6) * (vy + 2 * vy2 + 2 * vy3 + vy4);
    vx += (dt / 6) * (ax1 + 2 * ax2 + 2 * ax3 + ax4);
    vy += (dt / 6) * (ay1 + 2 * ay2 + 2 * ay3 + ay4);

    if (step % 2 === 0 || r < dMinFm * 2.5) {
      pts.push({ x, y });
    }
    if (Math.abs(x) > VIEW_HALF_FM * 1.25 || Math.abs(y) > VIEW_HALF_FM * 1.25) {
      break;
    }
  }

  const angleRad = Math.atan2(Math.abs(vy), vx);
  const angleDeg = (angleRad * 180) / Math.PI;
  return { points: pts, angleDeg, rMinFm: minR };
}

export const RutherfordScatteringSimulator: React.FC = () => {
  const [model, setModel] = useState<AtomicModel>('rutherford');
  const [targetId, setTargetId] = useState<string>('Au');
  const [energyMeV, setEnergyMeV] = useState<number>(5.5);
  const [impactBFm, setImpactBFm] = useState<number>(18.0);
  const [showBeamFan, setShowBeamFan] = useState<boolean>(true);
  const [animPhase, setAnimPhase] = useState<number>(0);

  const trajCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const statsCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const target = useMemo(
    () => TARGETS.find((t) => t.id === targetId) || TARGETS[0],
    [targetId]
  );

  // 正面碰撞最小接近距離 d_min = z * Z * k_e * e^2 / E
  const dMinFm = useMemo(
    () => (Z_ALPHA * target.Z * KE_E2) / energyMeV,
    [target.Z, energyMeV]
  );

  // 解析散射角公式 tan(theta/2) = d_min / (2 * b)
  const analyticalAngleDeg = useMemo(() => {
    if (model === 'thomson') {
      // 湯姆森均勻正電球最大單次偏折角數量級 θ_max ≈ d_min / R_atom (rad)
      const rad =
        Math.abs(impactBFm) < target.atomRadiusFm
          ? (dMinFm * Math.abs(impactBFm)) / Math.pow(target.atomRadiusFm, 2)
          : dMinFm / (2 * Math.abs(impactBFm));
      return (rad * 180) / Math.PI;
    }
    if (Math.abs(impactBFm) < 0.05) return 180;
    const halfTheta = Math.atan(dMinFm / (2 * Math.abs(impactBFm)));
    return (2 * halfTheta * 180) / Math.PI;
  }, [model, impactBFm, dMinFm, target.atomRadiusFm]);

  // 模擬 400 nm 薄金箔（約 1500 原子層）下 θ > 90° 的累積背散射機率估計
  const foilBackscatterRatio = useMemo(() => {
    if (model === 'thomson') return 0;
    // 每層原子面積截面比 (pi * b90^2) / a_lattice^2，約 1500 層薄膜
    const b90 = dMinFm / 2;
    const areaAtom = Math.PI * target.atomRadiusFm * target.atomRadiusFm;
    const singleLayerProb = (Math.PI * b90 * b90) / areaAtom;
    const foilLayers = 2200; // ~400-500 nm 金箔常見實驗厚度
    return Math.min(0.25, singleLayerProb * foilLayers);
  }, [model, dMinFm, target.atomRadiusFm]);

  const probeTraj = useMemo(
    () => integrateTrajectory(impactBFm, dMinFm, model, target.atomRadiusFm),
    [impactBFm, dMinFm, model, target.atomRadiusFm]
  );

  const fanTrajectories = useMemo(() => {
    if (!showBeamFan) return [];
    const offsets = [-110, -70, -40, -22, -10, 10, 22, 40, 70, 110];
    return offsets.map((b) => integrateTrajectory(b, dMinFm, model, target.atomRadiusFm));
  }, [showBeamFan, dMinFm, model, target.atomRadiusFm]);

  // 統計 4000 顆隨機瞄準偏置 α 粒子於核近域 b ∈ [0, 350 fm] 的角度直方分佈對照 csc^4(θ/2)
  const angularHistogram = useMemo(() => {
    const bins = new Array<number>(18).fill(0); // 每 10 度一格: 0..180
    if (model === 'thomson') {
      bins[0] = 4000; // 全部落在 0°–10°（事實上 < 0.02°）
      return bins;
    }
    const nSamples = 4000;
    const bMax = 350;
    for (let i = 0; i < nSamples; i++) {
      // 確定性準隨機面積採樣 b = bMax * sqrt((i+0.5)/nSamples)
      const u = (i + 0.5) / nSamples;
      const b = bMax * Math.sqrt(u);
      const thetaRad = 2 * Math.atan(dMinFm / (2 * Math.max(0.01, b)));
      const deg = (thetaRad * 180) / Math.PI;
      const bin = Math.min(17, Math.floor(deg / 10));
      bins[bin]++;
    }
    return bins;
  }, [model, dMinFm]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setAnimPhase((p) => (p + 0.022) % 1);
    }, 30);
    return () => window.clearInterval(id);
  }, []);

  // 左畫布：2D 庫侖雙曲線軌跡與模型對比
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

    const cx = W * 0.52;
    const cy = H * 0.5;
    const scale = Math.min(W, H) / (VIEW_HALF_FM * 2.15);
    const px = (xfm: number) => cx + xfm * scale;
    const py = (yfm: number) => cy - yfm * scale;

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      model === 'rutherford'
        ? '拉塞福點核模型：二維庫侖雙曲線散射 (±180 fm 核近域)'
        : '湯姆森葡萄乾布丁模型：均勻正電雲微弱偏折',
      16,
      24
    );

    // 座標網格
    ctx.strokeStyle = '#131d31';
    ctx.lineWidth = 1;
    for (let g = -150; g <= 150; g += 50) {
      ctx.beginPath();
      ctx.moveTo(px(g), 36);
      ctx.lineTo(px(g), H - 24);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(20, py(g));
      ctx.lineTo(W - 20, py(g));
      ctx.stroke();
    }

    // 軸線
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(20, cy);
    ctx.lineTo(W - 20, cy);
    ctx.stroke();
    ctx.setLineDash([]);

    if (model === 'thomson') {
      // 湯姆森均勻正電球覆蓋整個飛米級視窗（真實原子半徑 ~144,000 fm 遠超畫布）
      const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, W * 0.55);
      grad.addColorStop(0, 'rgba(245, 158, 11, 0.20)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0.05)');
      ctx.fillStyle = grad;
      ctx.fillRect(18, 36, W - 36, H - 62);

      // 象徵性負電子（葡萄乾）
      const electrons = [
        [-110, 75],
        [-55, -90],
        [45, 95],
        [105, -60],
        [-20, 40],
        [75, 25],
      ];
      electrons.forEach(([ex, ey]) => {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.beginPath();
        ctx.arc(px(ex), py(ey), 3.5, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.fillStyle = '#fbbf24';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `彌散正電雲半徑 R_atom ≈ ${(target.atomRadiusFm / 1000).toFixed(0)},000 fm（覆蓋視窗外 800 倍）`,
        cx,
        H - 34
      );
    } else {
      // 拉塞福高密度原子核 (示意核半徑 ~7 fm 加上庫侖禁區 d_min 圓環)
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, dMinFm * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const nucGrad = ctx.createRadialGradient(cx, cy, 1, cx, cy, 12);
      nucGrad.addColorStop(0, '#fef08a');
      nucGrad.addColorStop(0.5, '#f43f5e');
      nucGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = nucGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fda4af';
      ctx.font = '10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`d_min = ${dMinFm.toFixed(1)} fm`, cx + dMinFm * scale + 5, cy - 6);
    }

    // 繪製背景粒子束軌跡
    fanTrajectories.forEach((traj) => {
      const isBack = traj.angleDeg > 90;
      ctx.strokeStyle = isBack
        ? 'rgba(244, 63, 94, 0.45)'
        : 'rgba(56, 189, 248, 0.30)';
      ctx.lineWidth = isBack ? 1.5 : 1.1;
      ctx.beginPath();
      traj.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(px(pt.x), py(pt.y));
        else ctx.lineTo(px(pt.x), py(pt.y));
      });
      ctx.stroke();
    });

    // 繪製主探測粒子軌跡與瞄準偏置虛線
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(px(-VIEW_HALF_FM), py(impactBFm));
    ctx.lineTo(px(VIEW_HALF_FM), py(impactBFm));
    ctx.stroke();
    ctx.setLineDash([]);

    // 標示 Impact Parameter b
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px(-140), py(0));
    ctx.lineTo(px(-140), py(impactBFm));
    ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`b = ${impactBFm.toFixed(1)} fm`, px(-136), py(impactBFm * 0.5) + 4);

    // 主軌跡線
    const isProbeBack = probeTraj.angleDeg > 90;
    ctx.strokeStyle = isProbeBack ? '#fb7185' : '#34d399';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    probeTraj.points.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(px(pt.x), py(pt.y));
      else ctx.lineTo(px(pt.x), py(pt.y));
    });
    ctx.stroke();

    // 動態飛行中的 α 粒子光點
    if (probeTraj.points.length > 1) {
      const fIdx = Math.min(
        probeTraj.points.length - 1,
        Math.floor(animPhase * (probeTraj.points.length - 1))
      );
      const pt = probeTraj.points[fIdx];
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(px(pt.x), py(pt.y), 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isProbeBack ? '#f43f5e' : '#10b981';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      `探測粒子偏轉角 θ = ${probeTraj.angleDeg.toFixed(1)}°  |  最小距離 r_min = ${probeTraj.rMinFm.toFixed(1)} fm`,
      W / 2,
      H - 10
    );
  }, [model, target, dMinFm, impactBFm, probeTraj, fanTrajectories, animPhase]);

  // 右畫布：微分散射截面 dN/dΩ ∝ csc^4(θ/2) 與角度統計
  useEffect(() => {
    const canvas = statsCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    const padL = 56;
    const padR = 20;
    const padT = 46;
    const padB = 46;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('散射角機率密度分佈 (對數尺度) vs. csc⁴(θ/2) 理論曲線', 16, 24);

    // Log10 計數軸 [0, 3.8]
    const maxLog = 3.8;
    const tx = (deg: number) => padL + (deg / 180) * plotW;
    const sy = (val: number) => {
      const lv = val <= 0 ? 0 : Math.min(maxLog, Math.log10(Math.max(1, val)));
      return padT + plotH - (lv / maxLog) * plotH;
    };

    // 網格線
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    [0, 1, 2, 3].forEach((lv) => {
      const y = padT + plotH - (lv / maxLog) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`10^${lv}`, padL - 6, y + 3);
    });

    [0, 30, 60, 90, 120, 150, 180].forEach((deg) => {
      const x = tx(deg);
      ctx.strokeStyle = deg === 90 ? 'rgba(244, 63, 94, 0.45)' : '#162032';
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
      ctx.fillStyle = deg === 90 ? '#fda4af' : '#94a3b8';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${deg}°`, x, padT + plotH + 15);
    });

    // θ > 90° 背散射區域底色
    ctx.fillStyle = 'rgba(244, 63, 94, 0.07)';
    ctx.fillRect(tx(90), padT, tx(180) - tx(90), plotH);

    // 繪製實測直方柱 (4000 顆核近域隨機入射)
    const binW = plotW / 18;
    angularHistogram.forEach((count, idx) => {
      if (count <= 0) return;
      const x = padL + idx * binW + 2;
      const y = sy(count);
      const h = padT + plotH - y;
      const isBack = idx >= 9;
      ctx.fillStyle =
        model === 'thomson'
          ? 'rgba(245, 158, 11, 0.7)'
          : isBack
            ? 'rgba(244, 63, 94, 0.72)'
            : 'rgba(56, 189, 248, 0.65)';
      ctx.fillRect(x, y, Math.max(4, binW - 4), h);
    });

    // 疊加拉塞福解析理論曲線 N_bin(θ) ∝ sin(θ) * csc^4(θ/2) = cos(θ/2) / sin^3(θ/2)
    if (model === 'rutherford') {
      const bMax = 350;
      const nSamples = 4000;
      const dThetaRad = (10 * Math.PI) / 180;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      let started = false;
      for (let deg = 8; deg <= 176; deg += 2) {
        const th = (deg * Math.PI) / 180;
        const half = th * 0.5;
        // dN / dtheta = N * (2 * pi * b * |db/dtheta|) / (pi * bMax^2)
        // b = (dMin/2)*cot(theta/2) => |db/dtheta| = (dMin/4) * csc^2(theta/2)
        // => 2*b*|db/dtheta| = (dMin^2/4) * cos(theta/2) / sin^3(theta/2)
        const expectedInBin =
          nSamples *
          ((dMinFm * dMinFm) / (4 * bMax * bMax)) *
          (Math.cos(half) / Math.pow(Math.sin(half), 3)) *
          dThetaRad;
        const x = tx(deg);
        const y = sy(expectedInBin);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }

    // 標記當前探測粒子的散射角度位置
    const probeX = tx(probeTraj.angleDeg);
    ctx.strokeStyle = '#34d399';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(probeX, padT);
    ctx.lineTo(probeX, padT + plotH);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.textAlign = 'right';
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#fde047';
    if (model === 'rutherford') {
      ctx.fillText('━━ 拉塞福解析預測 ∝ csc⁴(θ/2)', padL + plotW - 6, padT + 16);
    } else {
      ctx.fillText('湯姆森模型：θ > 90° 計數 = 0', padL + plotW - 6, padT + 16);
    }
    ctx.fillStyle = '#34d399';
    ctx.fillText(`┆ 當前粒子 θ = ${probeTraj.angleDeg.toFixed(1)}°`, padL + plotW - 6, padT + 34);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('散射偏折角 θ (度) — 紅色底區為 θ > 90° 大角度背散射區', padL + plotW / 2, H - 12);
  }, [model, angularHistogram, dMinFm, probeTraj.angleDeg]);

  const backCount = angularHistogram.slice(9).reduce((a, b) => a + b, 0);

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* 標題與操作列 */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              拉塞福散射與庫侖雙曲線軌道模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              即時 RK4 求解二維靜電散射微分方程，對照湯姆森均勻正電球與拉塞福點核模型的角度分佈差異
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              model === 'rutherford'
                ? analyticalAngleDeg > 90
                  ? 'border-rose-500/50 bg-rose-950/60 text-rose-300'
                  : 'border-cyan-500/45 bg-cyan-950/60 text-cyan-300'
                : 'border-amber-500/45 bg-amber-950/60 text-amber-300'
            }`}
          >
            {model === 'rutherford'
              ? analyticalAngleDeg > 90
                ? '⚡ 大角度背向反彈 (θ > 90°)'
                : '前向小角庫侖偏折'
              : '湯姆森模型：全體前向穿透 (θ ≈ 0°)'}
          </span>
        </div>

        {/* 模型與靶材切換 */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setModel('rutherford')}
            className={`rounded-lg border px-2.5 py-1.5 font-semibold transition ${
              model === 'rutherford'
                ? 'border-rose-500 bg-rose-600 text-white'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            拉塞福點狀庫侖核
          </button>
          <button
            type="button"
            onClick={() => setModel('thomson')}
            className={`rounded-lg border px-2.5 py-1.5 font-semibold transition ${
              model === 'thomson'
                ? 'border-amber-500 bg-amber-600 text-white'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            湯姆森葡萄乾布丁模型
          </button>

          {TARGETS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTargetId(t.id)}
              className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
                targetId === t.id
                  ? 'border-cyan-500/60 bg-cyan-950/60 text-cyan-200'
                  : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setShowBeamFan((v) => !v)}
            className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
              showBeamFan
                ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-300'
                : 'border-slate-700 bg-slate-950 text-slate-300'
            }`}
          >
            {showBeamFan ? '顯示：平行射束群' : '僅顯示：單探針粒子'}
          </button>
        </div>
      </div>

      {/* 雙視圖畫布 */}
      <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas
            ref={trajCanvasRef}
            width={560}
            height={360}
            className="block w-full h-auto rounded-lg"
          />
        </div>
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
          <canvas
            ref={statsCanvasRef}
            width={560}
            height={360}
            className="block w-full h-auto rounded-lg"
          />
        </div>
      </div>

      {/* 即時觀測數據 */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">解析散射角 θ</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
            {analyticalAngleDeg.toFixed(analyticalAngleDeg < 1 ? 4 : 1)}°
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">正面對撞最近距 d_min</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-rose-300">
            {dMinFm.toFixed(1)} fm
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">核近域背散射數 (4000發)</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-amber-300">
            {backCount} 顆 (θ &gt; 90°)
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
          <div className="text-[11px] text-slate-400">~450 nm 金箔實測彈回率</div>
          <div className="mt-1 font-mono text-sm sm:text-base font-bold text-cyan-300">
            {model === 'thomson'
              ? '< 10⁻³⁵⁰⁰'
              : `約 1 / ${Math.max(1, Math.round(1 / Math.max(1e-8, foilBackscatterRatio))).toLocaleString()}`}
          </div>
        </div>
      </div>

      {/* 控制滑桿 */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-amber-300">瞄準偏置 / 衝擊參數 b</span>
            <span className="font-mono font-bold text-slate-200">{impactBFm.toFixed(1)} fm</span>
          </div>
          <input
            type="range"
            min={-120}
            max={120}
            step={1}
            value={impactBFm}
            onChange={(e) => setImpactBFm(parseFloat(e.target.value))}
            className="mt-2 w-full accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>-120 fm</span>
            <span>0 fm (正對核)</span>
            <span>+120 fm</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-cyan-300">α 粒子入射動能 E</span>
            <span className="font-mono font-bold text-slate-200">{energyMeV.toFixed(1)} MeV</span>
          </div>
          <input
            type="range"
            min={2.0}
            max={12.0}
            step={0.5}
            value={energyMeV}
            onChange={(e) => setEnergyMeV(parseFloat(e.target.value))}
            className="mt-2 w-full accent-cyan-500"
          />
          <div className="mt-1 flex justify-between text-[10px] text-slate-400">
            <span>2.0 MeV (強偏折)</span>
            <span>5.5 MeV (釙/鐳源)</span>
            <span>12.0 MeV</span>
          </div>
        </div>
      </div>

      {/* 模型邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-300">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] text-slate-400">
          數值模型邊界註記：本模擬器採無相對論、無限重固定原子核之純靜電庫侖散射近似（忽略靶核反衝、外層電子屏蔽與高能區 &gt;25 MeV 時 α 粒子進入核力半徑導致的偏離）。右側統計圖之 4,000 發射束特意取樣於原子核近域窗口 b ≤ 350 fm 以清晰呈現 csc⁴(θ/2) 分佈，而實際 ~450 nm 金箔因絕大多數原子面積屬於空曠電子雲，大角彈回總機率約為萬分之一量級。
        </p>
      </div>
    </div>
  );
};
