// 하드웨어 두 번째 보스: 그래픽 카드. 게임 화면을 기울이고 돌리며, 도형(폴리곤)과 와이어프레임을 그린다.
// 기울기는 data.tilt 에 목표만 적고, effects.updateAmbient 가 천천히 따라간다.
import { TAU, clamp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import { amount, pace, vBeam, hBeam, pressure, fierce, huntClear, rotatingBeam, swirl, flightTime } from '../patterns.js';
import { moveTo, pose, acting } from '../network.js';

const COLOR = '#a55eea';

// ── 삼각형 조립: 조각이 하나씩 날아와 벽이 된 뒤 한꺼번에 돌진한다. 한 변은 비어 있다. ──
export const ASSEMBLE = 1.3; // 조립 시간
const HOLD_Z = 650;
function panel(w, from, tx, ty, arrive, release, color) {
  const data = { stage: 0 };
  w.spawnBullet({
    x: from.x, y: from.y, z: from.z, r: 13, kind: 'shard', color, data,
    vx: (tx - from.x) / arrive, vy: (ty - from.y) / arrive, vz: (HOLD_Z - from.z) / arrive,
    update(b, dt, world) {
      if (data.stage === 0 && b.age >= arrive) {
        data.stage = 1;
        b.vx = b.vy = b.vz = 0;
      } else if (data.stage === 1 && b.age >= release) {
        data.stage = 2;
        const t = flightTime(world, 1.6);
        b.vx = (tx - b.x) / t;
        b.vy = (ty - b.y) / t;
        b.vz = -b.z / t;
        b.color = '#ffffff';
      }
    }
  });
}

function* triangles(w, e) {
  for (let k = 0; k < 3; k++) {
    while (!huntClear(w, 'strike')) yield 0.25;
    const cx = w.player.x;
    const cy = w.player.y;
    const rot = w.rng.range(0, TAU);
    const R = 175;
    const open = w.rng.int(0, 2);
    const per = amount(w, 6, 4);
    const corner = (i) => ({ x: cx + Math.cos(rot + (i / 3) * TAU) * R, y: cy + Math.sin(rot + (i / 3) * TAU) * R });
    let i = 0;
    for (let side = 0; side < 3; side++) {
      if (side === open) continue;
      const a = corner(side);
      const b = corner(side + 1);
      for (let j = 0; j <= per; j++, i++) {
        const u = j / per;
        panel(w, e, a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, 0.5 + i * 0.04, ASSEMBLE, k % 2 ? '#d6a2ff' : '#8c7bff');
      }
    }
    moveTo(e, w, (k - 1) * 0.55, k % 2 ? 0 : -0.45, 740);
    yield* acting(e, 'charge', ASSEMBLE);
    yield* acting(e, 'dash', 0.3);
    yield pace(w, 0.7);
  }
  e.data.override = null;
}

// 냉각팬: 화면 가운데에서 세 날개가 돌고, 본체에서 소용돌이 탄이 풀려나온다. 날개 사이에서 함께 돈다.
export const FAN_SWEEP = 2.8;
function* vortex(w, e) {
  while (!huntClear(w, 'strike')) yield 0.25;
  const dir = w.rng.sign();
  const a0 = Math.atan2(w.player.y, w.player.x) + Math.PI / 3; // 내 자리는 날개 사이
  for (let i = 0; i < 3; i++) {
    const a = a0 + (i / 3) * TAU;
    rotatingBeam(w, 0, 0, a, a + dir * 2.3, { width: 30, warn: 1.3, active: FAN_SWEEP, style: 'blade', color: COLOR });
  }
  moveTo(e, w, 0, -0.1, 800);
  yield* acting(e, 'spin', 1.3);
  for (let i = 0; i < 12; i++) {
    swirl(w, e, { cx: w.player.x, cy: w.player.y, R: 75 + (i % 3) * 55, angle: i * 1.9 * dir, turn: 3 * dir, T: 2.3, color: '#d6a2ff', r: 11 });
    pose(e, 'spin', i / 11);
    yield FAN_SWEEP / 12;
  }
  pose(e, null);
  e.data.override = null;
}

function* rendering(w, e) {
  yield 1.5;
  const moves = [vortex, triangles];
  for (let k = e.phase; ; k++) {
    yield* moves[k % moves.length](w, e);
    yield pace(w, 1.2);
  }
}

// 와이어프레임: 격자선이 그려지고, 한 칸이 비어 있다.
function* wireframe(w) {
  yield 4.0;
  for (;;) {
    while (!huntClear(w, 'strike')) yield 0.25;
    const { halfW, halfH } = w.bounds;
    const cellW = halfW / 1.5;
    const cellH = halfH / 1.5;
    const ox = w.rng.range(-0.4, 0.4) * cellW;
    const oy = w.rng.range(-0.4, 0.4) * cellH;
    for (const k of [-1.5, -0.5, 0.5, 1.5]) {
      vBeam(w, ox + k * cellW, { width: 34, warn: 1.5, active: 0.3, color: COLOR });
      hBeam(w, oy + k * cellH, { width: 34, warn: 1.5, active: 0.3, color: COLOR });
    }
    yield pace(w, 5.0);
  }
}

// 화면 기울이기: 1.2초 전에 알리고 angles 를 차례로. 끝나면 0.
function tilting(angles, hold, rest) {
  return function* (w, e) {
    yield 2.0;
    for (let k = 0; ; k++) {
      w.emit('banner', { title: '화면 회전', subtitle: '조작은 보이는 화면 그대로', duration: 1.6, style: 'warning' });
      w.emit('sfx', { name: 'warn' });
      yield 1.2;
      const side = k % 2 ? -1 : 1;
      for (const a of angles) {
        e.data.tilt = a * side;
        yield hold;
      }
      e.data.tilt = 0;
      yield rest;
    }
  };
}

// 한 바퀴: 천천히 돌아 제자리로(2π 는 0 과 같다).
function* spin(w, e) {
  yield 3.0;
  for (;;) {
    w.emit('banner', { title: '360° 렌더링', subtitle: '화면이 한 바퀴 돈다', duration: 1.8, style: 'warning' });
    w.emit('sfx', { name: 'warn' });
    yield 1.2;
    e.data.tilt = TAU;
    yield () => w.tilt >= TAU - 1e-6;
    e.data.tilt = 0;
    w.tilt = 0;
    yield 9;
  }
}

const layers = () => [
  rendering,
  pressure({ cycle: 2.2, color: '#d6a2ff' }),
  fierce(['cage', 'snipe', 'line'], { every: 1.1, delay: 2.5 })
];

const base = createBoss({
  gap: { aim: 0.75, hunt: 0.6 }, // 노리는 탄 간격 (작을수록 자주)
  name: 'GPU',
  title: '화면을 마음대로 그리는 자',
  sprite: 'boss_gpu',
  color: COLOR,
  r: 110,
  score: 45000,
  phases: [
    {
      name: '기울기 「PERSPECTIVE」', hint: '화면이 기울어도 조작은 그대로', hp: 620, time: 48,
      scripts: [tilting([0.35], 4.0, 3.5), ...layers()]
    },
    {
      name: '와이어프레임 「WIREFRAME」', hint: '격자 한 칸 안으로', hp: 660, time: 48,
      scripts: [tilting([0.45, -0.45], 3.0, 3.0), wireframe, ...layers()]
    },
    {
      name: '렌더링 폭주 「360°」', hp: 700, time: 58,
      scripts: [spin, wireframe, ...layers()],
      enter(w) { windowCmd(w, 'shake', { power: 16, duration: 0.8 }); }
    }
  ]
});

export const gpu = {
  ...base,
  update(e, dt, w) {
    base.update(e, dt, w);
    if (e.data.state !== 'fight') {
      e.data.tilt = 0;
      e.data.pose = null;
    }
    // 각도는 항상 한 바퀴 안
    if (w.tilt) w.tilt = clamp(w.tilt, -TAU, TAU);
  }
};
