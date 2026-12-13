// 스테이지 2 보스: 압축기. 창을 눌러 전장을 좁힌다.
import { TAU, lerp, clamp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import {
  amount, pace, farFrom, safeX, safeY, aimed, ring, wall, swirl, retarget, splitShot,
  floorMine, zone, hunter, pressure, shot, movingBeam, movingZone
} from '../patterns.js';
import { pose, calmPose, above } from '../enemies.js';

const press = (w, width, height, duration = 1.0) => {
  windowCmd(w, 'resize', { width, height, duration });
  windowCmd(w, 'shake', { power: 8, duration: 0.4 });
};

const PLATE = 110;

// 압착판 두 장이 실제로 위아래(vertical=false)나 양옆에서 찍어 누른다. gap 폭의 틈만 남고,
// 맞부딪치기 직전에 눌린 조각이 틈을 따라 옆으로 튄다.
function* crush(w, e, { side = false, gap = 150, color = '#c77dff' } = {}) {
  const { halfW, halfH } = w.bounds;
  const half = side ? halfW : halfH;
  const limit = Math.max(10, half - gap);
  const g = clamp((side ? w.player.x : w.player.y) + w.rng.sign() * w.rng.range(60, 130), -limit, limit);
  const warn = 1.15;
  const active = 1.0;
  for (const s of [-1, 1]) {
    const from = s * (half + 40);
    const to = g + s * (gap / 2 + PLATE / 2);
    movingBeam(w, (u) => {
      const k = lerp(from, to, u * u);
      return side
        ? { x1: k, y1: -halfH - 60, x2: k, y2: halfH + 60 }
        : { x1: -halfW - 60, y1: k, x2: halfW + 60, y2: k };
    }, { width: PLATE, warn, active, style: 'press', color });
  }
  const at = (a, b) => (side ? [b, a] : [a, b]); // (틈을 따라, 틈 위치)
  const [bx, by] = at(0, g);
  e.data.override = above(bx, by, 800);
  yield warn / Math.sqrt(w.diff.bulletSpeed);
  yield* pose(e, 'slam', active * 1.7);
  windowCmd(w, 'shake', { power: 14, duration: 0.3 });
  w.emit('sfx', { name: 'explode' });
  const reach = side ? halfH : halfW;
  for (const s of [-1, 1]) {
    for (let i = 0; i < amount(w, 3, 2); i++) {
      const [tx, ty] = at(s * Math.min(reach, 60 + i * 125), g);
      const [fx, fy] = at(s * 20, g);
      shot(w, { x: fx, y: fy, z: 500 }, tx, ty, 1.6 + i * 0.12, { kind: 'shard', r: 11, color: '#e0aaff' });
    }
  }
  e.data.override = null;
}

// 1) 안으로 조여드는 고리 → 위아래 압착
function* squeeze(w, e) {
  yield 1.0;
  for (;;) {
    let gap = w.rng.range(0, TAU);
    const dir = w.rng.sign();
    const outer = Math.min(w.bounds.halfW, w.bounds.halfH) + 40;
    for (let i = 0; i < 3; i++) {
      ring(w, farFrom(), {
        cx: w.player.x * 0.8, cy: w.player.y * 0.8,
        R: lerp(outer, 80, i / 2), n: amount(w, 18 - i * 3), gapAt: gap, gapW: 1.3,
        T: 2.5, color: '#9d4edd', r: 11
      });
      gap += 0.35 * dir;
      yield 0.45;
    }
    yield 1.6;
    yield* crush(w, e, { gap: 170, color: '#9d4edd' });
    yield pace(w, 1.3);
  }
}

// 2) 유압 프레스: 위아래 → 양옆으로 번갈아 찍고, 가운데로 도장을 찍는다
function* hydraulic(w, e) {
  yield 0.6;
  let side = false;
  for (;;) {
    if (side) press(w, 640, 720);
    else press(w, 1000, 500);
    yield 1.2;
    for (let i = 0; i < 2; i++) {
      yield* crush(w, e, { side: i % 2 ? !side : side, gap: 140, color: '#7b2cbf' });
      yield 0.5;
    }
    // 둥근 프레스 헤드가 위에서 아래로 밀고 내려온다
    const x = w.player.x;
    const h = w.bounds.halfH;
    movingZone(w, (u) => ({ x, y: lerp(-h - 60, h + 60, u * u), r: 85 }), { warn: 1.1, active: 0.9, color: '#ff006e' });
    e.data.override = above(x, -h * 0.6, 750);
    yield 1.3;
    yield* pose(e, 'slam', 0.8);
    e.data.override = null;
    side = !side;
    yield pace(w, 1.0);
  }
}

// 3) 단편화: 분열탄, 기뢰, 재조준탄
function* fragmentation(w, e) {
  yield 1.0;
  for (;;) {
    for (let i = 0; i < 3; i++) {
      splitShot(w, e, w.player.x, w.player.y, { n: 8, R: 95 });
      yield pace(w, 0.8);
    }
    for (let i = 0; i < amount(w, 6); i++) {
      const x = w.rng.range(-0.9, 0.9) * w.bounds.halfW;
      const y = w.rng.range(-0.9, 0.9) * w.bounds.halfH;
      floorMine(w, e, x, y, { T: 2.2, hold: 2.2 });
      yield 0.12;
    }
    yield pace(w, 1.6);
    const n = amount(w, 8);
    const R = Math.min(w.bounds.halfH * 0.8, 230);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      retarget(w, e, Math.cos(a) * R * 1.3, Math.sin(a) * R, { pause: 0.5 + i * 0.12 });
    }
    yield 3.2;
    yield* crush(w, e, { side: w.rng() < 0.5, gap: 170 });
    yield 0.6;
  }
}

// 4) 특이점: 가장 좁은 창에서 소용돌이와 사방 압착
function* singularity(w, e) {
  yield 0.9;
  let dir = 1;
  for (;;) {
    const beats = amount(w, 9);
    const base = w.rng.range(0, TAU);
    for (let i = 0; i < beats; i++) {
      for (let k = 0; k < 3; k++) {
        const angle = base + (k / 3) * TAU + i * 0.2 * dir;
        swirl(w, e, { cx: w.player.x * 0.7, cy: w.player.y * 0.7, R: 60 + (i % 3) * 70, angle, turn: 3.2 * dir, T: 2.7, color: k ? '#9d4edd' : '#ff4d8d', r: 11 });
      }
      yield 2.6 / beats;
    }
    yield 1.6;
    yield* crush(w, e, { gap: 140, color: '#ff006e' });
    yield 0.5;
    yield* crush(w, e, { side: true, gap: 150, color: '#ff006e' });
    yield 1.0;
    dir = -dir;
  }
}

export default calmPose(createBoss({
  name: 'COMPRESSOR',
  title: '메모리를 짓누르는 압축기',
  sprite: 'boss_compressor',
  color: '#9d4edd',
  r: 110,
  score: 30000,
  phases: [
    {
      name: '압축률 50% 「SQUEEZE」', hp: 900, time: 36,
      scripts: [pressure({ cycle: 1.1 }), squeeze, hunter(['cut', 'cage', 'strike'], { every: 1.1 })],
      enter(w) { press(w, 800, 660, 1.6); }
    },
    {
      name: '유압 프레스 「HYDRAULIC PRESS」', hint: '압착판 사이로', hp: 780, time: 38,
      scripts: [pressure({ cycle: 0.8 }), hydraulic, hunter(['snipe', 'line', 'cage'])]
    },
    {
      name: '단편화 「FRAGMENTATION」', hint: '남아 있는 기뢰를 조심', hp: 800, time: 36,
      scripts: [pressure({ cycle: 0.85 }), fragmentation, hunter(['pincer', 'rail', 'cage'])],
      enter(w) { press(w, 760, 600); }
    },
    {
      name: '무손실 압축 「SINGULARITY」', hp: 1050, time: 40,
      scripts: [pressure({ cycle: 1.15 }), singularity, hunter(['cage', 'pincer', 'strike', 'stream'])],
      enter(w) { press(w, 560, 480, 2.0); }
    }
  ]
}));
