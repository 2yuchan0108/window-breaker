// 개편 B: 네트워크·하드웨어·데이터베이스의 보스와 잡몹이 모습에서 나온 공격과 움직임을 갖는지 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/core/world.js';
import * as content from '../src/content/index.js';

const DT = 1 / 60;
const ZONE_IDS = ['virus', 'network', 'hardware', 'database'];

function zoneWorld(zone, bossIndex) {
  const w = createWorld({ difficulty: 'normal', seed: 7, content });
  w.startStage = 3;
  w.checkpoint = { stage: 3, zone, bossIndex, zonesCleared: ZONE_IDS.filter((z) => z !== zone) };
  w.god = true;
  return w;
}

// 보스의 첫 페이즈부터 차례로 지켜본다(체력을 깎지 않고, 제한시간만 늘린다).
function watch(zone, bossIndex, phase, seconds = 80) {
  const w = zoneWorld(zone, bossIndex);
  for (let i = 0; i < 60 * 400 && !w.boss?.phaseName; i++) w.update(DT, {});
  while (w.boss.phase < phase) {
    w.boss.timeLeft = 0;
    for (let i = 0; i < 60 * 8; i++) {
      w.update(DT, {});
      if (w.boss.data.state === 'fight' && w.boss.timeLeft > 1) break;
    }
  }
  const styles = new Set();
  const poses = new Set();
  const xs = [];
  const ys = [];
  const short = [];
  for (let i = 0; i < 60 * seconds; i++) {
    w.boss.timeLeft = 40;
    const t = w.t / 1.5;
    w.update(DT, { moveX: Math.cos(t), moveY: Math.sin(t) });
    for (const h of w.hazards) {
      if (!h.style) continue;
      styles.add(h.style);
      if (h.warn < 0.8) short.push(`${h.style} ${h.warn}`);
    }
    if (w.boss.data.pose) {
      poses.add(w.boss.data.pose.name);
      assert.ok(w.boss.data.pose.t >= 0 && w.boss.data.pose.t <= 1);
    }
    xs.push(w.boss.x);
    ys.push(w.boss.y);
  }
  assert.deepEqual(short, [], '장판 예고 0.8초 이상');
  const range = (a) => Math.max(...a) - Math.min(...a);
  return { w, styles, poses, moved: Math.hypot(range(xs), range(ys)) };
}

const BOSSES = [
  ['network', 0, 0, ['blade', 'disc']],
  ['network', 1, 0, ['bar', 'like']],
  ['network', 2, 0, ['cable']],
  ['hardware', 0, 0, ['press', 'bus']],
  ['hardware', 1, 0, ['blade']],
  ['hardware', 2, 0, ['cable']],
  ['database', 0, 0, ['chain']],
  ['database', 1, 0, ['disc']],
  ['database', 2, 0, ['press']]
];

for (const [zone, bossIndex, phase, expected] of BOSSES) {
  test(`${zone} ${bossIndex + 1}번째 보스: 고유 장판과 움직임`, () => {
    const seen = watch(zone, bossIndex, phase);
    for (const style of expected) assert.ok(seen.styles.has(style), `${style} 없음 (${[...seen.styles]})`);
    assert.ok(seen.poses.size >= 1, '자세 연출');
    assert.ok(seen.moved > 250, `움직임 ${seen.moved.toFixed(0)}`);
  });
}

test('데드락: 사슬과 함께 둘이 자리를 맞바꾼다', () => {
  const w = zoneWorld('database', 0);
  for (let i = 0; i < 60 * 400 && !w.boss?.phaseName; i++) w.update(DT, {});
  let left = false;
  let right = false;
  for (let i = 0; i < 60 * 40; i++) {
    w.boss.timeLeft = 40;
    w.update(DT, {});
    left ||= w.boss.x < -150;
    right ||= w.boss.x > 150;
  }
  assert.ok(left && right);
});

test('보스를 처치하면 자세가 풀리고 장판이 남지 않는다', () => {
  const { w } = watch('network', 0, 0, 12);
  w.killEnemy(w.boss);
  w.update(DT, {});
  assert.equal(w.hazards.filter((h) => !h.dead).length, 0);
});

test('스팸은 광고 조각을 뿌리고 예고 뒤 몸통으로 들이받는다', () => {
  const w = zoneWorld('network', 0);
  w.update(DT, {});
  const spam = w.spawnEnemy('spam', { x: 0, y: 0, z: 1600, fx: 0.5, fy: -0.4 });
  let nearest = Infinity;
  for (let i = 0; i < 60 * 8; i++) {
    w.update(DT, {});
    nearest = Math.min(nearest, spam.z);
  }
  assert.ok(nearest < 300, `돌진 ${nearest.toFixed(0)}`);
});

test('중복 데이터는 거울처럼 움직인다', () => {
  const w = zoneWorld('database', 0);
  w.update(DT, {});
  const a = w.spawnEnemy('dupe', { x: 0, y: 0, z: 1600, fx: 0.4, fy: 0 });
  const b = a.data.pair;
  const xs = [];
  for (let i = 0; i < 60 * 6; i++) {
    w.update(DT, {});
    if (i < 120) continue;
    xs.push(a.x);
    assert.ok(Math.abs(a.x + b.x) < 1 && Math.abs(a.y - b.y) < 1, `${a.x} ${b.x}`);
  }
  assert.ok(Math.max(...xs) - Math.min(...xs) > 150);
});
