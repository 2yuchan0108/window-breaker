// 쿨링 팬의 나선·절반 바람, 유튜브의 버퍼링·되감기, 웜 분리, 제로데이 분신 순간이동
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/core/world.js';
import * as content from '../src/content/index.js';
import { spawnWorm } from '../src/content/virus.js';
import { SPLIT_FAKES, SHUFFLES } from '../src/content/bosses/zeroday.js';

const DT = 1 / 60;

function world({ zone = 'virus', boss } = {}) {
  const w = createWorld({ difficulty: 'normal', seed: 7, content });
  w.startStage = 3;
  w.startZone = zone;
  w.startBoss = boss;
  w.god = true;
  return w;
}

function run(w, seconds, input = () => ({})) {
  for (let i = 0; i < Math.round(seconds / DT); i++) w.update(DT, input());
}

function until(w, pred, limit = 40) {
  for (let t = 0; t < limit; t += DT) {
    if (pred()) return;
    w.update(DT, {});
  }
  assert.fail('기다리던 상태가 오지 않았다');
}

// 웨이브가 끼어들지 않는 빈 전장
function arena() {
  const w = createWorld({ difficulty: 'normal', seed: 7, content: { ...content, createDirector: () => ({ update() {} }) } });
  w.update(DT, {});
  return w;
}

test('쿨링 팬: 탄이 한 번에 나오지 않고 나선으로 풀린다', () => {
  const w = arena();
  w.spawnEnemy('fan', { x: 0, y: 0, z: 1600, fx: -0.7, fy: 0 });
  until(w, () => w.bullets.length > 0);
  assert.equal(w.bullets.length, 1);
  run(w, 0.3);
  assert.ok(w.bullets.length >= 3 && w.bullets.length < 8, `${w.bullets.length}`);
});

test('바람은 고른 절반에만 분다', () => {
  const w = arena();
  w.wind = [{ x: 200, y: 0, band: -1 }];
  w.player.y = 150;
  const x = w.player.x;
  run(w, 0.5);
  assert.equal(w.player.x, x, '아래쪽은 잔잔하다');
});

test('버퍼링: 몸과 장판이 함께 멈추고, 끝나면 풀린다', () => {
  const w = world({ zone: 'network', boss: 1 });
  until(w, () => w.player.frozen, 90);
  const at = { x: w.player.x, y: w.player.y };
  const h = w.spawnHazard({ shape: 'circle', x: at.x, y: at.y, r: 60, warn: 0.1, active: 0.2 });
  run(w, 0.3, () => ({ moveX: 1, moveY: -1, dashPressed: true }));
  assert.deepEqual({ x: w.player.x, y: w.player.y }, at);
  assert.equal(h.age, 0, '장판도 멈춘다');
  until(w, () => !w.player.frozen, 3);
  assert.equal(w.bulletTime, 1);
});

test('되감기: 뒤로 지나갔던 탄이 돌아와 맞는다', () => {
  const w = arena();
  const p = w.player;
  p.x = 300;
  p.invuln = p.hitInvuln = 0;
  const b = w.spawnBullet({ x: p.x - 300, y: p.y, z: 100, vz: -500 });
  run(w, 1);
  assert.ok(b.dead, '화면 뒤로 사라졌다');
  p.x -= 300;
  const hp = p.hp;
  w.bulletTime = -1;
  run(w, 1);
  assert.equal(p.hp, hp - 1);
});

test('웜: 가운데 마디를 쏘면 뒤쪽이 새 웜이 되어 갈라진다', () => {
  const w = arena();
  const segs = spawnWorm(w, { length: 5, fy: -0.3, dir: 1 });
  run(w, 2);
  const before = { x: segs[3].x, y: segs[3].y };
  w.killEnemy(segs[2]);
  assert.equal(segs[3].data.leader, null, '새 머리');
  assert.equal(segs[4].data.leader, segs[3]);
  assert.equal(segs[3].data.dir, -1);
  assert.equal(segs[0].data.dir, 1);
  run(w, DT);
  assert.ok(Math.hypot(segs[3].x - before.x, segs[3].y - before.y) < 30, '순간이동하지 않는다');
  run(w, 1.5);
  assert.ok(Math.abs(segs[3].y - segs[1].y) > 80, '다른 길로 간다');
});

test('웜: 머리를 쏘면 갈라지지 않는다', () => {
  const w = arena();
  const segs = spawnWorm(w, { length: 4 });
  run(w, 1);
  w.killEnemy(segs[0]);
  assert.equal(segs[1].data.dir, 1);
});

test('제로데이: 분신 셋이 나타나 진짜와 함께 여러 번 자리를 바꾼다', () => {
  const w = world({ boss: 2 });
  const fakes = () => w.enemies.filter((e) => e.type === 'decoy' && !e.dead);
  until(w, () => fakes().length, 60);
  assert.equal(fakes().length, SPLIT_FAKES);
  let moves = 0;
  const where = () => `${Math.round(w.boss.data.override.x)},${Math.round(w.boss.data.override.y)}`;
  let last = where();
  for (let t = 0; t < 2.2; t += DT) {
    w.update(DT, {});
    const at = where();
    if (at !== last) moves++;
    last = at;
  }
  assert.equal(moves, SHUFFLES);
});
