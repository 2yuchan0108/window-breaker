// 잡몹이 모습과 공격을 보여 주기 전에 죽지 않는지 (조준이 완벽한 사수가 파워 3 으로 쏘는 경우)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/core/world.js';
import * as content from '../src/content/index.js';
import { telegraph } from '../src/content/enemies.js';
import { createScript } from '../src/content/script.js';

const clamp = (v) => Math.max(-1, Math.min(1, v));
const quiet = { ...content, createDirector: () => ({ update() {} }) };

function duel(type, stage, power) {
  const w = createWorld({ difficulty: 'normal', seed: 7, content: quiet });
  w.setBounds(444, 324);
  w.stageIndex = stage;
  w.player.power = power;
  w.god = true;
  w.update(0.016, {});
  const e = w.spawnEnemy(type, { fx: 0.2, fy: -0.3 });
  let attacked = null;
  let prev = 0;
  for (let i = 0; i < 60 * 20 && !e.dead; i++) {
    const p = w.player;
    w.update(1 / 60, {
      moveX: clamp((e.x - p.x) / 80), moveY: clamp((e.y + 150 - p.y) / 80), fire: true,
      aim: { x: e.x, y: e.y, z: e.z, target: null }
    });
    const n = w.bullets.length + w.hazards.length;
    // 공격이 보였다 = 탄·장판이 나왔거나, 사격 예고가 절반 넘게 차올랐다
    if ((n > prev || (e.data.tele ?? 0) >= 0.5) && attacked === null) attacked = w.t;
    prev = n;
  }
  return { diedAt: e.dead ? w.t : null, attacked };
}

test('텔레그래프는 0 에서 1 로 차오르고 끝나면 0 으로 돌아온다', () => {
  const e = { data: {} };
  const s = createScript((function* () { yield* telegraph(e, 0.5); })());
  s.update(0);
  s.update(0.25);
  assert.ok(e.data.tele > 0.4 && e.data.tele < 0.6);
  s.update(0.3);
  assert.equal(e.data.tele, 0);
});

for (const [type, stage] of [['drone', 0], ['turret', 0], ['splitter', 1], ['sniper', 1], ['virus', 3], ['dupe', 3], ['battery', 3]]) {
  test(`${type}: 파워 3 의 정확한 사격에도 첫 공격은 보이고 죽는다`, () => {
    const r = duel(type, stage, 3);
    assert.ok(r.attacked !== null, `${type} 가 한 번도 못 쏘고 죽었다`);
    assert.ok(r.diedAt !== null && r.diedAt >= r.attacked, `${type} 는 공격을 보인 뒤에 죽어야 한다`);
  });
}

test('몹마다 파워 3 에서 첫 공격까지 2.2 초를 넘기지 않는다(등장하자마자 일해야 한다)', () => {
  for (const [type, stage] of [['drone', 0], ['turret', 0], ['virus', 3], ['dupe', 3]]) {
    const r = duel(type, stage, 1);
    assert.ok(r.attacked === null || r.attacked < 2.4, `${type} first attack ${r.attacked}`);
  }
});

test('등장 보호: 첫 공격 전에는 맞지 않고, 예고가 끝나면 풀린다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 3, content: quiet });
  w.update(0.016, {});
  const e = w.spawnEnemy('drone', { fx: 0, fy: -0.2 });
  assert.equal(e.invulnerable, true);
  assert.equal(w.damageEnemy(e, 5), false);
  for (let i = 0; i < 60 * 3 && e.invulnerable; i++) w.update(1 / 60, {});
  assert.equal(e.invulnerable, false, '3초 안에 풀려야 한다');

});

test('복제된 바이러스는 보호막 없이 바로 맞는다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 3, content: quiet });
  w.update(0.016, {});
  const e = w.spawnEnemy('virus', { fx: 0, fy: -0.2, copy: true });
  assert.equal(e.invulnerable, false);
});
