// 최종 보스: ROOT. 창을 끌고 다니고, 바탕화면에 감시 창과 팝업을 띄운다.
import { TAU, clamp, lerp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import {
  amount, pace, farFrom, safeX, safeY, ring, wall, flower, spokes, lattice,
  retarget, beam, zone, hunter, pressure, movingBeam, rotatingBeam
} from '../patterns.js';
import { pose, calmPose, onPlane, above } from '../enemies.js';

let serial = 0;
const SIDES = ['left', 'right', 'top', 'bottom'];

// 게임 속 연출용 팝업(장식 위성 창). id 를 돌려준다.
function popup(w, title, text, kind = 'popup') {
  const id = `root-popup-${++serial}`;
  windowCmd(w, 'satellite', { id, side: w.rng.pick(SIDES), offset: w.rng.range(-0.7, 0.7), kind, title, text });
  return id;
}
const closePopup = (w, id) => windowCmd(w, 'closeSatellite', { id, shatter: true });

// ── 명령 케이블 ──
// 채찍: 몸에서 뻗은 케이블이 from → to 로 휘두른다. 예고는 시작 위치에 뜬다.
function whip(w, pivot, from, to, { warn = 1.1, active = 1.15, color = '#ff006e' } = {}) {
  rotatingBeam(w, pivot.x, pivot.y, from, to, { width: 34, warn, active, style: 'cable', color });
}

// sudo: 가로 케이블이 화면을 위에서 아래로(또는 반대로) 쓸고 간다. 빈 포트 한 곳만 열려 있다.
function sweepCable(w, { dir = 1, hole, gap = 180, warn = 1.1, active = 1.8 }) {
  const { halfW, halfH } = w.bounds;
  const y = (u) => dir * lerp(-halfH - 20, halfH + 20, u);
  for (const [x1, x2] of [[-halfW - 60, hole - gap / 2], [hole + gap / 2, halfW + 60]]) {
    movingBeam(w, (u) => ({ x1, y1: y(u), x2, y2: y(u) }), { width: 32, warn, active, style: 'cable', color: '#ffbe0b' });
  }
}

const command = (w, title) => w.emit('banner', { title, subtitle: '', duration: 0.9, style: 'spell' });
const holeNear = (w) => {
  const limit = Math.max(20, w.bounds.halfW - 120);
  return clamp(w.player.x + w.rng.sign() * w.rng.range(90, 180), -limit, limit);
};

// 본체가 (fx, fy) 자리로 옮겨 간 뒤 그 몸에서 케이블이 나간다.
function* perch(w, e, fx, fy) {
  e.data.override = above(fx * w.bounds.halfW, fy * w.bounds.halfH, 650);
  yield 0.45;
}

// kill: 노린 방향을 가로질러 후려친다.
function* kill(w, e, side) {
  yield* perch(w, e, side * 0.7, -0.6);
  command(w, '$ kill -9');
  const pivot = onPlane(e);
  const a = Math.atan2(w.player.y - pivot.y, w.player.x - pivot.x);
  whip(w, pivot, a + side * 0.8, a - side * 0.55);
  yield* pose(e, 'charge', 1.1);
  yield* pose(e, 'dash', 0.9);
}

// fork: 두 갈래로 갈라진 케이블이 양쪽에서 조여 온다. 가운데 쐐기는 안전.
function* fork(w, e) {
  yield* perch(w, e, clamp(w.player.x / w.bounds.halfW, -0.4, 0.4), -0.75);
  command(w, '$ fork()');
  const pivot = onPlane(e);
  const down = Math.PI / 2;
  for (const s of [-1, 1]) whip(w, pivot, down + s * 1.45, down + s * 0.34, { color: '#8338ec', active: 1.3 });
  yield* pose(e, 'open', 2.2);
}

// sudo: 권한 상승. 케이블이 아래에서 위로 치받고 다시 내려온다.
function* sudo(w, e, dir) {
  e.data.override = above(0, -dir * w.bounds.halfH * 0.35, 700);
  command(w, '$ sudo');
  sweepCable(w, { dir, hole: holeNear(w) });
  yield* pose(e, 'charge', 1.2);
  e.data.override = above(0, dir * w.bounds.halfH * 0.25, 700);
  yield 1.8;
}

// 1) 권한 상승: 명령 채찍 + 꽃잎
function* sudoCables(w, e) {
  yield 1.0;
  let dir = 1;
  for (let k = 0; ; k++) {
    yield* sudo(w, e, dir);
    yield 0.8;
    yield* kill(w, e, dir);
    yield 0.8;
    yield* fork(w, e);
    e.data.override = null;
    flower(w, e, {
      cx: w.player.x, cy: w.player.y, R: 200, petals: 5 + (k % 3), n: amount(w, 20), rot: k * 0.4,
      T: 2.6, r: 11, color: '#ff5d8f'
    });
    yield pace(w, 1.6);
    dir = -dir;
  }
}

// 2) 감시 데몬: 감시 창이 살아 있는 동안 본체는 무적
function* watchdog(w, e) {
  const layout = [
    { side: 'left', fx: -0.75, fy: -0.1 },
    { side: 'right', fx: 0.75, fy: -0.1 },
    { side: 'top', fx: 0, fy: -0.75 }
  ].slice(0, w.diff.density > 1.1 ? 3 : 2);
  e.invulnerable = true;
  yield 0.8;
  for (;;) {
    const eyes = layout.map((s) => {
      const n = ++serial;
      return w.spawnEnemy('satellite', {
        x: 0, y: 0, z: 1600, ...s, offset: 0, satId: `root-eye-${n}`, title: `WATCHDOG ${s.side.toUpperCase()}`
      });
    });
    e.invulnerable = true;
    w.emit('banner', { title: '감시 창 가동', subtitle: '감시 창을 먼저 파괴하라', duration: 1.8, style: 'warning' });
    yield () => eyes.every((s) => s.dead);
    e.invulnerable = false;
    w.emit('banner', { title: '방어 해제', subtitle: '지금 공격!', duration: 1.4, style: 'spell' });
    w.emit('sfx', { name: 'shatter' });
    yield 10;
  }
}

function* watchdogBarrage(w, e) {
  yield 2.5;
  let parity = 0;
  let side = 1;
  for (;;) {
    yield* kill(w, e, side);
    e.data.override = null;
    yield 0.8;
    lattice(w, { parity, T: 3.0, color: '#8338ec' });
    parity ^= 1;
    yield pace(w, 2.2);
    if (parity) yield* sudo(w, e, side);
    else yield* fork(w, e);
    e.data.override = null;
    side = -side;
    yield pace(w, 1.4);
  }
}

// 3) 강제 종료: 창이 끌려다니고, 팝업 모양 장판이 덮쳐온다
const MEMOS = [
  ['ROOT.EXE', '너를 종료할게'],
  ['kill -9 player', '신호 전송 중...'],
  ['ROOT 의 메모', '점수는 내가 가져갈게'],
  ['ROOT.EXE', '도망칠 곳은 없어']
];

function* killProcess(w, e) {
  yield 1.0;
  let n = 0;
  let side = 1;
  for (;;) {
    windowCmd(w, 'move', { dx: w.rng.sign() * w.rng.range(90, 220), dy: w.rng.range(-90, 90), duration: 0.5 });
    windowCmd(w, 'shake', { power: 10, duration: 0.3 });
    // 팝업 2개가 차례로 "열린다": 화면 속 사각 장판 + 바깥 장식 창
    const ids = [];
    for (let i = 0; i < 2; i++) {
      const { halfW, halfH } = w.bounds;
      const wide = halfW * 0.75;
      const tall = halfH * 0.55;
      const cx = i === 0 ? w.player.x : w.rng.range(-0.7, 0.7) * halfW;
      const cy = i === 0 ? w.player.y : w.rng.range(-0.7, 0.7) * halfH;
      beam(w, cx - (wide - tall) / 2, cy, cx + (wide - tall) / 2, cy,
        { width: tall, warn: 1.35, active: 0.35, color: '#3a86ff' });
      const [title, text] = MEMOS[n++ % MEMOS.length];
      ids.push(popup(w, title, text));
      yield pace(w, 0.8);
    }
    yield 1.2;
    for (const id of ids) closePopup(w, id);
    for (let i = 0; i < 2; i++) {
      yield* kill(w, e, side);
      side = -side;
      yield 0.9;
    }
    yield* fork(w, e);
    e.data.override = null;
    const gap = w.rng.range(0, TAU);
    for (let i = 0; i < 2; i++) {
      ring(w, e, { cx: w.player.x, cy: w.player.y, R: 90 + i * 90, n: amount(w, 11 + i * 4), gapAt: gap + i * 0.9, T: 2.4, color: '#3a86ff', r: 11 });
      yield 0.3;
    }
    yield 1.4;
  }
}

// 4) 커널 패닉: 모든 것
function* panicSpiral(w, e) {
  yield 1.5;
  let rot = 0;
  let dir = 1;
  for (;;) {
    for (let i = 0; i < amount(w, 9); i++) {
      spokes(w, e, {
        cx: w.player.x * 0.6, cy: w.player.y * 0.6, arms: 4, radii: [90, 230], rot, twist: 0.35 * dir,
        T: 2.4, color: '#ff006e', r: 11
      });
      rot += 0.17 * dir;
      yield 0.26;
    }
    dir = -dir;
    yield 3.8;
  }
}

function* panicEvents(w, e) {
  yield 4.0;
  let side = 1;
  for (;;) {
    yield* kill(w, e, side);
    yield 0.8;
    yield* kill(w, e, -side);
    yield 0.8;
    yield* sudo(w, e, side);
    e.data.override = null;
    wall(w, { gapX: safeX(w), gapY: safeY(w), gapR: 115, T: 3.0, color: '#8338ec' });
    yield 3.4;
    yield* fork(w, e);
    const id = popup(w, 'KERNEL PANIC', '*** ROOT 가 비명을 지른다 ***', 'terminal');
    const n = amount(w, 6, 2);
    for (let i = 0; i < n; i++) {
      const s = (i / (n - 1)) * 2 - 1;
      retarget(w, farFrom(), s * w.bounds.halfW * 0.8, -w.bounds.halfH * 0.7, { pause: 0.4 + i * 0.14 });
    }
    yield 2.4;
    closePopup(w, id);
    e.data.override = null;
    for (let i = 0; i < 3; i++) {
      zone(w, w.player.x, w.player.y, 70, { warn: 1.1, color: '#ff006e' });
      yield 0.55;
    }
    yield 1.6;
    side = -side;
  }
}

export default calmPose(createBoss({
  name: 'ROOT',
  title: '이 창의 진짜 주인',
  sprite: 'boss_root',
  color: '#ff006e',
  r: 115,
  score: 60000,
  phases: [
    {
      name: '권한 상승 「SUDO」', hp: 950, time: 40,
      scripts: [pressure({ cycle: 2.0 }), sudoCables, hunter(['pincer', 'cage', 'strike'], { every: 1.2 })],
      enter(w) { windowCmd(w, 'wander', { radius: 70, speed: 0.8, duration: 40 }); }
    },
    {
      name: '감시 데몬 「WATCHDOG」', hint: '감시 창을 먼저 파괴하라', hp: 700, time: 48,
      scripts: [pressure({ cycle: 0.95 }), watchdog, watchdogBarrage, hunter(['rail', 'line', 'cage'], { every: 1.1 })],
      enter(w) { windowCmd(w, 'resize', { width: 900, height: 700, duration: 1.0 }); }
    },
    {
      name: '강제 종료 「KILL -9」', hint: '팝업이 열리는 자리를 피하라', hp: 1200, time: 40,
      scripts: [pressure({ cycle: 0.9 }), killProcess, hunter(['cage', 'cut', 'snipe'])]
    },
    {
      name: '커널 패닉 「KERNEL PANIC」', hint: '마지막 발악', hp: 1400, time: 50,
      scripts: [pressure({ cycle: 2.6 }), panicSpiral, panicEvents, hunter(['cage', 'pincer', 'strike', 'stream', 'pin'], { every: 0.85 })],
      enter(w) {
        windowCmd(w, 'resize', { width: 860, height: 680, duration: 1.0 });
        windowCmd(w, 'wander', { radius: 140, speed: 1.3, duration: 50 });
        windowCmd(w, 'shake', { power: 20, duration: 1.2 });
      }
    }
  ]
}));
