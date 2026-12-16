// 스테이지 6 「아케이드」: 화면 밖으로 나온 신호가 도착한 오락실. 구간 셋: 웨이브 → 보스.
//   구간 1 → CRANE(크레인), 구간 2 → BEAT(리듬 게임기), 구간 3 → JACKPOT(마지막 동전, 최종 보스). 격파하면 엔딩.
// 이어하기 저장: { stage: 5, bossIndex: 0..2 } = 그 번째 구간(웨이브 앞)부터.
import { VIEW, clamp } from '../core/shared.js';
import { createScript } from './script.js';
import { calmWindow, sweep } from './boss.js';
import { clearOverlays } from './overlays.js';
import { saveCheckpoint } from './checkpoint.js';
import { huntLoop, pressureLoop, heated, ZONERS } from './patterns.js';
import { wave, row, gates, tunnelRings, checker, blooms } from './stages.js';

export const ARCADE_STAGE = 5; // world.stageIndex / 저장의 stage
export const ARCADE_BOSSES = ['crane', 'beat', 'jackpot'];
export const ARCADE_WAVE_FIERCE = [0.45, 0.42, 0.4]; // 구간별 추적 층 간격 배율(스테이지 5 는 0.75/0.6/0.5)
const COLOR = '#ffd23f';
const SHOT = '#ffe9a0';

const BOSS_INTRO = [
  { warning: '크레인이 내려온다', music: 'arcadeBoss' },
  { warning: '박자가 시작된다', music: 'arcadeBoss' },
  { warning: '마지막 동전이 굴러온다', music: 'jackpotBoss' }
];

function* theme(w, title, subtitle) {
  w.emit('banner', { title, subtitle, duration: 2, style: 'spell' });
  w.emit('sfx', { name: 'coin' });
  yield 1.2;
}

// 보급품은 지금 플레이어가 있는 곳으로
function supply(w, ...kinds) {
  kinds.forEach((kind, i) => w.spawnItem(kind, w.player.x + (i - (kinds.length - 1) / 2) * 50, w.player.y, 700));
}

// ── 구간별 웨이브 ──
export const ARCADE_WAVES = [
  // 구간 1: 오락실에 들어선다. 동전과 티켓에 익숙해지고, 조이스틱을 만난다.
  function* (w) {
    yield* theme(w, '동전 투입', '튀어 오르는 동전');
    yield* wave(w, row('token', 3, -0.4), 9);
    yield* wave(w, [['stick', 0, -0.35], ['token', -0.7, 0.3, {}, 1.0], ['token', 0.7, 0.3, {}, 0.2]], 12);
    w.spawnItem('power', 0, 40, 900);
    yield* theme(w, '티켓 코너', '종이띠가 길게 놓인다');
    yield* wave(w, [['ticket', 0, -0.55], ...row('token', 2, 0.3, 0.4)], 13);
    yield* gates(w, 2, COLOR);
    yield* wave(w, [['turret', 0, -0.5], ['token', -0.65, 0.2, {}, 0.6], ['token', 0.65, 0.2, {}, 0.2]], 13);
    yield* checker(w, 3, COLOR);
    yield* wave(w, [['stick', -0.5, -0.3], ['stick', 0.5, -0.2, {}, 1.0]], 12);
    supply(w, 'life');
    yield* wave(w, [['ticket', -0.5, -0.4], ['token', 0.2, -0.6, {}, 0.5], ['token', 0.6, 0.2, {}, 0.8]], 13);
    yield* tunnelRings(w, 3, COLOR);
    yield* wave(w, [['token', -0.6, -0.3], ['token', 0.6, -0.3, {}, 0.8], ['stick', 0, -0.55, {}, 1.0]], 13);
  },
  // 구간 2: 핀볼과 슬롯머신. 한 번에 둘씩.
  function* (w) {
    yield* theme(w, '핀볼 코너', '벽에 튕겨 온다');
    yield* wave(w, [['pinball', -0.5, -0.3], ['pinball', 0.5, -0.3, {}, 0.8], ['token', 0, -0.6, {}, 0.6]], 13);
    yield* wave(w, [['slot', 0, -0.6], ['ticket', 0.7, 0.1, {}, 1.2]], 15);
    yield* gates(w, 3, '#b48cff');
    w.spawnItem('power', 0, 40, 900);
    yield* theme(w, '슬롯 코너', '멈춘 그림이 공격이다');
    yield* wave(w, [['pinball', -0.6, -0.4], ['stick', 0.5, -0.3, {}, 0.7], ['slot', 0, -0.62, {}, 1.2]], 15);
    yield* blooms(w, 2, '#4de1ff');
    yield* wave(w, [['stick', -0.6, -0.4], ['stick', 0.6, -0.4, {}, 1.2], ...row('token', 3, 0.3, 0.3)], 14);
    supply(w, 'life');
    yield* wave(w, [['shield', 0, 0], ['pinball', -0.6, -0.5, {}, 0.8], ['sniper', 0.8, -0.6, {}, 0.8]], 14);
    yield* tunnelRings(w, 4, '#4de1ff');
    yield* checker(w, 3, '#b48cff');
    yield* wave(w, [['pinball', 0.5, -0.4], ['ticket', -0.5, -0.3, {}, 0.8], ['token', 0, 0.3, {}, 0.6]], 14);
  },
  // 구간 3: 오락실이 한꺼번에 켜진다. 모든 몹이 섞인다.
  function* (w) {
    yield* theme(w, '개점 시간', '모든 기계가 켜졌다');
    yield* wave(w, [['stick', -0.5, -0.4], ['slot', 0.1, -0.65, {}, 0.5], ['token', -0.7, 0.3, {}, 0.5], ['token', 0.7, 0.3, {}, 0.2]], 14);
    yield* blooms(w, 2, '#ffd23f');
    yield* wave(w, [['pinball', -0.55, -0.3], ['pinball', 0.55, -0.3, {}, 0.8], ['ticket', 0, 0.2, {}, 0.6], ...row('token', 3, 0.35, 0.25)], 14);
    supply(w, 'life', 'power');
    yield* gates(w, 3, '#ff5a6e');
    yield* wave(w, [['ticket', 0, -0.4], ['slot', 0, -0.68, {}, 0.6], ['stick', 0, 0.62, {}, 1.4], ['pinball', -0.7, 0.2, {}, 0.6]], 16);
    w.spawnItem('bomb', 0, 40, 900);
    yield* wave(w, [['sniper', -0.75, -0.55], ['stick', 0.5, -0.4, {}, 0.5], ['ticket', 0, 0.2, {}, 1.0], ['token', 0.7, 0.3, {}, 0.3]], 15);
    yield* tunnelRings(w, 4, '#b48cff');
    yield* wave(w, [['slot', -0.55, -0.3], ['pinball', 0.55, -0.3, {}, 0.6], ['stick', 0, 0.1, {}, 1.0]], 14);
    yield* wave(w, [['slot', 0, -0.62], ['stick', -0.7, -0.2, {}, 0.5], ['ticket', 0.7, -0.2, {}, 0.5], ['pinball', 0, 0.3, {}, 0.8]], 15);
  }
];

function* settle(w, timeout = 6) {
  let t = 0;
  yield (dt) => (t += dt) > timeout || w.enemies.every((e) => e.dead);
}

function* bossFight(w, index) {
  const intro = BOSS_INTRO[index];
  sweep(w, true);
  clearOverlays(w);
  w.emit('music', { track: 'none' });
  w.emit('banner', { title: 'WARNING', subtitle: intro.warning, duration: 2.2, style: 'warning' });
  w.emit('sfx', { name: 'warn' });
  w.spawnItem('life', -90, 40, 800);
  w.spawnItem('power', 0, 40, 800);
  w.spawnItem('bomb', 90, 40, 800);
  if (index === ARCADE_BOSSES.length - 1) {
    w.spawnItem('life', -30, 40, 800);
    w.spawnItem('life', 30, 40, 800);
  }
  yield 2.4;
  w.emit('music', { track: intro.music });
  const boss = w.spawnEnemy(ARCADE_BOSSES[index], { x: 0, y: 0, z: VIEW.Z_FAR });
  yield () => boss.dead;
  clearOverlays(w);
  w.player.dashLock = 0;
  w.player.bombLock = 0;
}

// 이어하기(world.checkpoint)는 저장한 구간의 웨이브 앞부터. world.startBoss(0~2) 는 테스트용: 그 보스 앞(웨이브 없이)부터.
export function* stage6(w, flow, source) {
  const saved = w.checkpoint?.stage === ARCADE_STAGE ? w.checkpoint : null;
  let from = clamp(saved?.bossIndex | 0, 0, ARCADE_BOSSES.length - 1);
  let skipFirst = false;
  if (w.startStage === ARCADE_STAGE && Number.isInteger(w.startBoss)) {
    from = clamp(w.startBoss, 0, ARCADE_BOSSES.length - 1);
    skipFirst = true;
  }

  const layers = (i) => {
    const k = ARCADE_WAVE_FIERCE[i] ?? 1;
    flow.hunt = createScript(huntLoop(w, source, ['cage', 'snipe', 'cut', 'pincer'], { every: heated(w, 0.8 * k), delay: 1.5 }));
    flow.zone = createScript(huntLoop(w, source, ZONERS, { every: heated(w, 1.4 * k), delay: 2.5 }));
    flow.press = createScript(pressureLoop(w, source, { cycle: 0.9, delay: 1, color: SHOT }));
  };
  const quiet = () => { flow.hunt = flow.press = flow.zone = null; };

  sweep(w, true);
  clearOverlays(w);
  calmWindow(w);
  w.zone = 'arcade';
  w.stageName = '아케이드';
  w.emit('music', { track: 'arcade' });
  w.emit('banner', { title: 'STAGE 6', subtitle: '아케이드', duration: 2.8, style: 'stage' });
  w.emit('sfx', { name: 'coin' });
  w.emit('flash', { color: COLOR, duration: 0.4 });
  if (from === 0 && !skipFirst) w.spawnItem('life', 0, 100, 700);
  yield 2.6;

  for (let i = from; i < ARCADE_BOSSES.length; i++) {
    if (!(skipFirst && i === from)) {
      saveCheckpoint(w, {
        stage: ARCADE_STAGE, zone: null, bossIndex: i, zonesCleared: [],
        label: i === 0 ? '스테이지 6 「아케이드」' : `아케이드 · 구간 ${i + 1}`
      });
      if (i > from || !saved) w.emit('music', { track: 'arcade' });
      layers(i);
      yield* ARCADE_WAVES[i](w);
      quiet();
      yield* settle(w);
    }
    yield* bossFight(w, i);
    yield 3.5;
    if (i < ARCADE_BOSSES.length - 1) {
      w.emit('banner', { title: `구간 ${i + 1} 돌파`, subtitle: '보급품을 챙겨라', duration: 3, style: 'stage' });
      w.spawnItem('life', -40, 100, 700);
      w.spawnItem('life', 40, 100, 700);
      yield 3;
    }
  }
  sweep(w, true);
  w.emit('banner', { title: '마지막 동전이 떨어졌다', subtitle: '오락실의 불이 꺼진다', duration: 3.6, style: 'stage' });
  w.emit('flash', { color: '#ffffff', duration: 0.8 });
  yield 4.2;
}
