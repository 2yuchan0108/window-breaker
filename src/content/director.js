// 스테이지 진행.
import { clamp } from '../core/shared.js';
import { createScript } from './script.js';
import { calmWindow } from './boss.js';
import { STAGES } from './stages.js';
import { stage4 } from './stage4.js';
import { stage5, DISPLAY_STAGE } from './stage5.js';
import { stage6, ARCADE_STAGE } from './stage6.js';
import { updateOverlays, clearOverlays } from './overlays.js';
import { restoreEffects, updateAmbient } from './effects.js';
import { saveCheckpoint } from './checkpoint.js';
import { trackMotion, huntLoop, pressureLoop, farFrom } from './patterns.js';

// 웨이브 중 추적 공격은 살아 있는 적에게서 나간다.
function waveSource(world) {
  const list = world.enemies.filter((e) => !e.dead && !e.isBoss && e.z >= 350 && e.z <= 1100);
  if (list.length) {
    const e = world.rng.pick(list);
    return { x: e.x, y: e.y, z: e.z };
  }
  return farFrom(world.rng.range(-250, 250), world.rng.range(-150, 100));
}

function* campaign(world, start, flow) {
  for (let s = start; s < STAGES.length; s++) {
    const stage = STAGES[s];
    world.stageIndex = s;
    world.stageName = stage.name;
    calmWindow(world);
    world.emit('music', { track: stage.music });
    world.emit('banner', { title: stage.title, subtitle: stage.name, duration: 2.5, style: 'stage' });
    saveCheckpoint(world, { stage: s, zone: null, bossIndex: 0, zonesCleared: [], label: `스테이지 ${s + 1} 「${stage.name}」` });
    // 중간 스테이지부터 시작하면 화력을 보충해 준다(이어하기는 저장한 파워를 쓴다)
    if (s === start && !world.checkpoint) for (let i = 0; i < s * 2; i++) world.spawnItem('power', (i - 1.5) * 40, 100, 500);
    yield 2.5;
    flow.hunt = createScript(huntLoop(world, () => waveSource(world), stage.hunts, { every: stage.huntEvery, delay: 3 }));
    flow.press = createScript(pressureLoop(world, () => waveSource(world), { cycle: 1.6 - s * 0.1, delay: 3 }));
    yield* stage.waves(world);
    flow.hunt = flow.press = null;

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

    world.emit('banner', { title: `${stage.title} CLEAR`, subtitle: '보급품을 챙겨라', duration: 3, style: 'stage' });
    yield 5;
  }
  world.stageIndex = STAGES.length;
  calmWindow(world);
  // 4, 5 스테이지부터 시작하면 화력을 보충해 준다
  if (start >= STAGES.length && !world.checkpoint) for (let i = 0; i < 4 + (start - STAGES.length); i++) world.spawnItem('power', (i - 1.5) * 40, 100, 500);
  if (start <= STAGES.length) yield* stage4(world, flow, () => waveSource(world));
  calmWindow(world);
  // 테스트용: world.lastStage = 3 이면 스테이지 4 에서, 4 이면 스테이지 5 에서 끝낸다(기본은 스테이지 6 의 최종 보스 뒤)
  if ((world.lastStage ?? ARCADE_STAGE) < DISPLAY_STAGE) {
    world.win();
    return;
  }
  // 스테이지 4 의 끝(KERNEL 격파)은 스테이지 5 로, 스테이지 5 의 끝(GLASS 격파)은 스테이지 6 으로 이어진다. 엔딩은 스테이지 6 의 최종 보스 뒤.
  if (start <= DISPLAY_STAGE) {
    world.stageIndex = DISPLAY_STAGE;
    world.zone = null;
    world.residue = null;
    yield* stage5(world, flow, () => waveSource(world));
    calmWindow(world);
  }
  if ((world.lastStage ?? ARCADE_STAGE) < ARCADE_STAGE) {
    world.win();
    return;
  }
  world.stageIndex = ARCADE_STAGE;
  world.zone = null;
  world.residue = null;
  yield* stage6(world, flow, () => waveSource(world));
  calmWindow(world);
  world.win();
}

// 엔진은 첫 update 때 director 를 만든다(그때 world.startStage 가 설정돼 있다).
export function createDirector(world, { startStage = 0 } = {}) {
  let script = null;
  const flow = { hunt: null, press: null, zone: null };
  // 게임이 끝나면(패배 포함) 창을 반드시 원상복구한다.
  world.on('state', () => {
    restoreEffects(world);
    clearOverlays(world);
    calmWindow(world);
    if (world.portals) world.portals.length = 0;
  });
  return {
    update(dt) {
      if (world.state && world.state !== 'playing') return;
      if (!script) {
        const start = clamp(Math.floor(world.startStage ?? startStage) || 0, 0, STAGES.length + 2);
        script = createScript(campaign(world, start, flow));
      }
      trackMotion(world, dt);
      updateOverlays(world, dt);
      if (world.state && world.state !== 'playing') return; // 논리 폭탄으로 쓰러졌을 수 있다
      script.update(dt);
      flow.hunt?.update(dt);
      flow.press?.update(dt);
      flow.zone?.update(dt);
      if (!world.state || world.state === 'playing') updateAmbient(world, dt);
    }
  };
}
