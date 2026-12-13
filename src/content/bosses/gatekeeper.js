// 스테이지 1 보스: 문지기. 흔들림과 창 확장.
import { lerp, clamp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import {
  amount, pace, safeX, safeY, aimed, ring, wall, zone, vBeam, hunter, pressure, predict, movingBeam
} from '../patterns.js';
import { pose, calmPose, above } from '../enemies.js';

const DOOR_W = 92;
const ease = (u) => u * u * (3 - 2 * u);

// 문짝 두 장이 양옆(또는 위아래)에서 닫힌다. center 둘레 gap 폭의 통로만 남는다.
function doors(w, { vertical = false, center, gap = 170, warn = 1.1, active = 1.3, color = '#ff4d8d' }) {
  const { halfW, halfH } = w.bounds;
  const half = vertical ? halfH : halfW;
  for (const s of [-1, 1]) {
    const from = s * (half + 30);
    const to = center + s * (gap / 2 + DOOR_W / 2);
    movingBeam(w, (u) => {
      const k = lerp(from, to, ease(u));
      return vertical
        ? { x1: -halfW - 60, y1: k, x2: halfW + 60, y2: k }
        : { x1: k, y1: -halfH - 60, x2: k, y2: halfH + 60 };
    }, { width: DOOR_W, warn, active, style: 'gate', color });
  }
}

// 통로 자리: 지금 위치에서 걸어갈 만한 거리의 옆
function corridor(w, vertical) {
  const half = vertical ? w.bounds.halfH : w.bounds.halfW;
  const at = vertical ? w.player.y : w.player.x;
  const limit = Math.max(20, half - 140);
  return clamp(at + w.rng.sign() * w.rng.range(90, 160), -limit, limit);
}

// 가로 셔터가 내려오거나(올라오며) 화면을 훑는다. 열린 포트 한 칸만 지나갈 수 있다.
function shutter(w, { dir, hole, gap = 180, warn = 1.1, active = 1.7 }) {
  const { halfW, halfH } = w.bounds;
  const y = (u) => dir * lerp(-halfH - 20, halfH + 20, u);
  for (const [x1, x2] of [[-halfW - 60, hole - gap / 2], [hole + gap / 2, halfW + 60]]) {
    movingBeam(w, (u) => ({ x1, y1: y(u), x2, y2: y(u) }), { width: 36, warn, active, style: 'gate', color: '#8ecae6' });
  }
}

// 내려찍기: 예고 원 위로 떠올랐다가 쿵. 착지와 동시에 장판이 터진다.
function* slam(w, e, { r = 95, ring: waves = false } = {}) {
  const aim = predict(w, 0.7, 1, 'linear');
  const T = 1.3 / Math.sqrt(w.diff.bulletSpeed);
  zone(w, aim.x, aim.y, r, { warn: 1.3, active: 0.3, color: '#ff006e' });
  e.data.override = above(aim.x, aim.y - 130, 600);
  yield T - 0.4;
  e.data.override = above(aim.x, aim.y, 200);
  yield* pose(e, 'slam', 0.85);
  w.emit('sfx', { name: 'bigExplode' });
  windowCmd(w, 'shake', { power: 16, duration: 0.4 });
  if (waves) ring(w, { x: aim.x, y: aim.y, z: 700 }, { cx: aim.x, cy: aim.y, R: 210, n: amount(w, 12), T: 2.0, color: '#ffd166' });
}

// 1) 출입 검문: 문짝이 닫혀 통로만 남고, 본체가 내려찍는다.
function* accessDenied(w, e) {
  yield 0.8;
  for (;;) {
    const center = corridor(w, false);
    e.data.override = above(center, -w.bounds.halfH * 0.35, 800);
    doors(w, { center });
    yield* pose(e, 'open', 1.2);
    yield 0.9;
    for (let i = 0; i < 3; i++) {
      aimed(w, e, { n: 1, T: 1.8, color: '#ffffff', r: 13 });
      yield pace(w, 0.35);
    }
    yield 0.4;
    yield* slam(w, e);
    e.data.override = null;
    yield pace(w, 1.1);
  }
}

// 2) 포트 스캔: 틈 벽 → 셔터가 훑고 지나간다 → 본체가 따라가며 세로줄을 스캔한다
function* portScan(w, e) {
  yield 0.8;
  let dir = 1;
  for (;;) {
    wall(w, { gapX: safeX(w), gapY: safeY(w) * 0.6, gapR: 125, T: 2.7, color: '#8ecae6' });
    yield 2.9;
    e.data.override = above(0, -dir * w.bounds.halfH * 0.3, 750);
    shutter(w, { dir, hole: corridor(w, false) });
    yield* pose(e, 'charge', 1.1);
    e.data.override = above(0, dir * w.bounds.halfH * 0.25, 750);
    yield 2.3;
    for (let i = 0; i < 5; i++) {
      const x = ((i - 2) / 2.4) * dir * w.bounds.halfW;
      e.data.override = above(x * 0.35, -w.bounds.halfH * 0.25, 700);
      vBeam(w, x, { width: 70, warn: 1.0, active: 0.3 });
      yield 0.42;
    }
    e.data.override = null;
    dir = -dir;
    yield pace(w, 1.6);
  }
}

// 3) 락다운: 위아래 양옆이 차례로 닫히고 연달아 내려찍는다
function* lockdown(w, e) {
  yield 0.8;
  let vertical = false;
  for (;;) {
    doors(w, { vertical, center: corridor(w, vertical), gap: 190, color: '#ff006e' });
    yield* pose(e, 'open', 1.2);
    yield 1.3;
    for (let i = 0; i < 3; i++) yield* slam(w, e, { r: 85, ring: i === 2 });
    e.data.override = null;
    yield pace(w, 1.4);
    vertical = !vertical;
  }
}

export default calmPose(createBoss({
  gap: { aim: 1.3, hunt: 1.1 }, // 노리는 탄 간격 (작을수록 자주)
  name: 'GATEKEEPER',
  title: '부팅 섹터의 문지기',
  sprite: 'boss_gatekeeper',
  color: '#ff4d8d',
  r: 100,
  score: 20000,
  phases: [
    {
      name: '접근 거부 「ACCESS DENIED」', hp: 750, time: 38,
      scripts: [pressure({ cycle: 1.2 }), accessDenied, hunter(['cage', 'strike', 'snipe'], { every: 1.1 })]
    },
    {
      name: '포트 스캔 「PORT SCAN」', hint: '벽의 틈을 찾아라', hp: 650, time: 38,
      scripts: [pressure({ cycle: 1.8 }), portScan, hunter(['line', 'cage'])],
      enter(w) { windowCmd(w, 'resize', { width: 1120, height: 760, duration: 1.2 }); }
    },
    {
      name: '완전 봉쇄 「LOCKDOWN」', hint: '닫히는 문 사이, 붉은 원 밖으로', hp: 780, time: 42,
      scripts: [pressure({ cycle: 1.15 }), lockdown, hunter(['pincer', 'cage', 'rail'])],
      enter(w) { windowCmd(w, 'shake', { power: 14, duration: 1.0 }); }
    }
  ]
}));
