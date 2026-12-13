// 네트워크 최종 보스: 디도스. 바탕화면의 봇 창과 연동된 봇들이 보스를 지키며 회선을 막는다.
// 규칙: 봇이 살아 있으면 본체가 덜 아프고, 회선(차선)이 열린 포트만 남기고 막힌다.
import { VIEW, TAU, clamp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import { setup, hover } from '../enemies.js';
import { spawnFiber, flock, ready, asking, moveTo, pose, acting } from '../network.js';
import { pace, aimed, shot, wall, vBeam, hBeam, safeX, safeY, predict, pressure, fierce, huntClear, movingBeam, flightTime } from '../patterns.js';

const COLOR = '#54a0ff';
const LAG = 0.6;
const SPOTS = [
  { side: 'left', fx: -0.8, fy: -0.35 },
  { side: 'right', fx: 0.8, fy: -0.35 },
  { side: 'left', fx: -0.65, fy: 0.45 },
  { side: 'right', fx: 0.65, fy: 0.45 }
];
let serial = 0;

// ── 봇: 게임 속 봇 하나 = 바탕화면의 봇 창 하나 ──
function* requests(e, w) {
  yield w.rng.range(0.8, 2.0);
  for (;;) {
    const aim = predict(w, 0.8, 1, w.rng() < 0.5 ? 'now' : 'linear');
    shot(w, e, aim.x, aim.y, 2.0, { kind: 'shard', color: '#a5d8ff', r: 12 });
    yield pace(w, 1.4);
  }
}

export const bot = {
  hp: 24, r: 38, score: 500, sprite: 'bot', color: '#a5d8ff',
  dropTable: ['score', 'power'],
  init(e, w, o) {
    setup(e, w, o, { hz: 560, enter: 1.0, stay: 999, bob: 12 });
    Object.assign(e.data, { satId: `ddos-bot-${++serial}`, spot: o.spot, report: 0 });
    windowCmd(w, 'satellite', {
      id: e.data.satId, side: o.side ?? 'left', offset: clamp(o.fy ?? 0, -1, 1),
      kind: 'terminal', title: `BOT ${o.spot + 1}`, text: '요청 전송 중... (게임 속 연출)'
    });
  },
  update(e, dt, w) {
    if (w.state !== 'playing' || !hover(e, dt, w, requests)) return;
    const d = e.data;
    d.report -= dt;
    if (d.report > 0) return;
    d.report = 0.15;
    windowCmd(w, 'satelliteState', { id: d.satId, hp: clamp(e.hp / e.maxHp, 0, 1), charge: 1 });
  },
  onDeath(e, w) {
    windowCmd(w, 'closeSatellite', { id: e.data.satId, shatter: true });
    w.emit('sfx', { name: 'shatter' });
  }
};

const bots = (w) => w.enemies.filter((e) => e.type === 'bot' && !e.dead);

// 비어 있는 자리에 봇을 하나씩 다시 접속시킨다.
function botnet(count, again) {
  return function* (w) {
    yield 0.5;
    for (let first = true; ; first = false) {
      for (let i = 0; i < count; i++) {
        if (bots(w).some((b) => b.data.spot === i)) continue;
        w.spawnEnemy('bot', { x: 0, y: 0, z: VIEW.Z_FAR, spot: i, ...SPOTS[i] });
        yield first ? 0.4 : 1.5;
      }
      yield again;
    }
  };
}

export const BOT_SHIELD = 0.14; // 살아 있는 봇 하나당 본체 피해 감소

// 포트 차단: 회선 다섯 줄 중 열린 포트만 남기고 모두 터진다. 열린 자리는 옆 줄로만 옮겨 간다.
const LANES = 5;
function* ports(w, e, count) {
  const vertical = w.rng() < 0.65;
  let open = w.rng.int(1, LANES - 2);
  w.emit('banner', { title: '포트 차단', subtitle: '열린 회선으로', duration: 1.4, style: 'spell' });
  for (let k = 0; k < count; k++) {
    while (!huntClear(w, 'cage')) yield 0.25;
    const half = vertical ? w.bounds.halfW : w.bounds.halfH;
    const size = (half * 2) / LANES;
    for (let i = 0; i < LANES; i++) {
      if (i === open) continue;
      const at = -half + size * (i + 0.5);
      (vertical ? vBeam : hBeam)(w, at, { width: size - 22, warn: 1.35, active: 0.25, color: COLOR });
    }
    yield 1.75;
    open = clamp(open + w.rng.sign(), 0, LANES - 1);
    if (open === 0) open = 1;
    else if (open === LANES - 1) open = LANES - 2;
  }
  yield 0.5;
}

// 회선: 여섯 줄이 함께 출렁인다. 줄 사이에 머물며 같이 움직이고, 그 칸으로 패킷이 줄줄이 흘러내린다.
export const TRUNKS = 6;
const TRUNK_WARN = 1.3;
const TRUNK_TIME = 3.6;
function* trunks(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '회선 요동', subtitle: '줄 사이에서 함께 흔들려라', duration: 1.4, style: 'spell' });
  const { halfW, halfH } = w.bounds;
  const gap = (halfW * 2) / TRUNKS;
  const amp = Math.min(gap * 0.45, 65) * w.rng.sign();
  const sway = (u) => Math.sin(u * TAU * 1.5) * amp;
  for (let i = 0; i < TRUNKS; i++) {
    const x = -halfW + gap * (i + 0.5);
    movingBeam(w, (u) => ({ x1: x + sway(u) * 0.35, y1: -halfH - 60, x2: x + sway(u), y2: halfH + 60 }),
      { width: 20, warn: TRUNK_WARN, active: TRUNK_TIME, style: 'cable', color: COLOR });
  }
  yield* acting(e, 'charge', TRUNK_WARN);
  // 지금 있는 칸으로 패킷 행렬: 위에서 아래(또는 반대)로 차례로 도착
  for (let row = 0; row < 3; row++) {
    const lane = clamp(Math.floor((w.player.x + halfW) / gap), 0, TRUNKS - 1);
    const dir = row % 2 ? -1 : 1;
    moveTo(e, w, (-halfW + gap * (lane + 0.5)) / halfW * 0.8, -0.4, 720);
    pose(e, 'spin', row / 2);
    for (let k = 0; k < 6; k++) {
      if (asking(w)) break;
      const flight = flightTime(w, 1.5);
      const u = clamp((row * 1.05 + k * 0.13 + flight) / TRUNK_TIME, 0, 1);
      const y = dir * (-halfH * 0.75 + k * halfH * 0.3);
      shot(w, e, -halfW + gap * (lane + 0.5) + sway(u) * (0.35 + 0.65 * (y + halfH) / (halfH * 2)), y, 1.5, { kind: 'shard', color: '#a5d8ff', r: 11 });
      yield 0.13;
    }
    yield 0.27;
  }
  pose(e, null);
  e.data.override = null;
  yield 1.2;
}

// 케이블 공격: 봇넷이 광섬유를 쏘아 올린다.
function* cables(w, count) {
  for (let i = 0; i < count; i++) {
    spawnFiber(w, { dir: i % 2 ? 'down' : 'up', offset: w.rng.range(-90, 90) });
    yield 0.9;
  }
  yield 2.2;
}

// 요청 폭주: 패킷이 한 줄로 쏟아지며 뒤를 쫓는다. 살아 있는 봇이 많을수록 줄이 길다.
function* flood(w, e) {
  const n = 4 + bots(w).length;
  for (let i = 0; i < 3; i++) {
    const side = i % 2 ? 1 : -1;
    moveTo(e, w, side * 0.6, -0.15 * side, 660);
    yield* acting(e, 'dash', 0.4);
    for (let k = 0; k < n; k++) {
      aimed(w, e, { n: 1, T: 1.9, color: COLOR, r: 12 });
      pose(e, 'spin', k / n);
      yield 0.14;
    }
    pose(e, null);
    yield pace(w, 0.7);
  }
  e.data.override = null;
  yield 1.0;
}

// 과부하: 서버가 버벅이며 모두 느려지고, 그 사이 벽이 밀려온다.
function* overload(w, e) {
  w.emit('banner', { title: '과부하', subtitle: '서버가 버벅인다', duration: 1.6, style: 'warning' });
  yield 0.8;
  e.data.lag = LAG;
  moveTo(e, w, 0, -0.45, 800);
  pose(e, 'charge', 1);
  for (let i = 0; i < 2; i++) {
    while (!huntClear(w, 'strike')) yield 0.25;
    wall(w, { gapX: safeX(w), gapY: safeY(w), gapR: 120, T: 2.6, color: '#74b9ff' });
    yield 2.9;
  }
  yield 1.0;
  e.data.lag = 0;
  pose(e, null);
  e.data.override = null;
}

// 공격은 하나씩 차례로: 큰 위협끼리 겹치지 않는다.
function attack(steps) {
  return function* (w, e) {
    yield 2.0;
    for (let k = 0; ; k++) {
      yield* steps[k % steps.length](w, e);
    }
  };
}
const gate = (count) => (w, e) => ports(w, e, count);
const wires = (count) => (w) => cables(w, count);
const requestSwarm = (w) => flock(w, { share: 0.75 });

const layers = () => [
  pressure({ cycle: 2.0, color: '#a5d8ff' }),
  fierce(['cage', 'snipe', 'line'], { every: 0.9, delay: 2 })
];

const base = createBoss({
  gap: { aim: 0.95, hunt: 0.8 }, // 노리는 탄 간격 (작을수록 자주)
  name: 'DDoS',
  title: '끝없이 몰려드는 요청',
  sprite: 'boss_ddos',
  color: COLOR,
  r: 110,
  score: 70000,
  phases: [
    {
      name: '요청 폭주 「FLOOD」', hint: '봇을 부수면 본체가 약해진다', hp: 420, time: 48,
      scripts: [botnet(2, 8), attack([trunks, gate(3), flood, wires(3)]), ...layers()]
    },
    {
      name: '봇넷 「BOTNET」', hint: '열린 포트를 찾아라', hp: 420, time: 48,
      scripts: [botnet(3, 8), attack([trunks, gate(3), requestSwarm, wires(3), overload]), ...layers()]
    },
    {
      name: '과부하 「OVERLOAD」', hp: 440, time: 58,
      scripts: [botnet(4, 10), attack([overload, trunks, gate(4), requestSwarm, wires(3), trunks, flood]), ...layers()],
      enter(w) { windowCmd(w, 'wander', { radius: 80, speed: 1.0, duration: 58 }); }
    }
  ]
});

export const ddos = {
  ...base,
  onDamage(e, amount, w) {
    // 봇이 요청을 대신 받아 준다(폭탄은 그대로 통한다)
    const shield = w.player.bombTime > 0 ? 0 : Math.min(0.7, bots(w).length * BOT_SHIELD);
    if (e.data.state === 'fight') e.hp += amount * shield;
    base.onDamage(e, amount, w);
  },
  update(e, dt, w) {
    base.update(e, dt, w);
    if (e.data.state !== 'fight') {
      e.data.lag = 0;
      e.data.pose = null;
    }
  }
};
