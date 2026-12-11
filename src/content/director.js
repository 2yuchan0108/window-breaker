// 스테이지 진행.
import { clamp } from '../core/shared.js';
import { createScript } from './script.js';
import { calmWindow } from './boss.js';
import { STAGES } from './stages.js';

function* campaign(world, start) {
  for (let s = start; s < STAGES.length; s++) {
    const stage = STAGES[s];
    world.stageIndex = s;
    calmWindow(world);
    world.emit('music', { track: stage.music });
    world.emit('banner', { title: stage.title, subtitle: stage.name, duration: 2.5, style: 'stage' });
    // 중간 스테이지부터 시작하면 화력을 보충해 준다
    if (s === start) for (let i = 0; i < s * 2; i++) world.spawnItem('power', (i - 1.5) * 40, 100, 500);
    yield 2.5;
    yield* stage.waves(world);

    let t = 0;
    yield (dt) => (t += dt) > 6 || world.enemies.every((e) => e.dead);
    for (const e of world.enemies) e.dead = true;
    world.clearBullets({ toScore: true });
    world.emit('music', { track: 'none' });
    world.emit('banner', { title: 'WARNING', subtitle: '거대한 프로세스 접근 중', duration: 2.2, style: 'warning' });
    world.emit('sfx', { name: 'warn' });
    world.spawnItem('power', -60, 40, 800);
    world.spawnItem('bomb', 60, 40, 800);
    yield 2.4;

    world.emit('music', { track: stage.bossMusic });
    const boss = world.spawnEnemy(stage.boss, { x: 0, y: 0, z: 1600 });
    yield () => boss.dead;

    if (s < STAGES.length - 1) {
      world.emit('banner', { title: `${stage.title} CLEAR`, subtitle: '보급품을 챙겨라', duration: 3, style: 'stage' });
      yield 5;
    }
  }
  yield 2.5;
  calmWindow(world);
  world.win();
}

// 엔진은 첫 update 때 director 를 만든다(그때 world.startStage 가 설정돼 있다).
export function createDirector(world, { startStage = 0 } = {}) {
  let script = null;
  // 게임이 끝나면(패배 포함) 창을 반드시 원상복구한다.
  world.on('state', () => calmWindow(world));
  return {
    update(dt) {
      if (world.state && world.state !== 'playing') return;
      if (!script) {
        const start = clamp(Math.floor(world.startStage ?? startStage) || 0, 0, STAGES.length - 1);
        script = createScript(campaign(world, start));
      }
      script.update(dt);
    }
  };
}
