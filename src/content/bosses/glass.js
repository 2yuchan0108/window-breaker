// 스테이지 5 최종 보스이자 게임의 마지막 보스: GLASS(깨지지 않는 유리). 화면 바로 앞의 유리창.
// 5 페이즈: 반사 → 주사 → 해상도 → 균열 → 파쇄. 뒤로 갈수록 앞 페이즈의 능력이 하나씩 합쳐진다.
//   data: mirror = {modes, tele, frozen, pts}(거울 속 내 모습이 쏜다), cracks = 유리에 남은 금(플레이어 평면 좌표),
//         pixel = 목표 뭉개짐, splitting = 창이 갈라져 있는 동안, snap/ghost = 순간 이동 연출
import { TAU, clamp, lerp } from '../../core/shared.js';
import { createBoss, windowCmd, calmWindow } from '../boss.js';
import { ready, moveTo, pose, acting } from '../network.js';
import { amount, pace, aimed, ring, wall, safeX, safeY, predict, movingBeam } from '../patterns.js';
import { above } from '../enemies.js';
import { pieces, SPLIT_GAP, SPLIT_WARN } from './multitask.js';
import { layers, conductor, scanLine, pieceTask, stepDown, gapFor, RASTER_WARN, RASTER_SWEEP, RASTER_GAP } from './displayKit.js';
import { pixelWall, stamp, snapGrid } from './mosaic.js';
import { crosshatch } from './vsync.js';

const COLOR = '#c8b6ff';
const SHOT = '#efe9ff';
export const GLASS_MIN_PHASE = 46; // 화력이 높아도 페이즈마다 이 시간은 버틴다
const warn = (w) => RASTER_WARN / Math.sqrt(w.diff.bulletSpeed);

// ── 1. 반사: 유리에 비친 내가 움직이다 멈추고, 멈춘 자리에서 나를 쏜다 ──
export const MIRROR_FOLLOW = 2.0;
export const MIRROR_TELE = 0.8;
export function mirrorAt(w, mode) {
  const p = w.player;
  const { halfW, halfH } = w.bounds;
  return mode === 'x'
    ? { x: clamp(-p.x, -halfW, halfW), y: p.y }
    : { x: clamp(-p.x, -halfW, halfW), y: clamp(-p.y * 0.8 - 30, -halfH, halfH) };
}

// 첫 페이즈는 한 번, 그 뒤 페이즈는 멈췄다 다시 따라가기를 두 번 이어서 한다(둘째는 짧게). 같은 탄 수로 쉴 틈만 줄인다.
function* reflect(w, e, both = false) {
  yield* ready(w);
  w.emit('banner', { title: '반사', subtitle: '유리 속의 내가 쏜다', duration: 1.3, style: 'spell' });
  const d = e.data;
  const m = (d.mirror = { modes: both ? ['x', 'xy'] : ['x'], tele: 0, frozen: false, pts: [] });
  moveTo(e, w, w.rng.sign() * 0.35, -0.5, 780);
  const rounds = (e.phase ?? 0) >= 1 ? 2 : 1;
  const tele = (e.phase ?? 0) >= 1 ? MIRROR_TELE - 0.15 : MIRROR_TELE;
  for (let r = 0; r < rounds; r++) {
    m.frozen = false;
    m.tele = 0;
    const follow = r ? MIRROR_FOLLOW - 0.8 : (e.phase ?? 0) >= 1 ? MIRROR_FOLLOW - 0.3 : MIRROR_FOLLOW;
    let t = 0;
    yield (dt) => {
      t += dt;
      m.pts = m.modes.map((mode) => mirrorAt(w, mode));
      return t >= follow;
    };
    m.frozen = true; // 움직임이 멈추고 빛난다
    t = 0;
    yield (dt) => {
      t += dt;
      m.tele = Math.min(1, t / tele);
      pose(e, 'charge', m.tele);
      return t >= tele;
    };
    w.emit('sfx', { name: 'warn' });
    for (let i = 0; i < 3; i++) {
      const at = i === 0 ? null : predict(w, 0.75, 1, i === 1 ? 'linear' : 'curve');
      for (const g of m.pts) aimed(w, { x: g.x, y: g.y, z: 720 }, { n: amount(w, 3), spacing: 78, T: i ? 1.6 : 1.9, kind: 'needle', color: SHOT, r: 11, at });
      pose(e, 'slam', 1);
      yield 0.4;
    }
    pose(e, null);
  }
  d.mirror = null;
  e.data.override = null;
  yield 0.9;
}

// 반사광: 위에서 내려온 빛이 가장자리에 튕겨 되돌아간다. 꺾이는 점이 한 줄씩 내려온다.
function* glint(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '반사광', subtitle: '꺾이는 빛줄기', duration: 1.3, style: 'spell' });
  const { halfW, halfH } = w.bounds;
  const side = w.player.x > 0 ? -1 : 1; // 플레이어 반대편 벽에서 시작
  const lines = (e.phase ?? 0) >= 2 ? 4 : 3;
  for (let i = 0; i < lines; i++) {
    const ox = -side * halfW * 0.3 + w.rng.range(-70, 70);
    const top = { x: ox, y: -halfH - 60 };
    const edgeX = side * (halfW + 50);
    // 플레이어가 곧 있을 자리(1.3초 뒤)를 지나는 줄. 끝점이 화면 밖으로 너무 나가지 않게 제한한다.
    const aim = predict(w, 1.1, 1, i % 2 ? 'linear' : 'curve');
    const toward = lerp(-0.35, 0.45, i / (lines - 1)) * halfH;
    let ey = toward;
    if (Math.abs(aim.x - top.x) > 40) ey = top.y + ((aim.y - top.y) * (edgeX - top.x)) / (aim.x - top.x);
    ey = clamp(ey, -halfH * 0.6, halfH * 0.7);
    const edge = { x: edgeX, y: ey };
    // 거울 반사: 가로 성분만 뒤집어 같은 기울기로 되돌아 나간다
    const dx = edge.x - top.x;
    const dy = edge.y - top.y;
    const outY = halfH + 60;
    const out = { x: clamp(edge.x - dx * ((outY - edge.y) / Math.max(40, dy)), -halfW - 40, halfW + 40), y: outY };
    const line = (a, b) => movingBeam(w, () => ({ x1: a.x, y1: a.y, x2: b.x, y2: b.y }), { width: 38, warn: 1.3, active: 0.5, color: COLOR });
    line(top, edge);
    line(edge, out);
    moveTo(e, w, ox / halfW, -0.55, 780);
    yield* acting(e, 'open', 0.95);
    yield* acting(e, 'slam', 0.4);
  }
  yield 1.2; // 마지막 줄이 지나가고서
  e.data.override = null;
  yield 0.4;
}

// 유리 조각 벽: 크고 각진 조각이 틈 하나를 남기고 밀려온다
function* shards(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '유리 파편', subtitle: '틈으로', duration: 1.2, style: 'spell' });
  moveTo(e, w, 0, -0.45, 800);
  // 벽 둘이 2초 간격으로 온다(빠른 벽). 둘째 틈은 첫 틈에서 멀리 있다(첫 틈을 빠져나오자마자 옮겨 서야 한다).
  const g1 = safeX(w);
  const lim = w.bounds.halfW * 0.7;
  const g2 = clamp(g1 + (g1 > 0 ? -1 : 1) * w.rng.range(220, 290), -lim, lim);
  wall(w, { gapX: g1, gapY: safeY(w), gapR: 130, T: 2.0, kind: 'shard', color: COLOR });
  yield* acting(e, 'charge', 0.9);
  yield 1.2; // 첫 벽이 지나가고(2.0초) 곧바로 둘째가 온다: 같은 시간에 벽은 한 장만 있다
  wall(w, { gapX: g2, gapY: safeY(w), gapR: 130, T: 2.0, kind: 'shard', color: SHOT });
  yield* acting(e, 'slam', 0.6);
  yield 1.2; // 둘째 벽이 지나간 뒤에 고리
  const gap = w.rng.range(0, TAU);
  const at = predict(w, 0.5, 1, 'linear');
  ring(w, e, { cx: at.x, cy: at.y, R: 110, n: amount(w, 12), gapAt: gap, gapW: 1.3, T: 2.3, kind: 'shard', color: SHOT, r: 11 });
  if ((e.phase ?? 0) >= 3) {
    yield 0.6;
    ring(w, e, { cx: w.player.x, cy: w.player.y, R: 150, n: amount(w, 14), gapAt: gap + 1.1, gapW: 1.3, T: 2.5, kind: 'shard', color: SHOT, r: 11 });
  }
  e.data.override = null;
  yield 1.0;
}

// ── 2. 주사: 새로 고침. 가로선이 세 번 연달아 훑고, 훑을 때마다 창이 덜컹인다 ──
function* refresh(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '새로 고침', subtitle: '매번 한 칸씩 옮겨 선다', duration: 1.3, style: 'spell' });
  const lim = w.bounds.halfW - RASTER_GAP / 2 - 20;
  let gap = clamp(w.player.x + w.rng.range(-90, 90), -lim, lim);
  moveTo(e, w, 0, -0.55, 780);
  const sweeps = (e.phase ?? 0) >= 3 ? 4 : 3;
  for (let i = 0; i < sweeps; i++) {
    scanLine(w, i % 2 ? -1 : 1, gap, { color: COLOR, gap: Math.min(150, gapFor(e)) });
    yield* acting(e, 'charge', warn(w));
    windowCmd(w, 'move', { dx: w.rng.sign() * 36, dy: w.rng.sign() * 24, duration: 0.12 });
    w.emit('sfx', { name: 'glitch' });
    // 다음 틈은 한 칸 옆으로: 같은 자리에 머물 수 없다
    gap = clamp(gap + w.rng.sign() * w.rng.range(140, 220), -lim, lim);
    yield RASTER_SWEEP - 0.2;
  }
  windowCmd(w, 'reset', { duration: 0.4 });
  e.data.override = null;
  yield 1.0;
}

// ── 3. 해상도: 창이 줄고 화면이 큰 네모로 뭉개진다 ──
function* downscale(w, e) {
  yield 5.0;
  for (;;) {
    w.emit('banner', { title: '해상도 저하', subtitle: '화면이 줄어든다', duration: 1.4, style: 'warning' });
    yield 1.0;
    stepDown(w, [[880, 660], [800, 600], [720, 540]]);
    w.emit('sfx', { name: 'glitch' });
    yield 6.5;
    windowCmd(w, 'resize', { width: 960, height: 720, duration: 0.5 });
    yield 5.5;
  }
}

// ── 4. 균열: 한 점에서 갈라지는 금. 금 사이의 틈으로 ──
export const CRACK_RAYS = 6;
export function* crackFan(w, e, impacts = 3) {
  yield* ready(w);
  w.emit('banner', { title: '균열', subtitle: '금과 금 사이로', duration: 1.3, style: 'spell' });
  const d = e.data;
  d.cracks ??= [];
  const { halfW, halfH } = w.bounds;
  const L = Math.hypot(halfW, halfH) * 0.55;
  for (let i = 0; i < impacts; i++) {
    const aim = predict(w, 1.1, 1, i % 2 ? 'linear' : 'curve');
    const base = w.rng.range(0, TAU);
    for (let k = 0; k < CRACK_RAYS; k++) {
      const a = base + (k / CRACK_RAYS) * TAU + w.rng.range(-0.1, 0.1);
      const to = { x: aim.x + Math.cos(a) * L, y: aim.y + Math.sin(a) * L };
      movingBeam(w, () => ({ x1: aim.x, y1: aim.y, x2: to.x, y2: to.y }), { width: 34, warn: 1.25, active: 0.45, style: 'crack', color: COLOR });
    }
    e.data.override = above(aim.x, aim.y - 30, 420);
    yield* acting(e, 'charge', 1.0);
    pose(e, 'slam', 1);
    d.cracks.push({ x: aim.x, y: aim.y, a0: base, t: w.t });
    if (d.cracks.length > 7) d.cracks.shift();
    windowCmd(w, 'shake', { power: 12, duration: 0.45 });
    windowCmd(w, 'move', { dx: w.rng.sign() * 30, dy: w.rng.sign() * 20, duration: 0.1 });
    w.emit('fx', { kind: 'explosion', x: aim.x, y: aim.y, z: 0, color: COLOR, size: 60 });
    w.emit('sfx', { name: 'shatter' });
    yield 0.45;
    pose(e, null);
    yield 0.5;
  }
  windowCmd(w, 'reset', { duration: 0.4 });
  e.data.override = null;
  yield 1.2;
}

// ── 5. 파쇄: 창이 네 조각으로 갈라지고 조각마다 유리가 부서진다 ──
function* shatterSplit(w, e) {
  yield* ready(w);
  const { halfW, halfH } = w.bounds;
  const cut = { x: Math.round(w.rng.range(-0.15, 0.15) * halfW), y: Math.round(w.rng.range(-0.15, 0.15) * halfH) };
  const preview = (w.splitPreview = { ...cut, t: 0, warn: SPLIT_WARN });
  w.emit('banner', { title: '파쇄', subtitle: '점선에서 벗어나라', duration: 1.6, style: 'warning' });
  w.emit('sfx', { name: 'warn' });
  yield (dt) => (preview.t += dt) >= SPLIT_WARN;
  w.splitPreview = null;
  w.splitWindow({ ...cut, gap: SPLIT_GAP });
  e.data.splitting = true;
  w.emit('sfx', { name: 'shatter' });
  w.emit('shake', { power: 16, duration: 0.5 });
  yield 0.5;
  for (let i = 0; i < 4; i++) {
    pieces(w, cut).forEach((r, j) => pieceTask(w, e, r, i + j, j % 2 ? SHOT : COLOR));
    moveTo(e, w, (i % 2 ? 0.45 : -0.45), (i % 4 < 2 ? -0.35 : 0.25), 720);
    pose(e, 'dash', (i % 2) * 0.5 + 0.25);
    yield pace(w, 1.55);
  }
  yield 0.8;
  pose(e, null);
  e.data.override = null;
  w.unsplit();
  e.data.splitting = false;
  yield 1.0;
}

const reflectBoth = (w, e) => reflect(w, e, true);
const crackFour = (w, e) => crackFan(w, e, 4);
export { reflect, glint, shards, refresh, shatterSplit };

const base = createBoss({
  gap: { aim: 0.85, hunt: 0.65 },
  name: 'GLASS',
  title: '깨지지 않는 유리',
  sprite: 'boss_glass',
  color: COLOR,
  r: 125,
  score: 200000,
  minPhase: GLASS_MIN_PHASE,
  phases: [
    {
      name: '반사 「REFLECT」', hint: '유리 속의 내가 멈추면 쏜다', hp: 1300, time: 84, minPhase: 46,
      scripts: [conductor([reflect, glint, shards]), ...layers(SHOT, { aim: 2.0, hunt: 0.62 })]
    },
    {
      name: '주사 「REFRESH」', hint: '틈은 매번 옮겨 간다', hp: 1500, time: 92, minPhase: 48,
      scripts: [conductor([refresh, crosshatch, glint, stamp]), ...layers(SHOT, { aim: 2.0, hunt: 0.6 })]
    },
    {
      name: '해상도 「RESOLUTION」', hint: '화면이 뭉개지고 창이 줄어든다', hp: 1600, time: 98, minPhase: 50,
      scripts: [conductor([pixelWall, stamp, crosshatch, snapGrid, refresh]), downscale, ...layers(SHOT, { aim: 2.0, hunt: 0.6 })],
      enter(w, e) { e.data.pixel = 5; }
    },
    {
      name: '균열 「CRACK」', hint: '금은 한 점에서 갈라진다', hp: 1750, time: 108, minPhase: 54,
      scripts: [conductor([crackFan, shards, refresh, reflect, crackFan, crosshatch]), ...layers(SHOT, { aim: 1.9, hunt: 0.58 })],
      enter(w, e) { e.data.cracks = []; windowCmd(w, 'shake', { power: 14, duration: 0.8 }); }
    },
    {
      name: '파쇄 「SHATTER」', hint: '모든 것이 한꺼번에', hp: 2000, time: 124, minPhase: 58,
      scripts: [conductor([crackFour, reflectBoth, crosshatch, shatterSplit, glint, refresh, stamp], { rest: 0.35 }),
        ...layers(SHOT, { aim: 1.8, hunt: 0.55 })],
      enter(w, e) { e.data.pixel = 3; windowCmd(w, 'shake', { power: 20, duration: 1.0 }); }
    }
  ]
});

export const glass = {
  ...base,
  update(e, dt, w) {
    base.update(e, dt, w);
    const d = e.data;
    d.snap = Math.max(0, (d.snap ?? 0) - dt);
    if (d.state !== 'fight') Object.assign(d, { pixel: 1, mirror: null, ghost: null, pose: null, splitting: false });
  },
  onDeath(e, w) {
    base.onDeath(e, w);
    windowCmd(w, 'shake', { power: 26, duration: 1.8 });
    calmWindow(w, 1.4);
    w.emit('sfx', { name: 'shatter' });
  }
};
