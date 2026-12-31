// 스테이지 구성: 웨이브 + 보스.
import { TAU } from '../core/shared.js';
import {
  amount, pace, farFrom, safeX, safeY, ring, wall, lattice, flower, crossBeam, vBeam, hBeam
} from './patterns.js';

// 적 편성. list 항목 = [type, fx, fy, 추가옵션, 앞 항목 뒤 지연]
export function* wave(w, list, timeout = 9) {
  const spawned = [];
  for (const [type, fx, fy, opt = {}, delay = 0] of list) {
    if (delay) yield delay;
    spawned.push(w.spawnEnemy(type, { x: 0, y: 0, z: 1600, fx, fy, ...opt }));
  }
  let t = 0;
  yield (dt) => (t += dt) >= timeout || spawned.every((e) => e.dead);
  yield 0.4;
}

// 새 구간의 첫 안내: 배너와 효과음, 잠깐 숨 고르기
export function* theme(w, title, subtitle, sfx = 'glitch') {
  w.emit('banner', { title, subtitle, duration: 2, style: 'spell' });
  w.emit('sfx', { name: sfx });
  yield 1.2;
}

// 보급품은 지금 플레이어가 있는 곳으로 보낸다(긴 구간에서 놓치지 않게).
export function supply(w, ...kinds) {
  kinds.forEach((kind, i) => w.spawnItem(kind, w.player.x + (i - (kinds.length - 1) / 2) * 50, w.player.y, 700));
}

export const row = (type, n, fy, delay = 0.25, opt = {}) =>
  Array.from({ length: n }, (_, i) => [type, n === 1 ? 0 : -0.7 + (1.4 * i) / (n - 1), fy, opt, i ? delay : 0]);

// ── 탄막 구간(적 없이 피하기). 웨이브 추적 공격이 함께 날아온다. ──
// 틈 벽은 한 번에 한 장만
export function* gates(w, count, color) {
  let gx = safeX(w);
  let gy = safeY(w);
  for (let i = 0; i < count; i++) {
    wall(w, { gapX: gx, gapY: gy, gapR: 130, T: 2.7, color });
    gx = (gx + safeX(w) * 2) / 3;
    gy = (gy + safeY(w) * 2) / 3;
    yield 3.1;
  }
  yield 0.8;
}

// 플레이어를 둘러싸는 고리: 틈 방향이 돌아간다
export function* tunnelRings(w, count, color) {
  let gap = w.rng.range(0, TAU);
  for (let i = 0; i < count; i++) {
    ring(w, farFrom(), { cx: w.player.x, cy: w.player.y, R: 85 + (i % 2) * 70, n: amount(w, 12 + (i % 2) * 6), gapAt: gap, T: 2.6, color });
    gap += 0.9;
    yield pace(w, 0.8);
  }
  yield 2.0;
}

export function* checker(w, count, color) {
  for (let i = 0; i < count; i++) {
    lattice(w, { parity: i % 2, T: 2.8, color });
    yield pace(w, 1.6);
  }
  yield 2.0;
}

export function* blooms(w, count, color) {
  for (let i = 0; i < count; i++) {
    flower(w, farFrom(), { cx: w.player.x, cy: w.player.y, R: 170, petals: 6, n: amount(w, 24), rot: i * 0.5, color });
    yield pace(w, 1.1);
  }
  yield 2.0;
}

export function* scanLines(w, count) {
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
    hunts: ['cage', 'snipe', 'strike', 'line'], huntEvery: 1.15 },
  { title: 'STAGE 2', name: '메모리 협곡', music: 'stage2', bossMusic: 'boss', boss: 'compressor', waves: stage2,
    hunts: ['cage', 'rail', 'pincer', 'stream', 'strike'], huntEvery: 1 },
  { title: 'STAGE 3', name: '커널 코어', music: 'stage3', bossMusic: 'finalBoss', boss: 'root', waves: stage3,
    hunts: ['cage', 'pin', 'cut', 'strike', 'pincer'], huntEvery: 0.95 }
];
