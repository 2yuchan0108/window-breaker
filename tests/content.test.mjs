import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { VIEW, createRng, createEmitter } from '../src/core/shared.js';
import * as content from '../src/content/index.js';

const DT = 1 / 60;
const DIFFS = ['easy', 'normal', 'hard'];

// 계약에 있는 API 만 가진 최소 world. 판정은 하지 않고, 적은 일정 피해를 계속 받는다.
function mockWorld(difficulty, { dps = 40, small = false } = {}) {
  const bus = createEmitter();
  const w = {
    ...bus,
    rng: createRng(99), t: 0, diff: content.DIFFICULTIES[difficulty],
    bounds: small ? { halfW: 244, halfH: 204 } : { halfW: 444, halfH: 324 },
    state: 'playing', startStage: 0, stageIndex: 0,
    player: { x: 0, y: 100 },
    bullets: [], enemies: [], hazards: [], items: [], boss: null,
    spawnBullet(o) {
      const b = { x: 0, y: 0, z: VIEW.Z_FAR, vx: 0, vy: 0, r: 10, ...o, age: 0, dead: false };
      for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) assert.ok(Number.isFinite(b[k]), `bullet ${k}=${b[k]}`);
      w.bullets.push(b);
      return b;
    },
    spawnEnemy(type, o = {}) {
      const def = content.ENEMY_TYPES[type];
      assert.ok(def, `unknown enemy ${type}`);
      const e = {
        type, x: 0, y: 0, z: VIEW.Z_FAR, r: def.r, hp: def.hp, maxHp: def.hp, isBoss: !!def.isBoss,
        invulnerable: false, data: {}, ...o, age: 0, dead: false
      };
      w.enemies.push(e);
      if (e.isBoss) w.boss = e;
      def.init?.(e, w, o);
      return e;
    },
    spawnHazard(o) {
      const h = { ...o, age: 0, firing: false, dead: false };
      for (const k of h.shape === 'line' ? ['x1', 'y1', 'x2', 'y2', 'width'] : ['x', 'y', 'r']) {
        assert.ok(Number.isFinite(h[k]), `hazard ${k}`);
      }
      assert.ok(h.warn >= 0.8, `hazard warn too short: ${h.warn}`);
      w.hazards.push(h);
      return h;
    },
    spawnItem(kind, x, y, z) {
      assert.ok(['power', 'score', 'bomb', 'life'].includes(kind));
      assert.ok([x, y, z].every(Number.isFinite));
    },
    clearBullets() { w.bullets.length = 0; },
    killEnemy(e) {
      if (e.dead) return;
      e.dead = true;
      if (w.boss === e) w.boss = null;
      content.ENEMY_TYPES[e.type].onDeath?.(e, w);
    },
    damageEnemy(e, amount) {
      if (e.dead || e.invulnerable) return;
      e.hp -= amount;
      content.ENEMY_TYPES[e.type].onDamage?.(e, amount, w);
      if (!e.isBoss && e.hp <= 0) w.killEnemy(e);
    },
    win() { w.state = 'clear'; w.emit('state', { state: 'clear' }); },
    step() {
      w.t += DT;
      w.director.update(DT);
      for (const e of [...w.enemies]) {
        if (e.dead) continue;
        content.ENEMY_TYPES[e.type].update(e, DT, w);
        assert.ok([e.x, e.y, e.z, e.hp].every(Number.isFinite), `enemy ${e.type} NaN`);
        if (!e.dead && e.z < 1000) w.damageEnemy(e, dps * DT);
      }
      for (const b of w.bullets) {
        b.age += DT;
        b.update?.(b, DT, w);
        b.x += b.vx * DT; b.y += b.vy * DT; b.z += b.vz * DT;
        assert.ok([b.x, b.y, b.z].every(Number.isFinite), 'bullet NaN');
        if (b.z < VIEW.Z_BEHIND || (b.life && b.age >= b.life)) b.dead = true;
      }
      for (const h of w.hazards) {
        h.age += DT;
        h.update?.(h, DT, w);
        h.firing = h.age >= h.warn;
        if (h.age >= h.warn + h.active) h.dead = true;
      }
      for (const k of ['bullets', 'enemies', 'hazards']) w[k] = w[k].filter((o) => !o.dead);
    }
  };
  w.director = content.createDirector(w);
  return w;
}

// 창 명령을 추적한다.
function trackWindow(w) {
  const log = { satellites: new Set(), last: new Map(), actions: new Set(), geometry: 'reset' };
  w.on('window', (c) => {
    log.actions.add(c.action);
    if (c.action === 'satellite') log.satellites.add(c.id);
    if (c.action === 'closeSatellite') log.satellites.delete(c.id);
    if (c.action === 'closeAllSatellites') log.satellites.clear();
    if (c.action === 'resize') {
      assert.ok(c.width >= 560 && c.width <= 1200 && c.height >= 480 && c.height <= 800, 'resize range');
    }
    if (['resize', 'move', 'wander', 'reset'].includes(c.action)) log.geometry = c.action;
  });
  return log;
}

function run(w, limit = 900) {
  const seen = { bosses: new Set(), phases: new Set(), stageStart: [], maxBullets: 0 };
  let stage = -1;
  while (w.state === 'playing' && w.t < limit) {
    w.step();
    if (w.stageIndex !== stage) { stage = w.stageIndex; seen.stageStart.push(w.t); }
    if (w.boss) {
      seen.bosses.add(w.boss.name);
      if (w.boss.phaseName) seen.phases.add(`${w.boss.name}:${w.boss.phase}`);
    }
    seen.maxBullets = Math.max(seen.maxBullets, w.bullets.length);
  }
  return seen;
}

test('난이도와 적 타입이 계약을 만족한다', () => {
  for (const d of DIFFS) {
    for (const k of ['name', 'bulletSpeed', 'density', 'enemyHp', 'playerHp', 'bombs']) {
      assert.ok(content.DIFFICULTIES[d][k] !== undefined, `${d}.${k}`);
    }
  }
  for (const [type, def] of Object.entries(content.ENEMY_TYPES)) {
    for (const k of ['hp', 'r', 'score', 'sprite', 'color']) assert.ok(def[k] !== undefined, `${type}.${k}`);
    assert.equal(typeof def.update, 'function', type);
  }
});

for (const difficulty of DIFFS) {
  for (const small of [false, true]) {
    test(`전 스테이지 진행: ${difficulty}${small ? ' (작은 창)' : ''}`, () => {
      const w = mockWorld(difficulty, { small });
      const win = trackWindow(w);
      const seen = run(w);
      assert.equal(w.state, 'clear');
      assert.deepEqual([...seen.bosses], ['GATEKEEPER', 'COMPRESSOR', 'ROOT']);
      assert.equal(seen.phases.size, 3 + 4 + 4);
      assert.ok(seen.maxBullets < 2500, `bullets ${seen.maxBullets}`);
      assert.equal(win.satellites.size, 0, '위성 창이 남음');
      assert.equal(win.geometry, 'reset', '창이 원복되지 않음');
      for (const a of ['resize', 'wander', 'move', 'satellite', 'satelliteState', 'closeSatellite']) {
        assert.ok(win.actions.has(a), a);
      }
    });
  }
}

test('공격하지 못해도 제한시간으로 끝까지 진행된다', () => {
  const w = mockWorld('normal', { dps: 0 });
  run(w, 1200);
  assert.equal(w.state, 'clear');
});

test('중간 스테이지 시작', () => {
  const w = mockWorld('normal');
  w.startStage = 2;
  const seen = run(w);
  assert.deepEqual([...seen.bosses], ['ROOT']);
});

test('패배하면 창을 원복하고 더 이상 창 명령을 내지 않는다', () => {
  const w = mockWorld('normal', { dps: 5 });
  w.startStage = 2;
  const win = trackWindow(w);
  while (!(w.boss && w.boss.phase === 1 && win.satellites.size) && w.t < 600) w.step();
  assert.ok(win.satellites.size > 0);
  w.state = 'gameover';
  w.emit('state', { state: 'gameover' });
  assert.equal(win.satellites.size, 0);
  assert.equal(win.geometry, 'reset');
  let after = 0;
  w.on('window', () => after++);
  for (let i = 0; i < 600; i++) w.step();
  assert.equal(after, 0);
});

const hasEngine = existsSync(new URL('../src/core/world.js', import.meta.url));
for (const difficulty of DIFFS) {
  test(`실제 엔진(무적)으로 클리어: ${difficulty}`, { skip: !hasEngine }, async () => {
    const { createWorld } = await import('../src/core/world.js');
    const w = createWorld({ difficulty, seed: 7, content });
    w.god = true;
    const bosses = new Set();
    while (w.state === 'playing' && w.t < 900) {
      const p = w.player;
      const live = w.enemies.filter((e) => !e.invulnerable && e.z > 100);
      const target = live.find((e) => !e.isBoss) ?? live[0];
      w.update(DT, {
        moveX: Math.max(-1, Math.min(1, ((target?.x ?? 0) - p.x) / 60)),
        moveY: Math.max(-1, Math.min(1, ((target?.y ?? 80) - p.y) / 60)),
        fire: true
      });
      if (w.boss) bosses.add(w.boss.name);
    }
    assert.equal(w.state, 'clear');
    assert.equal(bosses.size, 3);
  });
}

// 착탄 마커(src/render/bullets.js)는 착탄 0.7초 전부터 현재 속도를 직선으로 늘려 그린다.
// 휘거나 유도하는 탄도 그때부터는 직선이어야 마커가 맞는다.
for (const difficulty of DIFFS) {
  test(`착탄 마커가 거짓말하지 않는다: ${difficulty}`, { skip: !hasEngine }, async () => {
    const { createWorld } = await import('../src/core/world.js');
    const w = createWorld({ difficulty, seed: 3, content });
    w.god = true;
    const marks = new Map();
    let checked = 0;
    let worst = 0;
    while (w.state === 'playing' && w.t < 900) {
      const a = w.t * 1.6;
      const target = w.enemies.find((e) => !e.invulnerable && e.z > 100);
      const tx = w.t % 6 < 3 ? target?.x ?? 0 : Math.cos(a) * 180;
      const ty = w.t % 6 < 3 ? target?.y ?? 80 : Math.sin(a) * 120;
      w.update(DT, {
        moveX: Math.max(-1, Math.min(1, (tx - w.player.x) / 40)),
        moveY: Math.max(-1, Math.min(1, (ty - w.player.y) / 40)),
        fire: true
      });
      for (const b of w.bullets) {
        const mark = marks.get(b);
        if (mark && b.prevZ > 0 && b.z <= 0) {
          const k = b.prevZ / (b.prevZ - b.z);
          const x = b.x - b.vx * DT * (1 - k);
          const y = b.y - b.vy * DT * (1 - k);
          worst = Math.max(worst, Math.hypot(x - mark.x, y - mark.y));
          checked++;
          marks.delete(b);
        } else if (!mark && b.z > 0 && b.vz < 0 && b.z / -b.vz <= 0.7) {
          const eta = b.z / -b.vz;
          marks.set(b, { x: b.x + b.vx * eta, y: b.y + b.vy * eta });
        }
      }
    }
    assert.ok(checked > 1000, `checked ${checked}`);
    assert.ok(worst < 6, `marker error ${worst.toFixed(1)}px`);
  });
}

// 탄 수 회귀 방지: 위협은 조준/유도/장판에서 나온다. 화면을 탄으로 덮지 않는다.
const BUDGET = {
  easy: { waves: 40, boss: 55, max: 150 },
  normal: { waves: 45, boss: 65, max: 150 },
  hard: { waves: 60, boss: 80, max: 220 }
};
for (const difficulty of DIFFS) {
  test(`탄 수 상한: ${difficulty}`, { skip: !hasEngine }, async () => {
    const { createWorld } = await import('../src/core/world.js');
    const limit = BUDGET[difficulty];
    for (let stage = 0; stage < 3; stage++) {
      const w = createWorld({ difficulty, seed: 12345, content });
      w.startStage = stage;
      w.god = true;
      const acc = new Map();
      for (let i = 0; i < 60 * 600 && w.state === 'playing' && (i < 5 || w.stageIndex === stage); i++) {
        const t = w.boss ?? w.enemies.find((e) => !e.dead);
        w.update(DT, {
          moveX: Math.max(-1, Math.min(1, ((t?.x ?? 0) - w.player.x) / 60)),
          moveY: Math.max(-1, Math.min(1, ((t?.y ?? 100) - w.player.y) / 60)),
          fire: true
        });
        const key = w.boss ? `boss p${w.boss.phase}` : 'waves';
        const n = w.bullets.filter((b) => b.z > 0).length;
        const a = acc.get(key) ?? { sum: 0, frames: 0, max: 0 };
        a.sum += n;
        a.frames++;
        a.max = Math.max(a.max, n);
        acc.set(key, a);
      }
      for (const [key, a] of acc) {
        const avg = a.sum / a.frames;
        const cap = key === 'waves' ? limit.waves : limit.boss;
        assert.ok(avg <= cap, `S${stage + 1} ${key} 평균 ${avg.toFixed(0)} > ${cap}`);
        assert.ok(a.max <= limit.max, `S${stage + 1} ${key} 최대 ${a.max} > ${limit.max}`);
      }
    }
  });
}
