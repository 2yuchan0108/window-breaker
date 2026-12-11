// 네트워크 최종 보스: 디도스. 바탕화면의 봇 창과 연동된 봇들이 요청을 퍼붓는다. 봇을 부술수록 약해진다.
import { VIEW, clamp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import { setup, hover } from '../enemies.js';
import { pace, aimed, shot, wall, safeX, safeY, predict, pressure, halo, fierce, ZONERS, huntClear } from '../patterns.js';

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

// 본체의 요청 폭주: 살아 있는 봇이 많을수록 잦고 두껍다.
function* flood(w, e) {
  yield 2.0;
  for (;;) {
    const n = bots(w).length;
    aimed(w, e, { n: 1 + n, spacing: 66, T: 2.1, color: COLOR, r: 12 });
    yield pace(w, 2.2 - n * 0.4);
  }
}

// 과부하: 서버가 버벅이며 모두 느려지고, 그 사이 벽이 밀려온다.
function overload(every) {
  return function* (w, e) {
    yield every;
    for (;;) {
      w.emit('banner', { title: '과부하', subtitle: '서버가 버벅인다', duration: 1.6, style: 'warning' });
      yield 0.8;
      e.data.lag = LAG;
      while (!huntClear(w, 'strike')) yield 0.25;
      wall(w, { gapX: safeX(w), gapY: safeY(w), gapR: 120, T: 2.8, color: '#74b9ff' });
      yield 3.0;
      e.data.lag = 0;
      yield every;
    }
  };
}

const layers = (every, cycle) => [
  pressure({ cycle, color: '#a5d8ff' }),
  fierce(['cage', 'snipe', 'line', 'pincer'], { every, delay: 2 }),
  fierce(ZONERS, { every: 0.9, delay: 3 }),
  halo({ every: 2.4, color: '#a5d8ff' })
];

const base = createBoss({
  name: 'DDoS',
  title: '끝없이 몰려드는 요청',
  sprite: 'boss_ddos',
  color: COLOR,
  r: 110,
  score: 70000,
  phases: [
    {
      name: '요청 폭주 「FLOOD」', hint: '봇을 부수면 본체가 약해진다', hp: 650, time: 45,
      scripts: [botnet(2, 8), flood, ...layers(0.4, 1.5)]
    },
    {
      name: '봇넷 「BOTNET」', hp: 700, time: 45,
      scripts: [botnet(3, 8), flood, overload(8), ...layers(0.4, 1.8)]
    },
    {
      name: '과부하 「OVERLOAD」', hint: '느려진 틈을 읽어라', hp: 750, time: 55,
      scripts: [botnet(4, 10), flood, overload(5), ...layers(0.5, 2.2)],
      enter(w) { windowCmd(w, 'wander', { radius: 80, speed: 1.0, duration: 55 }); }
    }
  ]
});

export const ddos = {
  ...base,
  update(e, dt, w) {
    base.update(e, dt, w);
    if (e.data.state !== 'fight') e.data.lag = 0;
  }
};
