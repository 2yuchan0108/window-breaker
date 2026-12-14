// 스테이지 4 「터미널」: 몹 → 포탈 선택 → 구역(보스 3종) → 터미널 복귀. 두 구역을 깨면 최종 보스, 격파하면 승리.
import { VIEW, clamp } from '../core/shared.js';
import { createScript } from './script.js';
import { calmWindow, sweep } from './boss.js';
import { clearOverlays } from './overlays.js';
import { saveCheckpoint } from './checkpoint.js';
import { huntLoop, pressureLoop, heated, ZONERS } from './patterns.js';
import { terminalWaves, VIRUS_WAVES, NETWORK_WAVES, HARDWARE_WAVES, DATABASE_WAVES, RESIDUE_WAVES } from './zoneWaves.js';

export const ZONES = {
  virus: {
    title: '구역 1', label: '바이러스', music: 'virus', color: '#7dff5a', shot: '#9bf6a0',
    bosses: ['ransomware', 'wormqueen', 'zeroday'], waves: VIRUS_WAVES, warning: '감염원 접근 중'
  },
  network: {
    title: '구역 2', label: '네트워크', music: 'network', color: '#48dbfb', shot: '#9be7ff',
    bosses: ['multitask', 'youtube', 'ddos'], waves: NETWORK_WAVES, warning: '거대한 연결 감지',
    fierce: 0.6 // 추적 층 간격 배율(네트워크는 더 사납다)
  },
  hardware: {
    title: '구역 3', label: '하드웨어', music: 'hardware', color: '#ff9f43', shot: '#ffc78a',
    bosses: ['cpu', 'gpu', 'power'], waves: HARDWARE_WAVES, warning: '장치 이상 감지',
    fierce: 0.6
  },
  database: {
    title: '구역 4', label: '데이터베이스', music: 'database', color: '#c77dff', shot: '#e0b3ff',
    bosses: ['deadlock', 'backup', 'drop'], waves: DATABASE_WAVES, warning: '무결성 위반 감지',
    fierce: 0.5
  }
};
const ALL_ZONES = Object.keys(ZONES);
export const REQUIRED_ZONES = 2; // 깨야 하는 구역 수. 나머지 구역은 최종 보스가 흡수한다
const PORTAL_SPEED = 300;

const PORTALS = [
  { id: 'virus', label: '바이러스', color: '#7dff5a', locked: false, fx: -0.6, fy: -0.45 },
  { id: 'network', label: '네트워크', color: '#4cc9f0', locked: false, fx: 0.6, fy: -0.45 },
  { id: 'database', label: '데이터베이스', color: '#c77dff', locked: false, fx: -0.6, fy: 0.45 },
  { id: 'hardware', label: '하드웨어', color: '#ffb703', locked: false, fx: 0.6, fy: 0.45 }
];

function movePortals(w, z) {
  for (const p of w.portals) {
    p.x = p.fx * w.bounds.halfW;
    p.y = p.fy * w.bounds.halfH;
    p.r = clamp(w.bounds.halfH * 0.3, 60, 90);
    p.z = z;
  }
}

function makePortals(w, cleared) {
  w.portals.length = 0;
  for (const p of PORTALS) w.portals.push({ ...p, cleared: cleared.has(p.id) });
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

// 잠겼거나 이미 깬 포탈에서는 튕겨 나온다. 피해는 없다.
function* bounce(w, portal) {
  const p = w.player;
  const dx = -portal.x || 1;
  const dy = -portal.y;
  const len = Math.hypot(dx, dy);
  w.emit('sfx', { name: 'locked' });
  w.emit('banner', {
    title: portal.locked ? '접근 거부' : '정화 완료',
    subtitle: portal.locked ? `「${portal.label}」 구역은 잠겨 있다` : '다른 구역을 골라라',
    duration: 1.8, style: 'warning'
  });
  w.emit('shake', { power: 10, duration: 0.3 });
  w.emit('flash', { color: '#ff3355', duration: 0.2 });
  let t = 0;
  yield (dt) => {
    p.x = clamp(p.x + (dx / len) * 700 * dt, -w.bounds.halfW, w.bounds.halfW);
    p.y = clamp(p.y + (dy / len) * 700 * dt, -w.bounds.halfH, w.bounds.halfH);
    return (t += dt) >= 0.18;
  };
}

// 열린 포탈에 들어갈 때까지 포탈이 계속 다시 다가온다. 들어간 구역의 id 를 돌려준다.
function* choosePortal(w, cleared) {
  makePortals(w, cleared);
  w.emit('banner', { title: '구역을 선택하라', subtitle: '포탈 안으로 들어가라', duration: 3, style: 'stage' });
  for (;;) {
    w.emit('sfx', { name: 'portal' });
    yield approach(w, VIEW.Z_FAR, 0);
    const p = w.player;
    const hit = w.portals.find((o) => Math.hypot(p.x - o.x, p.y - o.y) < o.r);
    if (hit && !hit.locked && !hit.cleared) {
      w.portals.length = 0;
      return hit.id;
    }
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

function* bossFight(w, zone, index) {
  sweep(w, true);
  clearOverlays(w);
  w.emit('music', { track: 'none' });
  w.emit('banner', { title: 'WARNING', subtitle: zone.warning, duration: 2.2, style: 'warning' });
  w.emit('sfx', { name: 'warn' });
  w.spawnItem('life', -90, 40, 800);
  w.spawnItem('power', 0, 40, 800);
  w.spawnItem('bomb', 90, 40, 800);
  yield 2.4;
  w.emit('music', { track: index === zone.bosses.length - 1 ? 'finalBoss' : 'boss' });
  const boss = w.spawnEnemy(zone.bosses[index], { x: 0, y: 0, z: VIEW.Z_FAR });
  yield () => boss.dead;
  clearOverlays(w);
  w.player.dashLock = 0;
  w.player.bombLock = 0;
}

// 구역 하나. from 번째 보스 앞 웨이브부터. skipFirst 면 그 보스부터 바로(테스트용).
function* runZone(w, flow, source, id, { from = 0, skipFirst = false }, cleared) {
  const zone = ZONES[id];
  const layers = () => {
    const k = zone.fierce ?? 1;
    flow.hunt = createScript(huntLoop(w, source, ['cage', 'snipe', 'cut', 'pincer'], { every: heated(w, 0.75 * k), delay: 1.5 }));
    flow.zone = createScript(huntLoop(w, source, ZONERS, { every: heated(w, 1.3 * k), delay: 2.5 }));
    flow.press = createScript(pressureLoop(w, source, { cycle: 0.9, delay: 1, color: zone.shot }));
  };
  const quiet = () => { flow.hunt = flow.press = flow.zone = null; };

  w.emit('sfx', { name: 'portal' });
  w.emit('flash', { color: zone.color, duration: 0.5 });
  w.emit('shake', { power: 10, duration: 0.6 });
  sweep(w, true);
  setZone(w, id, `${zone.title} 「${zone.label}」`, zone.music);
  w.emit('banner', { title: zone.title, subtitle: `「${zone.label}」`, duration: 2.5, style: 'stage' });
  yield 2.5;

  for (let i = from; i < zone.bosses.length; i++) {
    if (!(skipFirst && i === from)) {
      if (i > from) w.emit('music', { track: zone.music });
      layers();
      yield* zone.waves[i](w);
      quiet();
      yield* settle(w);
    }
    yield* bossFight(w, zone, i);
    yield 3.5;
    // 마지막 보스 뒤의 저장은 터미널에 돌아와서 한다
    if (i < zone.bosses.length - 1) {
      saveCheckpoint(w, {
        stage: 3, zone: id, bossIndex: i + 1, zonesCleared: [...cleared],
        label: `구역 「${zone.label}」 · 보스 ${i + 2} 앞`
      });
    }
  }
}

// 최종 보스가 흡수하는 구역: 깨지 않은 구역 순서대로. 모자라면(옛 저장 등) 깬 구역에서 앞부터 채운다.
export function absorbedZones(cleared) {
  const rest = ALL_ZONES.filter((id) => !cleared.has(id));
  const done = ALL_ZONES.filter((id) => cleared.has(id));
  return [...rest, ...done].slice(0, ALL_ZONES.length - REQUIRED_ZONES);
}

const TINT = 0.6;

// 배경에 구역 색이 서서히 번진다
function spread(w, color) {
  w.tint = { color, amount: 0 };
  return createScript((function* () {
    yield (dt) => {
      if (!w.tint) return true;
      w.tint.amount = Math.min(TINT, w.tint.amount + dt * 0.25);
      return w.tint.amount >= TINT;
    };
  })());
}

// 잔여 웨이브 하나: 깨지 않은 구역의 몹이 터미널에 나타난다.
function* residue(w, flow, source, id) {
  const zone = ZONES[id];
  sweep(w, true);
  clearOverlays(w);
  w.residue = id;
  w.stageName = `터미널 · ${zone.label} 잔재`;
  w.emit('music', { track: zone.music });
  w.emit('banner', { title: 'WARNING', subtitle: `「${zone.label}」 구역이 터미널로 번진다`, duration: 2.4, style: 'warning' });
  w.emit('sfx', { name: 'warn' });
  w.emit('flash', { color: zone.color, duration: 0.4 });
  const tint = spread(w, zone.color);
  const main = createScript((function* () {
    yield 2.4;
    flow.hunt = createScript(huntLoop(w, source, ['cage', 'snipe', 'cut', 'pincer'], { every: heated(w, 0.6), delay: 1.5 }));
    flow.zone = createScript(huntLoop(w, source, ZONERS, { every: heated(w, 1.2), delay: 3 }));
    flow.press = createScript(pressureLoop(w, source, { cycle: 0.9, delay: 1, color: zone.shot }));
    yield* RESIDUE_WAVES[id](w);
    flow.hunt = flow.press = flow.zone = null;
    yield* settle(w);
  })());
  yield (dt) => {
    tint.update(dt);
    main.update(dt);
    return main.done;
  };
  w.emit('music', { track: 'none' });
  sweep(w, true);
  clearOverlays(w);
  calmWindow(w);
  w.stageName = '터미널';
}

// 남은 두 구역의 포탈에 금이 간다. 빨려 드는 것은 보스가 등장하면서(kernel.js).
function* crackPortals(w, absorb, cleared) {
  makePortals(w, cleared);
  for (const p of w.portals) {
    p.cleared = !absorb.includes(p.id);
    p.cracked = 0;
    p.absorbed = 0;
  }
  movePortals(w, 0);
  w.finalColors = Object.fromEntries(absorb.map((id) => [id, ZONES[id].color]));
  let t = 0;
  yield (dt) => {
    t += dt;
    const u = Math.min(1, t / 2.4);
    movePortals(w, 0);
    for (const p of w.portals) if (!p.cleared) p.cracked = u;
    const id = absorb[Math.floor(t / 0.4) % absorb.length];
    w.tint = { color: ZONES[id].color, amount: TINT * u };
    return u >= 1;
  };
}

// 최종 보스. 깨지 않은 구역의 능력을 흡수한다.
function* finalBoss(w, cleared) {
  w.finalAbsorb = absorbedZones(cleared);
  sweep(w, true);
  clearOverlays(w);
  w.emit('music', { track: 'none' });
  w.emit('banner', { title: 'WARNING', subtitle: '남은 구역이 흡수되고 있다', duration: 2.6, style: 'warning' });
  w.emit('sfx', { name: 'warn' });
  w.spawnItem('life', -90, 40, 800);
  w.spawnItem('life', -30, 40, 800);
  w.spawnItem('power', 30, 40, 800);
  w.spawnItem('bomb', 90, 40, 800);
  yield* crackPortals(w, w.finalAbsorb, cleared);
  w.emit('music', { track: 'finalBoss' });
  const boss = w.spawnEnemy('kernel', { x: 0, y: 0, z: VIEW.Z_FAR });
  yield () => boss.dead;
  clearOverlays(w);
  w.player.dashLock = 0;
  w.player.bombLock = 0;
}

// 두 번째 구역 뒤의 마무리. 저장 {zone:'final', bossIndex}: 0·1 = 그 번째 잔여 웨이브 앞, 2 = 최종 보스 앞.
export const FINAL_BOSS_STEP = 2;
function finalSave(w, cleared, step) {
  const label = step < FINAL_BOSS_STEP ? `터미널 · 잔여 구역 ${step + 1} 앞` : '터미널 · 최종 보스 앞';
  saveCheckpoint(w, { stage: 3, zone: 'final', bossIndex: step, zonesCleared: [...cleared], label });
}

// 저장은 step 에 들어서기 전에 이미 돼 있다
function* finale(w, flow, source, cleared, step) {
  // 잔여 웨이브는 정확히 두 구역을 깼을 때만. 옛 저장(세 구역 이상)은 곧바로 보스.
  const rest = cleared.size === REQUIRED_ZONES ? absorbedZones(cleared) : [];
  for (let i = step; i < rest.length; i++) {
    yield* residue(w, flow, source, rest[i]);
    w.spawnItem('life', -40, 100, 700);
    w.spawnItem('life', 40, 100, 700);
    finalSave(w, cleared, i + 1);
    yield 3;
  }
  yield* finalBoss(w, cleared);
}

// 이어하기(world.checkpoint)는 저장 지점부터. world.startBoss(0~2)+startZone 은 테스트용.
export function* stage4(w, flow, source) {
  const saved = w.checkpoint?.stage === 3 ? w.checkpoint : null;
  const cleared = new Set((saved?.zonesCleared ?? []).filter((id) => ZONES[id]));
  let entry = null;
  // 옛 저장(두 구역 이상 깬 터미널)은 최종 보스 앞으로 본다
  const oldDone = !!saved && !ZONES[saved.zone] && saved.zone !== 'final' && cleared.size >= REQUIRED_ZONES;
  const toFinal = saved?.zone === 'final' || oldDone;
  let step = 0;
  if (toFinal) {
    step = oldDone || cleared.size !== REQUIRED_ZONES ? FINAL_BOSS_STEP : clamp(saved.bossIndex | 0, 0, FINAL_BOSS_STEP);
    if (oldDone) finalSave(w, cleared, step);
  } else if (Number.isInteger(w.startBoss)) {
    entry = { id: ZONES[w.startZone] ? w.startZone : 'virus', from: clamp(w.startBoss, 0, 2), skipFirst: true };
  } else if (ZONES[saved?.zone]) {
    entry = { id: saved.zone, from: clamp(saved.bossIndex | 0, 0, 2) };
  }

  if (!entry && !toFinal) {
    setZone(w, 'terminal', '터미널', 'terminal');
    w.emit('banner', { title: 'STAGE 4', subtitle: '터미널', duration: 2.5, style: 'stage' });
    w.emit('sfx', { name: 'glitch' });
    w.emit('flash', { color: '#7dff5a', duration: 0.4 });
    w.spawnItem('life', 0, 100, 700);
    saveCheckpoint(w, {
      stage: 3, zone: null, bossIndex: 0, zonesCleared: [...cleared],
      label: cleared.size ? '터미널 · 남은 구역 앞' : '스테이지 4 「터미널」'
    });
    yield 2.5;
    // 구역을 하나 깨고 돌아온 지점에서 이어하면 초반 몹은 건너뛴다
    if (!cleared.size) {
      flow.hunt = createScript(huntLoop(w, source, ['cage', 'snipe', 'cut', 'pincer'], { every: heated(w, 0.75), delay: 1.5 }));
      flow.zone = createScript(huntLoop(w, source, ZONERS, { every: heated(w, 1.3), delay: 2.5 }));
      flow.press = createScript(pressureLoop(w, source, { cycle: 0.9, delay: 1, color: '#9bf6a0' }));
      yield* terminalWaves(w);
      flow.hunt = flow.press = flow.zone = null;
      yield* settle(w, 5);
      sweep(w, true);
    }
  }

  while (!toFinal && (entry || cleared.size < REQUIRED_ZONES)) {
    entry ??= { id: yield* choosePortal(w, cleared) };
    yield* runZone(w, flow, source, entry.id, entry, cleared);
    const done = ZONES[entry.id];
    cleared.add(entry.id);
    entry = null;

    // 터미널 복귀
    sweep(w, true);
    clearOverlays(w);
    calmWindow(w);
    setZone(w, 'terminal', '터미널', 'terminal');
    w.emit('sfx', { name: 'portal' });
    w.emit('flash', { color: '#ffffff', duration: 0.5 });
    w.emit('banner', { title: `${done.title} 정화 완료`, subtitle: '터미널로 복귀', duration: 3, style: 'stage' });
    w.spawnItem('life', -40, 100, 700);
    w.spawnItem('life', 40, 100, 700);
    if (cleared.size < REQUIRED_ZONES) {
      saveCheckpoint(w, { stage: 3, zone: null, bossIndex: 0, zonesCleared: [...cleared], label: `터미널 · ${done.title} 정화 후` });
    } else {
      step = cleared.size === REQUIRED_ZONES ? 0 : FINAL_BOSS_STEP;
      finalSave(w, cleared, step);
    }
    yield 3;
  }

  // 두 구역을 깼다: 남은 구역의 잔여 웨이브, 그리고 그 둘을 흡수한 최종 보스
  setZone(w, 'terminal', '터미널', 'terminal');
  yield* finale(w, flow, source, cleared, step);
  yield 2.5;
  w.emit('banner', { title: '시스템 복구', subtitle: '터미널 정화 완료', duration: 3, style: 'stage' });
  yield 3.5;
}
