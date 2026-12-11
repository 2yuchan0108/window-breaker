import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { VIEW, createRng, createEmitter, closeButton } from '../src/core/shared.js';
import { createWorld } from '../src/core/world.js';
import { spawnIdiot, spawnBomb, updateOverlays } from '../src/content/overlays.js';
import * as content from '../src/content/index.js';

const DT = 1 / 60;
const DIFFS = ['easy', 'normal', 'hard'];
const ZONE_BOSSES = ['RANSOMWARE', 'WORM QUEEN', 'ZERO-DAY'];
const ALL_BOSSES = ['GATEKEEPER', 'COMPRESSOR', 'ROOT', ...ZONE_BOSSES];

// 계약에 있는 API 만 가진 최소 world. 판정은 하지 않고, 적은 일정 피해를 계속 받는다.
function mockWorld(difficulty, { dps = 40, small = false } = {}) {
  const bus = createEmitter();
  const w = {
    ...bus,
    rng: createRng(99), t: 0, diff: content.DIFFICULTIES[difficulty],
    bounds: small ? { halfW: 244, halfH: 204 } : { halfW: 444, halfH: 324 },
    state: 'playing', startStage: 0, stageIndex: 0, difficulty,
    player: { x: 0, y: 100, invuln: 0, dashLock: 0, bombLock: 0 },
    bullets: [], enemies: [], hazards: [], items: [], boss: null,
    overlays: [], portals: [], click: null,
    damagePlayer() { return false; },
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
      const portal = w.portals.find((o) => !o.locked && !o.cleared);
      if (portal) Object.assign(w.player, { x: portal.x, y: portal.y });
      else if (w.portals.length) Object.assign(w.player, { x: 0, y: 100 });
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

function run(w, limit = 1500) {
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
      assert.deepEqual([...seen.bosses], ALL_BOSSES);
      assert.equal(seen.phases.size, 3 + 4 + 4 + 3 + 3 + 3);
      assert.equal(w.overlays.length, 0, '창형 객체가 남음');
      assert.ok(seen.maxBullets < 2500, `bullets ${seen.maxBullets}`);
      assert.equal(win.satellites.size, 0, '위성 창이 남음');
      assert.equal(win.geometry, 'reset', '창이 원복되지 않음');
      for (const a of ['resize', 'wander', 'move', 'satellite', 'satelliteState', 'closeSatellite']) {
        assert.ok(win.actions.has(a), a);
      }
    });
  }
}

test('공격하지 못해도 제한시간으로 진행된다 (랜섬웨어는 포인트를 모아야 한다)', () => {
  const w = mockWorld('normal', { dps: 0 });
  const seen = run(w, 1200);
  assert.deepEqual([...seen.bosses], ['GATEKEEPER', 'COMPRESSOR', 'ROOT', 'RANSOMWARE']);
  const later = mockWorld('normal', { dps: 0 });
  later.startStage = 3;
  later.startBoss = 1;
  run(later, 900);
  assert.equal(later.state, 'clear');
});

test('중간 스테이지 시작', () => {
  const w = mockWorld('normal');
  w.startStage = 2;
  const seen = run(w);
  assert.deepEqual([...seen.bosses], ['ROOT', ...ZONE_BOSSES]);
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

const openPortal = (w) => w.portals.find((o) => !o.locked && !o.cleared);
const hasEngine = existsSync(new URL('../src/core/world.js', import.meta.url));
for (const difficulty of DIFFS) {
  test(`실제 엔진(무적)으로 클리어: ${difficulty}`, { skip: !hasEngine }, async () => {
    const { createWorld } = await import('../src/core/world.js');
    const w = createWorld({ difficulty, seed: 7, content });
    w.god = true;
    const bosses = new Set();
    while (w.state === 'playing' && w.t < 1500) {
      const p = w.player;
      const live = w.enemies.filter((e) => !e.invulnerable && e.z > 100);
      const target = openPortal(w) ?? live.find((e) => !e.isBoss) ?? live[0];
      w.update(DT, {
        moveX: Math.max(-1, Math.min(1, ((target?.x ?? 0) - p.x) / 60)),
        moveY: Math.max(-1, Math.min(1, ((target?.y ?? 80) - p.y) / 60)),
        fire: true
      });
      if (w.boss) bosses.add(w.boss.name);
    }
    assert.equal(w.state, 'clear');
    assert.equal(bosses.size, ALL_BOSSES.length);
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
    while (w.state === 'playing' && w.t < 1500) {
      const a = w.t * 1.6;
      const target = w.enemies.find((e) => !e.invulnerable && e.z > 100);
      const portal = openPortal(w);
      const tx = portal?.x ?? (w.t % 6 < 3 ? target?.x ?? 0 : Math.cos(a) * 180);
      const ty = portal?.y ?? (w.t % 6 < 3 ? target?.y ?? 80 : Math.sin(a) * 120);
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
    for (let stage = 0; stage < 4; stage++) {
      const w = createWorld({ difficulty, seed: 12345, content });
      w.startStage = stage;
      w.god = true;
      const acc = new Map();
      for (let i = 0; i < 60 * 600 && w.state === 'playing' && (i < 5 || w.stageIndex === stage); i++) {
        const t = openPortal(w) ?? w.boss ?? w.enemies.find((e) => !e.dead);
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
        // 최종 스테이지의 웨이브는 STAGE4.md 의 범위(보통 30~60)를 따른다
        const cap = key === 'waves' ? limit.waves + (stage === 3 ? 12 : 0) : limit.boss;
        assert.ok(avg <= cap, `S${stage + 1} ${key} 평균 ${avg.toFixed(0)} > ${cap}`);
        assert.ok(a.max <= limit.max, `S${stage + 1} ${key} 최대 ${a.max} > ${limit.max}`);
      }
    }
  });
}

// ── 스테이지 4 ──
const cl = (v) => Math.max(-1, Math.min(1, v));
const steer = (w, to) => ({ moveX: cl((to.x - w.player.x) / 60), moveY: cl((to.y - w.player.y) / 60) });
const advance = (w, sec, input = {}) => {
  for (let i = 0; i < Math.round(sec / DT) && w.state === 'playing'; i++) w.update(DT, input);
};
const until = (w, cond, input = () => ({}), limit = 600) => {
  const end = w.t + limit;
  while (!cond() && w.state === 'playing' && w.t < end) w.update(DT, input());
  assert.ok(cond(), '조건에 도달하지 못함');
};

function stage4World({ difficulty = 'normal', seed = 5, boss } = {}) {
  const w = createWorld({ difficulty, seed, content });
  w.startStage = 3;
  w.startBoss = boss;
  return w;
}

// 스테이지 진행 없이 창형 객체만 갱신하는 실제 엔진
const overlayWorld = () => createWorld({
  difficulty: 'normal', seed: 11,
  content: { ...content, createDirector: (w) => ({ update: (dt) => updateOverlays(w, dt) }) }
});

test('스테이지 4: 터미널 → 포탈 → 보스 3종 → 복귀 → clear', () => {
  const w = stage4World();
  w.god = true;
  const zones = [];
  const bosses = new Set();
  const musics = [];
  const kinds = new Set();
  let sawPortals = 0;
  let sawCleared = false;
  w.on('music', ({ track }) => musics.push(track));
  while (w.state === 'playing' && w.t < 900) {
    const live = w.enemies.filter((e) => !e.invulnerable && e.z > 100);
    const target = openPortal(w) ?? live.find((e) => !e.isBoss && e.type !== 'wormbody') ?? w.boss ?? { x: 0, y: 80 };
    w.update(DT, { ...steer(w, target), fire: true });
    assert.equal(w.stageIndex, 3);
    if (zones.at(-1) !== w.zone) zones.push(w.zone);
    if (w.boss) bosses.add(w.boss.name);
    for (const o of w.overlays) kinds.add(o.kind);
    sawPortals = Math.max(sawPortals, w.portals.length);
    sawCleared ||= w.portals.some((p) => p.id === 'virus' && p.cleared);
  }
  assert.equal(w.state, 'clear');
  assert.deepEqual(zones, ['terminal', 'virus', 'terminal']);
  assert.deepEqual([...bosses], ZONE_BOSSES);
  assert.deepEqual([...kinds].sort(), ['bomb', 'idiot', 'ransom']);
  assert.equal(sawPortals, 4);
  assert.ok(sawCleared, '완료 표시');
  assert.equal(w.overlays.length, 0);
  assert.equal(w.player.dashLock, 0);
  assert.equal(w.player.bombLock, 0);
  for (const track of ['terminal', 'virus', 'boss', 'finalBoss']) assert.ok(musics.includes(track), track);
});

test('스테이지 3 을 깨면 스테이지 4 로 이어진다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 7, content });
  w.startStage = 2;
  w.god = true;
  until(w, () => w.stageIndex === 3, () => {
    const t = w.boss ?? w.enemies.find((e) => !e.dead) ?? { x: 0, y: 80 };
    return { ...steer(w, t), fire: true };
  }, 700);
  assert.equal(w.state, 'playing');
});

test('잠긴 포탈은 피해 없이 튕겨 내고, 열린 포탈에 들어갈 때까지 다시 다가온다', () => {
  const w = stage4World();
  const sounds = [];
  w.on('sfx', ({ name }) => sounds.push(name));
  w.god = true;
  until(w, () => w.portals.length === 4, () => ({ fire: true }));
  w.god = false;
  assert.deepEqual(w.portals.map((p) => p.locked), [false, true, true, true]);
  const locked = () => w.portals[1];
  const hp = w.player.hp;
  until(w, () => sounds.includes('locked'), () => steer(w, locked()), 20);
  const at = Math.hypot(w.player.x - locked().x, w.player.y - locked().y);
  advance(w, 0.25);
  assert.ok(Math.hypot(w.player.x - locked().x, w.player.y - locked().y) > at + 40, '튕김');
  assert.equal(w.player.hp, hp);
  assert.equal(w.zone, 'terminal');
  // 아무 데도 안 들어가면 다시 온다
  let passes = 0;
  let prev = w.portals[0].z;
  for (let i = 0; i < 60 * 20; i++) {
    w.update(DT, steer(w, { x: 0, y: 0 }));
    if (w.portals[0].z > prev + 500) passes++;
    prev = w.portals[0].z;
  }
  assert.ok(passes >= 2);
  until(w, () => w.zone === 'virus', () => steer(w, w.portals[0] ?? { x: 0, y: 0 }), 20);
  assert.equal(w.portals.length, 0);
});

const ransomOf = (w) => w.overlays.find((o) => o.kind === 'ransom');

test('랜섬웨어 시간 초과: 무적을 무시하고 체력 -3, 포인트 절반으로 재시작', () => {
  const w = stage4World({ boss: 0 });
  until(w, () => w.boss?.phaseName);
  const o = ransomOf(w);
  assert.equal(w.boss.gauge, true);
  assert.equal(o.timeMax, 90);
  assert.ok(o.y + o.h / 2 < -(w.bounds.halfH + VIEW.MARGIN), '게임 창 바깥 위');
  o.points = 401;
  o.timeLeft = DT / 2;
  w.player.invuln = 5;
  const hp = w.player.hp;
  w.update(DT, {});
  assert.equal(w.player.hp, hp - 3);
  assert.equal(o.state, 'failed');
  advance(w, 2.4);
  assert.equal(o.state, 'locked');
  assert.equal(o.points, 200);
  assert.ok(o.timeLeft > 89);

  // 두 번째 초과로 쓰러지면 창이 모두 닫힌다
  w.player.hp = 3;
  o.timeLeft = DT / 2;
  w.update(DT, {});
  assert.equal(w.state, 'gameover');
  assert.equal(w.overlays.length, 0);
});

test('랜섬웨어: 점수가 아니라 랜섬웨어 창에 쌓이고, 체력은 닳지 않는다', () => {
  const w = stage4World({ boss: 0 });
  until(w, () => w.boss?.phaseName);
  const o = ransomOf(w);
  const boss = w.boss;
  const before = o.points;
  w.damageEnemy(boss, 50);
  assert.ok(o.points > before);
  assert.equal(boss.hp, boss.maxHp);
  const mid = o.points;
  w.killEnemy(w.spawnEnemy('cryptfile', { x: 0, y: 0, z: 600 }));
  assert.ok(o.points - mid > 25);
  o.points = o.goal;
  until(w, () => boss.dead, () => ({}), 10);
  assert.equal(ransomOf(w), undefined);
});

test('랜섬웨어: 평범한 플레이어가 55~70초 안팎에 채운다', () => {
  const times = [1, 2, 3, 4, 5].map((seed) => {
    const w = stage4World({ seed, boss: 0 });
    const r = createRng(seed + 99);
    let target = null;
    let think = 0;
    let off = { x: 0, y: 0 };
    let start = null;
    while (w.t < 400) {
      if (start === null && w.boss?.phaseName) {
        start = w.t;
        w.player.power = 3;
      }
      w.player.hp = w.player.maxHp; // 맞으면 파워는 줄지만 쓰러지지는 않게
      think -= DT;
      if (think <= 0 || target?.dead) {
        think = 0.5; // 반응 시간
        const files = w.enemies.filter((e) => !e.dead && e.type === 'cryptfile' && e.z < 900);
        target = files.length && r() < 0.75 ? files[0] : w.boss;
        off = { x: r.range(-35, 35), y: r.range(-35, 35) }; // 조준 오차
      }
      w.update(DT, {
        ...steer(w, { x: Math.sin(w.t * 1.3) * 200, y: 100 + Math.cos(w.t * 0.9) * 90 }),
        fire: w.t % 4 < 3.4,
        aim: target && { x: target.x + off.x, y: target.y + off.y, z: target.z, target }
      });
      if (start !== null && ransomOf(w)?.state === 'paid') return w.t - start;
    }
    return Infinity;
  }).sort((a, b) => a - b);
  assert.ok(times[2] >= 52 && times[2] <= 73, `중앙값 ${times[2].toFixed(0)}초 (${times.map((t) => t.toFixed(0))})`);
});

test('논리 폭탄: 대상 몹을 없애면 1초 예고 뒤 돌진해 피해 1', () => {
  const w = overlayWorld();
  w.player.invuln = 0;
  const bomb = spawnBomb(w, 'virus');
  assert.equal(bomb.state, 'warn');
  assert.equal(bomb.timeMax, 10);
  w.killEnemy(w.spawnEnemy('worm', { x: 0, y: 0, z: 600 })); // 다른 종류는 상관없다
  assert.equal(bomb.state, 'warn');
  w.killEnemy(w.spawnEnemy('virus', { x: 0, y: 0, z: 600 }));
  assert.equal(bomb.state, 'armed');
  const hp = w.player.hp;
  advance(w, 0.9);
  assert.equal(bomb.state, 'armed');
  advance(w, 0.2);
  assert.equal(bomb.state, 'charge');
  assert.equal(w.player.hp, hp);
  advance(w, 0.5);
  assert.equal(w.player.hp, hp - 1);
  assert.equal(w.overlays.length, 0);
});

test('논리 폭탄: 돌진할 때 대시하면 피한다', () => {
  const w = overlayWorld();
  w.player.invuln = 0;
  const bomb = spawnBomb(w, 'trojan');
  w.killEnemy(w.spawnEnemy('trojan', { x: 0, y: 0, z: 600 }));
  until(w, () => bomb.state === 'charge', () => ({}), 3);
  const hp = w.player.hp;
  advance(w, 0.15);
  w.update(DT, { dashPressed: true });
  advance(w, 0.6);
  assert.equal(w.overlays.length, 0);
  assert.equal(w.player.hp, hp);
});

test('논리 폭탄: 건드리지 않으면 10초 뒤 사라진다', () => {
  const w = overlayWorld();
  const hp = w.player.hp;
  spawnBomb(w, 'worm');
  advance(w, 9.9);
  assert.equal(w.overlays.length, 1);
  advance(w, 0.2);
  assert.equal(w.overlays.length, 0);
  assert.equal(w.player.hp, hp);
});

const inside = (w, o) => {
  const b = closeButton(o);
  assert.ok(Math.abs(o.x) + o.w / 2 <= w.bounds.halfW + VIEW.MARGIN + 1e-6, 'x 밖');
  assert.ok(Math.abs(o.y) + o.h / 2 <= w.bounds.halfH + VIEW.MARGIN + 1e-6, 'y 밖');
  assert.ok(b.y - b.r >= -(w.bounds.halfH + VIEW.MARGIN) + 28, 'X 가 타이틀바에 걸림');
};

test('idiot 창: X 를 세 번 눌러야 폭발하고, 누를 때마다 달아난다', () => {
  const w = overlayWorld();
  const o = spawnIdiot(w);
  w.update(DT, { click: { x: o.x, y: o.y } }); // X 가 아닌 곳
  assert.equal(o.hitsLeft, 3);
  for (let left = 2; left >= 0; left--) {
    const from = { x: o.x, y: o.y };
    const b = closeButton(o);
    w.update(DT, { click: { x: b.x, y: b.y } });
    assert.equal(o.hitsLeft, left);
    if (left) assert.ok(Math.hypot(o.x - from.x, o.y - from.y) > 80, '달아남');
  }
  assert.equal(o.state, 'exploding');
  advance(w, 0.7);
  assert.equal(w.overlays.length, 0);
});

test('idiot 창: 개수 제한, 계속 움직이며 게임 창 안에 있고, 창이 줄면 바로 따라 들어온다', () => {
  const w = overlayWorld();
  for (let i = 0; i < 6; i++) spawnIdiot(w);
  assert.equal(w.overlays.length, 3);
  const start = w.overlays.map((o) => ({ x: o.x, y: o.y }));
  for (let i = 0; i < 60 * 20; i++) {
    w.update(DT, {});
    for (const o of w.overlays) inside(w, o);
  }
  assert.ok(w.overlays.every((o, i) => Math.hypot(o.x - start[i].x, o.y - start[i].y) > 1));
  w.setBounds(244, 204);
  w.update(DT, {});
  for (const o of w.overlays) inside(w, o);
  const small = overlayWorld();
  small.setBounds(244, 204);
  for (let i = 0; i < 6; i++) spawnIdiot(small);
  assert.equal(small.overlays.length, 2);
});

test('승리와 게임오버에서 창형 객체를 정리한다', () => {
  for (const end of ['win', 'die']) {
    const w = stage4World({ boss: 2 });
    until(w, () => w.boss?.phaseName);
    spawnIdiot(w);
    spawnBomb(w, 'virus');
    w.player.invuln = 0;
    if (end === 'win') w.win();
    else w.damagePlayer(99, 'test', { force: true });
    assert.equal(w.overlays.length, 0, end);
  }
});

// ── 스테이지 4 난이도 ──
// 탄을 보지 않고 원을 그리며 정확히 조준하는 플레이어. 구간별 분당 피해와 화면 탄 수를 잰다.
function circleRun(difficulty, seed, stage, { power = 0 } = {}) {
  const w = createWorld({ difficulty, seed, content });
  w.startStage = stage;
  const seg = {};
  const timeouts = [];
  w.on('banner', (b) => { if (b.title === '시간 초과') timeouts.push('RANSOMWARE'); });
  for (let i = 0; i < 60 * 900 && w.state === 'playing' && (i < 5 || w.stageIndex === stage); i++) {
    const p = w.player;
    p.hp = p.maxHp;
    if (power && w.boss) p.power = power;
    const a = (w.t / 4) * Math.PI * 2;
    const to = openPortal(w) ?? { x: Math.cos(a) * 180, y: Math.sin(a) * 126 + 60 };
    const t = w.boss && !w.boss.hidden ? w.boss : w.enemies.find((e) => !e.dead && !e.hidden);
    const idiot = w.overlays.find((o) => o.kind === 'idiot' && o.state === 'open');
    const boss = w.boss;
    const before = w.stats.damageTaken;
    w.update(DT, {
      moveX: cl((to.x - p.x) / 40), moveY: cl((to.y - p.y) / 40), fire: true,
      aim: t ? { x: t.x, y: t.y, z: Math.max(60, t.z), target: t } : null,
      click: idiot && i % 45 === 0 ? closeButton(idiot) : null
    });
    if (boss && !boss.gauge && boss.data.state === 'fight' && boss.timeLeft < 0.05) timeouts.push(`${boss.name} P${boss.phase}`);
    const s = (seg[w.boss?.name ?? '웨이브'] ??= { hits: 0, frames: 0, bullets: 0, max: 0 });
    const n = w.bullets.filter((b) => b.z > 0).length;
    s.hits += w.stats.damageTaken - before;
    s.frames++;
    s.bullets += n;
    s.max = Math.max(s.max, n);
  }
  return { seg, timeouts };
}

function measure(difficulty, stage) {
  const total = {};
  for (const seed of [12345, 1, 2, 3]) {
    for (const [key, s] of Object.entries(circleRun(difficulty, seed, stage).seg)) {
      const a = (total[key] ??= { hits: 0, frames: 0, bullets: 0, max: 0 });
      a.hits += s.hits;
      a.frames += s.frames;
      a.bullets += s.bullets;
      a.max = Math.max(a.max, s.max);
    }
  }
  const sum = (k) => Object.values(total).reduce((n, s) => n + s[k], 0);
  return { seg: total, damage: sum('hits') / (sum('frames') / 3600) };
}

for (const [difficulty, floor, bullets, max] of [['normal', 7.5, [35, 60], 150], ['hard', 10.5, [45, 76], 220]]) {
  test(`스테이지 4 는 스테이지 3 보다 어렵다: ${difficulty}`, () => {
    const s3 = measure(difficulty, 2);
    const s4 = measure(difficulty, 3);
    assert.ok(s4.damage >= s3.damage, `분당 피해 S4 ${s4.damage.toFixed(1)} < S3 ${s3.damage.toFixed(1)}`);
    for (const [key, s] of Object.entries(s4.seg)) {
      const damage = s.hits / (s.frames / 3600);
      const avg = s.bullets / s.frames;
      assert.ok(damage >= floor, `${key} 분당 피해 ${damage.toFixed(1)}`);
      assert.ok(avg >= bullets[0] && avg <= bullets[1], `${key} 평균 탄 ${avg.toFixed(0)}`);
      assert.ok(s.max <= max, `${key} 최대 탄 ${s.max}`);
    }
  });
}

test('파워 3 으로도 스테이지 4 보스는 제한시간 안에 깨진다', () => {
  for (const seed of [12345, 1, 2, 3]) {
    assert.deepEqual(circleRun('normal', seed, 3, { power: 3 }).timeouts, [], `seed ${seed}`);
  }
});

test('랜섬웨어: 본체만 겨눠도 시간 안에 채우고, 파일을 노리면 훨씬 빠르다', () => {
  const fill = (seed, files) => {
    const w = stage4World({ seed, boss: 0 });
    let start = null;
    while (w.t < 400) {
      if (start === null && w.boss?.phaseName) {
        start = w.t;
        w.player.power = 3;
      }
      w.player.hp = w.player.maxHp;
      const t = (files && w.enemies.find((e) => !e.dead && e.type === 'cryptfile' && e.z < 900)) || w.boss;
      w.update(DT, {
        ...steer(w, { x: Math.sin(w.t * 1.3) * 200, y: 100 + Math.cos(w.t * 0.9) * 90 }),
        fire: true, aim: t && { x: t.x, y: t.y, z: t.z, target: t }
      });
      if (start !== null && ransomOf(w)?.state === 'paid') return w.t - start;
    }
    return Infinity;
  };
  const median = (files) => [1, 2, 3, 4, 5].map((s) => fill(s, files)).sort((a, b) => a - b)[2];
  const body = median(false);
  const hunting = median(true);
  assert.ok(body <= 90, `본체만 ${body.toFixed(0)}초`);
  assert.ok(hunting <= body * 0.85, `파일 ${hunting.toFixed(0)}초 / 본체 ${body.toFixed(0)}초`);
});

test('바이러스 구역에는 기존 몹도 섞여 나오고, 논리 폭탄의 대상이 함께 있다', () => {
  const w = stage4World();
  w.god = true;
  const types = new Set();
  const bombs = new Map(); // 폭탄 → 대상과 기존 몹이 함께 보인 적이 있는지
  const legacy = ['drone', 'charger', 'turret', 'splitter', 'splitlet', 'sniper', 'mine', 'shield'];
  while (w.state === 'playing' && w.t < 900) {
    const live = w.enemies.filter((e) => !e.invulnerable && e.z > 100);
    const bombed = new Set(w.overlays.filter((o) => o.kind === 'bomb').map((o) => o.targetType));
    const target = openPortal(w) ?? live.find((e) => !e.isBoss && !bombed.has(e.type)) ?? w.boss ?? { x: 0, y: 80 };
    w.update(DT, { ...steer(w, target), fire: true });
    if (w.zone !== 'virus' || w.boss) continue;
    for (const e of w.enemies) types.add(e.type);
    for (const o of w.overlays) {
      if (o.kind !== 'bomb') continue;
      const together = w.enemies.some((e) => e.type === o.targetType) && w.enemies.some((e) => legacy.includes(e.type));
      bombs.set(o.id, bombs.get(o.id) || together);
    }
  }
  for (const type of [...legacy, 'virus', 'worm', 'trojan']) assert.ok(types.has(type), type);
  assert.ok(bombs.size >= 4);
  assert.ok([...bombs.values()].every(Boolean), '대상 몹 없이 뜬 폭탄');
});

test('바이러스 구역의 보스 앞 웨이브는 구간마다 60~80초이고, 중간에 보급이 온다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 12345, content });
  w.startStage = 3;
  const sections = [];
  const themes = new Set();
  let current = null;
  const open = () => ({ sec: 0, life: 0, bomb: 0, power: 0 });
  const spawnItem = w.spawnItem;
  w.spawnItem = (kind, ...at) => {
    if (current && kind in current) current[kind]++;
    return spawnItem(kind, ...at);
  };
  w.on('music', ({ track }) => {
    if (track === 'virus') current = open();
    if (track === 'none' && current) { sections.push(current); current = null; }
  });
  w.on('banner', (b) => { if (current && b.style === 'spell') themes.add(b.title); });
  for (let i = 0; i < 60 * 900 && w.state === 'playing'; i++) {
    const p = w.player;
    p.hp = p.maxHp;
    const a = (w.t / 4) * Math.PI * 2;
    const to = openPortal(w) ?? { x: Math.cos(a) * 180, y: Math.sin(a) * 126 + 60 };
    const t = w.boss && !w.boss.hidden ? w.boss : w.enemies.find((e) => !e.dead && !e.hidden);
    const idiot = w.overlays.find((o) => o.kind === 'idiot' && o.state === 'open');
    w.update(DT, {
      moveX: cl((to.x - p.x) / 40), moveY: cl((to.y - p.y) / 40), fire: true,
      aim: t ? { x: t.x, y: t.y, z: Math.max(60, t.z), target: t } : null,
      click: idiot && i % 45 === 0 ? closeButton(idiot) : null
    });
    if (current && !w.boss) current.sec += DT;
  }
  assert.equal(w.state, 'clear');
  assert.equal(sections.length, 3);
  const lengths = sections.map((s) => Math.round(s.sec));
  for (const [i, s] of sections.entries()) {
    assert.ok(s.sec >= 58 && s.sec <= 82, `구간 ${i + 1} 길이 (${lengths})`);
    assert.ok(s.life >= 1 && s.power >= 1, `구간 ${i + 1} 보급`);
  }
  assert.ok(themes.size >= 9, `구간 연출 ${themes.size}`);
});
