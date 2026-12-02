import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';

type SimulatorView = 'eca' | 'life';
type EcaInitMode = 'ether_gliders' | 'single' | 'random';
type LifePreset = 'glider_gun' | 'collision_eater' | 'r_pentomino' | 'random';

const ECA_WIDTH = 140; // 10 * 14，嚴格對齊 Rule 110 空間週期 14 的以太背景
const ECA_STEPS = 120;
const ECA_ETHER = '00010011011111';
const GLIDER_A = '0001110111'; // 寬度 10，相位移 -4，向右高速推進之 A 滑翔機
const GLIDER_B = '000100111011111111'; // 寬度 18，相位移 +4，向左推進產生對撞

const LIFE_COLS = 72;
const LIFE_ROWS = 48;

interface RulePreset {
  rule: number;
  name: string;
  wolframClass: string;
  badgeColor: string;
  desc: string;
  recommendedInit: EcaInitMode;
}

const RULE_PRESETS: RulePreset[] = [
  {
    rule: 250,
    name: 'Rule 250',
    wolframClass: 'Class I (靜態均勻)',
    badgeColor: 'text-slate-300 border-slate-600 bg-slate-900',
    desc: '迅速收斂為靜止棋盤或均勻態，喪失初態記憶',
    recommendedInit: 'single',
  },
  {
    rule: 190,
    name: 'Rule 190',
    wolframClass: 'Class II (週期振盪)',
    badgeColor: 'text-sky-300 border-sky-600/50 bg-sky-950/50',
    desc: '收斂為短週期重複條紋，資訊僅局部循環',
    recommendedInit: 'single',
  },
  {
    rule: 30,
    name: 'Rule 30',
    wolframClass: 'Class III (混沌雜訊)',
    badgeColor: 'text-rose-300 border-rose-600/50 bg-rose-950/50',
    desc: '即使單點初態也長出非週期混沌湍流，難以維持穩定訊號結構',
    recommendedInit: 'single',
  },
  {
    rule: 110,
    name: 'Rule 110',
    wolframClass: 'Class IV (秩序邊緣 · 圖靈完備)',
    badgeColor: 'text-emerald-300 border-emerald-500/50 bg-emerald-950/50',
    desc: '唯一已嚴格證明具通用計算能力的初等規則，仰賴週期以太背景上的滑翔機碰撞',
    recommendedInit: 'ether_gliders',
  },
];

// Gosper 滑翔機槍標準 36 細胞座標 (row, col)
const GOSPER_GUN_CELLS: Array<[number, number]> = [
  [4, 0], [4, 1], [5, 0], [5, 1],
  [2, 12], [2, 13], [3, 11], [3, 15], [4, 10], [4, 16], [5, 10], [5, 14],
  [5, 16], [5, 17], [6, 10], [6, 16], [7, 11], [7, 15], [8, 12], [8, 13],
  [0, 24], [1, 22], [1, 24], [2, 20], [2, 21], [3, 20], [3, 21], [4, 20],
  [4, 21], [5, 22], [5, 24], [6, 24],
  [2, 34], [2, 35], [3, 34], [3, 35],
];

function buildEcaInitialRow(mode: EcaInitMode, seed: number): Uint8Array {
  const row = new Uint8Array(ECA_WIDTH);
  if (mode === 'ether_gliders') {
    // 28 + 10 + 42 + 18 + 42 = 140 = 10 * 14
    const seq =
      ECA_ETHER.repeat(2) +
      GLIDER_A +
      ECA_ETHER.repeat(3) +
      GLIDER_B +
      ECA_ETHER.repeat(3);
    for (let i = 0; i < ECA_WIDTH; i++) {
      row[i] = seq[i] === '1' ? 1 : 0;
    }
    return row;
  }
  if (mode === 'single') {
    row[Math.floor(ECA_WIDTH / 2)] = 1;
    return row;
  }
  // deterministic pseudo-random
  let s = (seed + 1337) >>> 0;
  for (let i = 0; i < ECA_WIDTH; i++) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    row[i] = (s >>> 31) & 1;
  }
  return row;
}

function buildLifeGrid(preset: LifePreset, seed: number): Uint8Array {
  const grid = new Uint8Array(LIFE_ROWS * LIFE_COLS);
  const setCell = (r: number, c: number) => {
    if (r >= 0 && r < LIFE_ROWS && c >= 0 && c < LIFE_COLS) {
      grid[r * LIFE_COLS + c] = 1;
    }
  };

  if (preset === 'glider_gun') {
    GOSPER_GUN_CELLS.forEach(([r, c]) => setCell(r + 3, c + 4));
    return grid;
  }

  if (preset === 'collision_eater') {
    // 左上發射滑翔機槍，右下放置 Eater 1 (魚鉤吞噬器) + 對向雙滑翔機展示訊號湮滅／截斷邏輯
    GOSPER_GUN_CELLS.forEach(([r, c]) => setCell(r + 2, c + 2));
    // Eater 1 擺放在砲彈飛行路徑上 (約 row 30, col 52)
    const er = 30;
    const ec = 50;
    [
      [0, 0], [0, 1], [1, 0], [1, 2], [2, 2], [3, 2], [3, 3],
    ].forEach(([dr, dc]) => setCell(er + dr, ec + dc));
    return grid;
  }

  if (preset === 'r_pentomino') {
    const cr = Math.floor(LIFE_ROWS / 2);
    const cc = Math.floor(LIFE_COLS / 2);
    [
      [0, 1], [0, 2], [1, 0], [1, 1], [2, 1],
    ].forEach(([dr, dc]) => setCell(cr + dr, cc + dc));
    return grid;
  }

  let s = (seed + 9187) >>> 0;
  for (let i = 0; i < grid.length; i++) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    grid[i] = (s & 0xff) < 64 ? 1 : 0;
  }
  return grid;
}

function stepLife(src: Uint8Array): Uint8Array {
  const dst = new Uint8Array(LIFE_ROWS * LIFE_COLS);
  for (let r = 0; r < LIFE_ROWS; r++) {
    const rUp = (r - 1 + LIFE_ROWS) % LIFE_ROWS;
    const rDn = (r + 1) % LIFE_ROWS;
    for (let c = 0; c < LIFE_COLS; c++) {
      const cLt = (c - 1 + LIFE_COLS) % LIFE_COLS;
      const cRt = (c + 1) % LIFE_COLS;
      const neighbors =
        src[rUp * LIFE_COLS + cLt] +
        src[rUp * LIFE_COLS + c] +
        src[rUp * LIFE_COLS + cRt] +
        src[r * LIFE_COLS + cLt] +
        src[r * LIFE_COLS + cRt] +
        src[rDn * LIFE_COLS + cLt] +
        src[rDn * LIFE_COLS + c] +
        src[rDn * LIFE_COLS + cRt];
      const alive = src[r * LIFE_COLS + c] === 1;
      dst[r * LIFE_COLS + c] =
        (alive && (neighbors === 2 || neighbors === 3)) || (!alive && neighbors === 3)
          ? 1
          : 0;
    }
  }
  return dst;
}

export const CellularAutomatonRulesSimulator: React.FC = () => {
  const [view, setView] = useState<SimulatorView>('eca');

  // 1D ECA 狀態
  const [ruleNumber, setRuleNumber] = useState<number>(110);
  const [ecaInitMode, setEcaInitMode] = useState<EcaInitMode>('ether_gliders');
  const [ecaSeed, setEcaSeed] = useState<number>(1);
  const [highlightEther, setHighlightEther] = useState<boolean>(true);

  // 2D Conway Life 狀態
  const [lifePreset, setLifePreset] = useState<LifePreset>('glider_gun');
  const [lifeGen, setLifeGen] = useState<number>(0);
  const [lifeRunning, setLifeRunning] = useState<boolean>(true);
  const [lifeGrid, setLifeGrid] = useState<Uint8Array>(() => buildLifeGrid('glider_gun', 1));

  const ecaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lifeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // 計算 1D ECA 空間－時間演化矩陣
  const ecaHistory = useMemo(() => {
    const rows: Uint8Array[] = [];
    let current = buildEcaInitialRow(ecaInitMode, ecaSeed);
    rows.push(current);
    for (let t = 0; t < ECA_STEPS - 1; t++) {
      const next = new Uint8Array(ECA_WIDTH);
      for (let i = 0; i < ECA_WIDTH; i++) {
        const l = current[(i - 1 + ECA_WIDTH) % ECA_WIDTH];
        const c = current[i];
        const r = current[(i + 1) % ECA_WIDTH];
        const idx = (l << 2) | (c << 1) | r;
        next[i] = (ruleNumber >> idx) & 1;
      }
      rows.push(next);
      current = next;
    }
    return rows;
  }, [ruleNumber, ecaInitMode, ecaSeed]);

  // 預先計算標準純以太背景，供 Rule 110 差分凸顯滑翔機與碰撞缺陷
  const pureEtherHistory = useMemo(() => {
    if (ruleNumber !== 110 || ecaInitMode !== 'ether_gliders' || !highlightEther) return null;
    const rows: Uint8Array[] = [];
    let current = new Uint8Array(ECA_WIDTH);
    for (let i = 0; i < ECA_WIDTH; i++) {
      current[i] = ECA_ETHER[i % 14] === '1' ? 1 : 0;
    }
    rows.push(current);
    for (let t = 0; t < ECA_STEPS - 1; t++) {
      const next = new Uint8Array(ECA_WIDTH);
      for (let i = 0; i < ECA_WIDTH; i++) {
        const l = current[(i - 1 + ECA_WIDTH) % ECA_WIDTH];
        const c = current[i];
        const r = current[(i + 1) % ECA_WIDTH];
        next[i] = (110 >> ((l << 2) | (c << 1) | r)) & 1;
      }
      rows.push(next);
      current = next;
    }
    return rows;
  }, [ruleNumber, ecaInitMode, highlightEther]);

  // 1D 活躍密度與熵估計
  const ecaStats = useMemo(() => {
    const last = ecaHistory[ecaHistory.length - 1];
    let ones = 0;
    for (let i = 0; i < last.length; i++) ones += last[i];
    const p = ones / last.length;
    const entropy =
      p > 0 && p < 1 ? -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p)) : 0;
    return { densityPct: p * 100, entropy };
  }, [ecaHistory]);

  // 繪製 1D ECA 空間－時間圖
  useEffect(() => {
    if (view !== 'eca') return;
    const canvas = ecaCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    const padL = 44;
    const padR = 14;
    const padT = 36;
    const padB = 26;
    const gridW = W - padL - padR;
    const gridH = H - padT - padB;
    const cellW = gridW / ECA_WIDTH;
    const cellH = gridH / ECA_STEPS;

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      `一維初等細胞自動機 Rule ${ruleNumber} 時空演化圖 (寬 ${ECA_WIDTH} × ${ECA_STEPS} 世代)`,
      14,
      22
    );

    for (let t = 0; t < ECA_STEPS; t++) {
      const row = ecaHistory[t];
      const etherRow = pureEtherHistory ? pureEtherHistory[t] : null;
      const y = padT + t * cellH;
      for (let x = 0; x < ECA_WIDTH; x++) {
        const v = row[x];
        if (etherRow) {
          const isDefect = v !== etherRow[x];
          if (isDefect) {
            ctx.fillStyle = v === 1 ? '#fbbf24' : '#f43f5e';
          } else {
            ctx.fillStyle = v === 1 ? '#1e3a5f' : '#0b1220';
          }
        } else {
          ctx.fillStyle = v === 1 ? '#38bdf8' : '#0b1220';
        }
        ctx.fillRect(padL + x * cellW, y, Math.ceil(cellW), Math.ceil(cellH));
      }
    }

    // 時間軸標示
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'right';
    [0, 30, 60, 90, 119].forEach((t) => {
      ctx.fillText(`t=${t}`, padL - 6, padT + t * cellH + 8);
    });

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      pureEtherHistory
        ? '深藍＝週期 14 以太背景  |  金／紅亮色＝偏離以太之局部滑翔機與碰撞拓撲缺陷'
        : '水平方向為一維空間格子，垂直向下為時間世代 t 推進',
      W / 2,
      H - 8
    );
  }, [view, ruleNumber, ecaHistory, pureEtherHistory]);

  // 2D 生命遊戲動畫迴圈
  useEffect(() => {
    if (view !== 'life' || !lifeRunning) return;
    const timer = window.setInterval(() => {
      setLifeGrid((prev) => stepLife(prev));
      setLifeGen((g) => g + 1);
    }, 95);
    return () => window.clearInterval(timer);
  }, [view, lifeRunning]);

  // 繪製 2D Conway's Game of Life
  useEffect(() => {
    if (view !== 'life') return;
    const canvas = lifeCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, W, H);

    const padX = 16;
    const padT = 36;
    const padB = 24;
    const gridW = W - padX * 2;
    const gridH = H - padT - padB;
    const cellSize = Math.min(gridW / LIFE_COLS, gridH / LIFE_ROWS);
    const ox = (W - cellSize * LIFE_COLS) / 2;
    const oy = padT + (gridH - cellSize * LIFE_ROWS) / 2;

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      `二維 Conway 生命遊戲 (B3/S23) — 世代 t = ${lifeGen} (點擊格子可直接編輯細胞)`,
      14,
      22
    );

    // 網格背景
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(ox, oy, LIFE_COLS * cellSize, LIFE_ROWS * cellSize);

    ctx.strokeStyle = '#142033';
    ctx.lineWidth = 0.6;
    for (let c = 0; c <= LIFE_COLS; c++) {
      ctx.beginPath();
      ctx.moveTo(ox + c * cellSize, oy);
      ctx.lineTo(ox + c * cellSize, oy + LIFE_ROWS * cellSize);
      ctx.stroke();
    }
    for (let r = 0; r <= LIFE_ROWS; r++) {
      ctx.beginPath();
      ctx.moveTo(ox, oy + r * cellSize);
      ctx.lineTo(ox + LIFE_COLS * cellSize, oy + r * cellSize);
      ctx.stroke();
    }

    for (let r = 0; r < LIFE_ROWS; r++) {
      for (let c = 0; c < LIFE_COLS; c++) {
        if (lifeGrid[r * LIFE_COLS + c] === 1) {
          ctx.fillStyle = '#34d399';
          ctx.fillRect(
            ox + c * cellSize + 1,
            oy + r * cellSize + 1,
            Math.max(2, cellSize - 2),
            Math.max(2, cellSize - 2)
          );
        }
      }
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('環面週期邊界條件 (72 × 48)；B3/S23：三鄰居誕生、二或三鄰居存活', W / 2, H - 8);
  }, [view, lifeGrid, lifeGen]);

  const handleLifeCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const canvas = lifeCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const px = (e.clientX - rect.left) * scaleX;
      const py = (e.clientY - rect.top) * scaleY;

      const padX = 16;
      const padT = 36;
      const padB = 24;
      const gridW = canvas.width - padX * 2;
      const gridH = canvas.height - padT - padB;
      const cellSize = Math.min(gridW / LIFE_COLS, gridH / LIFE_ROWS);
      const ox = (canvas.width - cellSize * LIFE_COLS) / 2;
      const oy = padT + (gridH - cellSize * LIFE_ROWS) / 2;

      const c = Math.floor((px - ox) / cellSize);
      const r = Math.floor((py - oy) / cellSize);
      if (r >= 0 && r < LIFE_ROWS && c >= 0 && c < LIFE_COLS) {
        setLifeGrid((prev) => {
          const next = new Uint8Array(prev);
          const idx = r * LIFE_COLS + c;
          next[idx] = next[idx] === 1 ? 0 : 1;
          return next;
        });
      }
    },
    []
  );

  const toggleRuleBit = (bitIdx: number) => {
    setRuleNumber((prev) => prev ^ (1 << bitIdx));
  };

  const activePreset = RULE_PRESETS.find((p) => p.rule === ruleNumber);
  const liveCount = useMemo(() => {
    let n = 0;
    for (let i = 0; i < lifeGrid.length; i++) n += lifeGrid[i];
    return n;
  }, [lifeGrid]);

  return (
    <div className="my-8 w-full max-w-full overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-3.5 sm:p-5 text-slate-100 shadow-2xl">
      {/* 頂部切換列 */}
      <div className="flex flex-col gap-3 border-b border-slate-700/80 pb-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold tracking-wide text-cyan-300">
              一維 Rule 110 與二維 Conway 生命遊戲雙視圖模擬器
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              對比 Wolfram 四大演化分類，並觀察 Rule 110 週期以太滑翔機碰撞與生命遊戲滑翔機槍訊號流
            </p>
          </div>
          <div className="flex shrink-0 gap-1.5 self-start text-xs">
            <button
              type="button"
              onClick={() => setView('eca')}
              className={`rounded-lg border px-3 py-1.5 font-semibold transition ${
                view === 'eca'
                  ? 'border-cyan-500 bg-cyan-600 text-white'
                  : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              1D 初等規則 (Rule 0–255)
            </button>
            <button
              type="button"
              onClick={() => setView('life')}
              className={`rounded-lg border px-3 py-1.5 font-semibold transition ${
                view === 'life'
                  ? 'border-emerald-500 bg-emerald-600 text-white'
                  : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              2D Conway 生命遊戲
            </button>
          </div>
        </div>

        {view === 'eca' ? (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {RULE_PRESETS.map((preset) => (
              <button
                key={preset.rule}
                type="button"
                onClick={() => {
                  setRuleNumber(preset.rule);
                  setEcaInitMode(preset.recommendedInit);
                }}
                className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
                  ruleNumber === preset.rule
                    ? 'border-amber-500 bg-amber-600 text-white'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {preset.name} · {preset.wolframClass.split(' ')[0]} {preset.wolframClass.split(' ')[1]}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {[
              { id: 'glider_gun', label: 'Gosper 滑翔機槍' },
              { id: 'collision_eater', label: '滑翔機槍 + Eater 閘阻斷' },
              { id: 'r_pentomino', label: 'R-五格骨牌混沌爆發' },
              { id: 'random', label: '隨機原始湯' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  const p = item.id as LifePreset;
                  setLifePreset(p);
                  setLifeGen(0);
                  setLifeGrid(buildLifeGrid(p, Date.now()));
                }}
                className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
                  lifePreset === item.id
                    ? 'border-emerald-500 bg-emerald-600 text-white'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 主畫布區 */}
      {view === 'eca' ? (
        <div className="mt-4 space-y-3">
          <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
            <canvas
              ref={ecaCanvasRef}
              width={840}
              height={420}
              className="block w-full h-auto rounded-lg"
            />
          </div>

          {/* 8 位元區域更新查表 (可點擊翻轉比特) */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-200">
                區域轉移查表 (點擊下方任一 0/1 位元可即時改寫規則碼：目前 Rule {ruleNumber})
              </span>
              {activePreset && (
                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${activePreset.badgeColor}`}>
                  {activePreset.wolframClass}
                </span>
              )}
            </div>
            <div className="mt-2.5 grid grid-cols-4 gap-2 sm:grid-cols-8">
              {[7, 6, 5, 4, 3, 2, 1, 0].map((bit) => {
                const pattern = bit.toString(2).padStart(3, '0');
                const out = (ruleNumber >> bit) & 1;
                return (
                  <button
                    key={bit}
                    type="button"
                    onClick={() => toggleRuleBit(bit)}
                    className="flex flex-col items-center rounded-lg border border-slate-700 bg-slate-900 p-2 transition hover:border-cyan-500"
                  >
                    <div className="flex gap-1">
                      {pattern.split('').map((b, idx) => (
                        <span
                          key={idx}
                          className={`h-2.5 w-2.5 rounded-sm ${
                            b === '1' ? 'bg-cyan-400' : 'border border-slate-600 bg-slate-950'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="mt-1 font-mono text-[10px] text-slate-400">{pattern}</span>
                    <span
                      className={`mt-1 rounded px-1.5 py-0.5 font-mono text-xs font-bold ${
                        out === 1 ? 'bg-amber-500/25 text-amber-300' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      → {out}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1D 控制列與讀數 */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-xs font-semibold text-slate-300">初態邊界條件</div>
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                {[
                  { id: 'ether_gliders', label: '週期以太+滑翔機' },
                  { id: 'single', label: '單點種子' },
                  { id: 'random', label: '隨機初態' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setEcaInitMode(opt.id as EcaInitMode);
                      if (opt.id === 'random') setEcaSeed((s) => s + 1);
                    }}
                    className={`flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                      ecaInitMode === opt.id
                        ? 'border-cyan-500 bg-cyan-950/60 text-cyan-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">末代活細胞佔比 / 二元熵</span>
                <span className="font-mono font-bold text-cyan-300">
                  {ecaStats.densityPct.toFixed(1)}% · H={ecaStats.entropy.toFixed(2)} bit
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-400">Rule 110 以太差分高光：</span>
                <button
                  type="button"
                  onClick={() => setHighlightEther((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    highlightEther
                      ? 'border-amber-500/60 bg-amber-950/50 text-amber-300'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  {highlightEther ? '開啟 (金紅＝滑翔機)' : '關閉 (原始黑白)'}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">自訂規則編號 (0–255)</span>
                <span className="font-mono font-bold text-amber-300">Rule {ruleNumber}</span>
              </div>
              <input
                type="range"
                min={0}
                max={255}
                step={1}
                value={ruleNumber}
                onChange={(e) => setRuleNumber(parseInt(e.target.value, 10))}
                className="mt-2 w-full accent-amber-500"
              />
              <div className="mt-1 text-[10px] text-slate-400">
                {activePreset ? activePreset.desc : '自訂非典型規則：觀察其收斂為靜態、週期或混沌'}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2">
            <canvas
              ref={lifeCanvasRef}
              width={840}
              height={460}
              onClick={handleLifeCanvasClick}
              className="block w-full h-auto cursor-crosshair rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
              <div className="text-[11px] text-slate-400">目前演化世代</div>
              <div className="mt-1 font-mono text-sm sm:text-base font-bold text-emerald-300">
                t = {lifeGen}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
              <div className="text-[11px] text-slate-400">存活細胞數</div>
              <div className="mt-1 font-mono text-sm sm:text-base font-bold text-cyan-300">
                {liveCount} / {LIFE_COLS * LIFE_ROWS}
              </div>
            </div>
            <div className="col-span-2 flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs">
              <button
                type="button"
                onClick={() => setLifeRunning((r) => !r)}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500"
              >
                {lifeRunning ? '⏸ 暫停' : '▶ 播放'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLifeRunning(false);
                  setLifeGrid((prev) => stepLife(prev));
                  setLifeGen((g) => g + 1);
                }}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-200 hover:bg-slate-800"
              >
                ⏭ 單步演化
              </button>
              <button
                type="button"
                onClick={() => {
                  setLifeGen(0);
                  setLifeGrid(buildLifeGrid(lifePreset, Date.now()));
                }}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-200 hover:bg-slate-800"
              >
                ↺ 重置預設
              </button>
              <button
                type="button"
                onClick={() => {
                  setLifeRunning(false);
                  setLifeGen(0);
                  setLifeGrid(new Uint8Array(LIFE_ROWS * LIFE_COLS));
                }}
                className="rounded-lg border border-rose-700/60 bg-rose-950/40 px-3 py-1.5 text-rose-300 hover:bg-rose-900/50"
              >
                ✕ 清空畫布
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 模型邊界聲明 */}
      <div className="mt-4 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-300">
        <p className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] text-slate-400">
          數值模型邊界註記：1D 初等細胞自動機採用 140 格點週期邊界（10 倍空間週期 14）並推演 120 世代；2D Conway 生命遊戲採用 72×48 環面週期格網。依 Cook (2004) 定理，Rule 110 之圖靈完備性屬於「弱通用性」，必須建立在無限延伸的特定週期以太（00010011011111）背景填充並編碼循環標籤系統（Cyclic Tag System）之條件下，而非從全零空白背景或任意有限環面自動產生通用計算。
        </p>
      </div>
    </div>
  );
};
