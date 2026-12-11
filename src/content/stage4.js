// 스테이지 4 「터미널」: 몹 → 포탈 선택 → 구역 1(보스 3종) → 터미널 복귀 → 승리.
import { VIEW, clamp } from '../core/shared.js';
import { createScript } from './script.js';
import { calmWindow, sweep } from './boss.js';
import { wave } from './stages.js';
import { clearOverlays, spawnIdiot, spawnBomb } from './overlays.js';
import { spawnWorm } from './virus.js';
import { huntLoop, pressureLoop } from './patterns.js';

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

function* wormWave(w, list, timeout = 10) {
  const spawned = list.flatMap((o) => spawnWorm(w, o));
  let t = 0;
  yield (dt) => (t += dt) >= timeout || spawned.every((e) => e.dead);
  yield 0.6;
}

const trojans = (...spots) => spots.map(([fx, fy], i) => ['trojan', fx, fy, {}, i ? 0.8 : 0]);

// 터미널 초반: 몹이 조금씩
function* terminalWaves(w) {
  yield* wave(w, virusRow(2, -0.3), 7);
  yield* wormWave(w, [{ length: 4, fy: 0 }], 8);
  w.spawnItem('power', 0, 40, 900);
  yield* wave(w, virusRow(3, 0.2), 8);
}

// 각 보스 앞의 웨이브
const ZONE_WAVES = [
  // 랜섬웨어 전: 몹 소개 + idiot 창
  function* (w) {
    yield* wave(w, virusRow(3, -0.3), 8);
    yield* wave(w, trojans([-0.5, -0.2], [0.5, 0.2], [0, -0.4]), 9);
    spawnIdiot(w);
    yield* wormWave(w, [{ fy: -0.35, dir: 1 }, { fy: 0.35, dir: -1 }], 11);
    w.spawnItem('power', 0, 40, 900);
    spawnIdiot(w);
    yield* wave(w, [...virusRow(4, -0.2), ['trojan', 0, 0.3, {}, 1.5]], 10);
  },
  // 웜 퀸 전: 논리 폭탄
  function* (w) {
    spawnBomb(w, 'virus');
    yield 1.2;
    // 바이러스는 건드리지 말고 트로이 목마만 골라 쏜다
    yield* wave(w, [...virusRow(2, -0.4), ...trojans([0, 0.1], [-0.6, 0.3])], 9);
    yield* wave(w, virusRow(3, 0.1), 8);
    spawnIdiot(w);
    spawnBomb(w, 'worm');
    spawnWorm(w, { fy: 0.3, dir: -1 });
    yield 0.8;
    yield* wave(w, virusRow(4, -0.35), 10);
    w.spawnItem('bomb', 0, 40, 900);
  },
  // 제로데이 전: 섞어서
  function* (w) {
    spawnIdiot(w);
    spawnBomb(w, 'trojan');
    yield* wave(w, [...trojans([-0.4, 0], [0.4, 0]), ...virusRow(3, -0.45)], 10);
    spawnBomb(w, 'virus');
    yield* wormWave(w, [{ fy: 0, dir: 1 }, { fy: -0.4, dir: -1 }], 11);
    w.spawnItem('power', 0, 40, 900);
    spawnIdiot(w);
    yield* wave(w, [...virusRow(3, 0.3), ['trojan', 0, -0.3, {}, 1]], 10);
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
    flow.hunt = createScript(huntLoop(w, source, ['snipe', 'cage', 'strike', 'cut'], { every: 1.6, delay: 4 }));
    flow.press = createScript(pressureLoop(w, source, { cycle: 2.4, delay: 3, color: '#9bf6a0' }));
  };
  const quiet = () => { flow.hunt = flow.press = null; };

  if (skip === null) {
    setZone(w, 'terminal', '터미널', 'terminal');
    w.emit('banner', { title: 'STAGE 4', subtitle: '터미널', duration: 2.5, style: 'stage' });
    w.emit('sfx', { name: 'glitch' });
    w.emit('flash', { color: '#7dff5a', duration: 0.4 });
    w.spawnItem('life', 0, 100, 700);
    yield 2.5;
    yield* terminalWaves(w);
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
