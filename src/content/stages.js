// 스테이지 구성: 웨이브 + 보스.
import { TAU } from '../core/shared.js';
import {
  amount, pace, farFrom, safeX, safeY, ring, wall, lattice, flower, crossBeam, vBeam, hBeam
} from './patterns.js';

const AMBIENT = ['#7fb8ff', '#b79cff', '#ff8fab'];

// 적 편성. list 항목 = [type, fx, fy, 추가옵션, 앞 항목 뒤 지연]
function* wave(w, list, timeout = 9) {
  const spawned = [];
  for (const [type, fx, fy, opt = {}, delay = 0] of list) {
    if (delay) yield delay;
    spawned.push(w.spawnEnemy(type, { x: 0, y: 0, z: 1600, fx, fy, ...opt }));
  }
  let t = 0;
  let next = 0.3;
  let k = 0;
  yield (dt) => {
    t += dt;
    // 웨이브 배경 탄막: 먼 곳에서 틈 있는 고리가 천천히 밀려온다
    if (t >= next) {
      next += 0.85 / Math.pow(w.diff.density, 0.45);
      const mine = k % 2 === 1;
      ring(w, farFrom(), {
        cx: mine ? w.player.x : 0, cy: mine ? w.player.y : 0,
        R: Math.min(w.bounds.halfW, w.bounds.halfH) * [0.45, 0.8, 1.15][k % 3], n: amount(w, 24 + 4 * w.stageIndex, 8),
        gapAt: k * 0.7, gapW: 1.2, rot: k * 0.11, T: 3.2, color: AMBIENT[w.stageIndex], r: 8
      });
      k++;
    }
    return t >= timeout || spawned.every((e) => e.dead);
  };
  yield 0.8;
}

const row = (type, n, fy, delay = 0.25, opt = {}) =>
  Array.from({ length: n }, (_, i) => [type, n === 1 ? 0 : -0.7 + (1.4 * i) / (n - 1), fy, opt, i ? delay : 0]);

// ── 탄막 구간(적 없이 피하기) ──
function* gates(w, count, color) {
  let gx = safeX(w);
  let gy = safeY(w);
  for (let i = 0; i < count; i++) {
    wall(w, { gapX: gx, gapY: gy, gapR: 110, T: 2.8, color });
    gx = (gx + safeX(w) * 2) / 3;
    gy = (gy + safeY(w) * 2) / 3;
    yield pace(w, 1.5);
  }
  yield 2.2;
}

function* tunnelRings(w, count, color) {
  let gap = w.rng.range(0, TAU);
  for (let i = 0; i < count; i++) {
    ring(w, farFrom(), { cx: w.player.x * 0.8, cy: w.player.y * 0.8, R: 70 + (i % 3) * 70, n: amount(w, 18 + (i % 3) * 8), gapAt: gap, T: 2.6, color });
    gap += 0.6;
    yield pace(w, 0.6);
  }
  yield 2.0;
}

function* checker(w, count, color) {
  for (let i = 0; i < count; i++) {
    lattice(w, { parity: i % 2, cell: 125, T: 2.8, color });
    yield pace(w, 1.4);
  }
  yield 2.0;
}

function* blooms(w, count, color) {
  for (let i = 0; i < count; i++) {
    flower(w, farFrom(), { cx: w.player.x, cy: w.player.y, R: 170, petals: 6, n: amount(w, 40), rot: i * 0.5, color });
    yield pace(w, 1.0);
  }
  yield 2.0;
}

function* scanLines(w, count) {
  for (let i = 0; i < count; i++) {
    const k = w.rng.range(-0.5, 0.5);
    if (i % 2) vBeam(w, k * w.bounds.halfW, { width: 80 });
    else hBeam(w, k * w.bounds.halfH, { width: 70 });
    crossBeam(w, w.player.x, w.player.y, w.rng.range(0, Math.PI), { width: 30, warn: 1.4 });
    yield pace(w, 1.6);
  }
  yield 1.0;
}

const powerUp = (w) => w.spawnItem('power', 0, 40, 900);

// ── 스테이지 1: 부팅 섹터 ──
function* stage1(w) {
  yield* wave(w, row('drone', 3, -0.25), 7);
  yield* wave(w, [...row('drone', 3, 0.35), ...row('drone', 2, -0.4, 0.4)], 8);
  powerUp(w);
  yield* wave(w, [
    ['charger', -0.5, -0.3], ['charger', 0.5, 0.2, { wait: 1.2 }, 0.6], ['charger', 0, -0.5, { wait: 1.4 }, 0.8]
  ], 8);
  yield* wave(w, [['turret', 0, -0.3], ['drone', -0.7, 0.3, {}, 1.0], ['drone', 0.7, 0.3, {}, 0.2]], 11);
  yield* tunnelRings(w, 6, '#ffd166');
  yield* wave(w, [
    ...row('drone', 4, -0.35), ['charger', -0.6, 0.4, {}, 1.0], ['charger', 0.6, 0.4, { wait: 1.3 }, 0.5]
  ], 9);
  yield* wave(w, [['turret', -0.55, -0.2], ['turret', 0.55, -0.2, {}, 1.5]], 13);
  yield* gates(w, 3, '#8ecae6');
  powerUp(w);
  yield* wave(w, [...row('drone', 5, 0), ...row('charger', 3, -0.5, 0.7, { wait: 1.5 })], 10);
}

// ── 스테이지 2: 메모리 협곡 ──
function* stage2(w) {
  yield* wave(w, [...row('drone', 4, -0.3), ['splitter', 0, 0.1, {}, 1.0]], 10);
  yield* wave(w, [
    ...row('mine', 4, -0.3, 0.3), ...row('mine', 3, 0.35, 0.3), ['drone', -0.8, 0], ['drone', 0.8, 0]
  ], 8);
  yield* wave(w, [['sniper', -0.75, -0.6], ['sniper', 0.75, -0.6, {}, 1.2], ...row('drone', 3, 0.3, 0.5)], 11);
  yield* wave(w, [['splitter', -0.45, -0.1], ['splitter', 0.45, -0.1, {}, 0.5], ['charger', 0, -0.6, { wait: 2 }]], 11);
  powerUp(w);
  yield* checker(w, 4, '#c77dff');
  yield* wave(w, [
    ['turret', 0, -0.35], ['mine', -0.6, 0.4, {}, 1], ['mine', 0.6, 0.4], ['mine', 0, 0.5, {}, 1],
    ['sniper', 0.8, -0.6, {}, 1]
  ], 12);
  w.spawnItem('bomb', 0, 40, 900);
  yield* gates(w, 4, '#9d4edd');
  yield* wave(w, [
    ['splitter', 0, -0.3], ...row('charger', 4, 0.3, 0.6, { wait: 1.2 }), ['sniper', -0.8, -0.5, {}, 0.5]
  ], 11);
  powerUp(w);
  yield* wave(w, [['turret', -0.55, 0], ['turret', 0.55, 0], ...row('drone', 4, -0.55, 0.5)], 12);
}

// ── 스테이지 3: 커널 코어 ──
function* stage3(w) {
  yield* wave(w, [['shield', 0, 0], ...row('drone', 4, -0.45, 0.4)], 11);
  yield* wave(w, [
    ['sniper', -0.8, -0.6], ['sniper', 0.8, 0.5, {}, 1], ...row('charger', 4, -0.2, 0.55, { wait: 1.1 })
  ], 9);
  yield* wave(w, [['splitter', -0.5, 0], ['turret', 0.5, -0.2, {}, 0.5], ...row('mine', 4, 0.5, 0.5)], 12);
  powerUp(w);
  yield* tunnelRings(w, 8, '#ff006e');
  yield* blooms(w, 2, '#ffbe0b');
  yield* wave(w, [['shield', -0.45, 0], ['shield', 0.45, 0, {}, 1.5], ['sniper', 0, -0.7, {}, 1]], 13);
  yield* scanLines(w, 4);
  w.spawnItem('bomb', 0, 40, 900);
  yield* wave(w, [
    ['turret', 0, -0.4], ['splitter', -0.6, 0.2], ['splitter', 0.6, 0.2],
    ...row('charger', 3, 0.6, 0.8, { wait: 2 })
  ], 13);
  powerUp(w);
  yield* gates(w, 4, '#ff5d8f');
  yield* wave(w, [
    ['shield', 0, -0.1], ['turret', -0.65, -0.3], ['turret', 0.65, -0.3], ['sniper', 0, -0.75, {}, 1],
    ...row('drone', 4, 0.45, 0.4)
  ], 14);
}

export const STAGES = [
  { title: 'STAGE 1', name: '부팅 섹터', music: 'stage1', bossMusic: 'boss', boss: 'gatekeeper', waves: stage1,
    hunts: ['cage', 'line', 'stream'], huntEvery: 1.1 },
  { title: 'STAGE 2', name: '메모리 협곡', music: 'stage2', bossMusic: 'boss', boss: 'compressor', waves: stage2,
    hunts: ['cage', 'stream', 'pincer', 'line'], huntEvery: 1 },
  { title: 'STAGE 3', name: '커널 코어', music: 'stage3', bossMusic: 'finalBoss', boss: 'root', waves: stage3,
    hunts: ['cage', 'pincer', 'cut', 'stream'], huntEvery: 1 }
];
