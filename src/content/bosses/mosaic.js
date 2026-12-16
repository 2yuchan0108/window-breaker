// 스테이지 5 첫 보스: MOSAIC(모자이크). 화면이 네모 칸으로 무너진다.
// 4x4 타일로 된 몸. 칸에서 칸으로 순간 이동하고(윤곽이 먼저 뜬다), 타일을 떨구고, 던진다.
// 페이즈 2~3 에서는 화면의 해상도가 떨어진다(w.pixel: 화면이 큰 네모로 뭉개진다. 판정은 그대로).
//   data: ghost = 옮겨 갈 칸(플레이어 평면 좌표), snap = 도착 연출, pixel = 목표 뭉개짐(effects.js 가 따라간다)
import { clamp } from '../../core/shared.js';
import { createBoss, windowCmd, calmWindow } from '../boss.js';
import { ready, moveTo, pose, acting } from '../network.js';
import { amount, pace, aimed, wall, zone, shot, safeX, safeY, farFrom, predict } from '../patterns.js';
import { above } from '../enemies.js';
import { layers, conductor, hop, cellGrid, cellOf, stepDown } from './displayKit.js';

const COLOR = '#ff4fd8';
const SHOT = '#ffa8ee';
export const MOSAIC_COLS = 5;
export const TILE_WARN = 1.35;
const CELLS = [-0.6, 0, 0.6].flatMap((fx) => [-0.5, -0.25, 0.05].map((fy) => [fx, fy]));

// 타일 낙하: 열 하나만 비고 나머지 열이 세로로 내려친다. 빈 열이 한 칸씩 옮겨 간다.
function* tileRain(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '타일 낙하', subtitle: '비어 있는 열로', duration: 1.3, style: 'spell' });
  const { halfW, halfH } = w.bounds;
  const cols = MOSAIC_COLS;
  const cw = (halfW * 2) / cols;
  let safe = cellOf(w, cols, 1).c;
  let dir = safe <= 1 ? 1 : safe >= cols - 2 ? -1 : w.rng.sign();
  const rounds = (e.phase ?? 0) >= 1 ? 4 : 3;
  for (let i = 0; i < rounds; i++) {
    moveTo(e, w, ((safe + 0.5) / cols) * 2 - 1, -0.5, 780);
    pose(e, 'charge', 0.5);
    for (let c = 0; c < cols; c++) {
      if (c === safe) continue;
      const x = -halfW + cw * (c + 0.5);
      w.spawnHazard({
        shape: 'rect', x, y: 0, w: cw - 8, h: halfH * 2 + 60, warn: TILE_WARN / Math.sqrt(w.diff.bulletSpeed),
        active: 0.3, damage: 1, color: COLOR
      });
    }
    w.emit('sfx', { name: 'warn' });
    yield 1.15;
    // 다음 빈 열은 바로 옆
    safe += dir;
    if (safe < 0 || safe >= cols) { dir = -dir; safe += dir * 2; }
  }
  pose(e, null);
  e.data.override = null;
  yield 1.2;
}

// 칸 이동: 세 번 옮겨 다니며 내려선 자리에서 부채꼴로 쏜다.
// 윤곽이 뜬 칸에는 착지 충격 장판이 함께 깔린다(윤곽 위에 서 있으면 맞는다). 둘째·셋째 칸은 플레이어와 가까운 칸이라 자리를 비켜야 한다.
export const SNAP_WARN = 0.9;
function* snapGrid(w, e, hops = (e.phase ?? 0) >= 2 ? 4 : 3) {
  yield* ready(w);
  w.emit('banner', { title: '격자 이동', subtitle: '윤곽이 뜬 칸은 내려찍는다', duration: 1.2, style: 'spell' });
  let from = null;
  const { halfW, halfH } = w.bounds;
  for (let i = 0; i < hops; i++) {
    let to;
    const pool = CELLS.filter((c) => !from || Math.hypot(c[0] - from[0], c[1] - from[1]) > 0.4);
    if (i === 0) to = w.rng.pick(pool);
    else {
      // 플레이어에게 가까운 칸 둘 중 하나(너무 뻔하지 않게)
      const near = [...pool].sort((a, b) => Math.hypot(a[0] * halfW - w.player.x, a[1] * halfH - w.player.y) - Math.hypot(b[0] * halfW - w.player.x, b[1] * halfH - w.player.y));
      to = w.rng.pick(near.slice(0, 2));
    }
    from = to;
    zone(w, to[0] * halfW, to[1] * halfH, 84, { warn: SNAP_WARN, color: COLOR });
    yield* hop(e, w, to[0], to[1], 760, SNAP_WARN);
    pose(e, 'slam', 1);
    aimed(w, e, { n: amount(w, 5, 3), spacing: 74, T: 2.0, kind: 'pixel', color: SHOT, r: 12 });
    yield 0.35;
    pose(e, null);
    yield pace(w, 0.4);
  }
  e.data.override = null;
  yield 0.6;
}

// 타일 던지기: 몸에서 큰 타일이 떨어져 나가 날아간다. 플레이어의 자리에는 장판이 먼저 깔린다.
function* tileToss(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '타일 던지기', subtitle: '떨어져 나간 타일', duration: 1.2, style: 'spell' });
  moveTo(e, w, w.rng.range(-0.4, 0.4), -0.35, 720);
  for (let i = 0; i < 3; i++) {
    const aim = predict(w, 1.0, 1, i % 2 ? 'linear' : 'curve');
    zone(w, aim.x, aim.y, 62, { warn: 1.35, color: COLOR });
    yield* acting(e, 'open', 0.5);
    for (let k = -1; k <= 1; k++) {
      shot(w, e, w.player.x + k * 130, w.player.y, 2.2, { kind: 'pixel', color: COLOR, r: 22 });
    }
    yield pace(w, 0.9);
  }
  e.data.override = null;
  yield 0.8;
}

// 픽셀 벽: 사각 탄의 벽이 두 번 밀려온다. 두 번째 틈은 첫째에서 비스듬히 옮겨져 있다.
function* pixelWall(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '해상도 벽', subtitle: '굵은 칸 사이의 틈', duration: 1.3, style: 'spell' });
  let gx = safeX(w);
  let gy = safeY(w);
  moveTo(e, w, 0, -0.4, 800);
  for (let i = 0; i < 2; i++) {
    wall(w, { gapX: gx, gapY: gy, gapR: 120, T: 2.7, kind: 'pixel', color: COLOR });
    yield* acting(e, 'charge', 0.9);
    yield 1.9; // 첫 벽이 지나간 뒤에 다음 벽(한 번에 한 장)
    gx = clamp(gx + w.rng.sign() * w.rng.range(150, 220), -w.bounds.halfW * 0.7, w.bounds.halfW * 0.7);
    gy = clamp(gy + w.rng.range(-90, 90), -w.bounds.halfH * 0.5, w.bounds.halfH * 0.5);
    yield 0.2;
  }
  e.data.override = null;
  yield 1.0;
}

// 모자이크: 화면이 칸으로 나뉘고 절반쯤 칠해진다. 내 칸과 이웃 칸 중 하나는 반드시 비어 있다.
export const STAMP = { cols: 6, rows: 4 };
function* stamp(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '모자이크', subtitle: '칠해지지 않은 칸으로', duration: 1.3, style: 'spell' });
  for (let i = 0; i < 2; i++) {
    const { cols, rows } = STAMP;
    const me = cellOf(w, cols, rows, predict(w, 1.0, 1, 'linear').x, predict(w, 1.0, 1, 'linear').y);
    const near = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([dc, dr]) => [me.c + dc, me.r + dr])
      .filter(([c, r]) => c >= 0 && c < cols && r >= 0 && r < rows);
    const free = w.rng.pick(near);
    // 피할 길이 있게: 빈 칸의 이웃에는 빈 칸이 하나 더 이어진다
    const link = w.rng.pick([[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dc, dr]) => [free[0] + dc, free[1] + dr])
      .filter(([c, r]) => c >= 0 && c < cols && r >= 0 && r < rows));
    const pat = Array.from({ length: cols * rows }, () => w.rng() < 0.55);
    cellGrid(w, cols, rows, (c, r) => pat[r * cols + c] && !(c === free[0] && r === free[1]) && !(c === link[0] && r === link[1]),
      { warn: 1.5, color: COLOR });
    e.data.override = above(0, -w.bounds.halfH * 0.2, 560);
    yield* acting(e, 'slam', 1.0);
    e.data.override = null;
    yield 1.1;
  }
  yield 0.6;
}

// 래스터 그리기: 위에서 아래로 한 줄씩 그리듯 사각 탄의 줄이 내려온다. 틈이 한 칸씩 옮겨 간다.
function* rasterDraw(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '래스터 그리기', subtitle: '줄마다 비어 있는 칸', duration: 1.3, style: 'spell' });
  const { halfW, halfH } = w.bounds;
  const n = 9;
  // 비어 있는 칸은 g, g+1 두 칸. 줄마다 1~2칸씩 한쪽으로 옮겨 가다 끝에서 되돌아온다.
  let g = clamp(Math.round(((w.player.x + halfW) / (halfW * 2)) * (n - 1)) - 1, 1, n - 3);
  let dir = g <= 2 ? 1 : -1;
  moveTo(e, w, 0, -0.45, 800);
  const rows = 5;
  for (let r = 0; r < rows; r++) {
    const y = -halfH * 0.75 + (r / (rows - 1)) * halfH * 1.5;
    for (let c = 0; c < n; c++) {
      if (c === g || c === g + 1) continue;
      const x = -halfW + (c / (n - 1)) * halfW * 2;
      shot(w, farFrom(x * 0.4, y * 0.4), x, y, 2.6, { kind: 'pixel', color: SHOT, r: 15 });
    }
    const step = r % 2 ? 2 : 3;
    if (g + dir * step < 1 || g + dir * step > n - 3) dir = -dir;
    g = clamp(g + dir * step, 1, n - 3);
    pose(e, 'charge', r / (rows - 1));
    yield 0.5;
  }
  pose(e, null);
  e.data.override = null;
  yield 1.4;
}

// 해상도가 떨어진다: 창이 계단식으로 줄었다가 돌아온다.
function* lowres(w, e) {
  yield 4.0;
  for (;;) {
    w.emit('banner', { title: '해상도 저하', subtitle: '화면이 줄어든다', duration: 1.4, style: 'warning' });
    yield 1.0;
    stepDown(w, [[880, 660], [800, 600], [720, 560]]);
    w.emit('sfx', { name: 'glitch' });
    yield 6.0;
    windowCmd(w, 'resize', { width: 960, height: 720, duration: 0.5 });
    yield 6.0;
  }
}

export { tileRain, snapGrid, tileToss, pixelWall, stamp, rasterDraw, lowres };

const base = createBoss({
  gap: { aim: 0.9, hunt: 0.75 },
  name: 'MOSAIC',
  title: '무너지는 해상도',
  sprite: 'boss_mosaic',
  color: COLOR,
  r: 100,
  score: 90000,
  minPhase: 32,
  phases: [
    {
      name: '픽셀 분해 「DECOMPOSE」', hint: '칸 하나가 한 번에 한 곳씩', hp: 760, time: 66, minPhase: 32,
      scripts: [conductor([tileRain, snapGrid, tileToss]), ...layers(SHOT)]
    },
    {
      name: '저해상도 「LOW-RES」', hint: '화면이 큰 네모로 뭉개진다', hp: 860, time: 74, minPhase: 36,
      scripts: [conductor([pixelWall, tileRain, snapGrid, tileToss]), lowres, ...layers(SHOT)],
      enter(w, e) { e.data.pixel = 4; }
    },
    {
      name: '모자이크 「MOSAIC」', hint: '칠해진 칸은 피하라', hp: 980, time: 84, minPhase: 42,
      scripts: [conductor([stamp, rasterDraw, snapGrid, tileRain, pixelWall]), lowres, ...layers(SHOT)],
      enter(w, e) { e.data.pixel = 6; calmWindow(w); }
    }
  ]
});

export const mosaic = {
  ...base,
  update(e, dt, w) {
    base.update(e, dt, w);
    const d = e.data;
    d.snap = Math.max(0, (d.snap ?? 0) - dt);
    if (d.state !== 'fight') Object.assign(d, { pixel: 1, ghost: null, pose: null });
  }
};
