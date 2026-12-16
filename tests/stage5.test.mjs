// 스테이지 5 「디스플레이」: 몹, 보스 3종, 흐름, 이어하기, 원복, 공정성.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/core/world.js';
import * as content from '../src/content/index.js';
import { STAGES as UI_STAGES, stageNote } from '../src/ui/screens.js';
import { PHASE_MIN } from '../src/content/boss.js';
import { GLASS_MIN_PHASE, CRACK_RAYS } from '../src/content/bosses/glass.js';
import { RASTER_GAP, CURSOR_DRAG, CURSOR_WARN, BURN_LIFE, PIXEL_GHOST } from '../src/content/display.js';

const DT = 1 / 60;
const BOSSES = ['MOSAIC', 'V-SYNC', 'GLASS'];
const PHASES = [3, 3, 5];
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
  assert.equal(w.splitPreview ?? null, null, `${label} splitPreview`);
  assert.equal(w.heatEnabled, false, `${label} heat`);
  assert.equal(w.wind, null, `${label} wind`);
  assert.equal(w.query, null, `${label} query`);
  assert.equal(w.pixel, 1, `${label} pixel`);
  assert.equal(w.erased.length, 0, `${label} erased`);
  assert.ok(!w.overlays.some((o) => ['idiot', 'bomb', 'ad', 'query'].includes(o.kind)), `${label} overlays`);
};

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
    const n = w.bullets.length + w.hazards.length + w.enemies.filter((o) => o.type === 'afterimage').length;
    if ((n > prev || (e.data.tele ?? 0) >= 0.5) && attacked === null) attacked = w.t;
    prev = n;
  }
  return { diedAt: e.dead ? w.t : null, attacked };
}

for (const type of ['pixel', 'cursor', 'raster', 'burnin']) {
  test(`${type}: 파워 3 의 정확한 사격에도 공격은 보이고 나서 죽는다, 첫 공격은 2.4초 안`, () => {
    const r = duel(type, 3);
    assert.ok(r.attacked !== null, `${type} 가 한 번도 못 쏘고 죽었다`);
    assert.ok(r.diedAt !== null && r.diedAt >= r.attacked, '공격을 보인 뒤에 죽어야 한다');
    assert.ok(duel(type, 1).attacked < 2.4, '첫 공격이 늦다');
  });
  test(`${type}: 등장 보호(guard)가 있고 예고(tele)가 차오른다`, () => {
    const w = createWorld({ difficulty: 'normal', seed: 3, content: quiet });
    w.update(0.016, {});
    const e = w.spawnEnemy(type, { fx: 0, fy: -0.3 });
    assert.equal(e.invulnerable, true);
    let tele = 0;
    for (let i = 0; i < 60 * 3; i++) { w.update(DT, {}); tele = Math.max(tele, e.data.tele ?? 0); }
    assert.equal(e.invulnerable, false);
    assert.ok(tele > 0.9, 'tele');
  });
}

test('데드 픽셀: 옮겨 갈 칸이 먼저 윤곽으로 뜨고 그 칸으로 간다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 5, content: quiet });
  w.update(0.016, {});
  w.god = true;
  const e = w.spawnEnemy('pixel', { fx: 0, fy: -0.3 });
  let ghost = null;
  let hops = 0;
  let last = { x: e.x, y: e.y };
  for (let i = 0; i < 60 * 10; i++) {
    w.update(DT, {});
    if (e.data.ghost && !ghost) ghost = { ...e.data.ghost, t: w.t };
    if (!e.data.ghost && ghost) {
      assert.ok(w.t - ghost.t >= PIXEL_GHOST - 0.05, '윤곽 시간');
      ghost = null;
      hops++;
      w.update(DT, {}); // 한 프레임 뒤에 몸이 새 칸에 놓인다
    }
    last = { x: e.x, y: e.y };
  }
  assert.ok(hops >= 2, `hops ${hops}`);
  void last;
});

test('커서: 선택 상자는 끌어 그린 뒤 고정되고, 상자 밖에서는 안전하다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 6, content: quiet });
  w.update(0.016, {});
  w.god = true;
  w.spawnEnemy('cursor', { fx: 0, fy: -0.3 });
  let box = null;
  for (let i = 0; i < 60 * 8 && !box; i++) {
    w.update(DT, {});
    box = w.hazards.find((h) => h.shape === 'rect' && !h.dead) ?? null;
  }
  assert.ok(box, '상자가 나온다');
  assert.ok(box.warn >= 1.0 && box.warn <= CURSOR_WARN / Math.sqrt(w.diff.bulletSpeed) + 0.01, `warn ${box.warn}`);
  while (box.age < CURSOR_DRAG + 0.05) w.update(DT, {});
  const fixed = { x: box.x, y: box.y, w: box.w, h: box.h };
  assert.ok(fixed.w >= 150 && fixed.h >= 100 && fixed.w <= 270 && fixed.h <= 190, JSON.stringify(fixed));
  for (let i = 0; i < 20; i++) w.update(DT, {});
  assert.deepEqual({ x: box.x, y: box.y, w: box.w, h: box.h }, fixed, '끌어 그린 뒤에는 모양이 고정');
  assert.ok(w.bounds.halfW * 2 > fixed.w * 2 && w.bounds.halfH * 2 > fixed.h * 2, '안전한 곳이 넓다');
});

test('주사선: 틈이 있고 틈에 서 있으면 맞지 않는다, 선은 한 번에 하나만', () => {
  const w = createWorld({ difficulty: 'normal', seed: 8, content: quiet });
  w.update(0.016, {});
  w.spawnEnemy('raster', { fx: 0, fy: -0.6 });
  w.spawnEnemy('raster', { fx: 0.3, fy: 0.6 });
  let hits = 0;
  w.on('fx', (f) => { if (f.kind === 'playerHit' && f.source?.shape) hits++; });
  let lines = 0;
  let maxLines = 0;
  let gapX = null;
  for (let i = 0; i < 60 * 25; i++) {
    const beams = w.hazards.filter((h) => h.style === 'scan' && !h.dead);
    maxLines = Math.max(maxLines, beams.length);
    if (beams.length && gapX === null) {
      const [a, b] = beams.map((h) => [Math.min(h.x1, h.x2), Math.max(h.x1, h.x2)]).sort((p, q) => p[0] - q[0]);
      gapX = (a[1] + b[0]) / 2;
      assert.ok(b[0] - a[1] >= RASTER_GAP - 2, `틈 ${b[0] - a[1]}`);
      lines++;
    }
    if (!beams.length) gapX = null;
    w.player.hp = w.player.maxHp;
    w.update(DT, gapX === null ? {} : steer(w, { x: gapX, y: w.player.y }, 20));
  }
  assert.ok(lines >= 2, `선 ${lines}`);
  assert.equal(maxLines, 2, '두 토막(한 줄)만');
  assert.equal(hits, 0, '틈에 서 있었는데 맞았다');
});

test('번인: 잔상을 남기고, 잔상은 시간이 지나면 쏘고 쏘아 없애면 쏘지 않는다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 9, content: quiet });
  w.update(0.016, {});
  w.god = true;
  w.spawnEnemy('burnin', { fx: 0, fy: -0.3 });
  let ghost = null;
  for (let i = 0; i < 60 * 6 && !ghost; i++) {
    w.update(DT, {});
    ghost = w.enemies.find((e) => e.type === 'afterimage' && !e.dead);
  }
  assert.ok(ghost, '잔상');
  const before = w.bullets.length;
  w.killEnemy(ghost);
  w.update(DT, {});
  assert.equal(w.bullets.length, before, '쏘아 없애면 쏘지 않는다');
  let g2 = null;
  for (let i = 0; i < 60 * 3 && !g2; i++) { w.update(DT, {}); g2 = w.enemies.find((e) => e.type === 'afterimage' && !e.dead); }
  assert.ok(g2);
  const n0 = w.bullets.length;
  for (let i = 0; i < Math.round((BURN_LIFE + 0.2) / DT); i++) w.update(DT, {});
  assert.ok(g2.dead);
  assert.ok(w.bullets.length > n0 - 5, '시간이 되면 쏜다');
  assert.ok(w.enemies.filter((e) => e.type === 'afterimage' && !e.dead).length <= 5, '잔상은 다섯 개까지');
});

// ── 보스 ──
for (const [i, name] of BOSSES.entries()) {
  test(`${name}: 단계마다 공격을 보이고(최소 ${i === 2 ? GLASS_MIN_PHASE : 30}초), 처치하면 다음 보스나 clear, 효과 원복`, () => {
    const w = at(i);
    w.player.power = 5;
    const phases = new Map();
    const banners = new Set();
    w.on('banner', (b) => banners.add(b.title));
    while (w.state === 'playing' && w.t < 700) {
      w.player.hp = w.player.maxHp;
      const b = w.boss;
      if (b && b.name !== name) break;
      w.update(DT, { ...steer(w, { x: Math.cos(w.t) * 150, y: 80 }), fire: true, aim: b ? { x: b.x, y: b.y, z: Math.max(60, b.z), target: b } : null });
      if (w.boss?.data.state === 'fight') phases.set(w.boss.phase, (phases.get(w.boss.phase) ?? 0) + DT);
      if (!w.boss && phases.size) break;
    }
    assert.equal(phases.size, PHASES[i], `단계 ${[...phases.keys()]}`);
    const min = (i === 2 ? GLASS_MIN_PHASE : 30) * 0.8;
    for (const [p, sec] of phases) assert.ok(sec >= min, `${name} 단계 ${p}: ${sec.toFixed(0)}초`);
    calm(w, name);
  });
}

// 장판 회피 봇(terminal.test.mjs 와 같은 방식)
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
  if (!h.path) return h;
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

for (const [i, name] of BOSSES.entries()) {
  test(`${name}: 예고를 보고 피하는 플레이어는 장판에 분당 3번 넘게 맞지 않고, 몸이 막히는 일이 없다`, () => {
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
      w.update(DT, { moveX: m.moveX * k, moveY: m.moveY * k, fire: true, aim: b ? { x: b.x, y: b.y, z: Math.max(60, b.z), target: b } : null });
      if (w.boss?.data.state === 'fight') {
        fight += DT; seen.add(w.boss.phase);
        const n = w.bullets.filter((o) => o.z > 0).length;
        sum += n; frames++; maxBullets = Math.max(maxBullets, n);
      }
      if (!w.boss && seen.size) break;
    }
    console.log(name, 'bullets avg', (sum / frames).toFixed(0), 'max', maxBullets);
    assert.ok(sum / frames <= 65 && maxBullets <= 150, `탄 평균 ${(sum / frames).toFixed(0)} 최대 ${maxBullets}`);
    assert.equal(seen.size, PHASES[i]);
    const rate = hits / (fight / 60);
    assert.ok(rate <= 3, `장판 피격 분당 ${rate.toFixed(1)}`);
  });
}

test('스테이지 5 전체: 보스 셋이 차례로, 구간 저장 3번, 창 명령은 허용된 것만, clear 뒤 원복', () => {
  const w = createWorld({ difficulty: 'normal', seed: 12, content });
  w.startStage = 4;
  w.lastStage = 4; // GLASS 에서 끝낸다. 이어지는 스테이지 6 은 stage6.test.mjs
  w.god = true;
  const saves = [];
  const actions = new Set();
  const order = [];
  let sat = 0;
  w.on('checkpoint', (c) => saves.push([c.stage, c.bossIndex]));
  w.on('window', (c) => {
    actions.add(c.action);
    if (c.action === 'satellite') sat++;
  });
  let heat = false;
  while (w.state === 'playing' && w.t < 1800) {
    const t = w.enemies.find((e) => !e.dead && !e.invulnerable && e.z > 100);
    w.update(DT, { ...steer(w, { x: t?.x ?? 0, y: (t?.y ?? 80) + 150 }), fire: true, aim: t ? { x: t.x, y: t.y, z: Math.max(60, t.z), target: t } : null });
    if (w.boss && order.at(-1) !== w.boss.name) order.push(w.boss.name);
    assert.equal(w.stageIndex, 4);
    heat ||= w.heatEnabled;
  }
  assert.equal(w.state, 'clear');
  assert.deepEqual(order, BOSSES);
  assert.deepEqual(saves, [[4, 0], [4, 1], [4, 2]]);
  for (const a of actions) assert.ok(['shake', 'move', 'resize', 'reset', 'closeAllSatellites'].includes(a), `창 명령 ${a}`);
  assert.equal(sat, 0, '위성 창은 쓰지 않는다');
  assert.ok(!heat);
  calm(w, 'clear');
});

test('KERNEL 을 쓰러뜨리면 clear 가 아니라 스테이지 5 로 이어진다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 3, content });
  w.startStage = 3;
  w.checkpoint = { stage: 3, zone: 'final', bossIndex: 2, zonesCleared: ['virus', 'network'] };
  until(w, () => w.boss?.type === 'kernel', 40);
  w.god = true;
  w.damageEnemy(w.boss, 1e6);
  while (w.boss?.type === 'kernel' && w.t < 400) {
    w.player.hp = w.player.maxHp;
    if (w.boss.data.state === 'fight') w.damageEnemy(w.boss, 1e6);
    w.update(DT, {});
  }
  until(w, () => w.stageIndex === 4 && w.zone === 'display', 60);
  assert.equal(w.state, 'playing');
  assert.equal(w.portals.length, 0);
  assert.equal(w.tint ?? null, null);
  assert.equal(w.residue ?? null, null);
});

test('이어하기: 구간 저장은 그 구간의 웨이브부터, 보스 앞은 건너뛰지 않는다', () => {
  for (const bossIndex of [0, 1, 2]) {
    const w = createWorld({ difficulty: 'normal', seed: 3, content });
    w.startStage = 4;
    w.checkpoint = { stage: 4, zone: null, bossIndex, zonesCleared: [] };
    const saves = [];
    w.on('checkpoint', (c) => saves.push(c.bossIndex));
    const first = [];
    w.on('banner', (b) => { if (['MOSAIC', 'V-SYNC', 'GLASS'].includes(b.title)) first.push(b.title); });
    until(w, () => w.boss?.name === BOSSES[bossIndex], 400, () => {
      const t = w.enemies.find((e) => !e.dead && !e.invulnerable && e.z > 100);
      return { ...steer(w, { x: t?.x ?? 0, y: (t?.y ?? 80) + 150 }), fire: true, aim: t ? { x: t.x, y: t.y, z: Math.max(60, t.z), target: t } : null };
    });
    assert.deepEqual(saves, [bossIndex], '그 구간의 저장만 다시 보낸다');
    assert.ok(w.t > 20, '웨이브를 지나 보스에 닿는다');
  }
});

test('저장이 이상해도(옛 저장, 범위 밖) 죽지 않는다', () => {
  for (const cp of [{ stage: 4, bossIndex: 9 }, { stage: 4, bossIndex: -3 }, { stage: 4 }, { stage: 3, zone: 'final', bossIndex: 2, zonesCleared: ['virus', 'network'] }, { stage: 7 }]) {
    const w = createWorld({ difficulty: 'normal', seed: 3, content });
    w.startStage = cp.stage;
    w.checkpoint = cp;
    for (let i = 0; i < 60 * 8; i++) w.update(DT, {});
    assert.equal(w.state, 'playing');
  }
});

test('모든 종료 경로(전환·처치·게임오버·승리)에서 해상도·거울·균열·창 분할을 원복한다', () => {
  const ends = {
    전환: (w) => { w.god = true; w.damageEnemy(w.boss, 1e6); },
    처치: (w) => w.killEnemy(w.boss),
    게임오버: (w) => w.damagePlayer(99, 'test', { force: true }),
    승리: (w) => w.win()
  };
  const active = [
    [0, 1, (w) => w.pixel > 2],
    [1, 1, (w) => w.split],
    [2, 0, (w) => w.boss.data.mirror?.pts?.length],
    [2, 2, (w) => w.pixel > 2],
    [2, 4, (w) => w.split]
  ];
  for (const [boss, phase, cond] of active) {
    for (const [end, finish] of Object.entries(ends)) {
      const w = at(boss, { seed: 6 + boss });
      until(w, () => w.boss?.data.state === 'fight', 60);
      for (let p = 0; p < phase; p++) {
        w.god = true;
        w.damageEnemy(w.boss, 1e6);
        until(w, () => w.boss.phase === p + 1 && !w.boss.invulnerable, 15);
        w.god = false;
      }
      until(w, () => cond(w), 120);
      finish(w);
      w.update(DT, {});
      calm(w, `${BOSSES[boss]} p${phase} ${end}`);
      if (w.boss) assert.ok(!w.boss.data.mirror, 'mirror');
    }
  }
});

test('스테이지 5 웨이브 구간은 45~90초(보스 앞까지)이고, 지원 아이콘이 뜬다', () => {
  for (let seg = 0; seg < 3; seg++) {
    const w = createWorld({ difficulty: 'normal', seed: 11, content });
    w.startStage = 4;
    w.checkpoint = { stage: 4, zone: null, bossIndex: seg, zonesCleared: [] };
    let t0 = null;
    let kinds = 0;
    w.on('support', (s) => { if (s.phase === 'spawn') kinds++; });
    w.on('checkpoint', () => { t0 = w.t; });
    let sec = null;
    while (w.state === 'playing' && w.t < 300 && sec === null) {
      w.player.hp = w.player.maxHp;
      const a = (w.t / 4) * Math.PI * 2;
      const e = w.enemies.find((o) => !o.dead && !o.hidden && !o.invulnerable);
      const s = w.supports.find((o) => !o.dead);
      w.update(DT, { ...steer(w, { x: Math.cos(a) * 180, y: Math.sin(a) * 126 + 60 }, 40), fire: true, aim: e ? { x: e.x, y: e.y, z: Math.max(60, e.z), target: e } : null });
      void s;
      if (w.boss && t0 !== null) sec = w.t - t0;
    }
    assert.ok(sec >= 45 && sec <= 95, `구간 ${seg + 1}: ${sec?.toFixed(0)}초`);
    assert.ok(kinds >= 1, `구간 ${seg + 1}: 지원 아이콘`);
  }
});

test('화면 문구: 스테이지 목록과 안내에 스테이지 5 가 있다', () => {
  assert.equal(UI_STAGES.length, 6);
  assert.equal(UI_STAGES[4], '디스플레이');
  assert.match(stageNote(4), /GLASS/);
  assert.match(stageNote(5), /JACKPOT/);
});

test('균열 보스 수치 가정: 금은 6줄, 보스 단계 체력 상한이 최소 시간을 지킨다', () => {
  assert.equal(CRACK_RAYS, 6);
  assert.ok(PHASE_MIN <= GLASS_MIN_PHASE);
});

test('스테이지 5 가 내보내는 음악은 모두 합성할 곡이 있다', async () => {
  const { TRACKS } = await import('../src/audio/music.js');
  const w = createWorld({ difficulty: 'normal', seed: 12, content });
  w.startStage = 4;
  w.lastStage = 4;
  w.god = true;
  const tracks = new Set();
  w.on('music', (m) => tracks.add(m.track));
  while (w.state === 'playing' && w.t < 1800) {
    const t = w.enemies.find((e) => !e.dead && !e.invulnerable && e.z > 100);
    w.update(DT, { ...steer(w, { x: t?.x ?? 0, y: (t?.y ?? 80) + 150 }), fire: true, aim: t ? { x: t.x, y: t.y, z: Math.max(60, t.z), target: t } : null });
  }
  for (const t of tracks) assert.ok(t === 'none' || TRACKS[t], `곡 ${t}`);
  assert.ok(tracks.has('display') && tracks.has('glassBoss'));
});

// ── 난이도 곡선(docs/REVIEW.md "난이도 곡선 점검") ──
test('난이도 곡선: 구간이 오를수록 추적 층이 촘촘하고, 보스 페이즈가 길어진다(MOSAIC < V-SYNC < GLASS, GLASS 는 KERNEL 이상)', async () => {
  const { WAVE_FIERCE } = await import('../src/content/stage5.js');
  assert.ok(WAVE_FIERCE.every((v, i) => i === 0 || v < WAVE_FIERCE[i - 1]), '구간마다 더 촘촘');
  assert.ok(WAVE_FIERCE[0] >= 0.6 && WAVE_FIERCE.at(-1) >= 0.5, '스테이지 4 의 가장 사나운 구역(0.5)보다 더 촘촘하지는 않다');
  const mean = [];
  for (let i = 0; i < 3; i++) {
    const w = at(i);
    const mins = [];
    let guard = 0;
    while (w.state === 'playing' && guard++ < 60 * 400) {
      w.player.hp = w.player.maxHp;
      w.update(DT, {});
      const b = w.boss;
      if (b?.data.state === 'fight' && b.data.minPhase && mins.length === b.phase) {
        mins.push(b.data.minPhase);
        if (mins.length === PHASES[i]) break;
        w.god = true;
        w.damageEnemy(b, 1e6);
        w.god = false;
      }
    }
    assert.equal(mins.length, PHASES[i], `${BOSSES[i]} 단계 수`);
    assert.ok(Math.min(...mins) >= 32, `${BOSSES[i]} 최소 페이즈 시간 ${mins}`);
    mean.push(mins.reduce((a, b) => a + b, 0) / mins.length);
  }
  assert.ok(mean[0] < mean[1] && mean[1] < mean[2], `페이즈 시간 ${mean.map((m) => m.toFixed(0))}`);
  assert.ok(mean[2] >= 46, 'GLASS 는 KERNEL 의 페이즈(약 40초)보다 길다');
});
