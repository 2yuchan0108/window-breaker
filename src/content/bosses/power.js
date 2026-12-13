// 하드웨어 최종 보스: 전원 버튼. 화면이 꺼져 커서 주변만 보인다.
// 어둠 속에서도 착탄 표시와 장판 예고는 보이므로, 직선탄과 예고 장판만 쓴다.
import { TAU } from '../../core/shared.js';
import { createBoss, windowCmd, calmWindow } from '../boss.js';
import { amount, pace, aimed, wall, zone, crossBeam, safeX, safeY, predict, pressure, fierce, huntClear, shot, rotatingBeam } from '../patterns.js';
import { moveTo, pose, acting } from '../network.js';

const COLOR = '#2ed573';

// 어둠의 깊이. data.dark 에 목표만 적고 effects.updateAmbient 가 천천히 따라간다.
const dim = (w, e, value) => {
  if (e.data.dark !== value) w.emit('sfx', { name: value > (e.data.dark ?? 0) ? 'powerdown' : 'reboot' });
  e.data.dark = value;
};

// 전원 기호 ⏻: 위가 트인 고리와 세로 획이 한꺼번에 도착한다. 고리 안, 획 옆이 안전하다.
export const SYMBOL_R = 145;
function symbol(w, e, cx, cy, R, rot, color) {
  const up = -Math.PI / 2 + rot;
  const gap = 1.15;
  const n = amount(w, 20, 14);
  for (let i = 0; i <= n; i++) {
    const a = up + gap / 2 + (i / n) * (TAU - gap);
    shot(w, e, cx + Math.cos(a) * R, cy + Math.sin(a) * R, 1.9, { color, r: 11 });
  }
  for (let i = 0; i < 6; i++) {
    const k = R * (0.05 + i * 0.26);
    shot(w, e, cx + Math.cos(up) * k, cy + Math.sin(up) * k, 1.9, { color: '#ffffff', r: 11 });
  }
}

function* symbols(w, e) {
  for (let i = 0; i < 3; i++) {
    while (!huntClear(w, 'snipe')) yield 0.25;
    yield* acting(e, 'charge', 0.5);
    const aim = predict(w, 0.7, 1, i % 2 ? 'linear' : 'now');
    symbol(w, e, aim.x, aim.y, SYMBOL_R + (i % 2) * 40, w.rng.range(-0.8, 0.8), i % 2 ? '#eccc68' : '#7bed9f');
    yield pace(w, 0.9);
  }
}

// 껐다 켜기: 사라진 자리와 다른 곳에서 켜지며, 새 자리에서 전류 케이블이 화면을 훑는다.
export const SURGE_WARN = 1.2;
function* blink(w, e) {
  let side = e.x > 0 ? -1 : 1;
  for (let i = 0; i < 2; i++) {
    while (!huntClear(w, 'strike')) yield 0.25;
    yield* acting(e, 'charge', 0.5);
    const { halfW, halfH } = w.bounds;
    const fy = w.rng.range(-0.5, -0.2);
    w.emit('flash', { color: '#000000', duration: 0.3 });
    w.emit('sfx', { name: 'powerdown' });
    moveTo(e, w, side * 0.7, fy);
    Object.assign(e, { x: e.data.override.x, y: e.data.override.y });
    w.emit('fx', { kind: 'explosion', x: e.x, y: e.y, z: e.z, color: COLOR, size: 90 });
    // 위쪽 모서리에서 내려 긋는다: 케이블보다 앞서 가거나, 끝나는 각도 너머로
    const px = side * (halfW + 40);
    const py = -halfH - 40;
    const down = Math.PI / 2;
    for (const [from, to] of [[0.05, 0.85]]) {
      rotatingBeam(w, px, py, down + side * from, down + side * to, { width: 40, warn: SURGE_WARN, active: 1.7, style: 'cable', color: '#eccc68' });
    }
    yield SURGE_WARN;
    w.emit('sfx', { name: 'reboot' });
    for (let k = 0; k < 3; k++) {
      aimed(w, e, { n: amount(w, 3), spacing: 75, T: 2.0, color: '#ffffff', r: 12 });
      pose(e, 'spin', k / 2);
      yield 0.45;
    }
    pose(e, null);
    yield pace(w, 1.0);
    side = -side;
  }
  e.data.override = null;
}

function* button(w, e) {
  yield 1.5;
  const moves = [symbols, blink];
  for (let k = e.phase; ; k++) {
    yield* moves[k % moves.length](w, e);
    yield pace(w, 0.8);
  }
}

// 누전: 앞길에 전기가 튄다
function* sparks(w) {
  yield 2.0;
  for (let k = 0; ; k++) {
    while (!huntClear(w, 'cage')) yield 0.25;
    const aim = predict(w, 0.95, 1, k % 3 === 2 ? 'now' : 'curve');
    zone(w, aim.x, aim.y, 70, { warn: 1.3, color: '#eccc68' });
    if (k % 3 === 1) crossBeam(w, aim.x, aim.y, w.rng.range(0, Math.PI), { width: 34, warn: 1.6, color: '#eccc68' });
    yield pace(w, 2.8);
  }
}

// 창이 꺼지듯 줄어들었다 켜진다
function* shrink(w, e) {
  yield 4.0;
  for (;;) {
    w.emit('banner', { title: '절전 모드', subtitle: '창이 줄어든다', duration: 1.4, style: 'warning' });
    yield 1.0;
    windowCmd(w, 'resize', { width: 700, height: 540, duration: 1.0 });
    w.emit('sfx', { name: 'powerdown' });
    yield 5.0;
    windowCmd(w, 'resize', { width: 960, height: 720, duration: 0.6 });
    w.emit('sfx', { name: 'reboot' });
    yield 4.0;
  }
}

// 재부팅: 완전히 꺼졌다가 번쩍 켜지며 사방에서 밀려온다
function* reboot(w, e) {
  yield 6.0;
  for (;;) {
    w.emit('banner', { title: '재부팅 중…', subtitle: '켜지는 순간 틈으로', duration: 2.0, style: 'warning' });
    dim(w, e, 1);
    yield 1.4;
    while (!huntClear(w, 'strike')) yield 0.25;
    wall(w, { gapX: safeX(w), gapY: safeY(w), gapR: 125, T: 2.8, color: '#7bed9f' });
    yield 1.4;
    dim(w, e, 0.2);
    w.emit('flash', { color: '#eafff2', duration: 0.35 });
    yield 2.2;
    for (let i = 0; i < 3; i++) {
      aimed(w, e, { n: amount(w, 3), spacing: 80, T: 2.0, color: '#ffffff', r: 12 });
      yield 0.4;
    }
    dim(w, e, 0.9);
    yield 6.0;
  }
}

const layers = () => [
  button, sparks,
  pressure({ cycle: 2.2, color: '#7bed9f' }),
  fierce(['cage', 'snipe', 'cut'], { every: 0.65, delay: 2.5 })
];

const base = createBoss({
  gap: { aim: 0.9, hunt: 0.7 }, // 노리는 탄 간격 (작을수록 자주)
  name: 'POWER',
  title: '모든 것을 끄는 버튼',
  sprite: 'boss_power',
  color: COLOR,
  r: 100,
  score: 70000,
  phases: [
    {
      name: '절전 「SLEEP」', hint: '커서가 손전등이 된다', hp: 560, time: 48,
      scripts: [...layers()],
      enter(w, e) { dim(w, e, 0.7); }
    },
    {
      name: '전원 차단 「SHUTDOWN」', hint: '표시와 예고는 어둠 속에서도 보인다', hp: 600, time: 48,
      scripts: [shrink, ...layers()],
      enter(w, e) { dim(w, e, 0.9); }
    },
    {
      name: '강제 재부팅 「REBOOT」', hp: 640, time: 58,
      scripts: [reboot, ...layers()],
      enter(w, e) {
        calmWindow(w);
        dim(w, e, 0.9);
      }
    }
  ]
});

export const power = {
  ...base,
  update(e, dt, w) {
    base.update(e, dt, w);
    if (e.data.state !== 'fight') {
      e.data.dark = 0;
      e.data.pose = null;
    }
  }
};
