// 하드웨어 첫 보스: CPU. 코어 넷이 각자 다른 공격을 한다. 부순 코어의 공격은 사라지고 본체가 약해진다.
import { VIEW, TAU, clamp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import { setup, hover } from '../enemies.js';
import { amount, pace, aimed, ring, wall, zone, vBeam, hBeam, safeX, safeY, predict, pressure, fierce, huntClear } from '../patterns.js';

const COLOR = '#ff9f43';
export const CORE_SHIELD = 0.1; // 살아 있는 코어 하나당 본체 피해 감소
export const CLOCK = 1.35;
let serial = 0;

// ── 코어마다 다른 일 ──
const CORES = [
  // 연산 코어: 지금 자리와 가는 곳을 번갈아 연사
  { name: 'ALU', side: 'left', fx: -0.72, fy: -0.45, color: '#ff6b6b', attack: function* (e, w) {
    for (let i = 0; i < 4; i++) {
      aimed(w, e, { n: amount(w, 3), spacing: 62, T: 1.9, color: '#ff6b6b', r: 12 });
      yield 0.28;
    }
  } },
  // 부동소수점 코어: 틈이 돌아가는 고리
  { name: 'FPU', side: 'right', fx: 0.72, fy: -0.45, color: '#54a0ff', attack: function* (e, w) {
    let gap = w.rng.range(0, TAU);
    for (let i = 0; i < 3; i++) {
      ring(w, e, { cx: w.player.x, cy: w.player.y, R: 90 + i * 45, n: amount(w, 12 + i * 3), gapAt: gap, gapW: 1.35, T: 2.4, color: '#54a0ff', r: 11 });
      gap += 0.9;
      yield 0.4;
    }
  } },
  // 캐시 코어: 틈 벽
  { name: 'CACHE', side: 'left', fx: -0.55, fy: 0.3, color: '#1dd1a1', attack: function* (e, w) {
    while (!huntClear(w, 'strike')) yield 0.25;
    wall(w, { gapX: safeX(w), gapY: safeY(w), gapR: 125, T: 2.7, color: '#1dd1a1' });
  } },
  // 입출력 코어: 선로를 긋는다
  { name: 'I/O', side: 'right', fx: 0.55, fy: 0.3, color: '#feca57', attack: function* (e, w) {
    while (!huntClear(w, 'cage')) yield 0.25;
    const vertical = w.rng() < 0.5;
    for (let i = 0; i < 3; i++) {
      const aim = predict(w, 0.9, 1, i % 2 ? 'now' : 'linear');
      (vertical ? vBeam : hBeam)(w, vertical ? aim.x : aim.y, { width: 64, warn: 1.25, active: 0.25, color: '#feca57' });
      yield 0.5;
    }
  } }
];

function* work(e, w) {
  yield 0.6 + e.data.index * 0.85;
  for (;;) {
    yield* CORES[e.data.index].attack(e, w);
    yield pace(w, 2.6);
  }
}

export const cpucore = {
  hp: 34, r: 40, score: 1000, sprite: 'cpucore', color: COLOR,
  dropTable: ['score', 'power'],
  init(e, w, o) {
    const core = CORES[o.index];
    setup(e, w, o, { hz: 640, enter: 1.0, stay: 999, bob: 12 });
    e.color = core.color;
    Object.assign(e.data, { index: o.index, name: core.name, satId: `cpu-core-${++serial}`, report: 0 });
    windowCmd(w, 'satellite', {
      id: e.data.satId, side: core.side, offset: clamp(core.fy, -1, 1), kind: 'terminal',
      title: `CORE ${core.name}`, text: '연산 중... (게임 속 연출)'
    });
  },
  update(e, dt, w) {
    if (w.state !== 'playing' || !hover(e, dt, w, work)) return;
    const d = e.data;
    d.report -= dt;
    if (d.report > 0) return;
    d.report = 0.15;
    windowCmd(w, 'satelliteState', { id: d.satId, hp: clamp(e.hp / e.maxHp, 0, 1), charge: w.bulletTime > 1 ? 1 : 0.4 });
  },
  onDeath(e, w) {
    windowCmd(w, 'closeSatellite', { id: e.data.satId, shatter: true });
    w.emit('banner', { title: `코어 ${e.data.name} 정지`, subtitle: '본체가 약해졌다', duration: 1.5, style: 'spell' });
    w.emit('sfx', { name: 'shatter' });
  }
};

const cores = (w) => w.enemies.filter((e) => e.type === 'cpucore' && !e.dead);

function bootCores(w) {
  CORES.forEach((core, index) => w.spawnEnemy('cpucore', { x: 0, y: 0, z: VIEW.Z_FAR, index, fx: core.fx, fy: core.fy }));
}

// 클럭 상승: 예고 뒤 잠깐 탄이 빨라진다.
function overclock(every) {
  return function* (w) {
    yield every;
    for (;;) {
      w.emit('banner', { title: '클럭 상승', subtitle: '곧 탄이 빨라진다', duration: 1.6, style: 'warning' });
      w.emit('sfx', { name: 'warn' });
      yield 1.2;
      w.bulletTime = CLOCK;
      w.emit('sfx', { name: 'zap' });
      yield 3.2;
      w.bulletTime = 1;
      yield every;
    }
  };
}

// 발열: 가끔 발밑이 달아오른다.
function* hotspots(w) {
  yield 3.0;
  for (let k = 0; ; k++) {
    while (!huntClear(w, 'cage')) yield 0.25;
    const aim = predict(w, 0.9, 1, k % 2 ? 'now' : 'curve');
    zone(w, aim.x, aim.y, 70, { warn: 1.25, color: COLOR });
    yield pace(w, 1.5);
  }
}

const layers = () => [
  hotspots,
  pressure({ cycle: 1.3, color: '#ffc78a' }),
  fierce(['cage', 'snipe', 'cut'], { every: 0.7, delay: 2.5 })
];

const base = createBoss({
  name: 'CPU',
  title: '네 개의 머리로 계산하는 자',
  sprite: 'boss_cpu',
  color: COLOR,
  r: 95,
  score: 40000,
  phases: [
    {
      name: '쿼드 코어 「QUAD」', hint: '코어를 부수면 그 공격이 멎는다', hp: 300, time: 48,
      scripts: [...layers()], enter: bootCores
    },
    {
      name: '오버클럭 「BOOST」', hint: '예고 뒤에 탄이 빨라진다', hp: 340, time: 48,
      scripts: [overclock(5), ...layers()], enter: bootCores
    },
    {
      name: '열 폭주 「THERMAL」', hp: 370, time: 58,
      scripts: [overclock(3.5), ...layers()],
      enter(w) {
        bootCores(w);
        windowCmd(w, 'shake', { power: 14, duration: 0.8 });
      }
    }
  ]
});

export const cpu = {
  ...base,
  onDamage(e, amount, w) {
    const shield = w.player.bombTime > 0 ? 0 : cores(w).length * CORE_SHIELD;
    if (e.data.state === 'fight') e.hp += amount * shield;
    base.onDamage(e, amount, w);
  }
};
