// 스테이지 6 「아케이드」: 몹 5종, 보스 3종(CRANE, BEAT, JACKPOT), 피하는 보스의 규칙, 중력 창 기믹, 흐름, 이어하기, 원복, 공정성.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createWorld } from '../src/core/world.js';
import * as content from '../src/content/index.js';
import { STAGES as UI_STAGES, stageNote, howto, title } from '../src/ui/screens.js';
import { ARCADE_WAVE_FIERCE, ARCADE_BOSSES } from '../src/content/stage6.js';
import { OPEN_TIME, TIRED_WARN, BAIT_TIME, JACKPOT_ROUNDS } from '../src/content/bosses/jackpot.js';
import { GRAVITY_PULL, GRAVITY_WARN, gravityVec, comb, bone, field } from '../src/content/bosses/arcadeKit.js';
import { CRANE_MIN } from '../src/content/bosses/crane.js';
import { BEAT_MIN, CHARTS, LANES } from '../src/content/bosses/beat.js';
import { ARCADE_COLORS, bankShot, BANK_LATE, SLOT_SYMBOLS } from '../src/content/arcade.js';
import { PHASE_MIN } from '../src/content/boss.js';
import { isLineStyle } from '../src/render/hazardStyles.js';

const require = createRequire(import.meta.url);
const { parseCommand } = require('../electron/commands.cjs');

const DT = 1 / 60;
const NAMES = ['CRANE', 'BEAT', 'JACKPOT'];
const PHASES = [3, 3, 6];
const quiet = { ...content, createDirector: () => ({ update() {} }) };
const clampi = (v) => Math.max(-1, Math.min(1, v));
const steer = (w, to, gain = 60) => ({ moveX: clampi((to.x - w.player.x) / gain), moveY: clampi((to.y - w.player.y) / gain) });

function at(boss, { difficulty = 'normal', seed = 4 } = {}) {
  const w = createWorld({ difficulty, seed, content });
  w.startStage = 5;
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
  assert.equal(w.pixel, 1, `${label} pixel`);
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
  w.stageIndex = 5;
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

test('조이스틱: 쏘는 방향은 8방향 중 하나이고, 기울기가 먼저 보이고 쏜다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 5, content: quiet });
  w.update(0.016, {});
  w.god = true;
  const e = w.spawnEnemy('stick', { fx: 0, fy: -0.4 });
  const seen = new Set();
  let tiltSeen = false;
  const born = new Set();
  for (let i = 0; i < 60 * 12; i++) {
    w.update(DT, {});
    if (e.data.tilt > 0.9) tiltSeen = true;
    for (const b of w.bullets) {
      if (born.has(b) || b.age > 0.05) continue;
      born.add(b);
      const deg = Math.round(((Math.atan2(b.vy, b.vx) * 180) / Math.PI + 360) % 360);
      seen.add(deg);
      const off = Math.abs(((deg + 22.5) % 45) - 22.5);
      assert.ok(off < 3, `각도 ${deg}`);
    }
  }
  assert.ok(tiltSeen);
  assert.ok(seen.size >= 3, `방향 ${[...seen]}`);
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

test('티켓 배출기: 종이띠(ticket 장판)는 1.2초 넘게 예고하고, 가로와 세로가 번갈아 놓인다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 4, content: quiet });
  w.update(0.016, {});
  w.god = true;
  w.spawnEnemy('ticket', { fx: 0, fy: -0.5 });
  const kinds = new Set();
  for (let i = 0; i < 60 * 14; i++) {
    w.update(DT, {});
    for (const h of w.hazards) {
      if (h.style !== 'ticket' || h.seen) continue;
      h.seen = true;
      assert.ok(h.warn >= 1.2, `warn ${h.warn}`);
      kinds.add(h.x1 === h.x2 ? 'v' : 'h');
    }
  }
  assert.deepEqual([...kinds].sort(), ['h', 'v']);
});

// ── 뼈 장판 ──
test('뼈: 솟는 뼈는 예고 중에 끝까지 그려져 있고, 발동하면 뿌리에서 끝까지 솟았다가 들어간다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 1, content: quiet });
  w.setBounds(444, 324);
  w.update(0.016, {});
  const h = bone(w, { x1: 0, y1: 380, x2: 0, y2: 0, width: 50, warn: 1.2, active: 0.6 });
  assert.equal(h.style, 'bone');
  w.update(DT, {});
  assert.equal(h.y2, 0, '예고 중에는 끝까지');
  while (h.age < h.warn + 0.03) w.update(DT, {});
  assert.ok(h.y2 > 100, '솟기 시작');
  while (h.age < h.warn + 0.3) w.update(DT, {});
  assert.equal(h.y2, 0);
  while (h.age < h.warn + h.active - 0.01) w.update(DT, {});
  assert.ok(h.y2 > 0, '들어간다');
});

test('뼈 줄(comb): 틈이 있고, 틈에 서 있으면 맞지 않고, 틈 밖은 맞는다', () => {
  for (const side of ['bottom', 'top', 'left', 'right']) {
    const gapAt = 90;
    const horizontal = side === 'bottom' || side === 'top';
    const inGap = horizontal ? { x: gapAt, y: 0 } : { x: 0, y: gapAt };
    const out = horizontal ? { x: -300, y: 0 } : { x: 0, y: -230 };
    const hits = (pos) => {
      const ww = createWorld({ difficulty: 'normal', seed: 1, content: quiet });
      ww.setBounds(444, 324);
      ww.update(0.016, {});
      const list = comb(ww, side, { depth: 640, gap: gapAt, gapW: 190, warn: 1.2 });
      assert.ok(list.length >= 6);
      ww.god = false;
      let n = 0;
      ww.on('fx', (f) => { if (f.kind === 'playerHit') n++; });
      for (let i = 0; i < 60 * 2.5; i++) { ww.player.x = pos.x; ww.player.y = pos.y; ww.player.invuln = 0; ww.update(DT, {}); }
      return n;
    };
    assert.equal(hits(inGap), 0, `${side}: 틈 안`);
    assert.ok(hits(out) > 0, `${side}: 틈 밖`);
  }
});

test('멈춰/움직여 뼈: STOP 은 움직이면, GO 는 멈춰 있으면 맞는다', () => {
  for (const [mode, moving, hurt] of [['stop', true, true], ['stop', false, false], ['go', true, false], ['go', false, true]]) {
    const w = createWorld({ difficulty: 'normal', seed: 1, content: quiet });
    w.setBounds(444, 324);
    w.update(0.016, {});
    field(w, mode, { warn: 1.2, active: 0.9 });
    w.god = false;
    let n = 0;
    w.on('fx', (f) => { if (f.kind === 'playerHit') n++; });
    for (let i = 0; i < 60 * 2.6; i++) {
      const dir = w.t % 1.2 < 0.6 ? 1 : -1;
      w.update(DT, moving ? { moveX: dir } : {});
    }
    assert.equal(n > 0, hurt, `${mode} 움직임 ${moving}`);
  }
});

test('뼈·티켓·음표 장판은 그림 모양(스타일)이 있다', () => {
  for (const s of ['bone', 'ticket', 'note']) assert.ok(isLineStyle(s), s);
});

// ── 보스 CRANE, BEAT ──
for (const [i, name] of NAMES.entries()) {
  if (i === 2) continue;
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
    const mins = i === 0 ? CRANE_MIN : BEAT_MIN;
    for (const [p, sec] of phases) assert.ok(sec >= mins[p] * 0.8, `${name} 단계 ${p}: ${sec.toFixed(0)}초`);
    assert.ok(Math.max(...xs) - Math.min(...xs) > 300, '보스가 실제로 움직인다');
    calm(w, name);
    assert.ok(PHASE_MIN <= Math.min(...mins));
  });
}

test('CRANE 은 크레인의 공격을, BEAT 는 리듬 공격을 모두 보인다(배너)', () => {
  const want = { 0: ['집기', '진자', '컨베이어', '바닥 타일', '창을 집었다'], 1: ['음표', '판정선', '베이스', '피버'] };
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
  if (i === 2) continue;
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

// ── JACKPOT ──
test('JACKPOT: 체력 1, 6라운드, 모든 샷이 빗나가고(MISS), 처치되지 않는다', () => {
  const w = at(2);
  w.player.power = 5;
  until(w, () => w.boss?.data.state === 'fight', 30);
  const b = w.boss;
  assert.equal(b.maxHp, 1);
  assert.equal(b.phaseCount, JACKPOT_ROUNDS);
  assert.equal(b.hp, 1);
  w.god = true;
  const misses = [];
  w.on('sfx', (s) => { if (s.name === 'miss') misses.push(w.t); });
  const shotsStart = w.stats.shotsFired;
  for (let i = 0; i < 60 * 25; i++) {
    w.update(DT, { ...steer(w, { x: b.x, y: b.y + 150 }), fire: true, aim: aimAt(b) });
    assert.equal(b.hp, 1, '체력이 닳았다');
    assert.equal(b.dead, false);
    assert.equal(b.data.state, 'fight');
  }
  assert.ok(w.stats.shotsFired - shotsStart > 100, '많이 쐈다');
  assert.equal(w.stats.hits, 0, '명중이 하나도 없어야 한다');
  assert.ok(misses.length >= 8, `빗나감 연출 ${misses.length}`);
  assert.equal(b.phantom, true);
  assert.equal(b.invulnerable, true);
  assert.equal(w.damageEnemy(b, 1e6), false, '직접 피해도 소용없다');
  assert.equal(b.hp, 1);
});

test('JACKPOT: 피할 때 잔상(trail)을 남기고, 샷이 지나가면 MISS 글자가 뜬다', () => {
  const w = at(2);
  w.player.power = 5;
  until(w, () => w.boss?.data.state === 'fight', 30);
  const b = w.boss;
  w.god = true;
  let trail = 0;
  let miss = 0;
  let xMin = 1e9;
  let xMax = -1e9;
  for (let i = 0; i < 60 * 12; i++) {
    w.update(DT, { ...steer(w, { x: 0, y: 100 }), fire: true, aim: aimAt(b) });
    trail = Math.max(trail, b.data.trail.length);
    miss = Math.max(miss, b.data.misses.length);
    xMin = Math.min(xMin, b.x); xMax = Math.max(xMax, b.x);
  }
  assert.ok(trail >= 2, 'trail');
  assert.ok(miss >= 1, 'miss');
  assert.ok(xMax - xMin > 200, '비켜 선다');
});

test('JACKPOT: 도우미 지원기의 샷과 폭탄은 몸을 내준 동안에도 통하지 않고, 직격만 통한다', () => {
  const w = at(2);
  until(w, () => w.boss?.data.state === 'fight', 30);
  const b = w.boss;
  w.god = true;
  b.data.open = true;
  b.invulnerable = false;
  w.damageSource = { drone: true };
  w.damageEnemy(b, 5);
  w.damageSource = null;
  assert.equal(b.hp, 1);
  assert.equal(b.data.state, 'fight');
  w.player.bombs = 3;
  w.update(DT, { bombPressed: true });
  assert.ok(w.player.bombTime > 0);
  w.damageEnemy(b, 20);
  assert.equal(b.hp, 1);
  assert.equal(b.data.state, 'fight');
  w.player.bombTime = 0;
  w.damageSource = { power: 1 };
  w.damageEnemy(b, 1);
  w.damageSource = null;
  assert.notEqual(b.data.state, 'fight');
});

// 전 과정을 본다(라운드를 건너뛰지 않는다)
function jackpotRun({ fire = true, limit = 900 } = {}) {
  const w = at(2, { seed: 8 });
  w.player.power = 5;
  w.god = true;
  const log = { rounds: new Map(), opens: [], tired: [], bait: 0, hitsBeforeOpen: 0, windows: trackWindow(w), hazards: [], banners: [], pulls: [], maxBullets: 0 };
  const sh = w.spawnHazard.bind(w);
  w.spawnHazard = (o) => { const h = sh(o); log.hazards.push(h); return h; };
  w.on('banner', (bn) => log.banners.push(bn.title));
  let openAt = null;
  let tiredAt = null;
  while (w.state === 'playing' && w.t < limit) {
    const b = w.boss;
    const wasHits = w.stats.hits;
    w.update(DT, { ...steer(w, { x: 0, y: 120 }), fire, aim: aimAt(b) });
    log.maxBullets = Math.max(log.maxBullets, w.bullets.length);
    if (!b) continue;
    const d = b.data;
    if (d.state === 'fight') {
      log.rounds.set(b.phase, (log.rounds.get(b.phase) ?? 0) + DT);
      if (!d.open && w.stats.hits > wasHits) log.hitsBeforeOpen++;
      if (d.bait) log.bait += DT;
      if (d.pull) log.pulls.push({ ...d.pull, state: d.gravity?.state });
      if (d.tiredWarn > 0 && !d.open) tiredAt ??= w.t;
      if (d.open && openAt === null) { openAt = w.t; if (tiredAt !== null) log.tired.push(w.t - tiredAt); }
      if (!d.open && openAt !== null) { log.opens.push(w.t - openAt); openAt = null; tiredAt = null; }
    }
  }
  log.w = w;
  return log;
}

test('JACKPOT 전 과정: 6라운드를 다 보이고, 지친 뒤 한 발에 쓰러지고, 그전에는 한 발도 맞지 않는다(4~8분)', () => {
  const log = jackpotRun();
  const w = log.w;
  assert.equal(w.state, 'clear');
  assert.equal(log.hitsBeforeOpen, 0, '몸을 내주기 전에 맞았다');
  assert.equal(log.rounds.size, JACKPOT_ROUNDS);
  const total = [...log.rounds.values()].reduce((a, b) => a + b, 0);
  assert.ok(total >= 240 && total <= 480, `전투 ${total.toFixed(0)}초`);
  for (const [p, sec] of log.rounds) if (p < 5) assert.ok(sec >= 30, `라운드 ${p + 1}: ${sec.toFixed(0)}초`);
  assert.ok(log.tired.length >= 1 && log.tired.every((t) => t >= TIRED_WARN - 0.1), `예고 ${log.tired}`);
  assert.ok(log.bait >= BAIT_TIME - 0.3 && log.bait <= BAIT_TIME + 0.5, `가짜 휴식 ${log.bait.toFixed(1)}초`);
  for (const s of ['아래', '왼쪽', '오른쪽', '위']) assert.ok(log.banners.includes(`중력 ${s}`), `중력 ${s}`);
  assert.ok(log.banners.includes('STOP') && log.banners.includes('GO'));
  assert.ok(log.banners.includes('낚였지?'), '가짜 휴식 뒤 낚시');
  assert.ok(log.maxBullets <= 220);
  calm(w, '클리어');
});

test('JACKPOT: 모든 뼈 장판은 0.9초 넘게 예고하고, 오래 막는 장판은 없다', () => {
  const log = jackpotRun();
  assert.ok(log.hazards.length > 100);
  for (const h of log.hazards) {
    assert.ok(h.warn >= 0.9, `${h.style} warn ${h.warn}`);
    assert.ok(h.active <= 2.1, `${h.style} active ${h.active}`);
  }
  const styles = new Set(log.hazards.map((h) => h.style));
  for (const s of ['bone', 'field']) assert.ok(styles.has(s), s);
});

test('JACKPOT: 몸을 내준 시간은 OPEN_TIME 이고, 못 쏘면 다시 달리며 계속 돌아온다(갇히지 않는다)', () => {
  const w = at(2, { seed: 5 });
  w.god = true;
  const opens = [];
  const lens = [];
  let wasOpen = false;
  let from = 0;
  const skip = skipRounds(w, 5);
  while (w.state === 'playing' && w.t < 400 && opens.length < 3) {
    skip();
    w.update(DT, steer(w, { x: 0, y: 120 }));
    const open = !!w.boss?.data.open;
    if (open && !wasOpen) { opens.push(w.t); from = w.t; }
    if (!open && wasOpen) lens.push(w.t - from);
    wasOpen = open;
  }
  assert.ok(opens.length >= 3, `몸을 내준 횟수 ${opens.length}`);
  for (const l of lens) assert.ok(Math.abs(l - OPEN_TIME) < 0.6, `열린 시간 ${l}`);
  assert.equal(w.state, 'playing');
  assert.ok(opens[2] - opens[1] < 60, `간격 ${(opens[2] - opens[1]).toFixed(0)}초`);
});

test('중력: 창이 그쪽 가장자리로 가고(move), 짓눌리고(resize, 허용 범위·너무 작지 않게), 해제되면 reset', () => {
  const log = jackpotRun({ limit: 330 });
  assert.ok(log.windows.actions.has('move') && log.windows.actions.has('resize') && log.windows.actions.has('shake'));
  assert.equal(log.windows.bad.length, 0, `허용되지 않은 창 명령 ${JSON.stringify(log.windows.bad[0])}`);
  const dirs = new Set(log.windows.moves.filter((m) => m.dx || m.dy).map((m) => (m.dx > 0 ? 'right' : m.dx < 0 ? 'left' : m.dy > 0 ? 'bottom' : 'top')));
  assert.ok(['left', 'right', 'bottom'].every((s) => dirs.has(s)), `방향 ${[...dirs]}`);
  for (const r of log.windows.resizes) assert.ok(r.width >= 560 && r.width <= 1200 && r.height >= 480 && r.height <= 800, `${r.width}x${r.height}`);
  const squash = log.windows.resizes.filter((r) => r.width < 960 || r.height < 720);
  assert.ok(squash.length >= 3);
  for (const r of squash) assert.ok(r.width >= 720 && r.height >= 540, `너무 작다 ${r.width}x${r.height}`);
  assert.ok(log.pulls.some((p) => p.state === 'press'));
  assert.ok(log.pulls.every((p) => Math.hypot(p.x, p.y) <= GRAVITY_PULL + 1));
});

test('중력: 경고 중에는 끌리지 않고, 끌리는 동안 가만히 있으면 그쪽으로 흐른다', () => {
  const w = at(2, { seed: 8 });
  w.god = true;
  const skip = skipRounds(w, 2);
  until(w, () => { skip(); return w.boss?.phase === 2 && w.boss.data.gravity?.state === 'warn'; }, 400, () => steer(w, { x: 0, y: 0 }));
  const side = w.boss.data.gravity.side;
  w.player.x = 0; w.player.y = 0;
  for (let i = 0; i < 30; i++) w.update(DT, {});
  assert.ok(Math.hypot(w.player.x, w.player.y) < 2, `경고 중에는 끌리지 않는다 ${w.player.x},${w.player.y}`);
  until(w, () => w.boss.data.gravity?.state === 'press', 10);
  w.player.x = 0; w.player.y = 0;
  for (let i = 0; i < 60; i++) w.update(DT, {});
  const dir = { bottom: [0, 1], top: [0, -1], left: [-1, 0], right: [1, 0] }[side];
  const along = w.player.x * dir[0] + w.player.y * dir[1];
  assert.ok(along > 60, `끌린 거리 ${along.toFixed(0)}`);
  assert.deepEqual(gravityVec(side), { x: dir[0] * GRAVITY_PULL, y: dir[1] * GRAVITY_PULL });
  assert.ok(GRAVITY_WARN >= 1.5);
});

test('중력: 찌그러진 작은 창에서도 피할 수 있다(장판 분당 3.5회 이하)', () => {
  for (const bounds of [[344, 324], [444, 254]]) {
    const w = at(2, { seed: 6 });
    w.setBounds(...bounds);
    w.player.power = 4;
    let hits = 0;
    let fight = 0;
    w.on('fx', (e) => { if (e.kind === 'playerHit' && e.source?.shape) hits++; });
    const skip = skipRounds(w, 2);
    while (w.state === 'playing' && w.t < 330) {
      w.player.hp = w.player.maxHp;
      skip();
      const to = dodge(w);
      const m = steer(w, to, 20);
      const k = to.speed / 470;
      w.update(DT, { moveX: m.moveX * k, moveY: m.moveY * k, fire: false });
      if (w.boss?.data.state === 'fight' && w.boss.phase >= 2) fight += DT;
      if (w.boss?.phase >= 4) break;
    }
    assert.ok(fight > 60);
    assert.ok(hits / (fight / 60) <= 3.5, `${bounds}: 분당 ${(hits / (fight / 60)).toFixed(1)}`);
  }
});

test('모든 종료 경로(라운드 전환·처치·게임오버·승리, 중력 중)에서 중력·창·바람을 원복한다', () => {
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
    const skip = skipRounds(w, 2);
    until(w, () => { skip(); return w.boss?.data.gravity?.state === 'press'; }, 400);
    assert.ok(w.wind?.length, '끌리는 중 wind');
    if (end === '게임오버') w.god = false;
    finish(w);
    for (let i = 0; i < 40; i++) w.update(DT, {});
    calm(w, end);
    assert.equal(win.last, 'reset', `${end}: 창이 원복되지 않았다(${win.last})`);
    if (w.boss) assert.ok(!w.boss.data.gravity, end);
  }
});

// ── 흐름 ──
test('GLASS 를 쓰러뜨리면 clear 가 아니라 스테이지 6 으로 이어진다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 3, content });
  w.startStage = 4;
  w.startBoss = 2;
  w.god = true;
  until(w, () => w.boss?.type === 'glass' && w.boss.data.state === 'fight', 60);
  while (w.boss?.type === 'glass' && w.t < 400) {
    w.player.hp = w.player.maxHp;
    if (w.boss.data.state === 'fight') w.damageEnemy(w.boss, 1e6);
    w.update(DT, {});
  }
  until(w, () => w.stageIndex === 5 && w.zone === 'arcade', 60);
  assert.equal(w.state, 'playing');
  assert.equal(w.stageName, '아케이드');
  assert.equal(w.portals.length, 0);
  assert.equal(w.residue ?? null, null);
});

test('스테이지 6 전체: 보스 셋이 차례로, 구간 저장 3번, 창 명령은 허용된 것만, 새 음악, clear 뒤 원복', async () => {
  const { TRACKS } = await import('../src/audio/music.js');
  for (const t of ['arcade', 'arcadeBoss', 'jackpotBoss']) {
    assert.ok(TRACKS[t], t);
    for (const k of ['bass', 'kick', 'snare', 'hat']) assert.equal(TRACKS[t][k].length, 16, `${t}.${k}`);
  }
  const w = createWorld({ difficulty: 'normal', seed: 12, content });
  w.startStage = 5;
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
    assert.equal(w.stageIndex, 5);
  }
  assert.equal(w.state, 'clear');
  assert.deepEqual(order, NAMES);
  assert.deepEqual(saves, [[5, 0], [5, 1], [5, 2]]);
  for (const a of win.actions) assert.ok(['shake', 'move', 'resize', 'reset', 'closeAllSatellites'].includes(a), `창 명령 ${a}`);
  assert.equal(win.bad.length, 0);
  assert.equal(sat, 0, '위성 창은 쓰지 않는다');
  assert.equal(win.last, 'reset');
  for (const t of tracks) assert.ok(t === 'none' || TRACKS[t], `곡 ${t}`);
  assert.ok(tracks.has('arcade') && tracks.has('arcadeBoss') && tracks.has('jackpotBoss'));
  calm(w, 'clear');
});

test('이어하기: 구간 저장은 그 구간의 웨이브부터, 보스 앞은 건너뛰지 않는다', () => {
  for (const bossIndex of [0, 1, 2]) {
    const w = createWorld({ difficulty: 'normal', seed: 3, content });
    w.startStage = 5;
    w.checkpoint = { stage: 5, zone: null, bossIndex, zonesCleared: [] };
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

test('저장이 이상해도(범위 밖, 옛 저장) 죽지 않고, 스테이지 6 이전 저장은 GLASS 뒤 스테이지 6 으로 이어진다', () => {
  for (const cp of [{ stage: 5, bossIndex: 9 }, { stage: 5, bossIndex: -3 }, { stage: 5 }, { stage: 4, bossIndex: 2 }, { stage: 4 }, { stage: 3, zone: 'final', bossIndex: 2, zonesCleared: ['virus', 'network'] }, { stage: 9 }, { stage: 6, bossIndex: 1 }]) {
    const w = createWorld({ difficulty: 'normal', seed: 3, content });
    w.startStage = cp.stage;
    w.checkpoint = cp;
    for (let i = 0; i < 60 * 8; i++) w.update(DT, {});
    assert.equal(w.state, 'playing', JSON.stringify(cp));
  }
  const w = createWorld({ difficulty: 'normal', seed: 3, content });
  w.startStage = 4;
  w.checkpoint = { stage: 4, bossIndex: 2, zonesCleared: [] };
  w.god = true;
  until(w, () => w.boss?.type === 'glass' && w.boss.data.state === 'fight', 300, () => {
    const t = w.enemies.find((e) => !e.dead && !e.invulnerable && e.z > 100);
    return { ...steer(w, { x: t?.x ?? 0, y: (t?.y ?? 80) + 150 }), fire: true, aim: aimAt(t) };
  });
  while (w.boss?.type === 'glass' && w.t < 800) {
    if (w.boss.data.state === 'fight') w.damageEnemy(w.boss, 1e6);
    w.update(DT, {});
  }
  until(w, () => w.stageIndex === 5, 60);
});

test('스테이지 6 웨이브 구간은 58~90초(보스 앞까지)이고, 지원 아이콘이 뜨며, 탄이 적다', () => {
  for (let seg = 0; seg < 3; seg++) {
    const w = createWorld({ difficulty: 'normal', seed: 11, content });
    w.startStage = 5;
    w.checkpoint = { stage: 5, zone: null, bossIndex: seg, zonesCleared: [] };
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
  assert.deepEqual(ARCADE_BOSSES, ['crane', 'beat', 'jackpot']);
  assert.ok(Math.min(...CRANE_MIN) >= 32 && Math.min(...BEAT_MIN) >= 34);
  assert.ok(BEAT_MIN.every((m, i) => m >= CRANE_MIN[i]));
});

test('화면 문구: 스테이지 목록, 연습 안내, 조작법 탭, 이어하기 표시에 스테이지 6 이 있다', () => {
  assert.equal(UI_STAGES.length, 6);
  assert.equal(UI_STAGES[5], '아케이드');
  assert.match(stageNote(5), /JACKPOT/);
  const html = howto({ tab: 7 });
  for (const word of ['토큰', '조이스틱', '핀볼', '슬롯머신', '티켓', 'CRANE', 'BEAT', 'JACKPOT', '뼈', '중력', 'STOP', 'GO', '빗나갑니다']) assert.ok(html.includes(word), word);
  assert.ok(howto({ tab: 0 }).includes('아케이드'), '탭 버튼');
  const t = title({ hiScores: {}, difficulty: 'normal', stage: 5, checkpoint: { difficulty: 'normal', stage: 5, label: '스테이지 6 「아케이드」', score: 10 } });
  assert.ok(t.includes('data-stage="5"') && t.includes('아케이드') && t.includes('스테이지 6'));
});
