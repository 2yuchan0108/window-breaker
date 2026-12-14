import { aimFromScreen } from '../src/core/aim.js';
import { project } from '../src/core/shared.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, TUNE } from '../src/core/world.js';
import { createInput } from '../src/core/input.js';
import { VIEW } from '../src/core/shared.js';

const DT = 1 / 60;
const IDLE = { moveX: 0, moveY: 0, fire: false, focus: false, bombPressed: false, dashPressed: false };

function mockContent(extra = {}) {
  const log = { directorUpdates: 0, startStage: null, deaths: 0 };
  return {
    log,
    DIFFICULTIES: { normal: { name: '보통', playerHp: 3, bombs: 2 } },
    ENEMY_TYPES: {
      dummy: { hp: 5, r: 30, score: 100, sprite: 'drone', color: '#fff', update() {}, onDeath() { log.deaths++; } },
      boss: { hp: 10, r: 80, score: 5000, sprite: 'boss_root', color: '#f00', isBoss: true, update() {} },
      ...extra
    },
    createDirector(world) {
      let first = true;
      return {
        update() {
          if (first) log.startStage = world.startStage;
          first = false;
          log.directorUpdates++;
        }
      };
    }
  };
}

function setup(extra) {
  const content = mockContent(extra);
  const world = createWorld({ difficulty: 'normal', seed: 1, content });
  const events = [];
  for (const type of ['sfx', 'fx', 'state', 'hitstop', 'shake']) {
    world.on(type, (data) => events.push({ type, ...data }));
  }
  world.player.invuln = 0;
  return { world, content, events };
}

function run(world, seconds, input = {}) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) world.update(DT, { ...IDLE, ...input });
}

const bulletAtPlayer = (world, dx = 0, o = {}) => world.spawnBullet({
  x: world.player.x + dx, y: world.player.y, z: 60, vz: -600, r: 10, ...o
});

test('director 는 startStage 를 설정한 뒤 첫 update 에서 읽는다', () => {
  const { world, content } = setup();
  world.startStage = 2;
  run(world, DT);
  assert.equal(content.log.startStage, 2);
});

test('이동은 가속하고, 정밀 이동은 느리며, 경계를 넘지 않는다', () => {
  const { world } = setup();
  run(world, DT, { moveX: 1 });
  assert.ok(world.player.vx > 0 && world.player.vx < TUNE.speed);
  run(world, 0.4, { moveX: 1, focus: true });
  assert.ok(Math.abs(world.player.vx - TUNE.focusSpeed) < 2);
  run(world, 3, { moveX: 1 });
  assert.equal(world.player.x, world.bounds.halfW);
  world.setBounds(100, 100);
  assert.equal(world.player.x, 100);
  assert.ok(world.player.y <= 100);
});

test('대시는 짧은 무적과 쿨다운을 준다', () => {
  const { world } = setup();
  run(world, DT, { moveX: 1, dashPressed: true });
  assert.ok(world.player.invuln > 0);
  assert.ok(world.player.dashCooldown > 0);
  run(world, TUNE.dashTime, { moveX: 1 });
  assert.ok(world.player.x > 150);
  const x = world.player.x;
  run(world, DT, { dashPressed: true });
  assert.ok(world.player.x - x < 20, '쿨다운 중에는 대시하지 않는다');
});

test('평면을 통과하는 탄은 피해를 주고 파워를 낮추며 무적을 준다', () => {
  const { world } = setup();
  world.player.power = 3;
  bulletAtPlayer(world);
  run(world, 0.2);
  assert.equal(world.player.hp, 2);
  assert.equal(world.player.power, 2);
  assert.ok(world.player.invuln > 1);
  assert.equal(world.bullets.length, 0);
  bulletAtPlayer(world);
  run(world, 0.2);
  assert.equal(world.player.hp, 2);
});

test('스치기는 한 번만 세고, 게이지가 차면 오버드라이브가 켜졌다 꺼진다', () => {
  const { world, events } = setup();
  bulletAtPlayer(world, 30);
  run(world, 0.2);
  assert.equal(world.graze, 1);
  assert.equal(world.player.hp, 3);
  world.player.overdrive = 0.99;
  bulletAtPlayer(world, 30);
  run(world, 0.2);
  assert.ok(world.player.overdriveTime > 0);
  assert.ok(events.some((e) => e.type === 'sfx' && e.name === 'overdrive'));
  run(world, TUNE.odDuration);
  assert.equal(world.player.overdriveTime, 0);
  assert.equal(world.player.overdrive, 0);
});

test('평면에 머무는 탄(vz=0)은 거리로 판정한다', () => {
  const { world } = setup();
  bulletAtPlayer(world, 0, { z: 0, vz: 0 });
  run(world, DT);
  assert.equal(world.player.hp, 2);
});

test('god 이면 피해를 받지 않는다', () => {
  const { world } = setup();
  world.god = true;
  bulletAtPlayer(world);
  run(world, 0.2);
  assert.equal(world.player.hp, 3);
});

test('사망하면 gameover 이벤트를 정확히 한 번 보낸다', () => {
  const { world, events, content } = setup();
  for (let i = 0; i < 6; i++) {
    world.player.invuln = 0;
    world.damagePlayer(1);
  }
  assert.equal(world.state, 'gameover');
  assert.equal(world.player.alive, false);
  const before = content.log.directorUpdates;
  run(world, 1, { fire: true, bombPressed: true });
  assert.equal(content.log.directorUpdates, before);
  assert.equal(world.shots.length, 0);
  assert.equal(events.filter((e) => e.type === 'state').length, 1);
});

test('정면 사격은 살짝 빗나간 먼 적도 맞히고 처치한다', () => {
  const { world, content } = setup();
  const e = world.spawnEnemy('dummy', { x: 60, y: world.player.y, z: 1200 });
  run(world, 1.5, { fire: true });
  assert.ok(e.dead);
  assert.equal(content.log.deaths, 1);
  assert.equal(world.stats.kills, 1);
  assert.ok(world.score >= 100);
  assert.equal(world.combo, 1);
  assert.ok(world.stats.hits > 0 && world.stats.hits <= world.stats.shotsFired);
});

test('멀리 벗어난 적은 맞지 않는다', () => {
  const { world } = setup();
  const e = world.spawnEnemy('dummy', { x: 300, y: world.player.y, z: 800 });
  run(world, 1, { fire: true });
  assert.equal(e.hp, 5);
});

test('파워가 오를수록 샷이 늘고 4단계부터 유도탄이 나온다', () => {
  const counts = [];
  for (let power = 1; power <= 5; power++) {
    const { world } = setup();
    world.player.power = power;
    run(world, 0.5, { fire: true });
    counts.push(world.stats.shotsFired);
    assert.equal(world.shots.some((s) => s.kind === 'homing'), power >= 4);
  }
  for (let i = 1; i < counts.length; i++) assert.ok(counts[i] > counts[i - 1]);
});

test('폭탄은 탄을 지우고 피해를 주며 무적을 준다', () => {
  const { world } = setup();
  const e = world.spawnEnemy('dummy', { x: 400, z: 900 });
  for (let i = 0; i < 50; i++) world.spawnBullet({ x: i, z: 800 });
  run(world, DT, { bombPressed: true });
  assert.equal(world.bullets.length, 0);
  assert.ok(e.dead);
  assert.equal(world.player.bombs, 1);
  assert.equal(world.stats.bombsUsed, 1);
  assert.ok(world.player.invuln > 1.5);
});

test('보스는 hp 가 0 이어도 콘텐츠가 killEnemy 할 때까지 남는다', () => {
  const { world } = setup();
  const boss = world.spawnEnemy('boss', { z: 600 });
  assert.equal(world.boss, boss);
  world.damageEnemy(boss, 100);
  run(world, DT);
  assert.equal(world.boss, boss);
  assert.equal(boss.dead, false);
  world.killEnemy(boss);
  assert.equal(world.boss, null);
  run(world, DT);
  assert.equal(world.enemies.length, 0);
});

test('돌진해 겹친 적은 접촉 피해를 준다', () => {
  const { world } = setup();
  world.spawnEnemy('dummy', { x: world.player.x, y: world.player.y, z: 100, vz: -600 });
  run(world, 0.3);
  assert.equal(world.player.hp, 2);
});

test('장판은 예고 후에만 피해를 주고 시간이 지나면 사라진다', () => {
  const { world } = setup();
  const p = world.player;
  const h = world.spawnHazard({ shape: 'line', x1: -500, y1: p.y, x2: 500, y2: p.y, width: 20, warn: 0.5, active: 0.2 });
  run(world, 0.4);
  assert.equal(p.hp, 3);
  assert.equal(h.firing, false);
  run(world, 0.2);
  assert.equal(p.hp, 2);
  run(world, 0.2);
  assert.equal(world.hazards.length, 0);
});

test('아이템은 다가와 자석처럼 끌려오고 효과를 준다', () => {
  const { world } = setup();
  world.player.hp = 1;
  const p = world.player;
  world.spawnItem('power', p.x + 90, p.y, 300);
  world.spawnItem('life', p.x - 90, p.y, 300);
  world.spawnItem('bomb', p.x, p.y + 90, 300);
  run(world, 1.5);
  assert.equal(p.power, 2);
  assert.equal(p.hp, 2);
  assert.equal(p.bombs, 3);
  assert.equal(world.items.length, 0);
});

test('dropTable 로 드랍을 지정할 수 있다', () => {
  const { world } = setup();
  const e = world.spawnEnemy('dummy', { z: 900, dropTable: ['bomb', 'power'] });
  world.killEnemy(e);
  assert.deepEqual(world.items.map((i) => i.kind), ['bomb', 'power']);
});

test('win 은 state 이벤트를 한 번만 보낸다', () => {
  const { world, events } = setup();
  world.win();
  world.win();
  assert.equal(world.state, 'clear');
  assert.equal(events.filter((e) => e.type === 'state').length, 1);
});

test('결과가 확정된 뒤에는 점수가 변하지 않는다', () => {
  const { world } = setup();
  world.spawnBullet({ z: 800 });
  let atEnd = null;
  world.on('state', () => { atEnd = world.score; });
  world.win();
  assert.equal(atEnd, 10);
  world.spawnItem('score', world.player.x, world.player.y, 0);
  world.killEnemy(world.spawnEnemy('dummy', { z: 900 }));
  run(world, 0.5);
  assert.equal(world.score, atEnd);
});

test('탄은 2500발에서 멈추고, 그 상태의 update 가 충분히 가볍다', () => {
  const { world } = setup();
  world.god = true;
  for (let i = 0; i < 3000; i++) {
    world.spawnBullet({ x: (i % 100) * 8 - 400, y: (i % 25) * 20 - 250, z: VIEW.Z_FAR, vz: -100 });
  }
  assert.equal(world.bullets.length, TUNE.maxBullets);
  world.player.power = 5;
  for (let i = 0; i < 20; i++) world.spawnEnemy('dummy', { x: i * 40 - 400, z: 1000, hp: 1e9 });
  const start = performance.now();
  run(world, 2, { fire: true });
  const perStep = (performance.now() - start) / 120;
  assert.ok(perStep < 8, `step ${perStep.toFixed(2)}ms`);
});

test('input: 키 상태와 한 번만 소비되는 눌림', () => {
  const handlers = {};
  const target = { addEventListener: (type, fn) => { handlers[type] = fn; } };
  const input = createInput(target);
  const key = (type, code, extra) => handlers[type]({ code, ...extra });

  key('keydown', 'KeyD');
  key('keydown', 'ArrowUp');
  handlers.pointerdown({ type: 'pointerdown', button: 0, buttons: 1, clientX: 10, clientY: 20 });
  handlers.mousedown({ button: 0 });
  key('keydown', 'KeyE');
  key('keydown', 'Escape');
  let s = input.sample();
  assert.deepEqual(s, { moveX: 1, moveY: -1, fire: true, focus: false, bombPressed: true, dashPressed: false, clicked: true, pointer: { x: 10, y: 20 } });
  s = input.sample();
  assert.equal(s.bombPressed, false);
  assert.equal(input.consumePause(), true);
  assert.equal(input.consumePause(), false);

  key('keyup', 'KeyD');
  assert.equal(input.sample().moveX, 0);
  key('keydown', 'Space', { repeat: true });
  assert.equal(input.sample().dashPressed, false);
  handlers.blur();
  assert.equal(input.sample().fire, false);
});

test('마우스 조준: 커서 위의 적을 잡고, 샷이 그 적을 향해 날아가 맞힌다', () => {
  const { world } = setup();
  world.setBounds(444, 324);
  const enemy = world.spawnEnemy('dummy', { x: 250, y: -150, z: 700, hp: 1e6 });
  const view = { cx: 480, cy: 360, camX: world.player.x * VIEW.CAM_FOLLOW, camY: world.player.y * VIEW.CAM_FOLLOW };
  const q = project(enemy.x, enemy.y, enemy.z, view);
  const aim = aimFromScreen(world, q.x, q.y, 960, 720);
  assert.equal(aim.target, enemy);
  run(world, 1.5, { fire: true, aim });
  assert.ok(enemy.hp < 1e6, '조준한 적이 맞아야 한다');
  const empty = aimFromScreen(world, 5, 5, 960, 720);
  assert.equal(empty.target, null);
});

test('마우스 조준: 잡은 적은 조금 벗어나도 유지하고 움직임을 앞질러 조준한다', () => {
  const { world } = setup();
  world.setBounds(444, 324);
  const enemy = world.spawnEnemy('dummy', { x: 0, y: 0, z: 700, hp: 1e6, vx: 200 });
  run(world, 0.1, {});
  const q = project(enemy.x, enemy.y, enemy.z, { cx: 480, cy: 360, camX: world.player.x * VIEW.CAM_FOLLOW, camY: world.player.y * VIEW.CAM_FOLLOW });
  const aim = aimFromScreen(world, q.x, q.y, 960, 720);
  assert.ok(aim.x > enemy.x + 20, '진행 방향 앞을 조준한다');
  assert.equal(aimFromScreen(world, q.x + 70, q.y, 960, 720).target, null);
  assert.equal(aimFromScreen(world, q.x + 70, q.y, 960, 720, enemy).target, enemy);
});

test('input: 좌클릭을 누른 채 움직여도(buttons=0) 사격이 유지된다', () => {
  const handlers = {};
  const input = createInput({ addEventListener: (type, fn) => { handlers[type] = fn; } });
  handlers.mousedown({ button: 0 });
  for (let i = 0; i < 5; i++) handlers.pointermove({ type: 'pointermove', buttons: 0, clientX: i, clientY: i });
  assert.equal(input.sample().fire, true);
  handlers.mouseup({ button: 2 });
  assert.equal(input.sample().fire, true, '다른 버튼을 떼는 것은 무관');
  handlers.mouseup({ button: 0 });
  assert.equal(input.sample().fire, false);
});

test('창 분할: 선에 걸치면 체력 -2, 있던 조각에서 벗어날 수 없다', () => {
  const { world } = setup();
  world.setBounds(444, 324);
  run(world, 2, {});
  world.player.x = 0;
  const hp = world.player.hp;
  assert.equal(world.splitWindow({ x: 0 }), true);
  assert.equal(world.player.hp, hp - 2);
  run(world, 1.5, { moveX: -1 });
  assert.ok(world.player.x > 0, '반대 조각으로 넘어가지 못한다');
  world.unsplit();
  run(world, 1.5, { moveX: -1 });
  assert.ok(world.player.x < 0);
});

test('감속과 탄 정지/되감기', () => {
  const { world } = setup();
  const b = world.spawnBullet({ x: 0, y: 0, z: 1000, vz: -400 });
  world.timeScale = 0.5;
  run(world, 1, {});
  assert.ok(Math.abs(b.z - 800) < 20, `감속 ${b.z}`);
  world.timeScale = 1;
  world.bulletTime = 0;
  run(world, 1, {});
  assert.ok(Math.abs(b.z - 800) < 20);
  world.bulletTime = -1;
  run(world, 0.5, {});
  assert.ok(Math.abs(b.z - 1000) < 30, `되감기 ${b.z}`);
});

test('탄 배속', () => {
  const { world } = setup();
  const b = world.spawnBullet({ x: 0, y: 0, z: 1200, vz: -300 });
  world.bulletTime = 2;
  run(world, 1, {});
  assert.ok(Math.abs(b.z - 600) < 25, `배속 ${b.z}`);
});

test('창 분열 배치: 조각들은 서로 떨어지고, 조각 위의 점은 원래 좌표로 되돌아온다', async () => {
  const { splitLayout, stageToLogical } = await import('../src/core/splitLayout.js');
  for (const split of [{ x: 40, y: null }, { x: null, y: -30 }, { x: -50, y: 20 }]) {
    const layout = splitLayout(split, 960, 720, 1500, 810);
    assert.equal(layout.pieces.length, (split.x === null ? 1 : 2) * (split.y === null ? 1 : 2));
    for (const [i, a] of layout.pieces.entries()) {
      assert.ok(a.dst.x >= 0 && a.dst.y >= 0 && a.dst.x + a.dst.w <= 1500 && a.dst.y + a.dst.h <= 810, 'stage 안');
      for (const b of layout.pieces.slice(i + 1)) {
        const apart = a.dst.x + a.dst.w < b.dst.x || b.dst.x + b.dst.w < a.dst.x || a.dst.y + a.dst.h < b.dst.y || b.dst.y + b.dst.h < a.dst.y;
        assert.ok(apart, '겹치지 않는다');
      }
      const p = stageToLogical(layout, a.dst.x + a.dst.w / 2, a.dst.y + a.dst.h / 2);
      assert.ok(Math.abs(p.x - (a.src.x + a.src.w / 2)) < 0.01 && Math.abs(p.y - (a.src.y + a.src.h / 2)) < 0.01);
    }
  }
});

test('과열: 계속 쏘면 멈췄다가 식으면 다시 쏜다. 끊어 쏘면 과열되지 않는다', () => {
  const { world } = setup();
  world.heatEnabled = true;
  run(world, 4.2, { fire: true });
  assert.ok(world.player.overheat > 0);
  assert.equal(world.player.firing, false);
  run(world, 1.8, { fire: true });
  assert.equal(world.player.firing, true);
  world.player.heat = 0;
  for (let i = 0; i < 6; i++) { run(world, 2, { fire: true }); run(world, 1.2, {}); }
  assert.equal(world.player.overheat, 0);
  world.heatEnabled = false;
  run(world, 6, { fire: true });
  assert.equal(world.player.firing, true);
});

test('바람은 플레이어를 민다', () => {
  const { world } = setup();
  world.setBounds(444, 324);
  const x = world.player.x;
  world.wind = [{ x: 100, y: 0, band: 0 }];
  run(world, 1, {});
  assert.ok(world.player.x - x > 80);
});

test('좌우 반전, 사각 장판, 지워진 영역 배치', async () => {
  const { erasedLayout } = await import('../src/core/erased.js');
  const { world } = setup();
  world.setBounds(444, 324);
  run(world, 2, {});
  world.player.confused = 1;
  const x = world.player.x;
  run(world, 0.5, { moveX: 1 });
  assert.ok(world.player.x < x, '반대로 움직인다');
  run(world, 1, {});
  const hp = world.player.hp;
  world.spawnHazard({ shape: 'rect', x: world.player.x, y: world.player.y, w: 100, h: 100, warn: 0.1, active: 0.2 });
  run(world, 0.4, {});
  assert.equal(world.player.hp, hp - 1);
  const layout = erasedLayout([{ x: -100, y: -50, w: 200, h: 100 }], 960, 720);
  const area = layout.pieces.reduce((sum, p) => sum + p.dst.w * p.dst.h, 0);
  assert.equal(area, 960 * 720 - 200 * 100);
});
