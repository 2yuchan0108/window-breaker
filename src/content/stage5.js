// 스테이지 5 「디스플레이」: 커널을 쓰러뜨린 신호가 화면 밖으로 나간다. 구간 셋: 웨이브 → 보스.
//   구간 1 → MOSAIC(해상도), 구간 2 → V-SYNC(화면 찢어짐), 구간 3 → GLASS(유리, 최종 보스). 격파하면 엔딩.
// 이어하기 저장: { stage: 4, bossIndex: 0..2 } = 그 번째 구간(웨이브 앞)부터.
import { VIEW, clamp } from '../core/shared.js';
import { createScript } from './script.js';
import { calmWindow, sweep } from './boss.js';
import { clearOverlays } from './overlays.js';
import { saveCheckpoint } from './checkpoint.js';
import { huntLoop, pressureLoop, heated, ZONERS } from './patterns.js';
import { wave, row, gates, tunnelRings, checker, blooms } from './stages.js';

export const DISPLAY_STAGE = 4; // world.stageIndex / 저장의 stage
export const DISPLAY_BOSSES = ['mosaic', 'vsync', 'glass'];
export const WAVE_FIERCE = [0.75, 0.6, 0.5]; // 구간별 추적 층 간격 배율
const COLOR = '#ff4fd8';
const SHOT = '#ffa8ee';

const BOSS_INTRO = [
  { warning: '해상도가 무너지는 중', music: 'boss' },
  { warning: '화면이 찢어지는 중', music: 'boss' },
  { warning: '유리 너머에서 무언가 다가온다', music: 'glassBoss' }
];

function* theme(w, title, subtitle) {
  w.emit('banner', { title, subtitle, duration: 2, style: 'spell' });
  w.emit('sfx', { name: 'glitch' });
  yield 1.2;
}

// 보급품은 지금 플레이어가 있는 곳으로
function supply(w, ...kinds) {
  kinds.forEach((kind, i) => w.spawnItem(kind, w.player.x + (i - (kinds.length - 1) / 2) * 50, w.player.y, 700));
}

// ── 구간별 웨이브 ──
export const DISPLAY_WAVES = [
  // 구간 1: 화면이 켜진다. 데드 픽셀과 커서에 익숙해지고, 주사선과 번인을 만난다.
  function* (w) {
    yield* theme(w, '화면 켜짐', '죽은 픽셀이 깜빡인다');
    yield* wave(w, row('pixel', 3, -0.4), 9);
    yield* wave(w, [['cursor', 0, -0.3], ['pixel', -0.7, 0.3, {}, 1.0], ['pixel', 0.7, 0.3, {}, 0.2]], 12);
    w.spawnItem('power', 0, 40, 900);
    yield* theme(w, '주사선', '선의 틈에 서라');
    yield* wave(w, [['raster', 0, -0.62], ...row('pixel', 2, 0.3, 0.4)], 13);
    yield* gates(w, 2, COLOR);
    yield* wave(w, [['turret', 0, -0.5], ['pixel', -0.65, 0.2, {}, 0.6], ['pixel', 0.65, 0.2, {}, 0.2]], 13);
    yield* checker(w, 3, COLOR);
    yield* wave(w, [['burnin', -0.5, -0.3], ['burnin', 0.5, -0.2, {}, 1.0]], 12);
    supply(w, 'life');
    yield* wave(w, [['cursor', -0.5, -0.4], ['raster', 0.2, -0.65, {}, 0.5], ['pixel', 0.6, 0.2, {}, 0.8]], 13);
  },
  // 구간 2: 잔상과 선택 상자. 한 번에 둘씩.
  function* (w) {
    yield* theme(w, '잔상 구간', '지나간 자리가 뒤늦게 쏜다');
    yield* wave(w, [['burnin', -0.5, -0.3], ['burnin', 0.5, -0.3, {}, 0.8], ['turret', 0, -0.55, {}, 0.6]], 13);
    yield* wave(w, [['raster', 0, -0.65], ['raster', 0, 0.62, {}, 1.2], ['pixel', 0.7, -0.1, {}, 0.4]], 15);
    yield* gates(w, 3, '#4df3ff');
    w.spawnItem('power', 0, 40, 900);
    yield* wave(w, [['burnin', -0.6, -0.4], ['cursor', 0.5, -0.3, {}, 0.7], ['raster', 0, -0.66, {}, 1.2]], 15);
    yield* blooms(w, 2, '#c8b6ff');
    yield* wave(w, [['cursor', -0.6, -0.4], ['cursor', 0.6, -0.4, {}, 1.2], ...row('pixel', 3, 0.3, 0.3)], 14);
    supply(w, 'life');
    yield* wave(w, [['shield', 0, 0], ['burnin', -0.6, -0.5, {}, 0.8], ['sniper', 0.8, -0.6, {}, 0.8]], 14);
    yield* tunnelRings(w, 4, '#4df3ff');
  },
  // 구간 3: 깨진 화면. 모든 몹이 섞인다.
  function* (w) {
    yield* theme(w, '깨진 화면', '모두 한꺼번에');
    yield* wave(w, [['cursor', -0.5, -0.4], ['raster', 0.1, -0.65, {}, 0.5], ['pixel', -0.7, 0.3, {}, 0.5], ['pixel', 0.7, 0.3, {}, 0.2]], 14);
    yield* blooms(w, 2, '#c8b6ff');
    yield* wave(w, [['burnin', -0.55, -0.3], ['burnin', 0.55, -0.3, {}, 0.8], ...row('pixel', 4, 0.35, 0.25)], 14);
    supply(w, 'life', 'power');
    yield* gates(w, 3, '#ff4fd8');
    yield* wave(w, [['cursor', 0, -0.4], ['raster', 0, -0.68, {}, 0.6], ['raster', 0, 0.62, {}, 1.4], ['burnin', -0.7, 0.2, {}, 0.6]], 16);
    w.spawnItem('bomb', 0, 40, 900);
    yield* wave(w, [['sniper', -0.75, -0.55], ['cursor', 0.5, -0.4, {}, 0.5], ['burnin', 0, 0.2, {}, 1.0], ['pixel', 0.7, 0.3, {}, 0.3]], 15);
    yield* tunnelRings(w, 4, '#c8b6ff');
    yield* wave(w, [['turret', -0.55, -0.3], ['turret', 0.55, -0.3, {}, 0.6], ['cursor', 0, 0.1, {}, 1.0]], 14);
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
  if (index === DISPLAY_BOSSES.length - 1) w.spawnItem('life', -30, 40, 800);
  yield 2.4;
  w.emit('music', { track: intro.music });
  const boss = w.spawnEnemy(DISPLAY_BOSSES[index], { x: 0, y: 0, z: VIEW.Z_FAR });
  yield () => boss.dead;
  clearOverlays(w);
  w.player.dashLock = 0;
  w.player.bombLock = 0;
}

// 이어하기(world.checkpoint)는 저장한 구간의 웨이브 앞부터. world.startBoss(0~2) 는 테스트용: 그 보스 앞(웨이브 없이)부터.
export function* stage5(w, flow, source) {
  const saved = w.checkpoint?.stage === DISPLAY_STAGE ? w.checkpoint : null;
  let from = clamp(saved?.bossIndex | 0, 0, DISPLAY_BOSSES.length - 1);
  let skipFirst = false;
  if (w.startStage === DISPLAY_STAGE && Number.isInteger(w.startBoss)) {
    from = clamp(w.startBoss, 0, DISPLAY_BOSSES.length - 1);
    skipFirst = true;
  }

  // 추적 층의 간격 배율(구간이 오를수록 촘촘). 스테이지 4 의 하드웨어·네트워크 구역은 0.6, 데이터베이스는 0.5.
  const layers = (i) => {
    const k = WAVE_FIERCE[i] ?? 1;
    flow.hunt = createScript(huntLoop(w, source, ['cage', 'snipe', 'cut', 'pincer'], { every: heated(w, 0.8 * k), delay: 1.5 }));
    flow.zone = createScript(huntLoop(w, source, ZONERS, { every: heated(w, 1.4 * k), delay: 2.5 }));
    flow.press = createScript(pressureLoop(w, source, { cycle: 1.0 * (0.5 + k / 2), delay: 1, color: SHOT }));
  };
  const quiet = () => { flow.hunt = flow.press = flow.zone = null; };

  sweep(w, true);
  clearOverlays(w);
  calmWindow(w);
  w.zone = 'display';
  w.stageName = '디스플레이';
  w.emit('music', { track: 'display' });
  w.emit('banner', { title: 'STAGE 5', subtitle: '디스플레이', duration: 2.8, style: 'stage' });
  w.emit('sfx', { name: 'glitch' });
  w.emit('flash', { color: COLOR, duration: 0.4 });
  if (from === 0 && !skipFirst) w.spawnItem('life', 0, 100, 700);
  yield 2.6;

  for (let i = from; i < DISPLAY_BOSSES.length; i++) {
    if (!(skipFirst && i === from)) {
      saveCheckpoint(w, {
        stage: DISPLAY_STAGE, zone: null, bossIndex: i, zonesCleared: [],
        label: i === 0 ? '스테이지 5 「디스플레이」' : `디스플레이 · 구간 ${i + 1}`
      });
      if (i > from || !saved) w.emit('music', { track: 'display' });
      layers(i);
      yield* DISPLAY_WAVES[i](w);
      quiet();
      yield* settle(w);
    }
    yield* bossFight(w, i);
    yield 3.5;
    if (i < DISPLAY_BOSSES.length - 1) {
      w.emit('banner', { title: `구간 ${i + 1} 돌파`, subtitle: '보급품을 챙겨라', duration: 3, style: 'stage' });
      w.spawnItem('life', -40, 100, 700);
      w.spawnItem('life', 40, 100, 700);
      yield 3;
    }
  }
  sweep(w, true);
  w.emit('banner', { title: '유리가 깨졌다', subtitle: '창 밖으로', duration: 3.6, style: 'stage' });
  w.emit('flash', { color: '#ffffff', duration: 0.8 });
  yield 4.2;
}
