// 하드웨어 첫 보스: CPU. 코어 넷이 각자 다른 공격을 한다. 부순 코어의 공격은 사라지고 본체가 약해진다.
import { VIEW, TAU, clamp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import { setup, hover } from '../enemies.js';
import { moveTo, pose, acting } from '../network.js';
import { amount, pace, aimed, ring, wall, vBeam, hBeam, safeX, safeY, predict, pressure, fierce, huntClear, shot, movingZone, movingBeam } from '../patterns.js';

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
    for (let i = 0; i < 2; i++) {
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
    yield pace(w, 4.2);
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

// ── 본체의 고유 공격 ──
// 클럭 파형: 오실로스코프처럼 왼쪽부터 구형파가 그려진다. 파형 위나 아래로 빠진다.
export const WAVE_AMP = 70;
function* clockWave(w, e) {
  const { halfW, halfH } = w.bounds;
  let dir = w.rng.sign();
  for (let pass = 0; pass < 2; pass++) {
    while (!huntClear(w, 'strike')) yield 0.25;
    const y0 = clamp(predict(w, 1.1, 1, 'linear').y, -halfH + WAVE_AMP, halfH - WAVE_AMP);
    const n = amount(w, 15, 11);
    const half = Math.max(110, halfW * 0.3);
    let level = pass ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const x = dir * (-halfW + (i / (n - 1)) * halfW * 2);
      const next = (Math.floor((i * halfW * 2) / (n - 1) / half) % 2 ? 1 : -1) * (pass ? -1 : 1);
      // 신호가 바뀌는 곳에는 세로 변
      if (next !== level) shot(w, e, x, y0, 1.9, { kind: 'shard', color: '#ffe1b8', r: 11 });
      level = next;
      shot(w, e, x, y0 + level * WAVE_AMP, 1.9, { kind: 'shard', color: COLOR, r: 11 });
      moveTo(e, w, (x / halfW) * 0.55, -0.35 - level * 0.15);
      pose(e, 'charge', i / n);
      yield 0.06;
    }
    dir = -dir;
    yield pace(w, 0.6);
  }
  pose(e, null);
  e.data.override = null;
}

// 핀 회전 발사: 칩의 네 변에서 돌아가며 뿜는다.
function* pins(w, e) {
  const { x: cx, y: cy } = w.player;
  const dir = w.rng.sign();
  let rot = w.rng.range(0, TAU);
  moveTo(e, w, 0, -0.2, 760);
  yield* acting(e, 'charge', 0.6);
  for (let i = 0; i < 7; i++) {
    for (let side = 0; side < 4; side++) {
      const a = rot + (side / 4) * TAU;
      const R = 50 + i * 30;
      shot(w, { x: e.x + Math.cos(a) * 90, y: e.y + Math.sin(a) * 90, z: e.z },
        cx + Math.cos(a) * R, cy + Math.sin(a) * R, 1.9, { kind: 'shard', color: '#ffc78a', r: 11 });
    }
    rot += 0.34 * dir;
    pose(e, 'spin', i / 6);
    yield 0.16;
  }
  pose(e, null);
  e.data.override = null;
}

// 칸 점프: 3×2 칸 중 내가 있는 칸으로 뛰어올라 내려찍고, 착지점에서 파편이 튄다.
export const JUMP_WARN = 1.05;
function* jumps(w, e) {
  w.emit('banner', { title: '점프 명령 JMP', subtitle: '찍히는 칸에서 벗어나라', duration: 1.4, style: 'spell' });
  for (let i = 0; i < 3; i++) {
    while (!huntClear(w, 'strike')) yield 0.25;
    const { halfW, halfH } = w.bounds;
    const aim = predict(w, 0.95, 1, i % 2 ? 'linear' : 'curve');
    const col = clamp(Math.round(aim.x / (halfW * 0.62)), -1, 1);
    const row = aim.y < 0 ? -1 : 1;
    const x = col * halfW * 0.62;
    const y = row * halfH * 0.45;
    movingZone(w, () => ({ x, y, r: Math.min(125, halfH * 0.45) }), { warn: JUMP_WARN, active: 0.25, style: 'press', color: COLOR });
    e.data.override = { x, y: y - halfH * 0.5, z: 760 };
    yield* acting(e, 'charge', JUMP_WARN * 0.8);
    e.data.override = { x, y, z: 420 };
    yield* acting(e, 'slam', 0.45);
    ring(w, { x: e.x, y: e.y, z: 800 }, { cx: x, cy: y, R: 175, n: amount(w, 9), gapAt: w.rng.range(0, TAU), gapW: 1.5, T: 1.7, color: '#ffe1b8', r: 11 });
    yield pace(w, 0.4);
  }
  e.data.override = null;
}

// 데이터 버스: 가로 버스가 위에서 아래로 훑는다. 끊긴 구간으로 통과한다.
function* bus(w, e) {
  const { halfW, halfH } = w.bounds;
  for (let i = 0; i < 2; i++) {
    while (!huntClear(w, 'strike')) yield 0.25;
    const dir = i % 2 ? -1 : 1; // 위에서, 다음에는 아래에서
    const gap = clamp(w.player.x + w.rng.sign() * w.rng.range(90, 180), -halfW + 90, halfW - 90);
    const y = (u) => dir * (-halfH - 20 + (halfH * 2 + 40) * u);
    for (const [x1, x2] of [[-halfW - 60, gap - 85], [gap + 85, halfW + 60]]) {
      movingBeam(w, (u) => ({ x1, y1: y(u), x2, y2: y(u) }), { width: 26, warn: 1.2, active: 2.0, style: 'bus', color: '#54a0ff' });
    }
    moveTo(e, w, (gap / halfW) * 0.6, -0.4);
    yield* acting(e, 'charge', 1.2);
    yield* acting(e, 'dash', 2.0);
  }
  e.data.override = null;
}

function* core(w, e) {
  yield 2.0;
  const moves = [jumps, clockWave, bus, jumps, pins];
  for (let k = e.phase; ; k++) {
    yield* moves[k % moves.length](w, e);
    yield pace(w, 0.7);
  }
}

const layers = () => [
  core,
  pressure({ cycle: 1.4, color: '#ffc78a' }),
  fierce(['cage', 'snipe', 'cut'], { every: 0.8, delay: 2.5 })
];

const base = createBoss({
  gap: { aim: 1.5, hunt: 1.3 }, // 노리는 탄 간격 (작을수록 자주)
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
  },
  update(e, dt, w) {
    base.update(e, dt, w);
    if (e.data.state !== 'fight') e.data.pose = null;
  }
};
