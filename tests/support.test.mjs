// 지원 아이콘: 등장, 쏴서 얻기, 효과, 원복, 보스·창 효과와의 관계.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/core/world.js';
import { aimFromScreen } from '../src/core/aim.js';
import { VIEW, project } from '../src/core/shared.js';
import * as content from '../src/content/index.js';
import { SUPPORT, SUPPORT_KINDS, pickKind, supportRegion, spawnSupport } from '../src/content/support.js';
import { restoreEffects } from '../src/content/effects.js';
import { cellRect } from '../src/content/bosses/drop.js';

const DT = 1 / 60;
const IDLE = { moveX: 0, moveY: 0, fire: false, focus: false, bombPressed: false, dashPressed: false };

// 감독 없이 엔진과 지원 아이콘만 돌린다
const quietContent = {
  ...content,
  ENEMY_TYPES: {
    dummy: { hp: 1e6, r: 30, score: 0, sprite: 'drone', color: '#fff', update() {} },
    boss: { hp: 1e6, r: 90, score: 0, sprite: 'boss_root', color: '#f00', isBoss: true, update() {} }
  },
  createDirector: () => ({ update() {} })
};
function setup() {
  const w = createWorld({ difficulty: 'normal', seed: 5, content: quietContent });
  w.player.invuln = 0;
  return w;
}
const run = (w, sec, input = {}) => {
  for (let i = 0; i < Math.round(sec / DT); i++) w.update(DT, { ...IDLE, ...input });
};
const take = (w, kind) => {
  const s = w.spawnSupport(kind);
  w.damageSupport(s, s.hp);
  return s;
};
const bullet = (w, o = {}) => w.spawnBullet({ x: w.player.x, y: w.player.y, z: 60, vz: -600, ...o });
// 마우스를 아이콘 위에 둔 입력
const aimAt = (w, s) => {
  const view = { cx: VIEW.W / 2, cy: VIEW.H / 2, camX: w.player.x * VIEW.CAM_FOLLOW, camY: w.player.y * VIEW.CAM_FOLLOW };
  const q = project(s.x, s.y, s.z, view);
  return aimFromScreen(w, q.x, q.y, VIEW.W, VIEW.H, w.aim?.target);
};

test('지원 아이콘: 전투 중에만 뜨고, 한 번에 하나, 놓치면 사라진다', () => {
  const w = setup();
  run(w, 40);
  assert.equal(w.supports.length, 0, '싸울 것이 없으면 뜨지 않는다');
  w.spawnEnemy('dummy', { x: 300, y: -200, z: 900 });
  run(w, SUPPORT.first - 0.5);
  assert.equal(w.supports.length, 0);
  run(w, 1);
  assert.equal(w.supports.length, 1);
  run(w, SUPPORT.life);
  assert.equal(w.supports.length, 0, '놓친 아이콘은 사라진다');
  let seen = 0;
  for (let i = 0; i < 120 / DT; i++) {
    w.update(DT, IDLE);
    assert.ok(w.supports.length <= 1);
    if (w.supports[0]?.age === DT) seen++;
  }
  assert.ok(seen >= 4 && seen <= 9, `2분에 ${seen}개`);
});

test('지원 아이콘: 체력이 적으면 더 빨리 오고 복원·보호막이 잘 나온다', () => {
  const wait = (hp) => {
    const w = setup();
    w.spawnEnemy('dummy', { x: 300, y: -200, z: 900 });
    w.player.hp = hp;
    let t = 0;
    while (!w.supports.length && t < 30) { w.update(DT, IDLE); t += DT; }
    return t;
  };
  assert.ok(wait(1) < wait(5) * 0.7);
  const count = (hp) => {
    const w = setup();
    w.player.hp = hp;
    let n = 0;
    for (let i = 0; i < 400; i++) if (['shield', 'restore'].includes(pickKind(w))) n++;
    return n;
  };
  assert.ok(count(1) > count(5) * 1.8);
});

test('지원 아이콘: 가득 찬 체력에는 복원이, 가진 효과는 다시 나오지 않는다', () => {
  const w = setup();
  w.buffs.shield = 1;
  w.buffs.slow = 3;
  for (let i = 0; i < 200; i++) assert.ok(!['restore', 'shield', 'slow'].includes(pickKind(w)));
});

test('지원 아이콘: 조준해 쏘면 얻는다. 뒤에 보스가 있어도 맞고, 폭탄으로는 부서지지 않는다', () => {
  for (const power of [1, 5]) {
    const w = setup();
    w.player.power = power;
    w.spawnEnemy('boss', { x: 0, y: -60, z: 700 });
    const s = w.spawnSupport('shield');
    run(w, 0.5);
    w.player.bombs = 1;
    run(w, DT, { bombPressed: true });
    assert.equal(s.hp, s.maxHp, '폭탄은 영향을 주지 않는다');
    let t = 0;
    while (!s.dead && t < 4) {
      w.update(DT, { ...IDLE, fire: true, aim: aimAt(w, s) });
      t += DT;
    }
    assert.ok(s.dead, `power ${power}: 부수지 못함 hp=${s.hp}`);
    assert.ok(t < 2.5, `power ${power}: ${t}초`);
    assert.equal(w.buffs.shield, 1);
  }
});

test('지원 아이콘: 겨누지 않은 탄에는 닳지 않는다. 마우스가 없으면 정밀 이동 중의 사격만 통한다', () => {
  const front = () => {
    const w = setup();
    const s = w.spawnSupport('shield', { life: 1000, age: 500 }); // 화면 가운데를 지나는 중
    run(w, 1);
    return { w, s, on: () => { w.player.x = s.x; w.player.y = s.y; w.player.vx = w.player.vy = 0; } };
  };
  const a = front();
  for (let i = 0; i < 2 / DT; i++) { a.on(); a.w.update(DT, { ...IDLE, fire: true }); }
  assert.equal(a.s.hp, a.s.maxHp, '흘린 탄');
  // 마우스는 있지만 다른 곳을 겨눈 경우
  for (let i = 0; i < 2 / DT; i++) { a.on(); a.w.update(DT, { ...IDLE, fire: true, focus: true, aim: { x: a.s.x, y: a.s.y, z: a.s.z, target: null } }); }
  assert.equal(a.s.hp, a.s.maxHp);
  for (let i = 0; i < 2 / DT && !a.s.dead; i++) { a.on(); a.w.update(DT, { ...IDLE, fire: true, focus: true }); }
  assert.ok(a.s.dead);
});

test('보호막: 한 번만 막고, 체력·화력·콤보를 지킨다. 피할 수 없는 피해도 막는다', () => {
  const w = setup();
  w.player.power = 3;
  w.combo = 9;
  take(w, 'shield');
  const hp = w.player.hp;
  bullet(w);
  run(w, 0.3);
  assert.equal(w.player.hp, hp);
  assert.equal(w.player.power, 3);
  assert.equal(w.buffs.shield, 0);
  assert.ok(w.player.invuln > 0);
  run(w, 2);
  bullet(w);
  run(w, 0.3);
  assert.equal(w.player.hp, hp - 1);
  take(w, 'shield');
  w.damagePlayer(3, 'drop', { force: true });
  assert.equal(w.player.hp, hp - 1);
});

test('백신: 탄과 장판을 지우되 지워진 칸은 남기고, 쿼리 중에는 장판을 건드리지 않는다', () => {
  const w = setup();
  for (let i = 0; i < 5; i++) bullet(w, { x: 200 + i, z: 900 });
  const zone = w.spawnHazard({ x: 100, y: 0, r: 50 });
  const floor = w.spawnHazard({ shape: 'rect', x: -200, y: 0, w: 60, h: 60, active: 9999, floor: true });
  take(w, 'scan');
  assert.ok(zone.dead && !floor.dead);
  assert.ok(w.bullets.every((b) => b.dead));
  run(w, 1);
  bullet(w, { z: 900 });
  run(w, DT);
  assert.equal(w.bullets.length, 0, '검사 중에는 새 탄도 지운다');
  run(w, 1.5);
  assert.equal(w.buffs.scan, 0);
  w.query = { text: 'x', left: 3 };
  const rect = w.spawnHazard({ shape: 'rect', x: 200, y: 0, w: 60, h: 60 });
  take(w, 'scan');
  assert.ok(!rect.dead);
});

test('감속: 적 탄만 느려지고 끝나면 원래대로. 보스의 시간 조작과 곱해지며 덮어쓰지 않는다', () => {
  const travel = (w) => {
    const b = bullet(w, { x: 300, z: 1500, vz: -100 });
    run(w, 1);
    const d = 1500 - b.z;
    b.dead = true;
    return d;
  };
  const w = setup();
  take(w, 'slow');
  assert.ok(Math.abs(travel(w) - 100 * SUPPORT.slow) < 3);
  w.bulletTime = 2;
  assert.ok(Math.abs(travel(w) - 200 * SUPPORT.slow) < 6);
  assert.equal(w.bulletTime, 2);
  w.bulletTime = 0;
  const left = w.buffs.slow;
  run(w, 1);
  assert.equal(w.buffs.slow, left, '멎은 동안은 줄지 않는다');
  w.bulletTime = 1;
  run(w, SUPPORT_KINDS.slow.time);
  assert.equal(w.buffs.slow, 0);
  assert.equal(w.bulletSlow, 1);
  assert.ok(Math.abs(travel(w) - 100) < 3);
});

test('도우미: 쏘지 않아도 적을 맞히고, 지원 아이콘은 건드리지 않으며, 시간이 지나면 멈춘다', () => {
  const w = setup();
  const e = w.spawnEnemy('dummy', { x: 150, y: -100, z: 700 });
  take(w, 'helper');
  const icon = w.spawnSupport('shield');
  run(w, 4);
  assert.ok(e.hp < e.maxHp - 10);
  assert.equal(icon.hp, icon.maxHp);
  run(w, SUPPORT_KINDS.helper.time);
  const hp = e.hp;
  run(w, 1);
  assert.equal(e.hp, hp);
});

test('복원: 체력 +2, 한동안 다시 나오지 않는다', () => {
  const w = setup();
  w.player.hp = 1;
  take(w, 'restore');
  assert.equal(w.player.hp, 3);
  for (let i = 0; i < 100; i++) assert.notEqual(pickKind(w), 'restore');
  run(w, SUPPORT.restoreGap + 0.1);
  let found = false;
  for (let i = 0; i < 100; i++) found ||= pickKind(w) === 'restore';
  assert.ok(found);
});

test('원복: 페이즈 전환 원복에는 효과가 남고, 게임이 끝나면 모두 사라진다', () => {
  const w = setup();
  take(w, 'shield');
  take(w, 'slow');
  take(w, 'helper');
  restoreEffects(w);
  assert.ok(w.buffs.shield && w.buffs.slow > 0 && w.buffs.helper > 0);
  w.spawnSupport('scan');
  w.buffs.shield = 0;
  w.player.invuln = 0;
  w.damagePlayer(99);
  assert.equal(w.state, 'gameover');
  assert.equal(w.supports.length, 0);
  assert.deepEqual(w.buffs, { shield: 0, scan: 0, slow: 0, helper: 0 });
  assert.equal(w.bulletSlow, 1);

  const c = setup();
  take(c, 'slow');
  c.spawnSupport('scan');
  c.win();
  assert.equal(c.supports.length, 0);
  assert.equal(c.bulletSlow, 1);
});

test('쿼리를 읽는 동안과 보스 연출 중에는 새로 뜨지 않는다', () => {
  const w = setup();
  w.spawnEnemy('dummy', { x: 300, y: -200, z: 900 });
  w.query = { text: 'x', left: 3 };
  run(w, 40);
  assert.equal(w.supports.length, 0);
  w.query = null;
  const boss = w.spawnEnemy('boss', { z: 800 });
  boss.data = { state: 'break' };
  run(w, 40);
  assert.equal(w.supports.length, 0);
  boss.data.state = 'fight';
  run(w, SUPPORT.first + 0.5);
  assert.equal(w.supports.length, 1);
});

test('분열된 창: 내 조각 안에 뜬다. 지워진 칸에는 뜨지 않는다. 작은 창에서도 화면 안', () => {
  const screenOf = (w, s) => project(s.x, s.y, s.z, {
    cx: 0, cy: 0, camX: w.player.x * VIEW.CAM_FOLLOW, camY: w.player.y * VIEW.CAM_FOLLOW
  });
  const cases = [];
  for (const small of [false, true]) {
    for (const px of [-1, 1]) {
      for (const cut of [{ x: 0, y: null }, { x: 40, y: -30 }, { x: null, y: 20 }]) cases.push({ small, px, cut });
    }
  }
  for (const { small, px, cut } of cases) {
    const w = setup();
    if (small) w.setBounds(244, 204);
    w.player.x = px * w.bounds.halfW * 0.7;
    w.player.y = px * w.bounds.halfH * 0.5;
    w.splitWindow(cut);
    const s = spawnSupport(w, 'shield');
    for (let i = 0; i < (SUPPORT.life - 0.1) / DT; i++) {
      w.update(DT, IDLE);
      const q = screenOf(w, s);
      assert.ok(Math.abs(q.x) < w.bounds.halfW + VIEW.MARGIN && Math.abs(q.y) < w.bounds.halfH + VIEW.MARGIN);
      for (const axis of ['x', 'y']) {
        if (cut[axis] === null) continue;
        const mine = Math.sign(w.player[axis] * (1 - VIEW.CAM_FOLLOW) - cut[axis]);
        assert.equal(Math.sign(q[axis] - cut[axis]), mine, `${axis} ${JSON.stringify({ small, px, cut, q })}`);
      }
    }
  }
  const w = setup();
  w.erased = [0, 1, 4, 7, 8, 11, 2].map((i) => cellRect(w, i));
  for (let n = 0; n < 12; n++) {
    w.supports.length = 0;
    const s = w.spawnSupport('scan');
    for (let i = 0; i < 8 / DT; i++) {
      w.update(DT, IDLE);
      if (s.age < 1) continue;
      const q = screenOf(w, s);
      // 옮겨 가는 도중이 아니라면 지워진 칸 밖
      assert.ok(!w.erased.some((r) => q.x > r.x + 30 && q.x < r.x + r.w - 30 && q.y > r.y + 30 && q.y < r.y + r.h - 30), `${q.x},${q.y}`);
    }
  }
  assert.ok(supportRegion(w).x0 < supportRegion(w).x1);
});

test('실제 진행: 1 스테이지 웨이브와 보스전에서 아이콘이 뜬다. 적 목록에는 섞이지 않는다', () => {
  const w = createWorld({ difficulty: 'normal', seed: 11, content });
  w.god = true;
  let waves = 0;
  let boss = 0;
  w.on('support', ({ phase }) => { if (phase === 'spawn') w.boss ? boss++ : waves++; });
  for (let i = 0; i < 420 / DT && w.stageIndex < 1; i++) {
    const t = w.boss ?? w.enemies.find((e) => !e.dead) ?? { x: 0, y: 80 };
    const cl = (v) => Math.max(-1, Math.min(1, v));
    w.update(DT, { ...IDLE, fire: true, moveX: cl((t.x - w.player.x) / 60), moveY: cl((t.y - w.player.y) / 60) });
    assert.ok(w.enemies.every((e) => !e.support));
  }
  assert.ok(waves >= 1, `웨이브 ${waves}`);
  assert.ok(boss >= 1, `보스전 ${boss}`);
});
