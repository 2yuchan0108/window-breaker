// 스테이지 4 「터미널」: 몹 → 포탈 선택 → 구역 1(보스 3종) → 터미널 복귀 → 승리.
import { VIEW, clamp } from '../core/shared.js';
import { createScript } from './script.js';
import { calmWindow, sweep } from './boss.js';
import { wave, row, gates, tunnelRings, checker, scanLines, blooms } from './stages.js';
import { clearOverlays, spawnIdiot, spawnBomb } from './overlays.js';
import { spawnWorm } from './virus.js';
import { huntLoop, pressureLoop, heated, ZONERS } from './patterns.js';

export const STAGE4_BOSSES = ['ransomware', 'wormqueen', 'zeroday'];
const PORTAL_SPEED = 300;
const RETURN_Z = 420;

const PORTALS = [
  { id: 'virus', label: '바이러스', color: '#7dff5a', locked: false, fx: -0.6, fy: -0.45 },
  { id: 'network', label: '네트워크', color: '#4cc9f0', locked: true, fx: 0.6, fy: -0.45 },
  { id: 'memory', label: '메모리', color: '#c77dff', locked: true, fx: -0.6, fy: 0.45 },
  { id: 'firmware', label: '펌웨어', color: '#ffb703', locked: true, fx: 0.6, fy: 0.45 }
];

function movePortals(w, z) {
  for (const p of w.portals) {
    p.x = p.fx * w.bounds.halfW;
    p.y = p.fy * w.bounds.halfH;
    p.r = clamp(w.bounds.halfH * 0.3, 60, 90);
    p.z = z;
  }
}

function makePortals(w, cleared = false) {
  w.portals.length = 0;
  for (const p of PORTALS) w.portals.push({ ...p, cleared: cleared && p.id === 'virus' });
  movePortals(w, VIEW.Z_FAR);
}

// 포탈을 from 에서 to 까지 다가오게 한다.
function approach(w, from, to, speed = PORTAL_SPEED) {
  let z = from;
  return (dt) => {
    movePortals(w, (z = Math.max(to, z - speed * dt)));
    return z <= to;
  };
}

// 잠긴 포탈에서 튕겨 나온다. 피해는 없다.
function* bounce(w, portal) {
  const p = w.player;
  const dx = -portal.x || 1;
  const dy = -portal.y;
  const len = Math.hypot(dx, dy);
  w.emit('sfx', { name: 'locked' });
  w.emit('banner', { title: '접근 거부', subtitle: `「${portal.label}」 구역은 잠겨 있다`, duration: 1.8, style: 'warning' });
  w.emit('shake', { power: 10, duration: 0.3 });
  w.emit('flash', { color: '#ff3355', duration: 0.2 });
  let t = 0;
  yield (dt) => {
    p.x = clamp(p.x + (dx / len) * 700 * dt, -w.bounds.halfW, w.bounds.halfW);
    p.y = clamp(p.y + (dy / len) * 700 * dt, -w.bounds.halfH, w.bounds.halfH);
    return (t += dt) >= 0.18;
  };
}

// 열린 포탈에 들어갈 때까지 포탈이 계속 다시 다가온다.
function* choosePortal(w) {
  makePortals(w);
  w.emit('banner', { title: '구역을 선택하라', subtitle: '포탈 안으로 들어가라', duration: 3, style: 'stage' });
  for (;;) {
    w.emit('sfx', { name: 'portal' });
    yield approach(w, VIEW.Z_FAR, 0);
    const p = w.player;
    const hit = w.portals.find((o) => Math.hypot(p.x - o.x, p.y - o.y) < o.r);
    if (hit && !hit.locked) return;
    if (hit) yield* bounce(w, hit);
    yield approach(w, 0, -180);
    movePortals(w, VIEW.Z_FAR);
    yield 0.8;
  }
}

function setZone(w, zone, name, music) {
  w.zone = zone;
  w.stageName = name;
  w.emit('music', { track: music });
}

function* settle(w, timeout = 6) {
  let t = 0;
  yield (dt) => (t += dt) > timeout || w.enemies.every((e) => e.dead);
}

const virusRow = (n, fy) =>
  Array.from({ length: n }, (_, i) => ['virus', n === 1 ? 0 : -0.7 + (1.4 * i) / (n - 1), fy, {}, i ? 0.3 : 0]);
const trojans = (...spots) => spots.map(([fx, fy], i) => ['trojan', fx, fy, {}, i ? 0.8 : 0]);

// 편성 + 웜. 웜은 편성과 함께 들어온다.
function* mixed(w, list, worms = [], timeout = 10) {
  for (const o of worms) spawnWorm(w, o);
  yield* wave(w, list, timeout);
}

// 터미널 초반: 몹이 조금씩
function* terminalWaves(w) {
  yield* mixed(w, [...virusRow(2, -0.3), ...row('drone', 2, 0.3)], [], 7);
  yield* mixed(w, [['turret', 0, -0.35], ...virusRow(2, 0.3)], [{ length: 4, fy: 0 }], 9);
  w.spawnItem('power', 0, 40, 900);
  yield* mixed(w, [...virusRow(3, 0.2), ['charger', -0.6, -0.4], ['charger', 0.6, -0.4, { wait: 1.6 }]], [], 8);
}

// 구간 안의 소제목 배너. 잠깐 숨을 돌릴 틈이 된다.
function* theme(w, title, subtitle) {
  w.emit('banner', { title, subtitle, duration: 2, style: 'spell' });
  w.emit('sfx', { name: 'glitch' });
  yield 1.2;
}

// 보급품은 지금 플레이어가 있는 곳으로 보낸다(긴 구간에서 놓치지 않게).
function supply(w, ...kinds) {
  kinds.forEach((kind, i) => w.spawnItem(kind, w.player.x + (i - (kinds.length - 1) / 2) * 50, w.player.y, 700));
}

// 웜 행렬: 좌우에서 번갈아 줄지어 지나간다.
function* wormParade(w, rows, gap = 2.2) {
  for (let i = 0; i < rows.length; i++) {
    spawnWorm(w, { fy: rows[i], dir: i % 2 ? -1 : 1 });
    yield gap;
  }
}

// 트로이 매복: 네 귀퉁이에서 한꺼번에 위장한 채 다가온다.
const ambush = (spread, rise) => [[-spread, -rise], [spread, rise], [spread, -rise], [-spread, rise]]
  .map(([fx, fy], i) => ['trojan', fx, fy, {}, i ? 0.5 : 0]);

// 각 보스 앞의 웨이브. 바이러스 몹과 기존 몹이 섞여 나오고 뒤로 갈수록 까다로워진다.
// 논리 폭탄이 떠 있는 동안에는 대상 몹이 함께 나온다: 그 몹은 피해서 나머지만 골라 쏜다.
const ZONE_WAVES = [
  // 랜섬웨어 전: 감염 입구 → 큐브 오류 지대 → 웜 행렬
  function* (w) {
    yield* theme(w, '감염 입구', '바이러스가 몰려온다');
    yield* mixed(w, [...virusRow(3, -0.3), ...row('drone', 3, 0.35, 0.4)], [], 8);
    yield* mixed(w, [...trojans([-0.5, -0.2], [0.5, 0.2]), ['turret', 0, -0.35], ['charger', 0, 0.4, { wait: 1.8 }]], [], 10);
    spawnIdiot(w);
    yield* mixed(w, [['mine', -0.5, -0.3], ['mine', 0.5, -0.3], ['mine', 0, 0.4, {}, 1.2]],
      [{ fy: -0.35, dir: 1 }, { fy: 0.35, dir: -1 }], 10);

    yield* theme(w, '큐브 오류 지대', '깨진 벽의 틈을 찾아라');
    for (const e of virusRow(2, -0.5)) w.spawnEnemy(e[0], { x: 0, y: 0, z: VIEW.Z_FAR, fx: e[1], fy: e[2] });
    yield* gates(w, 5, '#7dff5a');
    supply(w, 'life', 'power');
    yield* tunnelRings(w, 4, '#7dff5a');

    yield* theme(w, '웜 행렬', '머리를 노려라');
    spawnIdiot(w);
    yield* wormParade(w, [-0.4, 0.3, -0.1]);
    yield* mixed(w, [['sniper', -0.8, -0.6], ['sniper', 0.8, 0.5, {}, 1]], [{ fy: 0.45, dir: -1 }], 9);
    yield* mixed(w, [['splitter', 0, -0.1], ...virusRow(3, -0.45), ['trojan', 0, 0.3, {}, 1.5], ['sniper', 0.8, -0.6]], [], 11);
  },
  // 웜 퀸 전: 논리 폭탄 → 트로이 매복 → 감염된 둥지
  function* (w) {
    yield* theme(w, '지뢰밭 프로세스', 'Danger 창의 몹은 쏘지 마라');
    spawnBomb(w, 'virus');
    // 바이러스는 두고 드론과 포탑만 골라 쏜다
    yield* mixed(w, [...virusRow(2, -0.1), ['turret', -0.6, -0.35], ...row('drone', 3, 0.4, 0.4), ['sniper', 0.8, -0.6, {}, 1]], [], 10);
    yield* mixed(w, [['shield', 0, 0], ...trojans([-0.6, 0.3], [0.6, -0.2]), ...row('charger', 3, -0.5, 0.8, { wait: 1.2 })], [], 10);

    yield* theme(w, '트로이 매복', '아이템처럼 보여도 믿지 마라');
    supply(w, 'power', 'bomb'); // 진짜 보급품 사이로 위장한 목마가 섞여 온다
    yield* mixed(w, [...ambush(0.75, 0.5), ['drone', 0, -0.5, {}, 1]], [], 9);
    yield* mixed(w, [...ambush(0.45, 0.3), ['sniper', 0, -0.75], ...row('charger', 2, 0.1, 0.9, { wait: 1.3 })], [], 9);
    supply(w, 'life');
    spawnIdiot(w);

    yield* theme(w, '역류 구간', '웜이 거꾸로 올라온다');
    yield* wormParade(w, [0.4, -0.35], 2.5);
    yield* tunnelRings(w, 5, '#ffd84d');

    yield* theme(w, '감염된 둥지', '웜 사이로 골라 쏴라');
    spawnBomb(w, 'worm');
    yield* mixed(w, [['splitter', -0.4, -0.2], ['sniper', -0.8, -0.6], ['sniper', 0.8, -0.6, {}, 1], ...virusRow(2, 0.45)],
      [{ fy: 0.1, dir: -1 }], 11);
    yield* gates(w, 3, '#9bf6a0');
    yield* mixed(w, [['turret', -0.55, -0.2], ['turret', 0.55, -0.2], ...virusRow(3, 0.35)], [{ fy: -0.4, dir: 1 }], 11);
  },
  // 제로데이 전: 연쇄 폭탄 → 팝업 폭주 → 시스템 붕괴
  function* (w) {
    yield* theme(w, '연쇄 폭탄', '대상이 계속 바뀐다');
    spawnIdiot(w);
    spawnBomb(w, 'trojan');
    yield* mixed(w, [...trojans([-0.35, 0], [0.35, 0.1]), ['shield', 0, -0.3], ['sniper', -0.8, -0.6], ...virusRow(3, 0.45), ['trojan', 0, 0.4, {}, 3]], [], 10);
    spawnBomb(w, 'virus');
    yield* mixed(w, [...virusRow(3, 0.1), ['turret', -0.65, -0.35], ['splitter', 0.5, -0.2], ...row('mine', 3, 0.55, 0.4)],
      [{ fy: -0.4, dir: -1 }], 11);
    supply(w, 'life', 'power');

    yield* theme(w, '팝업 폭주', 'X 를 눌러 시야를 되찾아라');
    for (let i = 0; i < 3; i++) spawnIdiot(w);
    yield* mixed(w, [['shield', -0.4, 0], ['shield', 0.4, 0, {}, 1], ...row('drone', 4, -0.5, 0.5)], [], 10);
    yield* mixed(w, [['turret', 0, -0.35], ['splitter', -0.5, 0.3], ...row('mine', 3, 0.5, 0.6)], [], 9);

    yield* theme(w, '큐브 붕괴', '칸을 옮겨 다녀라');
    supply(w, 'bomb');
    yield* checker(w, 4, '#9bf6a0');
    yield* scanLines(w, 4);
    yield* blooms(w, 2, '#7dff5a');

    yield* theme(w, '시스템 붕괴', '마지막 감염 파동');
    supply(w, 'life');
    spawnBomb(w, 'worm');
    yield* mixed(w, [['shield', -0.45, 0], ['turret', 0.55, -0.3], ['sniper', 0, -0.75, {}, 1], ['trojan', 0, 0.3, {}, 1],
      ...row('charger', 3, 0.6, 0.7, { wait: 1.6 })], [{ fy: 0, dir: 1 }, { fy: -0.5, dir: -1 }], 13);
  }
];

function* bossFight(w, index) {
  sweep(w, true);
  clearOverlays(w);
  w.emit('music', { track: 'none' });
  w.emit('banner', { title: 'WARNING', subtitle: '감염원 접근 중', duration: 2.2, style: 'warning' });
  w.emit('sfx', { name: 'warn' });
  w.spawnItem('life', -90, 40, 800);
  w.spawnItem('power', 0, 40, 800);
  w.spawnItem('bomb', 90, 40, 800);
  yield 2.4;
  w.emit('music', { track: index === STAGE4_BOSSES.length - 1 ? 'finalBoss' : 'boss' });
  const boss = w.spawnEnemy(STAGE4_BOSSES[index], { x: 0, y: 0, z: VIEW.Z_FAR });
  yield () => boss.dead;
  clearOverlays(w);
  w.player.dashLock = 0;
  w.player.bombLock = 0;
}

// world.startBoss(0~2) 가 있으면 터미널과 앞의 웨이브를 건너뛰고 그 보스부터.
export function* stage4(w, flow, source) {
  const skip = Number.isInteger(w.startBoss) ? clamp(w.startBoss, 0, STAGE4_BOSSES.length - 1) : null;
  const layers = () => {
    flow.hunt = createScript(huntLoop(w, source, ['cage', 'snipe', 'cut', 'pincer'], { every: heated(w, 0.75), delay: 1.5 }));
    flow.zone = createScript(huntLoop(w, source, ZONERS, { every: heated(w, 1.3), delay: 2.5 }));
    flow.press = createScript(pressureLoop(w, source, { cycle: 0.9, delay: 1, color: '#9bf6a0' }));
  };
  const quiet = () => { flow.hunt = flow.press = flow.zone = null; };

  if (skip === null) {
    setZone(w, 'terminal', '터미널', 'terminal');
    w.emit('banner', { title: 'STAGE 4', subtitle: '터미널', duration: 2.5, style: 'stage' });
    w.emit('sfx', { name: 'glitch' });
    w.emit('flash', { color: '#7dff5a', duration: 0.4 });
    w.spawnItem('life', 0, 100, 700);
    yield 2.5;
    layers();
    yield* terminalWaves(w);
    quiet();
    yield* settle(w, 5);
    sweep(w, true);
    yield* choosePortal(w);
    w.portals.length = 0;
  }

  w.emit('sfx', { name: 'portal' });
  w.emit('flash', { color: '#7dff5a', duration: 0.5 });
  w.emit('shake', { power: 10, duration: 0.6 });
  sweep(w, true);
  setZone(w, 'virus', '구역 1 「바이러스」', 'virus');
  w.emit('banner', { title: '구역 1', subtitle: '「바이러스」', duration: 2.5, style: 'stage' });
  yield 2.5;

  for (let i = skip ?? 0; i < STAGE4_BOSSES.length; i++) {
    if (i !== skip) {
      if (i > 0) w.emit('music', { track: 'virus' });
      layers();
      yield* ZONE_WAVES[i](w);
      quiet();
      yield* settle(w);
    }
    yield* bossFight(w, i);
    yield 3.5;
  }

  // 터미널 복귀: 완료 표시를 보여 준 뒤 승리
  sweep(w, true);
  clearOverlays(w);
  calmWindow(w);
  setZone(w, 'terminal', '터미널', 'terminal');
  makePortals(w, true);
  w.emit('sfx', { name: 'portal' });
  w.emit('flash', { color: '#ffffff', duration: 0.5 });
  w.emit('banner', { title: '구역 1 정화 완료', subtitle: '터미널로 복귀', duration: 3, style: 'stage' });
  yield approach(w, VIEW.Z_FAR, RETURN_Z, PORTAL_SPEED * 1.5);
  w.emit('sfx', { name: 'locked' });
  w.emit('banner', { title: '접근 거부', subtitle: '남은 구역은 아직 잠겨 있다', duration: 2.5, style: 'warning' });
  yield 3.5;
}
