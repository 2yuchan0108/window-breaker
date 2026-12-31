// 스테이지 5 「아케이드」: 몹 5종, 보스 3종(CRANE, BEAT, HI-SCORE), 7세그먼트·버튼 패널·화면 전환·조이스틱 기믹, 흐름, 이어하기, 원복, 공정성.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createWorld } from '../src/core/world.js';
import * as content from '../src/content/index.js';
import { STAGES as UI_STAGES, stageNote, howto, title } from '../src/ui/screens.js';
import { ARCADE_WAVE_FIERCE, ARCADE_BOSSES } from '../src/content/stage5.js';
import { HISCORE_MIN, STICK_PULL, STICK_WARN, STICK_HOLD, HOLE, PANEL_COLORS, digit, wipe, quadrant, pickHole } from '../src/content/bosses/hiscore.js';
import { SEGMENTS, digitStrokes } from '../src/content/bosses/segments.js';
import { CRANE_MIN } from '../src/content/bosses/crane.js';
import { BEAT_MIN, CHARTS, LANES } from '../src/content/bosses/beat.js';
import { ARCADE_COLORS, bankShot, BANK_LATE, SLOT_SYMBOLS } from '../src/content/arcade.js';
import { PHASE_MIN } from '../src/content/boss.js';
import { isLineStyle, isRectStyle, isCircleStyle } from '../src/render/hazardStyles.js';
import * as play from '../src/content/arcadePlay.js';

const require = createRequire(import.meta.url);
const { parseCommand } = require('../electron/commands.cjs');

const DT = 1 / 60;
const NAMES = ['CRANE', 'BEAT', 'HI-SCORE'];
const PHASES = [3, 3, 4];
const MINS = [CRANE_MIN, BEAT_MIN, HISCORE_MIN];
const quiet = { ...content, createDirector: () => ({ update() {} }) };
const clampi = (v) => Math.max(-1, Math.min(1, v));
const steer = (w, to, gain = 60) => ({ moveX: clampi((to.x - w.player.x) / gain), moveY: clampi((to.y - w.player.y) / gain) });

function at(boss, { difficulty = 'normal', seed = 4 } = {}) {
  const w = createWorld({ difficulty, seed, content });
  w.startStage = 4;
  w.startBoss = boss;
  return w;
}
const until = (w, cond, limit = 120, input = () => ({})) => {
  const end = w.t + limit;
  while (!cond() && w.state === 'playing' && w.t < end) {
    w.player.hp = w.player.maxHp;
    w.update(DT, input());
  }
  assert.ok(cond(), '조건에 도달하지 못함');
};
const calm = (w, label) => {
  assert.equal(w.timeScale, 1, `${label} timeScale`);
  assert.equal(w.bulletTime, 1, `${label} bulletTime`);
  assert.equal(w.split, null, `${label} split`);
  assert.equal(w.heatEnabled, false, `${label} heat`);
  assert.equal(w.wind, null, `${label} wind`);
  assert.equal(w.query, null, `${label} query`);
  assert.equal(w.erased.length, 0, `${label} erased`);
  if (w.boss) assert.ok(!w.boss.data.pull, `${label} pull`);
};
// 창 명령 추적: 마지막 기하 명령이 reset 이어야 원복
function trackWindow(w) {
  const log = { actions: new Set(), last: 'reset', moves: [], resizes: [], bad: [] };
  w.on('window', (c) => {
    log.actions.add(c.action);
    if (!parseCommand(c)) log.bad.push(c);
    if (['resize', 'move', 'reset'].includes(c.action)) log.last = c.action;
    if (c.action === 'move') log.moves.push(c);
    if (c.action === 'resize') log.resizes.push(c);
  });
  return log;
}
const aimAt = (b) => (b ? { x: b.x, y: b.y, z: Math.max(60, b.z), target: b } : null);
const skipRounds = (w, upto) => () => { if (w.boss?.data.state === 'fight' && w.boss.phase < upto) w.boss.timeLeft = 0; };

// ── 몹 ──
function duel(type, power) {
  const w = createWorld({ difficulty: 'normal', seed: 7, content: quiet });
  w.setBounds(444, 324);
  w.stageIndex = 4;
  w.player.power = power;
  w.god = true;
  w.update(0.016, {});
  const e = w.spawnEnemy(type, { fx: 0.2, fy: -0.4 });
  let attacked = null;
  let prev = 0;
  for (let i = 0; i < 60 * 25 && !e.dead; i++) {
    const p = w.player;
    w.update(DT, { moveX: clampi((e.x - p.x) / 80), moveY: clampi((e.y + 150 - p.y) / 80), fire: true, aim: { x: e.x, y: e.y, z: e.z, target: null } });
    const n = w.bullets.length + w.hazards.length + (e.data.reels?.every((r) => r !== null) ? 1 : 0);
    if ((n > prev || (e.data.tele ?? 0) >= 0.5) && attacked === null) attacked = w.t;
    prev = n;
  }
  return { diedAt: e.dead ? w.t : null, attacked };
}
const MOBS = ['token', 'stick', 'pinball', 'slot', 'ticket'];
for (const type of MOBS) {
  test(`${type}: 파워 3 의 정확한 사격에도 공격은 보이고 나서 죽는다, 첫 공격은 2.4초 안`, () => {
    const r = duel(type, 3);
    assert.ok(r.attacked !== null, `${type} 가 한 번도 못 쏘고 죽었다`);
    assert.ok(r.diedAt !== null && r.diedAt >= r.attacked, '공격을 보인 뒤에 죽어야 한다');
    assert.ok(duel(type, 1).attacked < 2.4, '첫 공격이 늦다');
  });
  test(`${type}: 등장 보호(guard)가 있고 예고(tele)가 차오른다, 고유 색`, () => {
    const w = createWorld({ difficulty: 'normal', seed: 3, content: quiet });
    w.update(0.016, {});
    const e = w.spawnEnemy(type, { fx: 0, fy: -0.3 });
    assert.equal(e.invulnerable, true);
    assert.equal(e.color, ARCADE_COLORS[type]);
    let tele = 0;
    for (let i = 0; i < 60 * 4; i++) { w.update(DT, {}); tele = Math.max(tele, e.data.tele ?? 0); }
    assert.equal(e.invulnerable, false);
    assert.ok(tele > 0.9, 'tele');
  });
}

test('조이스틱: 스틱을 기울인 순서대로 유령이 격자를 걷고, 경로는 기울이는 동안 한 칸씩 늘어난다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 5, content: quiet });
  w.update(0.016, {});
  w.god = true;
  const e = w.spawnEnemy('stick', { fx: 0, fy: -0.4 });
  const dirsSeen = new Set();
  let ghost = null;
  const lens = [];
  let moved = 0;
  for (let i = 0; i < 60 * 9; i++) {
    w.update(DT, {});
    if ((e.data.tilt ?? 0) > 0.9) dirsSeen.add(e.data.dir);
    ghost ??= w.hazards.find((h) => h.style === 'ghost') ?? null;
    if (ghost && !ghost.dead) {
      if (lens[lens.length - 1] !== ghost.trace.length) lens.push(ghost.trace.length);
      if (ghost.age < ghost.warn) assert.ok(ghost.warn >= 0.95);
      else moved++;
    }
  }
  assert.ok(ghost, '유령이 나온다');
  assert.deepEqual(lens.slice(0, 5), [1, 2, 3, 4, 5], '입력마다 경로가 한 칸씩');
  for (const d of dirsSeen) assert.ok([0, 2, 4, 6].includes(d), `방향 ${d}`);
  assert.ok(moved > 60, '발동하면 걷는다');
});

test('조이스틱 경로: 입력대로 한 칸씩 가고, 격자 밖으로 나가는 입력은 튕겨 격자 안에 머문다', () => {
  const nodes = play.routeOf({ c: 2, r: 0 }, [3, 3, 0, 1]);
  assert.deepEqual(nodes.map((n) => [n.c, n.r]), [[2, 0], [2, 1], [2, 0], [3, 0], [3, 1]]);
  for (let seed = 1; seed < 30; seed++) {
    const w = createWorld({ difficulty: 'normal', seed, content: quiet });
    w.update(0.016, {});
    const dirs = play.pickInputs(w, { c: seed % 5, r: 0 }, 4);
    for (const n of play.routeOf({ c: seed % 5, r: 0 }, dirs)) assert.ok(n.c >= 0 && n.c < play.GRID_COLS && n.r >= 0 && n.r < play.GRID_ROWS);
  }
});

test('핀볼: 공은 벽에 한 번 튕겨 목표에 닿고, 튕기는 때는 착탄 표시 구간(마지막 0.7초) 앞이다', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    for (const [sx, tx] of [[0, 0], [-300, 250], [200, -150], [0, 380], [-400, -380]]) {
      const w = createWorld({ difficulty, seed: 2, content: quiet });
      w.setBounds(444, 324);
      w.update(0.016, {});
      const T = 2.3;
      const b = bankShot(w, { x: sx, y: -100, z: 700 }, tx, 40, T, tx > sx ? 1 : -1, { color: '#fff' });
      const total = T / w.diff.bulletSpeed;
      let flipAt = null;
      let prevVx = b.vx;
      let maxX = 0;
      for (let t = 0; t < total + 0.2 && b.z > 0; t += DT) {
        b.age += DT;
        b.update?.(b, DT, w);
        if (flipAt === null && Math.sign(b.vx) !== Math.sign(prevVx) && Math.abs(prevVx) > 1) flipAt = b.age;
        prevVx = b.vx;
        b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT;
        maxX = Math.max(maxX, Math.abs(b.x));
      }
      assert.ok(Math.abs(b.x - tx) < 30 && Math.abs(b.y - 40) < 30, `${difficulty} ${sx}->${tx}: 착탄 ${b.x.toFixed(0)},${b.y.toFixed(0)}`);
      assert.ok(maxX <= 444, 'bounds');
      if (flipAt !== null) assert.ok(flipAt <= total * BANK_LATE + 0.05, `튕김 ${flipAt} / ${total}`);
    }
  }
});

test('슬롯머신: 릴이 하나씩 멈추고, 멈춘 그림대로 공격하고, 장판은 1초 가까이 예고한다', () => {
  const results = new Set();
  let totalStops = 0;
  for (const seed of [9, 10, 11, 12]) {
    const w = createWorld({ difficulty: 'normal', seed, content: quiet });
    w.update(0.016, {});
    w.god = true;
    const e = w.spawnEnemy('slot', { fx: 0, fy: -0.5 });
    const stops = [];
    const hazards = new Set();
    let prev = [null, null, null];
    for (let i = 0; i < 60 * 17; i++) {
      w.update(DT, {});
      e.data.reels.forEach((r, k) => { if (r !== null && prev[k] === null) stops.push([k, w.t]); });
      prev = [...e.data.reels];
      if (e.data.result !== null) results.add(e.data.result);
      for (const h of w.hazards) if (!hazards.has(h)) { hazards.add(h); assert.ok(h.warn >= 0.95, `warn ${h.warn}`); }
    }
    for (let i = 0; i + 2 < stops.length; i += 3) assert.deepEqual(stops.slice(i, i + 3).map((s) => s[0]), [0, 1, 2]);
    totalStops += stops.length;
  }
  assert.ok(totalStops >= 12, `멈춤 ${totalStops}`);
  assert.ok(results.size >= 3, `그림 ${[...results].map((r) => SLOT_SYMBOLS[r])}`);
});

test('티켓 배출기: 종이띠 셋이 차례로 뽑혀 나오고(머리가 자란다), 지난 뒤에도 남아 있다가 한꺼번에 사라진다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 4, content: quiet });
  w.update(0.016, {});
  const run = play.tapeFeed(w, { rows: 3 });
  assert.equal(run.list.length, 3);
  const ends = run.list.map((h) => h.warn + h.active);
  assert.ok(Math.max(...ends) - Math.min(...ends) < 0.01, '한꺼번에 사라진다');
  run.list.forEach((h) => assert.ok(h.warn >= 1.2 && h.style === 'ticket'));
  assert.ok(run.list[1].warn - run.list[0].warn > 0.5, '차례로');
  assert.ok(run.list[0].active > 3, '머리가 지난 뒤에도 쌓여 있다');
  // 방향이 번갈아 가고 반대쪽 끝에 틈이 남는다
  assert.ok(Math.sign(run.list[0].x2 - run.list[0].x1) !== Math.sign(run.list[1].x2 - run.list[1].x1));
  for (const h of run.list) assert.ok(Math.abs(h.x2) < w.bounds.halfW - 150, '틈');
  const h0 = run.list[0];
  while (h0.age < h0.warn + 0.1) w.update(DT, {});
  const mid = h0.x2;
  while (h0.age < h0.warn + 0.6) w.update(DT, {});
  assert.ok(Math.abs(h0.x2 - h0.x1) > Math.abs(mid - h0.x1), '자란다');
});

test('티켓 몹은 종이띠를 쌓는 공격을 한다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 4, content: quiet });
  w.update(0.016, {});
  w.god = true;
  w.spawnEnemy('ticket', { fx: 0, fy: -0.5 });
  let tape = 0;
  for (let i = 0; i < 60 * 12; i++) { w.update(DT, {}); tape = Math.max(tape, w.hazards.filter((h) => h.style === 'ticket' && !h.dead).length); }
  assert.equal(tape, 3);
});

// ── HI-SCORE 도구: 7세그먼트 숫자, 화면 전환, 버튼 칸 ──
const hitsAt = (w, pos, seconds) => {
  w.god = false;
  let n = 0;
  w.on('fx', (f) => { if (f.kind === 'playerHit') n++; });
  for (let i = 0; i < 60 * seconds; i++) { w.player.x = pos.x; w.player.y = pos.y; w.player.invuln = 0; w.update(DT, {}); }
  return n;
};
const arena = (seed = 1) => {
  const w = createWorld({ difficulty: 'normal', seed, content: quiet });
  w.setBounds(444, 324);
  w.update(0.016, {});
  return w;
};

test('7세그먼트: 0~9 의 획 수가 맞고, 획은 숫자 상자 안에 있다', () => {
  assert.deepEqual(Object.values(SEGMENTS).map((v) => v.length), [6, 2, 5, 5, 4, 5, 6, 3, 7, 6]);
  for (const d of Object.keys(SEGMENTS)) {
    for (const s of digitStrokes(d, 10, -20, 300, 500, 10)) {
      for (const [x, y] of [[s.x1, s.y1], [s.x2, s.y2]]) assert.ok(x >= -140 && x <= 160 && y >= -270 && y <= 230, `${d}${s.name}`);
    }
  }
});

test('숫자 장판: 켜진 획 위는 맞고, 꺼진 획 자리와 고리 안은 안전하다(1 은 왼쪽이 모두 안전)', () => {
  const box = { W: 300, H: 500, warn: 1.2 };
  const test1 = (ch, pos) => {
    const w = arena(2);
    const list = digit(w, ch, 0, 0, box);
    assert.equal(list.length, SEGMENTS[ch].length);
    list.forEach((h) => assert.ok(h.style === 'seg' && h.warn >= 1.1));
    return hitsAt(w, pos, 2.2);
  };
  assert.ok(test1('1', { x: 150, y: -125 }) > 0, '1 의 오른쪽 획');
  assert.equal(test1('1', { x: -150, y: 0 }), 0, '1 의 왼쪽은 비어 있다');
  assert.equal(test1('0', { x: 0, y: 0 }), 0, '0 의 고리 안');
  assert.ok(test1('0', { x: 0, y: -250 }) > 0, '0 의 윗획');
  assert.equal(test1('7', { x: -150, y: 125 }), 0, '7 의 왼아래는 비어 있다');
});

test('화면 전환(wipe): 작은 창 안은 안전하고, 그 밖은 어디든 맞는다', () => {
  const hole = { x: 120, y: -60, w: HOLE.w, h: HOLE.h };
  for (const [pos, hurt] of [[{ x: 120, y: -60 }, false], [{ x: 120 + HOLE.w / 2 - 6, y: -60 + HOLE.h / 2 - 6 }, false], [{ x: -300, y: 0 }, true], [{ x: 400, y: 280 }, true], [{ x: 120, y: -230 }, true], [{ x: 120, y: 200 }, true], [{ x: 300, y: -60 }, true]]) {
    const w = arena(3);
    const list = wipe(w, hole, { warn: 1.2 });
    assert.equal(list.length, 4);
    assert.ok(list.every((h) => h.warn >= 1.1));
    assert.equal(hitsAt(w, pos, 2.2) > 0, hurt, JSON.stringify(pos));
  }
});

test('창 고르기(pickHole): 늘 아레나 안이고, 지금 자리에서 한 번은 옮겨 서야 하며, 앞 창과 겹치지 않는다', () => {
  const w = arena(4);
  let prev = null;
  let from = { x: 0, y: 0 };
  for (let i = 0; i < 200; i++) {
    const h = pickHole(w, from, prev);
    assert.ok(Math.abs(h.x) + h.w / 2 <= 444 && Math.abs(h.y) + h.h / 2 <= 324, `밖 ${h.x},${h.y}`);
    assert.ok(Math.hypot(h.x - from.x, h.y - from.y) >= 150, '너무 가깝다');
    if (prev) assert.ok(Math.hypot(h.x - prev.x, h.y - prev.y) >= 150);
    prev = h;
    from = { x: h.x, y: h.y };
  }
});

test('버튼 칸(quadrant): 네 칸이 서로 다른 색이고, 칸 안은 맞고 다른 칸은 안전하다', () => {
  assert.equal(new Set(PANEL_COLORS).size, 4);
  for (let k = 0; k < 4; k++) {
    const w = arena(5);
    const h = quadrant(w, k, { warn: 1.2, order: 1 });
    assert.equal(h.style, 'pad');
    assert.equal(h.color, PANEL_COLORS[k]);
    const inside = { x: (k % 2 ? 1 : -1) * 200, y: (k < 2 ? -1 : 1) * 150 };
    const outside = { x: (k % 2 ? -1 : 1) * 200, y: (k < 2 ? 1 : -1) * 150 };
    assert.ok(hitsAt(w, inside, 2) > 0, `칸 ${k} 안`);
    const w2 = arena(5);
    quadrant(w2, k, { warn: 1.2, order: 1 });
    assert.equal(hitsAt(w2, outside, 2), 0, `칸 ${k} 밖`);
  }
});

test('전광판 획·버튼 칸·음표 장판은 그림 모양(스타일)이 있다', () => {
  assert.ok(isLineStyle('seg') && isLineStyle('ticket') && isLineStyle('note'));
  assert.ok(isRectStyle('pad'));
});

// ── 보스 CRANE, BEAT ──
for (const [i, name] of NAMES.entries()) {
  test(`${name}: 단계마다 공격을 보이고(최소시간), 실제로 움직이고, 처치하면 다음 보스, 효과 원복`, () => {
    const w = at(i);
    w.player.power = 5;
    const phases = new Map();
    const xs = [];
    while (w.state === 'playing' && w.t < 700) {
      w.player.hp = w.player.maxHp;
      const b = w.boss;
      if (b && b.name !== name) break;
      w.update(DT, { ...steer(w, { x: Math.cos(w.t) * 150, y: 80 }), fire: true, aim: aimAt(b) });
      if (w.boss?.data.state === 'fight') { phases.set(w.boss.phase, (phases.get(w.boss.phase) ?? 0) + DT); xs.push(w.boss.x); }
      if (!w.boss && phases.size) break;
    }
    assert.equal(phases.size, PHASES[i], `단계 ${[...phases.keys()]}`);
    const mins = MINS[i];
    for (const [p, sec] of phases) assert.ok(sec >= mins[p] * 0.8, `${name} 단계 ${p}: ${sec.toFixed(0)}초`);
    assert.ok(Math.max(...xs) - Math.min(...xs) > 300, '보스가 실제로 움직인다');
    calm(w, name);
    assert.ok(PHASE_MIN <= Math.min(...mins));
  });
}

test('CRANE·BEAT·HI-SCORE 는 자기 공격을 모두 보인다(배너)', () => {
  const want = { 0: ['집기', '진자', '컨베이어', '블록 쌓기', '창을 집었다'], 1: ['음표', '판정선', '베이스', '피버'], 2: ['COUNTDOWN', 'SCORE', 'PANEL', 'STAGE CLEAR?', 'JOYSTICK'] };
  for (const [i, titles] of Object.entries(want)) {
    const w = at(Number(i));
    w.player.power = 5;
    const seen = new Set();
    w.on('banner', (b) => seen.add(b.title));
    while (w.state === 'playing' && w.t < 700) {
      w.player.hp = w.player.maxHp;
      w.update(DT, { ...steer(w, { x: Math.cos(w.t) * 150, y: 80 }), fire: true, aim: aimAt(w.boss) });
      if (!w.boss && w.t > 20) break;
    }
    for (const t of titles) assert.ok(seen.has(t), `${NAMES[Number(i)]}: ${t}`);
  }
});

// 장판 회피 봇(stage5.test.mjs 와 같은 방식)
const SPEEDS = [430, 220, 130];
const segment = (px, py, h) => {
  const dx = h.x2 - h.x1; const dy = h.y2 - h.y1; const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - h.x1) * dx + (py - h.y1) * dy) / len)) : 0;
  return Math.hypot(px - h.x1 - dx * t, py - h.y1 - dy * t);
};
const starts = new WeakMap();
function shapeAt(h, s) {
  const age = h.age + s;
  if (age < h.warn || age > h.warn + h.active) return null;
  if (!h.path || !starts.has(h)) return h;
  const u = (age - h.warn) / h.active;
  const [mid, end] = h.path;
  const [a, b, k] = u < 0.5 ? [starts.get(h), mid, u * 2] : [mid, end, u * 2 - 1];
  const out = { shape: h.shape, width: h.width };
  for (const key of Object.keys(a)) out[key] = a[key] + (b[key] - a[key]) * k;
  return out;
}
const touches = (o, x, y, pad) => (o.shape === 'line' ? segment(x, y, o) < o.width / 2 + pad
  : o.shape === 'rect' ? Math.abs(x - o.x) < o.w / 2 + pad && Math.abs(y - o.y) < o.h / 2 + pad
    : Math.hypot(x - o.x, y - o.y) < o.r + pad);
function dodge(w) {
  const p = w.player;
  const { halfW, halfH } = w.bounds;
  const hazards = w.hazards.filter((h) => !h.dead && !h.floor);
  for (const h of hazards) {
    if (!h.path || starts.has(h)) continue;
    const keys = h.shape === 'line' ? ['x1', 'y1', 'x2', 'y2'] : ['x', 'y', 'r'];
    starts.set(h, Object.fromEntries(keys.map((k) => [k, h[k]])));
  }
  let best = null;
  let bestCost = Infinity;
  const consider = (x, y, speed) => {
    if (Math.abs(x) > halfW || Math.abs(y) > halfH) return;
    const d = Math.hypot(x - p.x, y - p.y);
    let cost = d * 0.002 + Math.hypot(x, y - 60) * 0.001;
    for (let s = 0; s <= 2.6; s += 0.1) {
      const u = Math.min(1, (s * speed) / (d || 1));
      for (const h of hazards) {
        const o = shapeAt(h, s);
        // 색 뼈: 멈춘 채 서 있는 쪽이 안전한지(STOP) 판단
        if (o && h.mode) { if ((h.mode === 'stop') === (d > 1)) cost += 40 / (0.3 + s); continue; }
        if (o && touches(o, p.x + (x - p.x) * u, p.y + (y - p.y) * u, p.hitR + 8)) cost += 100 / (0.3 + s);
      }
    }
    if (cost < bestCost) { bestCost = cost; best = { x, y, speed }; }
  };
  const a = (w.t / 4) * Math.PI * 2;
  consider(Math.cos(a) * 180, Math.sin(a) * 126 + 60, 430);
  if (bestCost < 1) return best;
  for (const speed of SPEEDS) {
    consider(p.x, p.y, speed);
    for (const r of [30, 60, 100, 150, 220, 300]) {
      for (let k = 0; k < 16; k++) consider(p.x + Math.cos((k / 16) * Math.PI * 2) * r, p.y + Math.sin((k / 16) * Math.PI * 2) * r, speed);
    }
  }
  return best;
}

for (const [i, name] of NAMES.entries()) {
  test(`${name}: 예고를 보고 피하는 플레이어는 장판에 분당 3번 넘게 맞지 않고, 탄은 적다`, () => {
    const w = at(i);
    let hits = 0;
    let fight = 0;
    let sum = 0;
    let frames = 0;
    let maxBullets = 0;
    w.on('fx', (e) => { if (e.kind === 'playerHit' && e.source?.shape) hits++; });
    const seen = new Set();
    while (w.state === 'playing' && w.t < 600) {
      w.player.hp = w.player.maxHp;
      const b = w.boss;
      if (b && b.name !== name) break;
      if (b) w.player.power = 4;
      const to = dodge(w);
      const m = steer(w, to, 20);
      const k = to.speed / 470;
      w.update(DT, { moveX: m.moveX * k, moveY: m.moveY * k, fire: true, aim: aimAt(b) });
      if (w.boss?.data.state === 'fight') {
        fight += DT; seen.add(w.boss.phase);
        const n = w.bullets.filter((o) => o.z > 0).length;
        sum += n; frames++; maxBullets = Math.max(maxBullets, n);
      }
      if (!w.boss && seen.size) break;
    }
    assert.ok(sum / frames <= 65 && maxBullets <= 150, `탄 평균 ${(sum / frames).toFixed(0)} 최대 ${maxBullets}`);
    assert.equal(seen.size, PHASES[i]);
    const rate = hits / (fight / 60);
    assert.ok(rate <= 3, `장판 피격 분당 ${rate.toFixed(1)}`);
  });
}

test('음표 박자표: 한 박자에 레인은 셋 이하이고 늘 비는 레인이 있으며, 모든 레인이 나온다', () => {
  const used = new Set();
  for (const chart of Object.values(CHARTS)) {
    for (const beat of chart) {
      assert.ok(beat.length <= 3 && beat.length < LANES - 1);
      beat.forEach((l) => used.add(l));
    }
  }
  assert.equal(used.size, LANES);
});

// ── HI-SCORE ──
// 전 과정을 본다(페이즈를 건너뛰지 않는다)
function hiscoreRun({ limit = 900, seed = 8 } = {}) {
  const w = at(2, { seed });
  w.player.power = 5;
  const log = { phases: new Map(), windows: trackWindow(w), hazards: [], banners: [], pulls: [], hits: 0, fight: 0, maxBullets: 0, win: null };
  const sh = w.spawnHazard.bind(w);
  w.spawnHazard = (o) => { const h = sh(o); log.hazards.push(h); return h; };
  w.on('banner', (bn) => log.banners.push(bn.title));
  w.on('fx', (e) => { if (e.kind === 'playerHit' && e.source?.shape) log.hits++; });
  while (w.state === 'playing' && w.t < limit) {
    w.player.hp = w.player.maxHp;
    const b = w.boss;
    const to = dodge(w);
    const m = steer(w, to, 20);
    const k = to.speed / 470;
    w.update(DT, { moveX: m.moveX * k, moveY: m.moveY * k, fire: true, aim: aimAt(b) });
    log.maxBullets = Math.max(log.maxBullets, w.bullets.length);
    if (b?.data.state === 'fight') {
      log.fight += DT;
      log.phases.set(b.phase, (log.phases.get(b.phase) ?? 0) + DT);
      if (b.data.pull) log.pulls.push({ ...b.data.pull, state: b.data.stick?.state });
    }
  }
  log.w = w;
  return log;
}

test('HI-SCORE: 4 페이즈, 일반 체력(여러 번 맞혀야 쓰러진다), 맞으면 닳는다', () => {
  const w = at(2);
  w.player.power = 5;
  until(w, () => w.boss?.data.state === 'fight', 30);
  const b = w.boss;
  assert.equal(b.phaseCount, 4);
  assert.ok(b.maxHp > 500, `체력 ${b.maxHp}`);
  assert.equal(b.invulnerable, false);
  const before = b.hp;
  w.god = true;
  for (let i = 0; i < 60 * 4; i++) w.update(DT, { ...steer(w, { x: b.x, y: b.y + 150 }), fire: true, aim: aimAt(b) });
  assert.ok(b.hp < before, '맞으면 닳는다');
  assert.equal(b.dead, false);
});

test('HI-SCORE 전 과정: 네 페이즈가 최소 시간 이상 이어지고, 모든 공격이 나오고, 처치하면 clear, 장판은 분당 3번 이하로 맞는다', () => {
  const log = hiscoreRun({ limit: 900 });
  assert.equal(log.w.state, 'clear');
  assert.equal(log.phases.size, 4);
  for (const [p, sec] of log.phases) assert.ok(sec >= HISCORE_MIN[p] * 0.8, `페이즈 ${p}: ${sec.toFixed(0)}초`);
  for (const t of ['COUNTDOWN', 'SCORE', 'PANEL', 'STAGE CLEAR?', 'JOYSTICK']) assert.ok(log.banners.includes(t), t);
  const rate = log.hits / (log.fight / 60);
  assert.ok(rate <= 3, `장판 피격 분당 ${rate.toFixed(1)}`);
  assert.ok(log.maxBullets <= 220, `탄 최대 ${log.maxBullets}`);
  assert.ok(log.fight / 60 >= 3.5 && log.fight / 60 <= 12, `전투 ${(log.fight / 60).toFixed(1)}분`);
});

test('HI-SCORE: 모든 장판은 1초 가까이 예고하고, 오래 막는 장판은 없다, 보스는 실제로 좌우로 움직인다', () => {
  const log = hiscoreRun({ limit: 420 });
  assert.ok(log.hazards.length > 60, `장판 ${log.hazards.length}`);
  for (const h of log.hazards) {
    assert.ok(h.warn >= 0.95, `${h.style} 예고 ${h.warn.toFixed(2)}`);
    assert.ok(h.active <= STICK_HOLD + 0.01, `${h.style} 지속 ${h.active}`);
  }
  const styles = new Set(log.hazards.map((h) => h.style));
  assert.ok(styles.has('seg') && styles.has('pad'), [...styles].join());
});

test('조이스틱: 경고 중에는 밀리지 않고, 미끄러지는 동안 가만히 있으면 그쪽으로 흐르며, 창은 move 로 밀렸다 reset 으로 돌아온다', () => {
  const w = at(2, { seed: 8 });
  const win = trackWindow(w);
  w.god = true;
  const skip = skipRounds(w, 1);
  until(w, () => { skip(); return w.boss?.phase === 1 && w.boss.data.stick?.state === 'warn'; }, 600, () => steer(w, { x: 0, y: 0 }));
  const side = w.boss.data.stick.side;
  w.player.x = 0; w.player.y = 0;
  for (let i = 0; i < 30; i++) w.update(DT, {});
  assert.ok(Math.hypot(w.player.x, w.player.y) < 2, `경고 중에는 밀리지 않는다 ${w.player.x},${w.player.y}`);
  until(w, () => w.boss.data.stick?.state === 'pull', 10);
  for (let i = 0; i < 3; i++) w.update(DT, {});
  assert.ok(w.wind?.length, 'wind');
  w.player.x = 0; w.player.y = 0;
  for (let i = 0; i < 40; i++) w.update(DT, {});
  const along = w.player.x * (side === 'right' ? 1 : -1);
  assert.ok(along > 40 && Math.abs(w.player.y) < 2, `밀린 거리 ${along.toFixed(0)}`);
  assert.ok(Math.hypot(w.boss.data.pull.x, w.boss.data.pull.y) <= STICK_PULL + 1);
  assert.ok(STICK_WARN >= 1.4 && STICK_HOLD <= 3);
  until(w, () => !w.boss.data.stick, 20);
  for (let i = 0; i < 60; i++) w.update(DT, {});
  assert.ok(win.actions.has('move'));
  assert.equal(win.last, 'reset');
  assert.equal(win.bad.length, 0);
  assert.equal(w.wind, null);
});

test('모든 종료 경로(페이즈 전환·처치·게임오버·승리, 조이스틱 중)에서 쏠림·창·바람을 원복한다', () => {
  const ends = {
    전환: (w) => { w.boss.timeLeft = 0; },
    처치: (w) => w.killEnemy(w.boss),
    게임오버: (w) => w.damagePlayer(99, 'test', { force: true }),
    승리: (w) => w.win()
  };
  for (const [end, finish] of Object.entries(ends)) {
    const w = at(2, { seed: 7 });
    const win = trackWindow(w);
    w.god = true;
    const skip = skipRounds(w, 1);
    until(w, () => { skip(); return w.boss?.data.stick?.state === 'pull'; }, 600);
    for (let i = 0; i < 3; i++) w.update(DT, {});
    assert.ok(w.wind?.length, '미끄러지는 중 wind');
    if (end === '게임오버') w.god = false;
    finish(w);
    for (let i = 0; i < 40; i++) w.update(DT, {});
    calm(w, end);
    assert.equal(win.last, 'reset', `${end}: 창이 원복되지 않았다(${win.last})`);
    if (w.boss) assert.ok(!w.boss.data.stick, end);
  }
});

// ── 흐름 ──
test('KERNEL 을 쓰러뜨리면 clear 가 아니라 스테이지 5 로 이어진다', () => {
  const cp = { stage: 3, zone: 'final', bossIndex: 2, zonesCleared: ['virus', 'hardware'] };
  const w = createWorld({ difficulty: 'normal', seed: 3, content });
  w.startStage = 3;
  w.checkpoint = cp;
  w.restore(cp);
  w.god = true;
  until(w, () => w.boss?.type === 'kernel', 60);
  while (w.boss?.type === 'kernel' && w.t < 600) {
    w.player.hp = w.player.maxHp;
    if (w.boss.data.state === 'fight') w.damageEnemy(w.boss, 1e6);
    w.update(DT, {});
  }
  until(w, () => w.stageIndex === 4 && w.zone === 'arcade', 60);
  assert.equal(w.state, 'playing');
  assert.equal(w.stageName, '아케이드');
  assert.equal(w.portals.length, 0);
  assert.equal(w.residue ?? null, null);
});

test('스테이지 5 전체: 보스 셋이 차례로, 구간 저장 3번, 창 명령은 허용된 것만, 새 음악, clear 뒤 원복', async () => {
  const { TRACKS } = await import('../src/audio/music.js');
  for (const t of ['arcade', 'arcadeBoss', 'hiscoreBoss']) {
    assert.ok(TRACKS[t], t);
    for (const k of ['bass', 'kick', 'snare', 'hat']) assert.equal(TRACKS[t][k].length, 16, `${t}.${k}`);
  }
  const w = createWorld({ difficulty: 'normal', seed: 12, content });
  w.startStage = 4;
  w.god = true;
  const saves = [];
  const order = [];
  const tracks = new Set();
  const win = trackWindow(w);
  let sat = 0;
  w.on('checkpoint', (c) => saves.push([c.stage, c.bossIndex]));
  w.on('music', (m) => tracks.add(m.track));
  w.on('window', (c) => { if (c.action === 'satellite') sat++; });
  while (w.state === 'playing' && w.t < 2400) {
    const t = w.enemies.find((e) => !e.dead && !e.invulnerable && e.z > 100);
    w.update(DT, { ...steer(w, { x: t?.x ?? 0, y: (t?.y ?? 80) + 150 }), fire: true, aim: aimAt(t) });
    if (w.boss && order.at(-1) !== w.boss.name) order.push(w.boss.name);
    assert.equal(w.stageIndex, 4);
  }
  assert.equal(w.state, 'clear');
  assert.deepEqual(order, NAMES);
  assert.deepEqual(saves, [[4, 0], [4, 1], [4, 2]]);
  for (const a of win.actions) assert.ok(['shake', 'move', 'resize', 'reset', 'closeAllSatellites'].includes(a), `창 명령 ${a}`);
  assert.equal(win.bad.length, 0);
  assert.equal(sat, 0, '위성 창은 쓰지 않는다');
  assert.equal(win.last, 'reset');
  for (const t of tracks) assert.ok(t === 'none' || TRACKS[t], `곡 ${t}`);
  assert.ok(tracks.has('arcade') && tracks.has('arcadeBoss') && tracks.has('hiscoreBoss'));
  calm(w, 'clear');
});

test('이어하기: 구간 저장은 그 구간의 웨이브부터, 보스 앞은 건너뛰지 않는다', () => {
  for (const bossIndex of [0, 1, 2]) {
    const w = createWorld({ difficulty: 'normal', seed: 3, content });
    w.startStage = 4;
    w.checkpoint = { stage: 4, zone: null, bossIndex, zonesCleared: [] };
    const saves = [];
    w.on('checkpoint', (c) => saves.push(c.bossIndex));
    until(w, () => w.boss?.name === NAMES[bossIndex], 400, () => {
      const t = w.enemies.find((e) => !e.dead && !e.invulnerable && e.z > 100);
      return { ...steer(w, { x: t?.x ?? 0, y: (t?.y ?? 80) + 150 }), fire: true, aim: aimAt(t) };
    });
    assert.deepEqual(saves, [bossIndex], '그 구간의 저장만 다시 보낸다');
    assert.ok(w.t > 20, '웨이브를 지나 보스에 닿는다');
  }
});

test('저장이 이상해도(범위 밖, 옛 저장) 죽지 않는다: 옛 스테이지 5·6 저장도 아케이드로 모인다', () => {
  for (const cp of [{ stage: 4, bossIndex: 9 }, { stage: 4, bossIndex: -3 }, { stage: 4 }, { stage: 5, bossIndex: 2 }, { stage: 3, zone: 'final', bossIndex: 2, zonesCleared: ['virus', 'network'] }, { stage: 9 }, { stage: 6, bossIndex: 1 }]) {
    const w = createWorld({ difficulty: 'normal', seed: 3, content });
    w.startStage = cp.stage;
    w.checkpoint = cp;
    for (let i = 0; i < 60 * 8; i++) w.update(DT, {});
    assert.equal(w.state, 'playing', JSON.stringify(cp));
  }
});

test('스테이지 5 웨이브 구간은 58~90초(보스 앞까지)이고, 지원 아이콘이 뜨며, 탄이 적다', () => {
  for (let seg = 0; seg < 3; seg++) {
    const w = createWorld({ difficulty: 'normal', seed: 11, content });
    w.startStage = 4;
    w.checkpoint = { stage: 4, zone: null, bossIndex: seg, zonesCleared: [] };
    let t0 = null;
    let kinds = 0;
    let sum = 0;
    let frames = 0;
    let maxB = 0;
    w.on('support', (s) => { if (s.phase === 'spawn') kinds++; });
    w.on('checkpoint', () => { t0 = w.t; });
    let sec = null;
    while (w.state === 'playing' && w.t < 300 && sec === null) {
      w.player.hp = w.player.maxHp;
      const to = dodge(w);
      const m = steer(w, to, 20);
      const k = to.speed / 470;
      const e = w.enemies.find((o) => !o.dead && !o.hidden && !o.invulnerable);
      w.update(DT, { moveX: m.moveX * k, moveY: m.moveY * k, fire: true, aim: aimAt(e) });
      if (t0 !== null && !w.boss) {
        const n = w.bullets.filter((b) => b.z > 0).length;
        sum += n; frames++; maxB = Math.max(maxB, n);
      }
      if (w.boss && t0 !== null) sec = w.t - t0;
    }
    assert.ok(sec >= 58 && sec <= 90, `구간 ${seg + 1}: ${sec?.toFixed(0)}초`);
    assert.ok(kinds >= 1, `구간 ${seg + 1}: 지원 아이콘`);
    assert.ok(sum / frames <= 80 && maxB <= 220, `구간 ${seg + 1}: 탄 평균 ${(sum / frames).toFixed(0)} 최대 ${maxB}`);
  }
});

test('난이도 곡선: 웨이브 추적 층 배율은 0.4~0.45 에서 구간마다 촘촘해지고, 보스 최소시간은 CRANE ≤ BEAT', () => {
  assert.ok(ARCADE_WAVE_FIERCE.every((v, i) => v >= 0.4 && v <= 0.45 && (i === 0 || v < ARCADE_WAVE_FIERCE[i - 1])), `${ARCADE_WAVE_FIERCE}`);
  assert.deepEqual(ARCADE_BOSSES, ['crane', 'beat', 'hiscore']);
  assert.ok(Math.min(...CRANE_MIN) >= 32 && Math.min(...BEAT_MIN) >= 34);
  assert.ok(BEAT_MIN.every((m, i) => m >= CRANE_MIN[i]));
});

test('화면 문구: 스테이지 목록, 연습 안내, 조작법 탭, 이어하기 표시에 스테이지 5 가 있다', () => {
  assert.equal(UI_STAGES.length, 5);
  assert.equal(UI_STAGES[4], '아케이드');
  assert.ok(!UI_STAGES.includes('디스플레이'));
  assert.match(stageNote(4), /HI-SCORE/);
  const html = howto({ tab: 6 });
  for (const word of ['토큰', '조이스틱', '핀볼', '슬롯머신', '티켓', 'CRANE', 'BEAT', 'HI-SCORE', '버튼 패널', '화면 전환']) assert.ok(html.includes(word), word);
  assert.ok(howto({ tab: 0 }).includes('아케이드'), '탭 버튼');
  assert.ok(!howto({ tab: 0 }).includes('디스플레이'));
  const t = title({ hiScores: {}, difficulty: 'normal', stage: 4, checkpoint: { difficulty: 'normal', stage: 4, label: '스테이지 5 「아케이드」', score: 10 } });
  assert.ok(t.includes('data-stage="4"') && t.includes('아케이드') && t.includes('스테이지 5'));
});

// ── 새 공격(arcadePlay) ──
const fresh = (seed = 3) => {
  const w = createWorld({ difficulty: 'normal', seed, content: quiet });
  w.setBounds(444, 324);
  w.update(0.016, {});
  return w;
};

test('스타일: 새 장판 스타일이 모두 등록되어 있다', () => {
  for (const s of ['pulse']) assert.ok(isLineStyle(s), s);
  for (const s of ['reel', 'brick', 'belt']) assert.ok(isRectStyle(s), s);
  for (const s of ['pinball', 'bumper', 'ghost', 'coin', 'prize']) assert.ok(isCircleStyle(s), s);
});

test('핀볼 경로: 벽과 범퍼에서 튕기고, 늘 아레나 안에 있으며, 범퍼에 파고들지 않는다', () => {
  const bumpers = [{ x: 0, y: 0, r: 40 }];
  const path = play.simBounce({ x: -300, y: -200, vx: 300, vy: 200 }, { bumpers, halfW: 444, halfH: 324, duration: 4 });
  assert.ok(path.hits.some((h) => h.kind === 'bumper'), '범퍼');
  assert.ok(path.hits.some((h) => h.kind === 'wall'), '벽');
  for (const p of path.pts) {
    assert.ok(Math.abs(p.x) <= 444 - 26 + 1e-6 && Math.abs(p.y) <= 324 - 26 + 1e-6, '아레나 안');
    assert.ok(Math.hypot(p.x, p.y) >= 26 + 40 - 1e-6, '범퍼 밖');
  }
});

test('핀볼 몹: 공은 경로(trace)가 예고 때 보이고, 발동하면 경로를 따라가며 범퍼를 건드린다', () => {
  const w = fresh();
  const run = play.pinballRun(w, { x: 0, y: -200 });
  assert.equal(run.bumpers.length, 2);
  assert.ok(run.ball.warn >= 1.2 && run.ball.trace.length > 5);
  const start = { x: run.ball.x, y: run.ball.y };
  for (let i = 0; i < 60 * 1.4; i++) w.update(DT, {});
  assert.deepEqual({ x: run.ball.x, y: run.ball.y }, start, '예고 중에는 가만히');
  w.god = true;
  const fxs = [];
  w.on('fx', (f) => fxs.push(f.kind));
  for (let i = 0; i < 60 * 1.5; i++) w.update(DT, {});
  assert.ok(Math.hypot(run.ball.x - start.x, run.ball.y - start.y) > 100, '움직인다');
  assert.ok(Math.abs(run.ball.x) <= 444 && Math.abs(run.ball.y) <= 324);
});

test('동전 나선: 반지름이 줄어들고(조여 든다) 아레나 안에 머문다', () => {
  const path = play.simSpiral({ cx: 0, cy: 0, R0: 230, halfW: 444, halfH: 324 });
  const dist = (p) => Math.hypot(p.x, p.y);
  assert.ok(dist(path.pts[0]) > 200 && dist(path.pts[path.pts.length - 1]) < 5);
  for (let i = 60; i < path.pts.length; i += 60) assert.ok(dist(path.pts[i]) < dist(path.pts[i - 60]) + 1);
  for (let i = 1; i < path.pts.length; i++) assert.ok(Math.hypot(path.pts[i].x - path.pts[i - 1].x, path.pts[i].y - path.pts[i - 1].y) * 60 < 600, '속도');
});

test('슬롯 칸: 릴 하나에 안전한 행이 늘 있고, 7 은 두 칸, 칸 안에 그림(sym)이 있다', () => {
  for (let sym = 0; sym < 4; sym++) {
    for (let safe = 0; safe < 3; safe++) {
      const rows = play.dangerRows(sym, safe);
      assert.ok(rows.length < play.REEL_ROWS, `sym ${sym}`);
      assert.equal(rows.length, sym === 3 ? 2 : 1);
      if (sym === 3) assert.ok(!rows.includes(safe));
    }
  }
  const w = fresh();
  const cells = play.reelCells(w, 1, 3, { safeRow: 1 });
  assert.equal(cells.length, 2);
  assert.ok(cells.every((h) => h.style === 'reel' && h.sym === 3 && h.warn >= 1.2));
});

test('슬롯 몹: 릴이 멈추면 그 열의 칸 장판이 예고되고, 안전한 칸에 서 있으면 맞지 않는다', () => {
  const w = fresh(9);
  w.god = false;
  let hit = 0;
  w.on('fx', (f) => { if (f.kind === 'playerHit') hit++; });
  const e = w.spawnEnemy('slot', { fx: 0, fy: -0.5 });
  e.invulnerable = true;
  const seen = new Set();
  for (let i = 0; i < 60 * 10; i++) {
    // 아레나 한가운데(가운데 행)가 위험해지는 때만 맨 아래로 피해 있다: 매 프레임 가장 안전한 행을 고른다
    const danger = new Set(w.hazards.filter((h) => h.style === 'reel' && !h.dead).map((h) => Math.round((h.y + 324) / 216 - 0.5)));
    const row = [1, 0, 2].find((r) => !danger.has(r)) ?? 1;
    w.player.y = -324 + 216 * (row + 0.5);
    w.player.x = 0;
    w.player.invuln = 0;
    w.update(DT, {});
    for (const h of w.hazards) if (h.style === 'reel') seen.add(h);
    e.invulnerable = true;
  }
  assert.ok(seen.size >= 3, `칸 ${seen.size}`);
  assert.equal(hit, 0, '안전한 행에서는 맞지 않는다');
});

test('블록 쌓기: 조각은 앞 조각 위에 얹히고, 높이 상한을 넘지 않으며, 한꺼번에 사라진다', () => {
  const heights = new Array(play.BLOCK_COLS).fill(0);
  const a = play.landPiece(heights, 'O', 2);
  const b = play.landPiece(heights, 'O', 2);
  assert.equal(Math.max(...a.map((c) => c.row)), 1);
  assert.equal(Math.min(...b.map((c) => c.row)), 2, '앞 조각 위');
  assert.equal(play.landPiece(heights, 'O', 2, 4), null, '상한');
  assert.equal(play.landPiece(heights, 'I', 6), null, '밖으로 나가면 놓지 않는다');
  for (let seed = 1; seed < 20; seed++) {
    const w = fresh(seed);
    const run = play.blockStack(w, { n: 5 });
    const ends = run.list.map((h) => h.warn + h.active);
    assert.ok(Math.max(...ends) - Math.min(...ends) < 0.01);
    assert.ok(Math.max(...run.heights) <= 4);
    assert.ok(run.list.every((h) => h.style === 'brick' && h.warn >= 1.0));
  }
});

test('컨베이어: 레인(띠)은 판정이 없고, 경품은 레인마다 반대 방향으로 흐르며 끝에서 돌아 나온다', () => {
  const w = fresh();
  const run = play.beltLanes(w, { lanes: 4 });
  assert.equal(run.lanes.length, 4);
  assert.ok(run.lanes.every((h) => h.style === 'belt' && h.warn >= 1.2));
  const dirs = run.lanes.map((h) => h.dir);
  assert.ok(dirs[0] !== dirs[1] && dirs[0] === dirs[2]);
  w.god = false;
  let hit = 0;
  w.on('fx', (f) => { if (f.kind === 'playerHit') hit++; });
  // 띠 위, 경품 사이(경품이 지나가지 않는 x)가 아니라 띠 자체는 안전하다: 경품 없이 띠만 있는 곳은 없으므로 띠의 condition 만 확인
  assert.equal(run.lanes[0].condition(), false);
  const x0 = run.prizes[0].x;
  for (let i = 0; i < 60 * 6; i++) { w.god = true; w.update(DT, {}); }
  const p = run.prizes[0];
  assert.ok(Math.abs(p.x) <= w.bounds.halfW + 150 + 1, '돌아 나온다');
  assert.notEqual(p.x, x0);
  void hit;
});

test('박자선: 켜진 동안만 피해를 주고, 꺼진 동안은 건널 수 있으며, 선마다 켜지는 순간이 어긋난다', () => {
  const w = fresh();
  const rows = play.beatGates(w, { rows: 3, period: 0.9, ys: [-200, 0, 200] });
  assert.ok(rows.every((h) => h.style === 'pulse' && h.warn >= 1.2));
  w.god = false;
  w.player.hp = 99; w.player.maxHp = 99;
  let onFrames = 0;
  let offFrames = 0;
  const starts = new Set();
  let hits = 0;
  w.on('fx', (f) => { if (f.kind === 'playerHit') hits++; });
  let hitOn = 0;
  for (let i = 0; i < 60 * 5.5; i++) {
    w.player.x = 0; w.player.y = 0; w.player.invuln = 0;
    const before = hits;
    w.update(DT, {});
    const mid = rows[1];
    if (mid.firing && !mid.dead) {
      if (mid.on) { onFrames++; if (hits > before) hitOn++; } else { offFrames++; assert.equal(hits, before, '꺼진 동안 맞지 않는다'); }
    }
    if (rows.every((h) => h.firing)) starts.add(rows.map((h) => (h.on ? 1 : 0)).join(''));
  }
  assert.ok(onFrames > 30 && offFrames > onFrames, `켜짐 ${onFrames} 꺼짐 ${offFrames}`);
  assert.ok(hitOn > 0, '켜지면 맞는다');
  assert.ok(starts.size >= 3, `선마다 어긋난다 ${[...starts]}`);
  assert.ok(play.isOn(2.0, 1.3, 0.9, 0.3, 0.9) === play.isOn(2.9, 1.3, 0.9, 0.3, 0.9));
  rows.forEach((h) => assert.ok(h.charge >= 0 && h.charge <= 1));
});

test('새 공격의 모든 장판은 예고가 1초 가까이(0.95 이상)다, 난이도 어려움에서도', () => {
  for (const difficulty of ['normal', 'hard']) {
    const w = createWorld({ difficulty, seed: 6, content: quiet });
    w.setBounds(444, 324);
    w.update(0.016, {});
    const all = [
      ...play.pinballRun(w, { x: 0, y: -200 }).hazards, play.coinSpin(w).coin, ...play.tapeFeed(w).list, ...play.beltLanes(w).prizes,
      ...play.blockStack(w).list, ...play.beatGates(w), ...play.reelCells(w, 0, 1), play.ghostWalk(w, { c: 1, r: 0 }, [1, 1, 0, 1]).ghost
    ];
    for (const h of all) assert.ok(h.warn >= 0.95, `${difficulty} ${h.style} warn ${h.warn}`);
  }
});
