// 터미널 개편: 잔여 웨이브, 최종 보스 6조합(4C2), 원복, 회피 가능성, 이어하기.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/core/world.js';
import * as content from '../src/content/index.js';

const DT = 1 / 60;
const ALL = ['virus', 'network', 'hardware', 'database'];
// [흡수할 두 구역, 깬 두 구역]
const PAIRS = ALL.flatMap((a, i) => ALL.slice(i + 1).map((b) => [[a, b], ALL.filter((z) => z !== a && z !== b)]));
const cl = (v) => Math.max(-1, Math.min(1, v));
const steer = (w, to, gain = 60) => ({ moveX: cl((to.x - w.player.x) / gain), moveY: cl((to.y - w.player.y) / gain) });

function resume(cleared, { bossIndex = 2, zone = 'final', difficulty = 'normal', seed = 3 } = {}) {
  const w = createWorld({ difficulty, seed, content });
  w.startStage = 3;
  w.lastStage = 3; // 스테이지 4(KERNEL)에서 끝낸다. 이어지는 스테이지 5 는 stage5.test.mjs
  w.checkpoint = { stage: 3, zone, bossIndex, zonesCleared: cleared };
  return w;
}

const until = (w, cond, limit = 120) => {
  const end = w.t + limit;
  while (!cond() && w.state === 'playing' && w.t < end) {
    w.player.hp = w.player.maxHp;
    w.update(DT, {});
  }
  assert.ok(cond(), '조건에 도달하지 못함');
};

// 보스를 원하는 페이즈에 세운다
function toPhase(cleared, phase) {
  const w = resume(cleared);
  until(w, () => w.boss?.phaseName);
  for (let p = 0; p < phase; p++) {
    w.god = true;
    w.damageEnemy(w.boss, 1e6);
    until(w, () => w.boss.phase === p + 1 && !w.boss.invulnerable, 15);
    w.god = false;
  }
  return w;
}

const calm = (w, label) => {
  assert.equal(w.timeScale, 1, `${label} timeScale`);
  assert.equal(w.bulletTime, 1, `${label} bulletTime`);
  assert.equal(w.split, null, `${label} split`);
  assert.equal(w.heatEnabled, false, `${label} heat`);
  assert.equal(w.wind, null, `${label} wind`);
  assert.equal(w.query, null, `${label} query`);
  assert.equal(w.hudHidden, null, `${label} hud`);
  assert.equal(w.erased.length, 0, `${label} erased`);
  assert.equal(w.tint ?? null, null, `${label} tint`);
  assert.equal(w.residue ?? null, null, `${label} residue`);
  assert.equal(w.portals.length, 0, `${label} portals`);
  assert.ok(!w.overlays.some((o) => ['idiot', 'bomb', 'ad', 'query'].includes(o.kind)), `${label} overlays`);
};

// ── 장판 회피 봇: 제때 갈 수 있고 곧 맞지 않는 자리와 빠르기를 고른다 (휩쓰는 선은 천천히 따라간다) ──
const SPEEDS = [430, 220, 130];
const segment = (px, py, h) => {
  const dx = h.x2 - h.x1;
  const dy = h.y2 - h.y1;
  const len = dx * dx + dy * dy;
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
    if (cost < bestCost) {
      bestCost = cost;
      best = { x, y, speed };
    }
  };
  const a = (w.t / 4) * Math.PI * 2;
  consider(Math.cos(a) * 180, Math.sin(a) * 126 + 60, 430);
  if (bestCost < 1) return best;
  for (const speed of SPEEDS) {
    consider(p.x, p.y, speed);
    for (const r of [30, 60, 100, 150, 220, 300]) {
      for (let i = 0; i < 16; i++) consider(p.x + Math.cos((i / 16) * Math.PI * 2) * r, p.y + Math.sin((i / 16) * Math.PI * 2) * r, speed);
    }
  }
  return best;
}

for (const [absorb, cleared] of PAIRS) {
  test(`KERNEL ${absorb.join('+')}: 4페이즈, 피할 수 있고, 쿼리에 다른 장판이 겹치지 않고, clear 뒤 원복`, () => {
    const w = resume(cleared);
    const phases = new Set();
    const banners = new Set();
    const actions = new Set();
    const absorbing = new Set();
    let hazardHits = 0;
    let fight = 0;
    let heat = false;
    let fused = false;
    let queries = 0;
    let last = null;
    w.on('banner', (b) => banners.add(b.title));
    w.on('window', (c) => actions.add(c.action));
    w.on('fx', (e) => { if (e.kind === 'playerHit' && e.source?.shape) hazardHits++; });
    while (w.state === 'playing' && w.t < 700) {
      const boss = w.boss;
      w.player.hp = w.player.maxHp;
      if (boss) w.player.power = 4;
      const to = dodge(w);
      const m = steer(w, to, 20);
      const k = to.speed / 470;
      w.update(DT, { moveX: m.moveX * k, moveY: m.moveY * k, fire: true, aim: boss ? { x: boss.x, y: boss.y, z: Math.max(60, boss.z), target: boss } : null });
      if (w.query) {
        if (w.query !== last) queries++;
        last = w.query;
        assert.ok(w.hazards.every((h) => h.shape === 'rect'), '쿼리 중 다른 장판');
      }
      if (!w.boss) continue;
      const d = w.boss.data;
      assert.equal(w.boss.sprite, 'boss_kernel');
      if (d.absorbing) absorbing.add(d.absorbing.zone);
      if (d.state !== 'fight') continue;
      assert.deepEqual(d.absorbed, absorb);
      fight += DT;
      phases.add(w.boss.phaseName);
      assert.equal(w.portals.length, 0);
      assert.equal(w.tint, null);
      heat ||= w.heatEnabled;
      fused ||= d.fusion;
    }
    assert.equal(w.state, 'clear');
    assert.deepEqual(w.finalAbsorb, absorb);
    assert.deepEqual([...absorbing], absorb, '흡수 연출');
    assert.equal(phases.size, 4, [...phases].join());
    assert.ok(fused);
    assert.equal(heat, absorb.includes('hardware'), '과열은 하드웨어를 흡수했을 때만');
    assert.equal(queries > 0, absorb.includes('database'), `쿼리 ${queries}`);
    for (const title of ['HALT', '시간 분할', '가비지 컬렉션']) assert.ok(banners.has(title), title);
    const own = {
      virus: ['감염 확산', 'fork()'], network: ['케이블 채찍', '버퍼링…'],
      hardware: ['냉각 팬 폭주', 'JMP'], database: ['DELETE ROW']
    };
    for (const id of absorb) for (const title of own[id]) assert.ok(banners.has(title), `${id}: ${title}`);
    for (const a of actions) assert.ok(['shake', 'move', 'reset', 'closeAllSatellites'].includes(a), `창 명령 ${a}`);
    assert.ok(fight >= 4 * 38, `전투 ${fight.toFixed(0)}초`);
    const rate = hazardHits / (fight / 60);
    assert.ok(rate <= 3, `장판 피격 분당 ${rate.toFixed(1)}`);
    calm(w, 'clear');
  });
}

test('KERNEL: 페이즈 전환, 처치, 게임오버, 승리 어느 쪽이든 효과를 원복한다', () => {
  const ends = {
    전환: (w) => { w.god = true; w.damageEnemy(w.boss, 1e6); },
    처치: (w) => w.killEnemy(w.boss),
    게임오버: (w) => w.damagePlayer(99, 'test', { force: true }),
    승리: (w) => w.win()
  };
  const active = [
    [['virus', 'network'], 1, (w) => w.overlays.some((o) => o.kind === 'idiot' || o.kind === 'bomb')],
    [['virus', 'network'], 2, (w) => w.bulletTime === 0],
    [['virus', 'network'], 2, (w) => w.timeScale < 1],
    [['virus', 'hardware'], 2, (w) => w.heatEnabled],
    [['virus', 'database'], 2, (w) => w.query],
    [['network', 'database'], 3, (w) => w.query],
    [['network', 'database'], 3, (w) => w.hudHidden],
    [['hardware', 'database'], 3, (w) => w.wind],
    [['virus', 'network'], 0, (w) => w.wind]
  ];
  for (const [absorb, phase, cond] of active) {
    const cleared = ALL.filter((z) => !absorb.includes(z));
    for (const [end, finish] of Object.entries(ends)) {
      const w = toPhase(cleared, phase);
      until(w, () => cond(w), 90);
      finish(w);
      calm(w, `${absorb} p${phase} ${end}`);
    }
  }
});

test('KERNEL: 융합 중에 페이즈가 끝나도 방해 효과가 남지 않는다', () => {
  for (const [absorb, cleared] of PAIRS) {
    const w = toPhase(cleared, 3);
    for (let i = 0; i < 60 * 12; i++) {
      w.player.hp = w.player.maxHp;
      w.update(DT, {});
    }
    w.killEnemy(w.boss);
    w.update(DT, {});
    calm(w, absorb.join('+'));
    assert.ok(w.hazards.every((h) => h.dead));
  }
});

for (const id of ALL) {
  test(`잔여 웨이브 ${id}: 60~80초, 보급, 기믹, 색 번짐`, () => {
    // id 와 다른 하나가 남는다. id 가 먼저 나오도록 첫 번째든 두 번째든 그 구간만 잰다
    const absorb = PAIRS.find(([pair]) => pair.includes(id))[0];
    const w = resume(ALL.filter((z) => !absorb.includes(z)), { bossIndex: absorb.indexOf(id) });
    let sec = 0;
    let tint = 0;
    const supplies = new Set();
    const spawnItem = w.spawnItem;
    w.spawnItem = (kind, ...at) => {
      if (w.residue === id) supplies.add(kind);
      return spawnItem(kind, ...at);
    };
    const saves = [];
    w.on('checkpoint', (c) => saves.push(c.bossIndex));
    let heat = false;
    let gimmick = false;
    while (w.state === 'playing' && w.t < 300 && !saves.length) {
      w.player.hp = w.player.maxHp;
      const a = (w.t / 4) * Math.PI * 2;
      const e = w.enemies.find((o) => !o.dead && !o.hidden && !o.invulnerable);
      w.update(DT, {
        ...steer(w, { x: Math.cos(a) * 180, y: Math.sin(a) * 126 + 60 }, 40), fire: true,
        aim: e ? { x: e.x, y: e.y, z: Math.max(60, e.z), target: e } : null
      });
      if (w.residue !== id) continue;
      sec += DT;
      assert.equal(w.zone, 'terminal');
      tint = Math.max(tint, w.tint?.amount ?? 0);
      heat ||= w.heatEnabled;
      gimmick ||= w.overlays.length > 0 || !!w.query || w.timeScale < 1 || !!w.wind;
    }
    assert.ok(sec >= 60 && sec <= 80, `${sec.toFixed(0)}초`);
    assert.ok(supplies.has('life') && supplies.has('power'), '중간 보급');
    assert.ok(tint > 0.4, '색 번짐');
    assert.equal(heat, id === 'hardware');
    assert.ok(gimmick, '구역 기믹');
    assert.deepEqual(saves, [absorb.indexOf(id) + 1]);
    assert.equal(w.tint, null);
    assert.equal(w.residue, null);
  });
}

test('두 번째 구역 뒤: 남은 구역 웨이브 둘 → 최종 보스, 저장은 웨이브 사이마다', () => {
  const w = resume(['virus', 'network'], { bossIndex: 0 });
  w.god = true;
  const seen = [];
  const saves = [];
  w.on('checkpoint', (c) => saves.push(c.bossIndex));
  while (!w.boss && w.t < 400) {
    const e = w.enemies.find((o) => !o.dead);
    w.update(DT, { fire: true, aim: e ? { x: e.x, y: e.y, z: Math.max(60, e.z), target: e } : null });
    if (w.residue && seen.at(-1) !== w.residue) seen.push(w.residue);
  }
  assert.deepEqual(seen, ['hardware', 'database']);
  assert.deepEqual(saves, [1, 2]);
});

test('옛 저장(두 구역 이상 깬 터미널)은 잔여 웨이브 없이 최종 보스 앞으로', () => {
  for (const cleared of [['virus', 'network'], ['virus', 'network', 'hardware'], ALL]) {
    const w = resume(cleared, { zone: null, bossIndex: 0 });
    const saves = [];
    w.on('checkpoint', (c) => saves.push([c.zone, c.bossIndex]));
    until(w, () => w.boss?.type === 'kernel', 20);
    assert.deepEqual(saves, [['final', 2]]);
    assert.equal(w.finalAbsorb.length, 2);
  }
});
