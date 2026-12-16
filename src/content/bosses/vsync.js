// 스테이지 5 둘째 보스: V-SYNC(수직 동기). 화면이 위아래로 찢어진다.
// 몸이 위·아래 두 조각으로 어긋나 있고, 주사선을 긋고, 창을 점선대로 위아래로 찢고, 가로세로 선이 격자로 훑는다.
//   data: tear = 몸이 찢어진 정도(0..1), splitting = 창이 찢어져 있는 동안
import { clamp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import { ready, moveTo, pose, acting } from '../network.js';
import { pace, wall, shot, safeX, safeY } from '../patterns.js';
import { above, onPlane } from '../enemies.js';
import { pieces, SPLIT_GAP, SPLIT_WARN } from './multitask.js';
import { layers, conductor, scanLine, scanLineV, pieceTask, gapFor, RASTER_WARN, RASTER_SWEEP, RASTER_GAP } from './displayKit.js';

const COLOR = '#4df3ff';
const SHOT = '#a8f8ff';
const warn = (w) => RASTER_WARN / Math.sqrt(w.diff.bulletSpeed);

// 주사선 두 줄: 위에서 아래로, 이어서 아래에서 위로. 둘 다 틈은 서 있는 자리 가까이.
function* scanPair(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '수직 동기', subtitle: '틈에 서 있으면 지나간다', duration: 1.3, style: 'spell' });
  const lim = w.bounds.halfW - RASTER_GAP / 2 - 20;
  let gap = clamp(w.player.x + w.rng.range(-90, 90), -lim, lim);
  moveTo(e, w, 0, -0.55, 760);
  scanLine(w, 1, gap, { color: COLOR, gap: gapFor(e) });
  yield* acting(e, 'charge', warn(w));
  windowCmd(w, 'shake', { power: 5, duration: 0.4 });
  e.data.tear = 0.5;
  yield 1.6;
  // 둘째 줄은 첫째 줄이 끝나갈 즈음 발동한다(둘이 겹치지 않는다)
  gap = clamp(gap + w.rng.sign() * w.rng.range(130, 220), -lim, lim);
  scanLine(w, -1, gap, { color: COLOR, gap: gapFor(e) });
  moveTo(e, w, w.rng.sign() * 0.4, 0.05, 760);
  yield warn(w) + RASTER_SWEEP - 1.6 + 1.0;
  windowCmd(w, 'shake', { power: 5, duration: 0.4 });
  yield warn(w) + RASTER_SWEEP - 1.0;
  e.data.tear = 0;
  e.data.override = null;
  yield 0.6;
}

// 찢어진 벽: 위쪽 절반이 먼저, 이어서 아래쪽 절반이 온다. 틈은 각자 다른 곳에 있다.
function* tearWalls(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '찢어진 벽', subtitle: '위와 아래가 따로 온다', duration: 1.3, style: 'spell' });
  const g1 = safeX(w);
  const g2 = clamp(g1 + w.rng.sign() * w.rng.range(200, 280), -w.bounds.halfW * 0.7, w.bounds.halfW * 0.7);
  moveTo(e, w, 0, -0.4, 800);
  wall(w, { gapX: g1, gapY: -w.bounds.halfH * 0.35, gapR: 118, T: 2.7, filter: (x, y) => y < 0, color: COLOR });
  yield* acting(e, 'open', 1.0);
  wall(w, { gapX: g2, gapY: w.bounds.halfH * 0.35, gapR: 118, T: 2.7, filter: (x, y) => y >= 0, color: SHOT });
  yield* acting(e, 'slam', 0.7);
  e.data.override = null;
  yield 1.8;
}

// 주사 헤드: 몸이 위를 가로지르며 바늘을 내리꽂는다. 틈은 처음 정해진 자리에 그대로 있다.
function* sweepHead(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '주사 헤드', subtitle: '지나가는 곳마다 바늘이 꽂힌다', duration: 1.3, style: 'spell' });
  const { halfW, halfH } = w.bounds;
  const side = w.player.x > 0 ? -1 : 1;
  let gap = clamp(w.player.x + w.rng.range(-100, 100), -halfW * 0.6, halfW * 0.6);
  moveTo(e, w, side * 0.85, -0.5, 760);
  yield* acting(e, 'charge', 0.8);
  const steps = 18;
  for (let i = 0; i < steps; i++) {
    const u = i / (steps - 1);
    // 절반쯤 지나면 틈이 한 번 옮겨 간다(바늘이 날아오는 2초 동안 줄이 보이므로 피할 수 있다)
    if (i === 7 || (i === 13 && (e.phase ?? 0) >= 2)) gap = clamp(gap + (gap > 0 ? -1 : 1) * w.rng.range(210, 290), -halfW * 0.6, halfW * 0.6);
    e.data.override = above(side * halfW * 0.85 * (1 - 2 * u), -halfH * 0.5, 760);
    const x = onPlane({ ...e, ...e.data.override }).x;
    if (Math.abs(x - gap) > 62) shot(w, e, x, w.player.y, 2.0, { kind: 'needle', color: SHOT, r: 11 });
    pose(e, 'dash', u);
    yield 0.13;
  }
  pose(e, null);
  e.data.override = null;
  yield 1.2;
}

// 창 찢기: 점선이 뜨고 창이 위아래로 갈라진다. 조각마다 장판이 깔리고 몸이 조각 사이를 오간다.
function* tear(w, e) {
  yield* ready(w);
  const cut = { x: null, y: Math.round(w.rng.range(-0.18, 0.18) * w.bounds.halfH) };
  const preview = (w.splitPreview = { ...cut, t: 0, warn: SPLIT_WARN });
  w.emit('banner', { title: '화면 찢어짐', subtitle: '점선에서 벗어나라', duration: 1.6, style: 'warning' });
  w.emit('sfx', { name: 'warn' });
  e.data.tear = 1;
  yield (dt) => (preview.t += dt) >= SPLIT_WARN;
  w.splitPreview = null;
  w.splitWindow({ ...cut, gap: SPLIT_GAP });
  e.data.splitting = true;
  w.emit('sfx', { name: 'split' });
  w.emit('shake', { power: 12, duration: 0.4 });
  yield 0.5;
  for (let i = 0; i < 5; i++) {
    const all = pieces(w, cut);
    all.forEach((r, j) => pieceTask(w, e, r, i + j, j ? SHOT : COLOR));
    moveTo(e, w, i % 2 ? 0.5 : -0.5, i % 2 ? 0.2 : -0.4, 720);
    pose(e, 'dash', (i % 2) * 0.5 + 0.25);
    yield pace(w, 1.5);
  }
  yield 0.8;
  pose(e, null);
  e.data.override = null;
  w.unsplit();
  e.data.splitting = false;
  e.data.tear = 0;
  w.emit('sfx', { name: 'split' });
  yield 1.0;
}

// 격자 주사: 가로선과 세로선이 동시에 훑는다. 두 틈이 만나는 한 점에 서 있으면 둘 다 지나간다.
function* crosshatch(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '격자 주사', subtitle: '두 틈이 만나는 곳', duration: 1.4, style: 'spell' });
  const { halfW, halfH } = w.bounds;
  const limX = halfW - RASTER_GAP / 2 - 20;
  const limY = halfH - RASTER_GAP / 2 - 20;
  let gx = clamp(w.player.x + w.rng.range(-90, 90), -limX, limX);
  let gy = clamp(w.player.y + w.rng.range(-70, 70), -limY, limY);
  for (let i = 0; i < 2; i++) {
    scanLine(w, i % 2 ? -1 : 1, gx, { color: COLOR, gap: gapFor(e) });
    scanLineV(w, i % 2 ? 1 : -1, gy, { color: SHOT, gap: gapFor(e) });
    moveTo(e, w, i % 2 ? 0.55 : -0.55, -0.5, 760);
    yield* acting(e, 'charge', warn(w));
    windowCmd(w, 'shake', { power: 6, duration: 0.5 });
    yield* acting(e, 'dash', RASTER_SWEEP);
    // 다음 교점은 멀리
    gx = clamp(gx + w.rng.sign() * w.rng.range(180, 260), -limX, limX);
    gy = clamp(gy + w.rng.sign() * w.rng.range(120, 180), -limY, limY);
    yield 0.4;
  }
  e.data.override = null;
  yield 1.0;
}

export { scanPair, tearWalls, sweepHead, tear, crosshatch };

const base = createBoss({
  gap: { aim: 0.9, hunt: 0.75 },
  name: 'V-SYNC',
  title: '찢어지는 화면',
  sprite: 'boss_vsync',
  color: COLOR,
  r: 105,
  score: 100000,
  minPhase: 34,
  phases: [
    {
      name: '수직 동기 「V-SYNC」', hint: '선의 틈에 서라', hp: 820, time: 70, minPhase: 34,
      scripts: [conductor([scanPair, tearWalls, sweepHead]), ...layers(SHOT)]
    },
    {
      name: '화면 찢어짐 「TEARING」', hint: '점선에서 벗어나 내 조각 안에서', hp: 1000, time: 86, minPhase: 42,
      scripts: [conductor([scanPair, tear, tearWalls, sweepHead, tear]), ...layers(SHOT)]
    },
    {
      name: '격자 주사 「CROSSHATCH」', hint: '가로세로 틈의 교점', hp: 1020, time: 88, minPhase: 42,
      scripts: [conductor([crosshatch, tearWalls, sweepHead, crosshatch, tear]), ...layers(SHOT)]
    }
  ]
});

export const vsync = {
  ...base,
  update(e, dt, w) {
    base.update(e, dt, w);
    const d = e.data;
    if (d.state !== 'fight') Object.assign(d, { tear: 0, splitting: false, pose: null });
  }
};
