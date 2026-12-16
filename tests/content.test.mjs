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
const NET_BOSSES = ['MULTITASK', 'Youtube', 'DDoS'];
const HW_BOSSES = ['CPU', 'GPU', 'POWER'];
const DB_BOSSES = ['DEADLOCK', 'BACKUP SERVER', 'DROP TABLE'];
// 구역은 두 개만 깨면 된다. 포탈은 순서대로 바이러스, 네트워크를 고르므로 그 둘과 최종 보스가 나온다.
const DISPLAY_BOSSES = ['MOSAIC', 'V-SYNC', 'GLASS'];
const ARCADE_BOSSES = ['CRANE', 'BEAT', 'JACKPOT'];
const ALL_BOSSES = ['GATEKEEPER', 'COMPRESSOR', 'ROOT', ...ZONE_BOSSES, ...NET_BOSSES, 'KERNEL', ...DISPLAY_BOSSES, ...ARCADE_BOSSES];
const ZONE_IDS = ['virus', 'network', 'hardware', 'database'];

// 계약에 있는 API 만 가진 최소 world. 판정은 하지 않고, 적은 일정 피해를 계속 받는다.
function mockWorld(difficulty, { dps = 40, small = false } = {}) {
  const bus = createEmitter();
  const w = {
    ...bus,
    rng: createRng(99), t: 0, diff: content.DIFFICULTIES[difficulty],
    bounds: small ? { halfW: 244, halfH: 204 } : { halfW: 444, halfH: 324 },
    state: 'playing', startStage: 0, stageIndex: 0, difficulty,
    player: { x: 0, y: 100, invuln: 0, dashLock: 0, bombLock: 0 },
    bullets: [], enemies: [], hazards: [], items: [], shots: [], boss: null,
    overlays: [], portals: [], click: null,
    timeScale: 1, bulletTime: 1, split: null,
    heatEnabled: false, wind: null, tilt: 0, darkness: 0,
    splitWindow(cut) { w.split = cut; },
    unsplit() { w.split = null; },
    damagePlayer() { return false; },
    query: null, erased: [], hudHidden: null,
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
      const keys = { line: ['x1', 'y1', 'x2', 'y2', 'width'], rect: ['x', 'y', 'w', 'h'] };
      for (const k of keys[h.shape] ?? ['x', 'y', 'r']) {
        assert.ok(Number.isFinite(h[k]), `hazard ${k}`);
      }
      // 쿼리의 삭제 칸(rect)은 문장을 읽는 시간이 예고다 (읽는 시간은 쿼리 공정성 테스트가 지킨다)
      assert.ok(h.shape === 'rect' || h.warn >= 0.8, `hazard warn too short: ${h.warn}`);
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

function run(w, limit = 4500) {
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
      assert.equal(seen.phases.size, 3 + 4 + 4 + 3 * 6 + 4 + 3 + 3 + 5 + 3 + 3 + 6); // 스테이지 1~3, 구역 둘, KERNEL, 스테이지 5(보스 3종), 스테이지 6(CRANE, BEAT, JACKPOT)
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
  later.lastStage = 4; // JACKPOT 은 제한시간이 없다(지쳤을 때 맞혀야 끝난다). 스테이지 5 의 GLASS 까지만 본다
  run(later, 4000);
  assert.equal(later.state, 'clear');
});

test('중간 스테이지 시작', () => {
  const w = mockWorld('normal');
  w.startStage = 2;
  const seen = run(w);
  assert.deepEqual([...seen.bosses], ['ROOT', ...ZONE_BOSSES, ...NET_BOSSES, 'KERNEL', ...DISPLAY_BOSSES, ...ARCADE_BOSSES]);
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
    while (w.state === 'playing' && w.t < 4500) {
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
    while (w.state === 'playing' && w.t < 4500) {
      const a = w.t * 1.6;
      const target = w.enemies.find((e) => !e.invulnerable && e.z > 100);
      const portal = openPortal(w);
      const tx = portal?.x ?? (w.t % 6 < 3 ? target?.x ?? 0 : Math.cos(a) * 180);
      const ty = portal?.y ?? (w.t % 6 < 3 ? target?.y ?? 80 : Math.sin(a) * 120);
      const scale = w.timeScale;
      w.update(DT, {
        moveX: Math.max(-1, Math.min(1, (tx - w.player.x) / 40)),
        moveY: Math.max(-1, Math.min(1, (ty - w.player.y) / 40)),
        fire: true
      });
      // 감속(timeScale)과 배속(bulletTime)이 걸리면 이번 프레임에 탄이 흐른 시간이 다르다
      const step = DT * scale * Math.max(0, w.bulletTime);
      for (const b of w.bullets) {
        const mark = marks.get(b);
        if (mark && b.prevZ > 0 && b.z <= 0) {
          const k = b.prevZ / (b.prevZ - b.z);
          const x = b.x - b.vx * step * (1 - k);
          const y = b.y - b.vy * step * (1 - k);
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
        const cap = key === 'waves' ? limit.waves + (stage === 3 ? 20 : 0) : limit.boss;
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
  w.lastStage = 3; // 스테이지 4(KERNEL)에서 끝낸다. 이어지는 스테이지 5 는 stage5.test.mjs
  w.startBoss = boss;
  return w;
}

// 스테이지 진행 없이 창형 객체만 갱신하는 실제 엔진
const overlayWorld = () => createWorld({
  difficulty: 'normal', seed: 11,
  content: { ...content, createDirector: (w) => ({ update: (dt) => updateOverlays(w, dt) }) }
});

test('스테이지 4: 터미널 → 포탈 → 두 구역 → 복귀 → 최종 보스 → clear', () => {
  const w = stage4World();
  w.god = true;
  const zones = [];
  const bosses = new Set();
  const musics = [];
  const kinds = new Set();
  let sawPortals = 0;
  let sawCleared = false;
  w.on('music', ({ track }) => musics.push(track));
  while (w.state === 'playing' && w.t < 3000) {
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
  assert.deepEqual(zones, ['terminal', 'virus', 'terminal', 'network', 'terminal']);
  assert.deepEqual([...bosses], [...ZONE_BOSSES, ...NET_BOSSES, 'KERNEL']);
  assert.deepEqual(w.finalAbsorb, ['hardware', 'database']);
  assert.deepEqual([...kinds].sort(), ['ad', 'bomb', 'idiot', 'query', 'ransom', 'video']);
  assert.equal(sawPortals, 4);
  assert.ok(sawCleared, '완료 표시');
  assert.equal(w.overlays.length, 0);
  assert.equal(w.player.dashLock, 0);
  assert.equal(w.player.bombLock, 0);
  for (const track of ['terminal', 'virus', 'network', 'boss', 'finalBoss']) assert.ok(musics.includes(track), track);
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

test('이미 깬 포탈은 피해 없이 튕겨 내고, 열린 포탈에 들어갈 때까지 다시 다가온다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 5, content });
  w.startStage = 3;
  w.lastStage = 3; // 스테이지 4(KERNEL)에서 끝낸다. 이어지는 스테이지 5 는 stage5.test.mjs
  w.checkpoint = { stage: 3, zone: null, bossIndex: 0, zonesCleared: ['network'] };
  const sounds = [];
  w.on('sfx', ({ name }) => sounds.push(name));
  w.god = true;
  until(w, () => w.portals.length === 4, () => ({ fire: true }));
  w.god = false;
  assert.deepEqual(w.portals.map((p) => p.locked), [false, false, false, false]);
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
const urgentBird = (w) => w.enemies
  .filter((e) => e.type === 'bird' && !e.dead && e.data.state === 'charge')
  .sort((a, b) => b.data.ct - a.data.ct)[0];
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
    const t = urgentBird(w) ?? (w.boss && !w.boss.hidden ? w.boss : w.enemies.find((e) => !e.dead && !e.hidden && !e.invulnerable));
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

for (const [difficulty, floor, bullets, max] of [['normal', 7.5, [33, 65], 160], ['hard', 9.5, [43, 80], 220]]) {
  test(`스테이지 4 는 스테이지 3 보다 어렵다: ${difficulty}`, () => {
    const s3 = measure(difficulty, 2);
    const s4 = measure(difficulty, 3);
    assert.ok(s4.damage >= s3.damage, `분당 피해 S4 ${s4.damage.toFixed(1)} < S3 ${s3.damage.toFixed(1)}`);
    for (const [key, s] of Object.entries(s4.seg)) {
      const damage = s.hits / (s.frames / 3600);
      const avg = s.bullets / s.frames;
      assert.ok(damage >= floor, `${key} 분당 피해 ${damage.toFixed(1)}`);
      assert.ok(avg >= (key === '웨이브' ? bullets[0] : 8) && avg <= bullets[1], `${key} 평균 탄 ${avg.toFixed(0)}`);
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

for (const zone of ZONE_IDS) test(`${zone} 구역의 보스 앞 웨이브는 구간마다 60~80초이고, 중간에 보급이 온다`, () => {
  const w = createWorld({ difficulty: 'normal', seed: 12345, content });
  w.startStage = 3;
  w.lastStage = 3; // 스테이지 4(KERNEL)에서 끝낸다. 이어지는 스테이지 5 는 stage5.test.mjs
  w.checkpoint = { stage: 3, zone, bossIndex: 0, zonesCleared: ZONE_IDS.filter((z) => z !== zone) };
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
    if (track === zone) current = open();
    if (track === 'none' && current) { sections.push(current); current = null; }
  });
  w.on('banner', (b) => { if (current && b.style === 'spell') themes.add(b.title); });
  for (let i = 0; i < 60 * 900 && w.state === 'playing'; i++) {
    const p = w.player;
    p.hp = p.maxHp;
    const a = (w.t / 4) * Math.PI * 2;
    const to = openPortal(w) ?? { x: Math.cos(a) * 180, y: Math.sin(a) * 126 + 60 };
    const t = w.boss && !w.boss.hidden ? w.boss : w.enemies.find((e) => !e.dead && !e.hidden && !e.invulnerable) ?? w.enemies.find((e) => !e.dead && !e.hidden);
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
  themes.delete('중간 저장');
  assert.ok(themes.size >= 9, `구간 연출 ${themes.size}`);
});

// ── 구역 2 「네트워크」 + 중간 저장 ──
const calm = (w) => {
  assert.equal(w.timeScale, 1, 'timeScale');
  assert.equal(w.bulletTime, 1, 'bulletTime');
  assert.equal(w.split, null, 'split');
  assert.ok(!w.splitPreview, 'splitPreview');
  assert.equal(w.heatEnabled, false, 'heatEnabled');
  assert.equal(w.wind, null, 'wind');
  assert.equal(w.tilt, 0, 'tilt');
  assert.equal(w.darkness, 0, 'darkness');
  assert.equal(w.player.confused ?? 0, 0, 'confused');
  assert.equal(w.query, null, 'query');
  assert.equal(w.erased.length, 0, 'erased');
  assert.equal(w.hudHidden, null, 'hudHidden');
};

function netWorld({ boss, difficulty = 'normal', seed = 5 } = {}) {
  const w = stage4World({ difficulty, seed, boss });
  w.startZone = 'network';
  return w;
}

// 보스를 세워 두고 원하는 페이즈에서 기다린다. 플레이어는 쓰러지지 않는다.
function toPhase(boss, phase) {
  const w = netWorld({ boss });
  w.god = true;
  until(w, () => w.boss?.phaseName);
  for (let p = 0; p < phase; p++) {
    w.damageEnemy(w.boss, 1e6);
    until(w, () => w.boss.phase === p + 1 && !w.boss.invulnerable, () => ({}), 10);
  }
  return w;
}

test('네트워크 먼저: 포탈로 들어가 두 구역을 깨고 최종 보스를 이겨야 승리한다', () => {
  const w = stage4World();
  w.god = true;
  const zones = [];
  const bosses = [];
  const kinds = new Set();
  let slowed = false;
  const pick = () => w.portals.find((o) => !o.locked && !o.cleared && o.id === 'network') ?? openPortal(w);
  while (w.state === 'playing' && w.t < 3000) {
    const live = w.enemies.filter((e) => !e.invulnerable && e.z > 100);
    const target = pick() ?? live.find((e) => !e.isBoss && e.type !== 'wormbody') ?? w.boss ?? { x: 0, y: 80 };
    w.update(DT, { ...steer(w, target), fire: true });
    if (zones.at(-1) !== w.zone) zones.push(w.zone);
    if (w.boss && !bosses.includes(w.boss.name)) bosses.push(w.boss.name);
    for (const o of w.overlays) kinds.add(o.kind);
    slowed ||= w.timeScale === 0.5;
    if (w.zone !== 'network') assert.equal(w.timeScale, 1, `${w.zone} 에서 감속`);
    if (w.boss?.type !== 'multitask') assert.equal(w.split, null);
    if (!['youtube', 'cpu'].includes(w.boss?.type)) assert.equal(w.bulletTime, 1);
    assert.ok(w.overlays.length <= 14, `창 ${w.overlays.length}`);
  }
  assert.equal(w.state, 'clear');
  assert.deepEqual(zones, ['terminal', 'network', 'terminal', 'virus', 'terminal']);
  assert.deepEqual(bosses, [...NET_BOSSES, ...ZONE_BOSSES, 'KERNEL']);
  assert.deepEqual([...kinds].sort(), ['ad', 'bomb', 'idiot', 'query', 'ransom', 'video']);
  assert.ok(slowed, '웜 감속');
  calm(w);
  assert.equal(w.overlays.length, 0);
});

test('웜이 있으면 네트워크 구역만 느려지고, 사라지면 즉시 돌아온다', () => {
  const w = netWorld();
  w.startBoss = undefined;
  w.checkpoint = { stage: 3, zone: 'network', bossIndex: 0, zonesCleared: [] };
  w.god = true;
  until(w, () => w.zone === 'network', () => ({}), 5);
  assert.equal(w.timeScale, 1);
  const worm = w.spawnEnemy('worm', { x: 0, y: 0, z: 600, seg: 0 });
  w.update(DT, {});
  assert.equal(w.timeScale, 0.5);
  const t = w.t;
  w.update(DT, {});
  assert.ok(Math.abs(w.t - t - DT / 2) < 1e-9, '전체 감속');
  worm.dead = true;
  w.update(DT, {});
  w.update(DT, {});
  assert.equal(w.timeScale, 1);
  w.spawnEnemy('worm', { x: 0, y: 0, z: 600, seg: 0 });
  w.update(DT, {});
  w.god = false;
  w.damagePlayer(99, 'test', { force: true });
  calm(w);
});

test('스팸: 2.5초마다 광고창, 최대 8개, 본체가 사라지면 함께 닫힌다', () => {
  const w = overlayWorld();
  w.god = true;
  const ads = () => w.overlays.filter((o) => o.kind === 'ad');
  const spawn = () => w.spawnEnemy('spam', { x: 0, y: 0, z: 1600, fx: 0.3, fy: 0 });
  const a = spawn();
  advance(w, 2.8);
  assert.equal(ads().length, 1);
  const at = { x: ads()[0].x, y: ads()[0].y };
  advance(w, 2.5);
  assert.equal(ads().length, 2);
  assert.deepEqual({ x: ads()[0].x, y: ads()[0].y }, at, '광고창은 움직이지 않는다');
  assert.equal(ads()[0].w, 230);
  const b = spawn();
  advance(w, 1.5);
  w.killEnemy(a);
  assert.ok(ads().every((o) => o.owner === b.data.id));
  spawn();
  spawn();
  advance(w, 15);
  assert.equal(ads().length, 8);
  for (const e of w.enemies) if (e.type === 'spam') e.dead = true; // 보스전 정리처럼
  w.update(DT, {});
  w.update(DT, {});
  assert.equal(ads().length, 0);
});

test('방화벽: 부수면 구멍이 열리고, 못 부숴도 대시로 지나갈 수 있다', async () => {
  const { firewallWall } = await import('../src/content/network.js');
  const fresh = () => {
    const w = overlayWorld();
    w.player.invuln = 0;
    w.player.x = 0;
    w.player.y = 0;
    return w;
  };
  // 1.5초 남짓 집중 사격하면 부서진다
  const w = fresh();
  w.player.power = 3;
  const guard = firewallWall(w);
  const plugs = () => w.bullets.filter((b) => b.plug).length;
  assert.ok(plugs() >= 1);
  const from = w.t;
  until(w, () => guard.dead, () => ({ fire: true, aim: { x: guard.x, y: guard.y, z: guard.z, target: guard } }), 4);
  assert.ok(guard.data.broken);
  assert.ok(w.t - from < 2.2, `${(w.t - from).toFixed(1)}초`);
  w.update(DT, {});
  assert.equal(plugs(), 0);

  // 안 부수면 구멍 자리에서 맞지만, 도착 순간의 대시는 통과한다
  for (const dash of [false, true]) {
    const v = fresh();
    const g = firewallWall(v);
    v.player.x = g.x;
    v.player.y = g.y;
    const hp = v.player.hp;
    for (let i = 0; i < 60 * 5; i++) {
      const soon = v.bullets.some((b) => b.z > 0 && b.z / -b.vz < 0.09);
      v.update(DT, { dashPressed: dash && soon });
    }
    assert.equal(v.player.hp, dash ? hp : hp - 1, dash ? '대시' : '정면');
    assert.ok(!g.data.broken);
  }
});

test('멀티태스크: 점선 2초 뒤에 그 선으로 갈라지고, 선에 겹친 적만 잘린다', () => {
  const w = toPhase(0, 0);
  const boss = w.boss;
  until(w, () => w.splitPreview, () => ({}), 20);
  const cut = { ...w.splitPreview };
  assert.equal(cut.warn, 2);
  assert.equal(w.split, null);
  assert.ok(Math.abs(cut.x ?? 0) <= w.bounds.halfW * 0.4 && Math.abs(cut.y ?? 0) <= w.bounds.halfH * 0.4);
  const onLine = w.spawnEnemy('drone', { x: 0, y: 0, z: 400, fx: 0, fy: 0 });
  const away = w.spawnEnemy('drone', { x: 0, y: 0, z: 400, fx: 0.9, fy: 0.9 });
  // 등장 연출이 끼지 않게 위치를 직접 잡는다
  for (const e of [onLine, away]) e.data.enter = 0;
  onLine.data.fx = ((cut.x ?? 300) * (1000 / 600)) / (w.bounds.halfW * 0.85);
  onLine.data.fy = ((cut.y ?? 250) * (1000 / 600)) / (w.bounds.halfH * 0.85);
  onLine.data.bob = 0;
  onLine.data.hz = 400;
  const from = w.t;
  until(w, () => w.split, () => ({}), 3);
  assert.ok(w.t - from >= 1.9);
  assert.deepEqual({ x: w.split.x, y: w.split.y, gap: w.split.gap }, { x: cut.x, y: cut.y, gap: 56 });
  assert.ok(onLine.dead, '선 위의 적');
  assert.ok(!away.dead && !boss.dead);
  until(w, () => !w.split, () => ({}), 20);
});

test('멀티태스크: 마지막 페이즈는 4조각', () => {
  const w = toPhase(0, 2);
  until(w, () => w.split, () => ({}), 30);
  assert.notEqual(w.split.x, null);
  assert.notEqual(w.split.y, null);
});

test('유튜브: 버퍼링과 되감기는 예고 뒤에 오고 반드시 1 로 돌아온다', () => {
  for (const [phase, value, state] of [[0, 0, 'buffering'], [1, -1, 'rewind']]) {
    const w = toPhase(1, phase);
    const video = () => w.overlays.find((o) => o.kind === 'video');
    until(w, () => video().state === state, () => ({}), 30);
    assert.equal(w.bulletTime, 1, '예고 중');
    const warned = w.t;
    until(w, () => w.bulletTime === value, () => ({}), 3);
    assert.ok(w.t - warned >= 0.9);
    const from = w.t;
    until(w, () => w.bulletTime === 1, () => ({}), 3);
    assert.ok(w.t - from <= 1.35);
    assert.equal(video().state, 'play');
  }
});

test('유튜브: 즐겨찾기 추가는 때리면 취소되고, 모이면 한꺼번에 재생한다', () => {
  const w = toPhase(1, 2);
  const video = () => w.overlays.find((o) => o.kind === 'video');
  until(w, () => video().state === 'adding', () => ({}), 30);
  w.damageEnemy(w.boss, 120);
  advance(w, 0.1);
  assert.equal(video().state, 'play');
  assert.equal(video().favorites.length, 0);
  until(w, () => video().favorites.length >= 1, () => ({}), 30);
  const banners = [];
  w.on('banner', (b) => banners.push(b.title));
  until(w, () => banners.includes('즐겨찾기 재생 ▶'), () => ({}), 40);
  until(w, () => video().favorites.length === 0, () => ({}), 15);
});

test('디도스: 봇은 바탕화면 창과 연동되고, 과부하 때만 느려진다', () => {
  const w = netWorld({ boss: 2 });
  w.god = true;
  const open = new Set();
  w.on('window', (c) => {
    if (c.action === 'satellite') open.add(c.id);
    if (c.action === 'closeSatellite') open.delete(c.id);
    if (c.action === 'closeAllSatellites') open.clear();
  });
  until(w, () => w.boss?.phaseName);
  advance(w, 4);
  const bots = w.enemies.filter((e) => e.type === 'bot');
  assert.equal(bots.length, 2);
  assert.equal(open.size, 2);
  w.killEnemy(bots[0]);
  assert.equal(open.size, 1);
  w.damageEnemy(w.boss, 1e6);
  assert.equal(open.size, 0);
  until(w, () => w.timeScale === 0.6, () => ({}), 40);
  until(w, () => w.timeScale === 1, () => ({}), 15);
});

test('모든 종료 경로에서 감속·되감기·분할·창을 원복한다', () => {
  const active = [
    ['분할', 0, 0, (w) => w.split],
    ['점선', 0, 0, (w) => w.splitPreview],
    ['버퍼링', 1, 0, (w) => w.bulletTime === 0],
    ['되감기', 1, 1, (w) => w.bulletTime < 0],
    ['과부하', 2, 1, (w) => w.timeScale === 0.6]
  ];
  const ends = {
    '페이즈 전환': (w) => w.damageEnemy(w.boss, 1e6),
    '보스 처치': (w) => {
      w.killEnemy(w.boss);
    },
    '게임오버': (w) => {
      w.god = false;
      w.damagePlayer(99, 'test', { force: true });
    },
    '승리': (w) => w.win()
  };
  for (const [name, boss, phase, cond] of active) {
    for (const [end, finish] of Object.entries(ends)) {
      const w = toPhase(boss, phase);
      until(w, () => cond(w), () => ({}), 60);
      finish(w);
      calm(w);
      assert.ok(!w.overlays.some((o) => o.kind === 'ad'), `${name}/${end}`);
      if (end !== '페이즈 전환') assert.ok(!w.overlays.some((o) => o.kind === 'video'), `${name}/${end} video`);
    }
  }
});

test('중간 저장: 스테이지 시작, 보스를 깰 때마다, 터미널 복귀에 보낸다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 7, content });
  w.startStage = 2;
  w.lastStage = 3;
  w.god = true;
  const saves = [];
  const banners = [];
  w.on('checkpoint', (c) => saves.push(c));
  w.on('banner', (b) => banners.push(b.title));
  while (w.state === 'playing' && w.t < 4500) {
    const t = openPortal(w) ?? w.boss ?? w.enemies.find((e) => !e.dead) ?? { x: 0, y: 80 };
    w.update(DT, { ...steer(w, t), fire: true });
  }
  assert.equal(w.state, 'clear');
  assert.deepEqual(saves.map((c) => [c.stage, c.zone, c.bossIndex, c.zonesCleared.join()]), [
    [2, null, 0, ''],
    [3, null, 0, ''],
    [3, 'virus', 1, ''], [3, 'virus', 2, ''],
    [3, null, 0, 'virus'],
    [3, 'network', 1, 'virus'], [3, 'network', 2, 'virus'],
    [3, 'final', 0, 'virus,network'], [3, 'final', 1, 'virus,network'], [3, 'final', 2, 'virus,network']
  ]);
  assert.ok(saves.every((c) => typeof c.label === 'string' && c.label));
  assert.equal(saves[5].label, '구역 「네트워크」 · 보스 2 앞');
  assert.equal(banners.filter((t) => t === '중간 저장').length, saves.length);
});

function resume(checkpoint) {
  const w = createWorld({ difficulty: 'normal', seed: 9, content });
  w.startStage = checkpoint.stage;
  if (checkpoint.stage <= 3) w.lastStage = 3; // KERNEL 에서 끝낸다(스테이지 5 는 stage5.test.mjs)
  w.checkpoint = checkpoint;
  w.restore(checkpoint);
  w.god = true;
  return w;
}

test('중간 저장에서 이어하기: 구역 중간이면 그 보스 앞 웨이브부터 끝까지', () => {
  const w = resume({ stage: 3, zone: 'network', bossIndex: 1, zonesCleared: ['virus'], score: 5000, power: 4, bombs: 4 });
  assert.equal(w.score, 5000);
  assert.equal(w.player.power, 4);
  const bosses = [];
  let waveTime = 0;
  const zones = [];
  while (w.state === 'playing' && w.t < 2000) {
    const t = openPortal(w) ?? w.boss ?? w.enemies.find((e) => !e.dead) ?? { x: 0, y: 80 };
    w.update(DT, { ...steer(w, t), fire: true });
    if (zones.at(-1) !== w.zone) zones.push(w.zone);
    if (w.boss && !bosses.includes(w.boss.name)) bosses.push(w.boss.name);
    if (!bosses.length) waveTime += DT;
  }
  assert.equal(w.state, 'clear');
  assert.deepEqual(bosses, ['Youtube', 'DDoS', 'KERNEL']);
  assert.ok(waveTime > 30, `보스 앞 웨이브 ${waveTime.toFixed(0)}초`);
  assert.deepEqual(zones, ['network', 'terminal']);
});

test('옛 저장(세 구역을 깬 터미널)은 구역을 더 고르지 않고 최종 보스로 간다', () => {
  const w = resume({ stage: 3, zone: null, bossIndex: 0, zonesCleared: ['virus', 'network', 'hardware'] });
  until(w, () => w.boss?.type === 'kernel', () => ({}), 40);
  assert.ok(w.portals.every((p) => p.cleared || p.cracked === 1), '고를 포탈은 없다');
  // 깨지 않은 구역(데이터베이스)이 먼저, 모자란 만큼은 깬 구역 앞에서부터
  assert.deepEqual(w.finalAbsorb, ['database', 'virus']);
});

test('최종 보스 앞 저장에서 이어하기: 구역 없이 곧바로 최종 보스, 이긴 뒤 clear', () => {
  const w = resume({ stage: 3, zone: 'final', bossIndex: 2, zonesCleared: ['virus', 'hardware'] });
  const saves = [];
  w.on('checkpoint', (c) => saves.push(c));
  until(w, () => w.boss?.type === 'kernel', () => ({}), 40);
  assert.deepEqual(w.finalAbsorb, ['network', 'database']);
  assert.equal(w.zone, 'terminal');
  while (w.state === 'playing' && w.t < 1500) {
    w.update(DT, { ...steer(w, w.boss ?? { x: 0, y: 80 }), fire: true });
  }
  assert.equal(w.state, 'clear');
  assert.equal(saves.length, 0, '이어하기에서 같은 저장을 또 보내지 않는다');
});

test('깨야 하는 구역은 둘이다: 둘 깨면 포탈이 더는 나오지 않는다', () => {
  const w = resume({ stage: 3, zone: null, bossIndex: 0, zonesCleared: ['database', 'hardware'] });
  until(w, () => w.boss?.type === 'kernel', () => ({}), 40);
  assert.ok(w.portals.every((p) => p.cleared || p.cracked === 1), '고를 포탈은 없다');
  assert.deepEqual(w.finalAbsorb, ['virus', 'network']);
});

test('중간 저장에서 이어하기: 터미널 복귀 지점과 이전 스테이지', () => {
  const w = resume({ stage: 3, zone: null, bossIndex: 0, zonesCleared: ['virus'] });
  until(w, () => w.portals.length === 4, () => ({}), 10);
  assert.ok(w.t < 5, '초반 몹은 건너뛴다');
  assert.deepEqual(w.portals.map((p) => p.cleared), [true, false, false, false]);

  const early = resume({ stage: 1, zone: null, bossIndex: 0, zonesCleared: [], power: 3 });
  advance(early, 1);
  assert.equal(early.stageIndex, 1);
  assert.equal(early.items.length, 0, '이어하기는 보충 아이템 없이 저장한 파워');
  assert.equal(early.player.power, 3);
});

// ── 네트워크 1차 개선: 광섬유, 트위터, 보스 규칙 ──
test('네트워크 구역은 바이러스 구역보다 확실히 어렵다', () => {
  const rate = (zone) => {
    let hits = 0;
    let frames = 0;
    for (const seed of [12345, 1, 2, 3]) {
      const w = createWorld({ difficulty: 'normal', seed, content });
      w.startStage = 3;
  w.lastStage = 3; // 스테이지 4(KERNEL)에서 끝낸다. 이어지는 스테이지 5 는 stage5.test.mjs
      w.checkpoint = { stage: 3, zone, bossIndex: 0, zonesCleared: ZONE_IDS.filter((z) => z !== zone) };
      for (let i = 0; i < 60 * 900 && w.state === 'playing'; i++) {
        const p = w.player;
        p.hp = p.maxHp;
        const a = (w.t / 4) * Math.PI * 2;
        const t = urgentBird(w) ?? (w.boss && !w.boss.hidden ? w.boss : w.enemies.find((e) => !e.dead && !e.hidden && !e.invulnerable));
        const idiot = w.overlays.find((o) => o.kind === 'idiot' && o.state === 'open');
        const before = w.stats.damageTaken;
        w.update(DT, {
          moveX: cl((Math.cos(a) * 180 - p.x) / 40), moveY: cl((Math.sin(a) * 126 + 60 - p.y) / 40), fire: true,
          aim: t ? { x: t.x, y: t.y, z: Math.max(60, t.z), target: t } : null,
          click: idiot && i % 45 === 0 ? closeButton(idiot) : null
        });
        hits += w.stats.damageTaken - before;
        frames++;
      }
    }
    return hits / (frames / 3600);
  };
  const virus = rate('virus');
  const network = rate('network');
  assert.ok(network >= 11 && network <= 14, `네트워크 ${network.toFixed(1)}`);
  assert.ok(network >= virus * 1.08, `네트워크 ${network.toFixed(1)} / 바이러스 ${virus.toFixed(1)}`);
});

const quietWorld = (difficulty = 'normal', seed = 11) => createWorld({
  difficulty, seed, content: { ...content, createDirector: (w) => ({ update: (dt) => updateOverlays(w, dt) }) }
});

test('광섬유: 아래나 위에서 예고 뒤에 들어와 지그재그로 가로지른다', async () => {
  const { spawnFiber } = await import('../src/content/network.js');
  for (const dir of ['up', 'down']) {
    const w = quietWorld();
    w.player.x = 0;
    w.player.y = 0;
    const f = spawnFiber(w, { dir });
    assert.equal(f.z, 120);
    assert.equal(f.data.dir, dir);
    assert.ok(f.data.warn > 0.9 && f.data.path.length >= 5);
    assert.ok(dir === 'up' ? f.y > w.bounds.halfH : f.y < -w.bounds.halfH, '화면 밖에서 시작');
    const xs = f.data.path.map((p) => p.x);
    assert.ok(xs.every((x, i) => !i || Math.sign(x - xs[i - 1]) !== Math.sign(xs[i - 1] - (xs[i - 2] ?? x + xs[0] - xs[1]))), '지그재그');
    const from = { x: f.x, y: f.y };
    advance(w, 0.9);
    assert.deepEqual({ x: f.x, y: f.y }, from, '예고 중에는 멈춰 있다');
    assert.equal(w.damageEnemy(f, 1), false);
    advance(w, 0.5);
    assert.ok(dir === 'up' ? f.y < from.y : f.y > from.y);
    assert.equal(w.damageEnemy(f, 1), true);
    until(w, () => f.dead, () => ({}), 8);
  }
});

test('광섬유: 몸에 닿으면 피해, 비켜서면 안 맞고, 조준해 쏘면 부서진다', async () => {
  const { spawnFiber } = await import('../src/content/network.js');
  const run = (dodge) => {
    const w = quietWorld();
    w.player.x = 0;
    w.player.y = 0;
    w.player.invuln = 0;
    const f = spawnFiber(w, { dir: 'up' });
    let contact = 0;
    w.on('fx', (e) => { if (e.kind === 'playerHit' && e.source === 'fiber') contact++; });
    until(w, () => f.dead, () => (dodge ? { moveX: 1 } : {}), 8);
    return contact;
  };
  assert.ok(run(false) >= 1);
  assert.equal(run(true), 0);
  const w = quietWorld();
  const f = spawnFiber(w, { dir: 'down' });
  until(w, () => f.dead, () => ({ fire: true, aim: { x: f.x, y: f.y, z: f.z, target: f } }), 5);
  assert.ok(f.hp <= 0, '사격으로 파괴');
});

test('트위터: 이동과 대시로는 못 피하고, 무적인 동안에는 기다렸다 덮친다', async () => {
  const { spawnFlock } = await import('../src/content/network.js');
  for (const [difficulty, n] of [['easy', 7], ['normal', 11], ['hard', 14]]) {
    const w = quietWorld(difficulty);
    w.player.hp = w.player.maxHp = 99;
    const birds = spawnFlock(w);
    assert.equal(birds.length, n);
    assert.ok(birds.every((b) => b.data.state === 'flock'));
    let waited = false;
    for (let i = 0; i < 60 * 60 && birds.some((b) => !b.dead); i++) {
      w.update(DT, { moveX: Math.sin(w.t * 3), moveY: Math.cos(w.t * 2), dashPressed: i % 70 === 0 });
      waited ||= w.player.invuln > 0 && birds.some((b) => !b.dead && b.data.state === 'charge' && b.data.ct > 1.5 && b.z >= 119);
    }
    assert.ok(waited, '무적 중 대기');
    assert.equal(w.stats.damageTaken, n, `${difficulty}: 모두 맞는다`);
  }
});

test('트위터: 한 번의 사격에 죽고, 폭탄으로도 없어진다', async () => {
  const { spawnFlock } = await import('../src/content/network.js');
  const w = quietWorld();
  const birds = spawnFlock(w);
  w.damageEnemy(birds[0], 1);
  assert.ok(birds[0].dead);
  advance(w, 1.5);
  w.update(DT, { bombPressed: true });
  assert.ok(birds.every((b) => b.dead));
});

test('트위터: 커서 속도와 반응 지연이 있어도 조준을 옮기면 모두 막고, 안 겨누면 맞는다', async () => {
  const { spawnFlock } = await import('../src/content/network.js');
  const { aimFromScreen } = await import('../src/core/aim.js');
  const { project } = await import('../src/core/shared.js');
  const run = (difficulty, seed, { speed, delay }) => {
    const w = quietWorld(difficulty, seed);
    w.player.invuln = 0;
    w.player.hp = w.player.maxHp = 99;
    const birds = spawnFlock(w);
    const seen = new Map();
    let cx = 480;
    let cy = 360;
    let prev = null;
    for (let i = 0; i < 60 * 40 && birds.some((b) => !b.dead); i++) {
      for (const b of birds) if (b.data.state === 'charge' && !seen.has(b)) seen.set(b, w.t);
      const next = birds.filter((b) => !b.dead && seen.has(b) && w.t - seen.get(b) >= delay).sort((a, b) => b.data.ct - a.data.ct)[0];
      if (next) {
        const q = project(next.x, next.y, next.z, { cx: 480, cy: 360, camX: w.player.x * 0.12, camY: w.player.y * 0.12 });
        const d = Math.hypot(q.x - cx, q.y - cy);
        const k = Math.min(1, (speed * DT) / (d || 1));
        cx += (q.x - cx) * k;
        cy += (q.y - cy) * k;
      }
      const aim = aimFromScreen(w, cx, cy, 960, 720, prev);
      prev = aim.target;
      w.update(DT, { fire: true, aim, moveX: seed % 2 ? 0 : Math.sin(w.t * 1.7) });
    }
    return w.stats.damageTaken;
  };
  let idle = 0;
  for (const difficulty of DIFFS) {
    for (const seed of [1, 2, 3, 4]) {
      assert.equal(run(difficulty, seed, { speed: 800, delay: 0.4 }), 0, `${difficulty} seed ${seed}`);
      idle += run(difficulty, seed, { speed: 0, delay: 99 });
    }
  }
  assert.ok(idle >= 8, `안 겨누면 맞아야 한다 (${idle})`);
});

test('트위터가 돌격하는 동안에는 추적 공격을 쉰다', async () => {
  const { huntClear } = await import('../src/content/patterns.js');
  const { spawnFlock } = await import('../src/content/network.js');
  const w = quietWorld();
  const birds = spawnFlock(w);
  assert.ok(huntClear(w, 'cage'));
  until(w, () => birds.some((b) => b.data.state === 'charge'), () => ({}), 5);
  assert.ok(!huntClear(w, 'cage') && !huntClear(w, 'strike'));
});

test('멀티태스크: 연달아 분열하며 세로·가로·4분할이 이어진다', () => {
  const w = toPhase(0, 1);
  const seen = [];
  let last = null;
  w.on('sfx', () => {});
  for (let i = 0; i < 60 * 40; i++) {
    w.boss.timeLeft = 40;
    w.update(DT, {});
    if (w.split && w.split !== last) seen.push(`${w.split.x === null ? '' : 'x'}${w.split.y === null ? '' : 'y'}`);
    last = w.split;
  }
  assert.deepEqual(seen.slice(0, 3), ['y', 'x', 'xy']);
  assert.ok(seen.length >= 4, `40초에 ${seen.length}회`);
});

test('유튜브: 2배속은 예고 뒤에 오고 원래 속도로 돌아온다', () => {
  const w = toPhase(1, 1);
  until(w, () => w.bulletTime === 2, () => ({}), 40);
  const from = w.t;
  until(w, () => w.bulletTime === 1, () => ({}), 6);
  assert.ok(w.t - from <= 3.2);
  until(w, () => w.bulletTime === 2, () => ({}), 80);
  w.damageEnemy(w.boss, 1e6);
  calm(w);
});

test('디도스: 살아 있는 봇이 본체를 지킨다', () => {
  const w = toPhase(2, 0);
  advance(w, 4);
  const bots = () => w.enemies.filter((e) => e.type === 'bot' && !e.dead);
  assert.equal(bots().length, 2);
  const hit = () => {
    const before = w.boss.hp;
    w.damageEnemy(w.boss, 10);
    return before - w.boss.hp;
  };
  const guarded = hit();
  for (const b of bots()) w.killEnemy(b);
  const open = hit();
  assert.ok(guarded < open - 2, `${guarded} / ${open}`);
  assert.ok(Math.abs(open - 10) < 1e-9);
});

// ── 구역 3 「하드웨어」 ──
function hwPhase(boss, phase) {
  const w = stage4World({ boss });
  w.startZone = 'hardware';
  w.god = true;
  until(w, () => w.boss?.phaseName);
  for (let p = 0; p < phase; p++) {
    w.damageEnemy(w.boss, 1e6);
    until(w, () => w.boss.phase === p + 1 && !w.boss.invulnerable, () => ({}), 10);
  }
  return w;
}

// 진행 없이 전역 효과만 갱신하는 하드웨어 구역
const hwWorld = async () => {
  const { updateAmbient } = await import('../src/content/effects.js');
  const w = createWorld({
    difficulty: 'normal', seed: 4,
    content: { ...content, createDirector: (world) => ({ update: (dt) => updateAmbient(world, dt) }) }
  });
  w.zone = 'hardware';
  w.update(DT, {});
  return w;
};

test('과열: 하드웨어 구역 안에서만 켜진다', async () => {
  const w = await hwWorld();
  assert.equal(w.heatEnabled, true);
  advance(w, 4.2, { fire: true });
  assert.ok(w.player.overheat > 0, '과열');
  w.zone = 'terminal';
  w.update(DT, {});
  w.update(DT, { fire: true });
  assert.equal(w.heatEnabled, false);
  assert.equal(w.player.overheat, 0);
});

test('쿨링 팬: 예고 뒤 바람이 나와 탄을 밀고 총을 식힌다. 부수면 멎는다', async () => {
  const w = await hwWorld();
  w.player.x = 0;
  const fan = w.spawnEnemy('fan', { x: 0, y: 0, z: 1600, fx: -0.7, fy: 0 });
  advance(w, 1.9);
  assert.equal(w.wind, null, '예고 중');
  advance(w, 1.0);
  assert.equal(w.wind.length, 1);
  assert.equal(w.wind[0].band, w.player.y < 0 ? -1 : 1, '플레이어가 있던 절반');
  assert.ok(w.wind[0].x >= 220 && Math.hypot(w.wind[0].x, w.wind[0].y) <= 300);
  const x = w.player.x;
  w.player.heat = 0.8;
  const bullet = w.spawnBullet({ x: 0, y: 200, z: 1500, vz: -300 });
  const near = w.spawnBullet({ x: 0, y: 200, z: 150, vz: -300 });
  advance(w, 0.4);
  assert.ok(w.player.x > x + 20, '플레이어를 민다');
  assert.ok(w.player.heat < 0.4, '식는다');
  assert.ok(bullet.vx > 0, '탄을 민다');
  assert.equal(near.vx, 0, '착탄 표시가 뜬 탄은 그대로');
  w.killEnemy(fan);
  advance(w, 0.1);
  assert.equal(w.wind, null);
  assert.equal(bullet.vx, 0);
});

test('배터리: 터지면 주변에 전기 장판', async () => {
  const w = await hwWorld();
  const battery = w.spawnEnemy('battery', { x: 0, y: 0, z: 1600, fx: 0.3, fy: 0 });
  advance(w, 2);
  w.killEnemy(battery);
  assert.equal(w.hazards.length, 4);
  assert.ok(w.hazards.every((h) => h.warn >= 0.9));
});

test('USB: 한 번에 안 꽂히고, 뒤집혀서 다시 돌진한다', async () => {
  let thirds = 0;
  const w = await hwWorld();
  w.god = true;
  for (let i = 0; i < 12; i++) {
    const usb = w.spawnEnemy('usb', { x: 0, y: 0, z: 1600, fx: 0.4, fy: -0.2 });
    const states = [];
    let minZ = Infinity;
    until(w, () => usb.dead, () => {
      if (states.at(-1) !== usb.data.state) states.push(usb.data.state);
      if (usb.data.state === 'try') minZ = Math.min(minZ, usb.z);
      return {};
    }, 15);
    assert.ok(minZ > 200, '헛돌진은 닿지 않는다');
    assert.deepEqual(states.slice(0, 4), ['wait', 'try', 'flip', states[3]]);
    assert.equal(states.at(-1), 'plug');
    thirds += usb.data.tries === 3 ? 1 : 0;
  }
  assert.ok(thirds > 0 && thirds < 12);
});

test('CPU: 코어 4개가 본체를 지키고, 클럭 상승은 예고 뒤 잠깐', () => {
  const w = hwPhase(0, 0);
  advance(w, 2);
  const cores = () => w.enemies.filter((e) => e.type === 'cpucore' && !e.dead);
  assert.deepEqual(cores().map((c) => c.data.name), ['ALU', 'FPU', 'CACHE', 'I/O']);
  const hit = () => {
    const before = w.boss.hp;
    w.damageEnemy(w.boss, 10);
    return before - w.boss.hp;
  };
  assert.ok(hit() < 7);
  for (const c of cores()) w.killEnemy(c);
  assert.ok(Math.abs(hit() - 10) < 1e-9);
  const v = hwPhase(0, 1);
  const warned = [];
  v.on('banner', (b) => warned.push(b.title));
  until(v, () => v.bulletTime > 1, () => ({}), 30);
  assert.ok(warned.includes('클럭 상승'));
  const from = v.t;
  until(v, () => v.bulletTime === 1, () => ({}), 6);
  assert.ok(v.t - from < 3.5);
});

test('GPU: 예고 뒤 천천히 기울고 0 으로 돌아온다', () => {
  for (const phase of [0, 2]) {
    const w = hwPhase(1, phase);
    const warned = [];
    w.on('banner', (b) => warned.push(w.tilt));
    let prev = w.tilt;
    let most = 0;
    let back = false;
    for (let i = 0; i < 60 * 25; i++) {
      w.boss.timeLeft = 40;
      w.update(DT, {});
      const step = Math.abs(w.tilt - prev);
      // 한 바퀴를 마치면 2π → 0 (같은 각도)
      if (step < 6) assert.ok(step <= 0.6 * DT + 1e-9, `회전 속도 ${(step / DT).toFixed(2)}`);
      most = Math.max(most, Math.abs(w.tilt));
      back ||= most > 0.3 && w.tilt === 0;
      prev = w.tilt;
    }
    assert.ok(most > (phase ? 6 : 0.3), `최대 ${most.toFixed(2)}`);
    assert.ok(back, '원위치');
  }
});

test('전원: 어둠은 서서히 오고 최대 1, 보스가 쓰러지면 0', () => {
  const w = hwPhase(2, 0);
  const a = w.darkness;
  w.update(DT, {});
  assert.ok(w.darkness - a <= 0.61 * DT);
  advance(w, 2);
  assert.ok(Math.abs(w.darkness - 0.7) < 1e-9);
  const v = hwPhase(2, 2);
  let most = 0;
  for (let i = 0; i < 60 * 15; i++) {
    v.boss.timeLeft = 40;
    v.update(DT, {});
    most = Math.max(most, v.darkness);
  }
  assert.ok(most > 0.99 && most <= 1);
  v.killEnemy(v.boss);
  calm(v);
});

test('하드웨어: 모든 종료 경로에서 과열·바람·기울기·어둠·클럭을 원복한다', () => {
  const fanOn = (w) => {
    if (!w.enemies.some((e) => e.type === 'fan' && !e.dead)) w.spawnEnemy('fan', { x: 0, y: 0, z: 1600, fx: -0.7, fy: 0 });
    return !!w.wind;
  };
  const active = [
    ['과열', 0, 0, (w) => w.heatEnabled && w.player.heat > 0.3],
    ['바람', 0, 0, fanOn],
    ['클럭', 0, 1, (w) => w.bulletTime > 1],
    ['기울기', 1, 0, (w) => Math.abs(w.tilt) > 0.2],
    ['어둠', 2, 0, (w) => w.darkness > 0.5]
  ];
  const ends = {
    '페이즈 전환': (w) => w.damageEnemy(w.boss, 1e6),
    '보스 처치': (w) => w.killEnemy(w.boss),
    '게임오버': (w) => {
      w.god = false;
      w.damagePlayer(99, 'test', { force: true });
    },
    '승리': (w) => w.win()
  };
  for (const [name, boss, phase, cond] of active) {
    for (const [end, finish] of Object.entries(ends)) {
      const w = hwPhase(boss, phase);
      until(w, () => cond(w), () => ({ fire: true }), 60);
      finish(w);
      assert.doesNotThrow(() => calm(w), `${name}/${end}`);
    }
  }
});

// ── 구역 4 「데이터베이스」 ──
function dbPhase(boss, phase) {
  const w = stage4World({ boss });
  w.startZone = 'database';
  w.god = true;
  until(w, () => w.boss?.phaseName);
  for (let p = 0; p < phase; p++) {
    w.damageEnemy(w.boss, 1e6);
    until(w, () => w.boss.phase === p + 1 && !w.boss.invulnerable, () => ({}), 10);
  }
  return w;
}

// 진행 없이 몹만 움직이는 데이터베이스 구역
const dbWorld = (difficulty = 'normal', seed = 4) => {
  const w = createWorld({ difficulty, seed, content: { ...content, createDirector: () => ({ update() {} }) } });
  w.zone = 'database';
  return w;
};

// 문장만 읽고 삭제될 칸을 고른다
function readQuery(q) {
  const body = q.text.replace(/^DELETE WHERE /, '');
  assert.notEqual(body, q.text, q.text);
  const join = body.includes(' OR ') ? 'some' : 'every';
  const terms = body.split(/ (?:AND|OR) /).map((term) => {
    const m = term.match(/^(NOT )?(색|행|열) = (\S+)$/);
    assert.ok(m, term);
    const [, not, key, value] = m;
    return (c) => (key === '색' ? c.color === value : (key === '행' ? c.row : c.col) === Number(value)) !== !!not;
  });
  return q.cells.filter((c) => terms[join]((t) => t(c)));
}

const area = (o) => `${o.x.toFixed(2)},${o.y.toFixed(2)},${o.w.toFixed(2)},${o.h.toFixed(2)}`;

test('쿼리 공정성: 문장대로만 삭제되고, 안전한 칸이 있고, 읽을 시간이 2초 넘는다', async () => {
  const { queryRound } = await import('../src/content/query.js');
  const { createScript } = await import('../src/content/script.js');
  const shapes = new Set();
  for (const difficulty of DIFFS) {
    for (const level of [1, 2, 3]) {
      for (let seed = 1; seed <= 40; seed++) {
        const w = dbWorld(difficulty, seed);
        if (seed % 2) w.setBounds(244, 204);
        w.player.x = ((seed % 5) - 2) * 80;
        const script = createScript(queryRound(w, level));
        const step = () => {
          script.update(DT);
          w.update(DT, {});
        };
        step();
        step();
        const q = w.query;
        assert.ok(q?.text && q.left > 0 && q.total >= q.left);
        shapes.add(q.text.replace(/[0-9]|빨강|파랑|노랑/g, '_'));
        const want = readQuery(q);
        assert.ok(want.length > 0 && want.length < q.cells.length, `안전한 칸 없음: ${q.text}`);
        // 칸들은 이동 가능 영역을 정확히 덮는다
        const total = q.cells.reduce((n, c) => n + c.w * c.h, 0);
        assert.ok(Math.abs(total - w.bounds.halfW * w.bounds.halfH * 4) < 1);
        assert.equal(w.hazards.length, 0, '처음에는 표만 보인다');
        const from = w.t;
        while (!w.hazards.length) step();
        assert.deepEqual(w.hazards.map(area).sort(), want.map(area).sort(), q.text);
        const safe = q.cells.find((c) => !want.includes(c));
        Object.assign(w.player, { x: safe.x, y: safe.y, vx: 0, vy: 0, invuln: 0 });
        while (!w.hazards.some((h) => h.firing)) step();
        assert.ok(w.t - from >= 2, `읽을 시간 ${(w.t - from).toFixed(2)}`);
        for (let i = 0; i < 30; i++) step();
        assert.equal(w.stats.damageTaken, 0, q.text);
        assert.equal(w.query, null);
      }
    }
  }
  assert.ok(shapes.size >= 10, `문장 종류 ${shapes.size}`);
  assert.ok([...shapes].some((s) => s.includes('AND')) && [...shapes].some((s) => s.includes('NOT')));
});

test('쿼리가 떠 있는 동안에는 다른 장판이 생기지 않는다 (웨이브와 보스 전부)', () => {
  const w = createWorld({ difficulty: 'hard', seed: 21, content });
  w.startStage = 3;
  w.lastStage = 3; // 스테이지 4(KERNEL)에서 끝낸다. 이어지는 스테이지 5 는 stage5.test.mjs
  w.checkpoint = { stage: 3, zone: 'database', bossIndex: 0, zonesCleared: ['virus', 'network', 'hardware'] };
  w.god = true;
  let queries = 0;
  let last = null;
  while (w.state === 'playing' && w.t < 900) {
    const t = w.boss ?? w.enemies.find((e) => !e.dead) ?? { x: 0, y: 80 };
    w.update(DT, { ...steer(w, t), fire: true });
    if (!w.query) continue;
    if (w.query !== last) queries++;
    last = w.query;
    assert.ok(w.hazards.every((h) => h.shape === 'rect'), `쿼리 중 다른 장판 (${w.boss?.name ?? '웨이브'})`);
  }
  assert.equal(w.state, 'clear');
  assert.ok(queries >= 12, `쿼리 ${queries}`);
});

test('중복 데이터: 하나만 없애면 되살아나고, 둘 다 없애면 끝', () => {
  const w = dbWorld();
  const a = w.spawnEnemy('dupe', { x: 0, y: 0, z: 1600, fx: 0.4, fy: 0 });
  const b = a.data.pair;
  assert.equal(b.data.pair, a);
  advance(w, 2);
  assert.ok(Math.abs(a.x + b.x) < 60, '대칭');
  w.killEnemy(a);
  advance(w, 3.2);
  const back = b.data.pair;
  assert.ok(back !== a && !back.dead, '부활');
  assert.equal(back.data.pair, b);
  w.killEnemy(b);
  w.killEnemy(back);
  advance(w, 4);
  assert.ok(!w.enemies.some((e) => e.type === 'dupe'));
});

test('인덱스: 지나온 자리를 한꺼번에 친다. NULL: 조준이 닿으면 드러난다', () => {
  const w = dbWorld();
  w.god = true;
  const index = w.spawnEnemy('index', { x: 0, y: 0, z: 1600, fx: 0, fy: -0.4 });
  const path = [];
  until(w, () => w.hazards.length >= 4, () => {
    path.push({ x: w.player.x, y: w.player.y });
    return { moveX: Math.sin(w.t * 1.5), moveY: Math.cos(w.t * 1.5) };
  }, 10);
  assert.ok(w.hazards.every((h) => h.warn >= 0.9));
  const visited = w.hazards.filter((h) => path.some((p) => Math.hypot(p.x - h.x, p.y - h.y) < 1));
  assert.ok(visited.length >= 3, `지나온 자리 ${visited.length}`);
  w.killEnemy(index);

  const ghost = w.spawnEnemy('nullobj', { x: 0, y: 0, z: 1600, fx: 0.5, fy: 0 });
  advance(w, 2);
  assert.equal(ghost.data.reveal, 0);
  advance(w, 0.5, { aim: { x: ghost.x, y: ghost.y, z: ghost.z, target: ghost } });
  assert.equal(ghost.data.reveal, 1);
  advance(w, 2);
  assert.equal(ghost.data.reveal, 0);
});

test('SQL 인젝션: 주사기에 맞으면 3초간 좌우 반전, 쏘면 떨어진다', () => {
  const w = dbWorld();
  w.spawnEnemy('injector', { x: 0, y: 0, z: 1600, fx: 0.6, fy: -0.3 });
  const syringe = () => w.enemies.find((e) => e.type === 'syringe' && !e.dead);
  until(w, () => syringe(), () => ({}), 10);
  assert.equal(w.player.confused, 0);
  until(w, () => w.player.confused > 0, () => ({}), 4);
  assert.ok(w.player.confused > 2.5 && w.player.confused <= 3);
  assert.equal(w.stats.damageTaken, 0, '주사기 자체는 피해가 없다');
  const x = w.player.x;
  advance(w, 0.3, { moveX: 1 });
  assert.ok(w.player.x < x, '반대로 움직인다');
  advance(w, 3);
  assert.equal(w.player.confused, 0);
  until(w, () => syringe(), () => ({}), 10);
  const s = syringe();
  w.damageEnemy(s, 20);
  assert.ok(s.dead);
});

test('데드락: 한쪽만 때리면 회복하고, 번갈아 때리면 깎인다. 위성 창 2개', () => {
  const w = stage4World({ boss: 0 });
  w.startZone = 'database';
  w.god = true;
  const win = trackWindow(w);
  until(w, () => w.boss?.phaseName);
  advance(w, 2);
  assert.equal(win.satellites.size, 2);
  const boss = w.boss;
  const twin = w.enemies.find((e) => e.type === 'deadtwin');
  assert.ok(Math.abs(boss.x - twin.x) > 250, '떨어져 있다');
  assert.equal(twin.sprite, 'boss_deadlock');
  const hit = (e, n = 10) => {
    advance(w, 1);
    const before = boss.hp;
    w.damageEnemy(e, n);
    return before - boss.hp;
  };
  assert.ok(hit(boss) > 0 && hit(twin) > 0 && hit(boss) > 0);
  for (let i = 0; i < 12; i++) hit(boss);
  assert.ok(boss.data.locked);
  assert.ok(hit(boss) < 0, '회복');
  assert.ok(hit(twin) > 0, '반대쪽은 통한다');
  assert.ok(!boss.data.locked);
  w.killEnemy(boss);
  advance(w, 0.1);
  assert.ok(!w.enemies.some((e) => e.type === 'deadtwin'));
  assert.equal(win.satellites.size, 0);
});

test('백업 서버: 저장 장치를 두면 백업 시점으로 복원하고, 부수면 막는다', () => {
  for (const destroy of [false, true]) {
    const w = dbPhase(1, 0);
    const win = trackWindow(w);
    const disk = () => w.enemies.find((e) => e.type === 'backupdisk' && !e.dead);
    until(w, () => disk(), () => ({}), 10);
    const d = disk();
    const snapshot = d.data.snapshot;
    assert.equal(win.satellites.size, 1);
    advance(w, 2);
    w.damageEnemy(w.boss, 30);
    const low = w.boss.hp;
    assert.ok(low < snapshot);
    if (destroy) w.killEnemy(d);
    advance(w, 7);
    assert.equal(w.boss.hp, destroy ? low : snapshot);
    assert.equal(win.satellites.size, 0);
    // 복원 뒤에도 피해 상한 계산이 맞는다
    const before = w.boss.hp;
    w.damageEnemy(w.boss, 10);
    assert.ok(Math.abs(before - w.boss.hp - 10) < 1e-9);
  }
});

test('DROP TABLE: 가장자리와 HUD 를 지우고, 피해를 주면 돌아온다', () => {
  const w = dbPhase(2, 2);
  until(w, () => w.erased.length >= 3 && w.hudHidden, () => {
    w.boss.timeLeft = 60;
    return {};
  }, 40);
  const { halfW, halfH } = w.bounds;
  for (const r of w.erased) {
    const covers = r.x < halfW && r.x + r.w > -halfW && r.y < halfH && r.y + r.h > -halfH;
    assert.ok(!covers, `이동 영역을 가린다: ${area(r)}`);
  }
  const first = w.boss.data.drops[0];
  const count = () => w.erased.length + Object.values(w.hudHidden ?? {}).filter(Boolean).length;
  assert.equal(count(), w.boss.data.drops.length);
  for (let i = 0; i < 3; i++) {
    advance(w, 1.5);
    w.damageEnemy(w.boss, w.boss.maxHp * 0.05);
  }
  w.update(DT, {});
  assert.ok(!w.boss.data.drops.includes(first), '되돌아옴');
  assert.equal(count(), w.boss.data.drops.length);
});

test('DROP DATABASE: 시간 안에 못 끝내면 크게 잃는다', () => {
  const w = dbPhase(2, 2);
  w.boss.timeLeft = 0.1;
  w.god = false;
  w.player.hp = 5;
  w.player.invuln = 10;
  advance(w, 0.2);
  assert.equal(w.player.hp, 2);
});

test('데이터베이스: 모든 종료 경로에서 좌우 반전·쿼리·지워진 영역·HUD 를 원복한다', () => {
  const confused = (w) => {
    w.player.confused = Math.max(w.player.confused, 1);
    return true;
  };
  const active = [
    ['좌우 반전', 0, 0, confused],
    ['쿼리', 0, 2, (w) => w.query],
    ['HUD', 2, 0, (w) => w.hudHidden],
    ['지워진 창', 2, 1, (w) => w.erased.length]
  ];
  const ends = {
    '페이즈 전환': (w) => w.damageEnemy(w.boss, 1e6),
    '보스 처치': (w) => w.killEnemy(w.boss),
    '게임오버': (w) => {
      w.god = false;
      w.damagePlayer(99, 'test', { force: true });
    },
    '승리': (w) => w.win()
  };
  for (const [name, boss, phase, cond] of active) {
    for (const [end, finish] of Object.entries(ends)) {
      const w = dbPhase(boss, phase);
      until(w, () => cond(w), () => ({}), 60);
      finish(w);
      assert.doesNotThrow(() => calm(w), `${name}/${end}`);
    }
  }
});

test('데이터베이스 중간 저장에서 이어하기: 마지막 보스 앞부터 최종 보스를 넘어 승리까지', () => {
  const w = resume({ stage: 3, zone: 'database', bossIndex: 2, zonesCleared: ['virus', 'network', 'hardware'] });
  const bosses = [];
  while (w.state === 'playing' && w.t < 900) {
    const t = w.boss ?? w.enemies.find((e) => !e.dead) ?? { x: 0, y: 80 };
    w.update(DT, { ...steer(w, t), fire: true });
    if (w.boss && !bosses.includes(w.boss.name)) bosses.push(w.boss.name);
  }
  assert.equal(w.state, 'clear');
  assert.deepEqual(bosses, ['DROP TABLE', 'KERNEL']); // 구역을 마치면 최종 보스
  calm(w);
});

// 원을 그리며 조준만 하는 플레이어. 백업 장치를 먼저 쏘고, 데드락은 잠기면 반대쪽으로 옮긴다.
function zoneRun(zone, seed, { power = 0 } = {}) {
  const w = createWorld({ difficulty: 'normal', seed, content });
  w.startStage = 3;
  w.lastStage = 3; // 스테이지 4(KERNEL)에서 끝낸다. 이어지는 스테이지 5 는 stage5.test.mjs
  w.checkpoint = { stage: 3, zone, bossIndex: 0, zonesCleared: ZONE_IDS.filter((z) => z !== zone) };
  const seg = {};
  const timeouts = [];
  let useTwin = false;
  let locked = 0;
  for (let i = 0; i < 60 * 900 && w.state === 'playing'; i++) {
    const p = w.player;
    p.hp = p.maxHp;
    if (power && w.boss) p.power = power;
    const a = (w.t / 4) * Math.PI * 2;
    const live = w.enemies.filter((e) => !e.dead && !e.hidden && !e.invulnerable);
    const twin = live.find((e) => e.type === 'deadtwin');
    if (twin && w.boss.data.locked && (locked += DT) > 0.5) {
      useTwin = w.boss.data.side === 'A';
      locked = 0;
    }
    const t = live.find((e) => e.type === 'backupdisk') ?? (twin && useTwin ? twin : w.boss && !w.boss.hidden ? w.boss : live[0]);
    const boss = w.boss;
    const before = w.stats.damageTaken;
    w.update(DT, {
      moveX: cl((Math.cos(a) * 180 - p.x) / 40), moveY: cl((Math.sin(a) * 126 + 60 - p.y) / 40), fire: true,
      aim: t ? { x: t.x, y: t.y, z: Math.max(60, t.z), target: t } : null
    });
    if (boss && boss.data.state === 'fight' && boss.timeLeft < 0.05) timeouts.push(`${boss.name} P${boss.phase}`);
    const s = (seg[w.boss?.name ?? '웨이브'] ??= { hits: 0, frames: 0, bullets: 0, max: 0 });
    const n = w.bullets.filter((b) => b.z > 0).length;
    s.hits += w.stats.damageTaken - before;
    s.frames++;
    s.bullets += n;
    s.max = Math.max(s.max, n);
  }
  return { seg, timeouts };
}

test('데이터베이스 난이도: 탄은 다른 구역보다 적게, 난이도는 크게 낮지 않게', () => {
  const rate = (zone) => {
    const total = {};
    for (const seed of [12345, 1, 2, 3]) {
      for (const [key, s] of Object.entries(zoneRun(zone, seed).seg)) {
        if (key === 'KERNEL') continue; // 구역의 난이도만 잰다
        const a = (total[key] ??= { hits: 0, frames: 0, bullets: 0, max: 0 });
        for (const k of ['hits', 'frames', 'bullets']) a[k] += s[k];
        a.max = Math.max(a.max, s.max);
      }
    }
    const sum = (k) => Object.values(total).reduce((n, s) => n + s[k], 0);
    return { total, damage: sum('hits') / (sum('frames') / 3600) };
  };
  const db = rate('database');
  const hw = rate('hardware');
  // 사용자 요청: 이 구역은 읽을 것이 많으니 탄을 다른 구역보다 확실히 적게. 난이도는 그만큼 조금 낮아도 된다.
  assert.ok(db.damage >= 9 && db.damage <= 15, `분당 피해 ${db.damage.toFixed(1)}`);
  assert.ok(db.damage >= hw.damage * 0.7, `데이터베이스 ${db.damage.toFixed(1)} < 하드웨어의 70% (${hw.damage.toFixed(1)})`);
  for (const [key, s] of Object.entries(db.total)) {
    const avg = s.bullets / s.frames;
    const hwAvg = hw.total.웨이브.bullets / hw.total.웨이브.frames;
    assert.ok(avg >= 8 && avg <= hwAvg * 0.75, `${key} 평균 탄 ${avg.toFixed(0)} (하드웨어 ${hwAvg.toFixed(0)})`);
    assert.ok(s.max <= 160, `${key} 최대 탄 ${s.max}`);
  }
});

test('파워 3 으로도 데이터베이스 보스는 제한시간 안에 깨진다', () => {
  for (const seed of [12345, 1, 2, 3]) {
    assert.deepEqual(zoneRun('database', seed, { power: 3 }).timeouts, [], `seed ${seed}`);
  }
});

test('쿼리 팝업: 몹이 없는 일반 구간에서도 쿼리 시간 내내 유지된다', () => {
  for (const bossIndex of [0, 1, 2]) {
    const w = stage4World();
    w.god = true;
    w.checkpoint = { stage: 3, zone: 'database', bossIndex, zonesCleared: ['virus', 'network', 'hardware'] };
    let frames = 0;
    let missing = 0;
    let rounds = 0;
    let last = null;
    while (w.state === 'playing' && !w.boss && w.t < 400) {
      w.update(DT, { ...steer(w, w.enemies.find((e) => !e.dead) ?? { x: 0, y: 80 }), fire: true });
      if (!w.query) continue;
      if (w.query !== last) { last = w.query; rounds++; }
      // 삭제되는 순간(left 0)에는 팝업이 닫히는 것이 맞다
      if (w.query.left > 0.05) {
        frames++;
        if (!w.overlays.some((o) => o.kind === 'query')) missing++;
      }
    }
    assert.ok(rounds > 0, `구간 ${bossIndex + 1}: 쿼리가 있어야 한다`);
    assert.equal(missing, 0, `구간 ${bossIndex + 1}: 팝업이 빠진 프레임 ${missing}/${frames}`);
  }
});

test('CASCADE: 16칸 중 내 칸부터 번지며 지워지고, 남은 칸은 이어지며, 지워진 칸에 있으면 피해를 입는다', async () => {
  const { connected, cellRect, MAX_HOLES, GRID, CENTER } = await import('../src/content/bosses/drop.js');
  const w = dbPhase(2, 1);
  w.boss.data.holes.length = 0;
  let most = 0;
  until(w, () => w.boss.data.holes.length >= MAX_HOLES, () => {
    w.boss.timeLeft = 60;
    most = Math.max(most, w.boss.data.holes.length);
    return {};
  }, 60);
  const holes = w.boss.data.holes;
  assert.ok(holes.length <= MAX_HOLES && connected(holes), `지워진 칸 ${holes}`);
  const cell = cellRect(w, holes[0]);
  assert.ok(Math.abs(cell.w - ((w.bounds.halfW + VIEW.MARGIN) * 2) / GRID) < 1e-6);
  const cut = (i) => w.erased.some((r) => Math.abs(r.x - cellRect(w, i).x) < 1e-6 && Math.abs(r.y - cellRect(w, i).y) < 1e-6 && r.w > 100);
  for (const i of holes) assert.equal(cut(i), !CENTER.includes(i), `칸 ${i}: 바깥 칸만 창에서 지워진다`);
  for (let i = 0; i < 1; i++) {
    w.god = false;
    w.player.hp = 5;
    w.player.invuln = 0;
    w.player.x = (cell.x + cell.w / 2) / (1 - VIEW.CAM_FOLLOW);
    w.player.y = (cell.y + cell.h / 2) / (1 - VIEW.CAM_FOLLOW);
    w.player.vx = w.player.vy = 0;
    w.update(DT, {});
    assert.ok(w.player.hp < 5, '지워진 칸에 있으면 피해');
  }
});
