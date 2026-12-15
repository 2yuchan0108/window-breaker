// 개편 A: 보스 6종의 고유 공격·움직임과 잡몹의 새 행동.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/core/world.js';
import * as content from '../src/content/index.js';
import { release } from '../src/content/enemies.js';

const DT = 1 / 60;

function until(w, cond, limit = 120) {
  const end = w.t + limit;
  while (!cond() && w.state === 'playing' && w.t < end) w.update(DT, {});
  assert.ok(cond(), '조건에 도달하지 못함');
}

// 웨이브 없이 적 하나만 세워 두는 실제 엔진
function arena() {
  const w = createWorld({
    difficulty: 'normal', seed: 7,
    content: { ...content, createDirector: () => ({ update() {} }) }
  });
  w.god = true;
  return w;
}

const BOSSES = [
  ['gatekeeper', ['gate']],
  ['compressor', ['press']],
  ['root', ['cable']],
  ['wormqueen', ['cable']],
  ['zeroday', ['blade']]
];

for (const [type, styles] of BOSSES) {
  test(`${type}: 고유 장판 ${styles} 이 예고 뒤에 나오고 보스가 움직인다`, () => {
    const w = arena();
    const boss = w.spawnEnemy(type, { x: 0, y: 0, z: 1600 });
    const seen = new Set();
    const xs = [];
    const ys = [];
    until(w, () => !boss.invulnerable, 10);
    const end = w.t + 34;
    while (w.t < end) {
      w.update(DT, {});
      for (const h of w.hazards) {
        if (!h.style) continue;
        seen.add(h.style);
        assert.ok(h.warn >= 0.8, `예고 ${h.warn}`);
      }
      xs.push(boss.x);
      ys.push(boss.y);
    }
    for (const s of styles) assert.ok(seen.has(s), `${s} 없음: ${[...seen]}`);
    const range = (a) => Math.max(...a) - Math.min(...a);
    assert.ok(range(xs) > 200 || range(ys) > 200, '거의 안 움직인다');
  });
}

test('ransomware: 암호화 파일이 본체를 공전하고 사슬이 걸린다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 5, content });
  w.startStage = 3;
  w.startBoss = 0;
  w.god = true;
  until(w, () => w.boss?.phaseName);
  let chained = false;
  let orbit = 0;
  const end = w.t + 20;
  while (w.t < end) {
    w.update(DT, {});
    chained ||= w.hazards.some((h) => h.style === 'chain');
    for (const e of w.enemies) {
      if (e.type === 'cryptfile' && e.data.head && e.data.t > 1 && e.data.t < 8) {
        orbit = Math.max(orbit, Math.hypot(e.x - w.boss.x, e.y - w.boss.y));
      }
    }
  }
  assert.ok(chained);
  assert.ok(orbit > 100 && orbit < 260, `공전 반경 ${orbit}`);
});

test('바이러스는 죽기 직전에 한 번만 둘로 복제한다', () => {
  const w = arena();
  const v = w.spawnEnemy('virus', { x: 0, y: 0, z: 600, fx: 0.2, fy: 0 });
  release(v); // 등장 보호는 mobs.test.mjs 에서 따로 본다
  const count = () => w.enemies.filter((e) => e.type === 'virus' && !e.dead).length;
  w.damageEnemy(v, v.maxHp * 0.7);
  assert.equal(count(), 2);
  for (const e of [...w.enemies]) w.damageEnemy(e, 0.5);
  assert.equal(count(), 2);
  for (const e of [...w.enemies]) w.damageEnemy(e, 100);
  assert.equal(count(), 0);
});

test('드론 편대는 대열째 좌우로 훑는다', () => {
  const w = arena();
  const drones = [-0.6, 0.6].map((fx) => w.spawnEnemy('drone', { x: 0, y: 0, z: 1600, fx, fy: 0 }));
  const seen = drones.map(() => []);
  until(w, () => {
    if (drones[0].data.t > 1.5) drones.forEach((d, i) => seen[i].push(d.x));
    assert.ok(drones[0].x < drones[1].x);
    return drones[0].data.t > 8;
  }, 10);
  for (const xs of seen) assert.ok(Math.max(...xs) - Math.min(...xs) > 120);
});

test('분열 조각은 흩어졌다가 태어난 자리로 다시 모인다', () => {
  const w = arena();
  const bit = w.spawnEnemy('splitlet', { x: 0, y: 0, z: 560, sx: 0, sy: 0, sz: 560, fx: 0.6, fy: 0.4 });
  let far = 0;
  let near = Infinity;
  until(w, () => {
    if (bit.data.t > 0.7) {
      const d = Math.hypot(bit.x, bit.y);
      far = Math.max(far, d);
      if (far > 100) near = Math.min(near, d);
    }
    return bit.data.t > 4;
  }, 10);
  assert.ok(far > 100 && near < 70, `${far} ${near}`);
});
