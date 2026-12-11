// 스테이지 2 보스: 압축기. 창을 눌러 전장을 좁힌다.
import { TAU, lerp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import {
  amount, pace, farFrom, safeX, safeY, aimed, ring, wall, swirl, retarget, splitShot,
  floorMine, zone, beam, hunter, pressure
} from '../patterns.js';

const press = (w, width, height, duration = 1.0) => {
  windowCmd(w, 'resize', { width, height, duration });
  windowCmd(w, 'shake', { power: 8, duration: 0.4 });
};

// 1) 안으로 조여드는 고리 + 중심을 노리는 사격
function* squeeze(w, e) {
  yield 1.0;
  for (;;) {
    let gap = w.rng.range(0, TAU);
    const dir = w.rng.sign();
    const outer = Math.min(w.bounds.halfW, w.bounds.halfH) + 40;
    for (let i = 0; i < 5; i++) {
      ring(w, farFrom(), {
        cx: w.player.x * 0.8, cy: w.player.y * 0.8,
        R: lerp(outer, 70, i / 4), n: amount(w, 24 - i * 3), gapAt: gap, gapW: 1.2,
        T: 2.5, color: '#9d4edd', r: 11
      });
      gap += 0.35 * dir;
      yield 0.38;
    }
    yield 0.4;
    for (let i = 0; i < 3; i++) {
      aimed(w, e, { n: amount(w, 3), spacing: 60, T: 1.9, color: '#ffffff', r: 12 });
      yield 0.5;
    }
    yield pace(w, 1.4);
  }
}

// 2) 유압 프레스: 양옆/위아래에서 눌러온 뒤 가운데를 친다
function* hydraulic(w, e) {
  yield 0.6;
  let side = true;
  for (;;) {
    if (side) press(w, 640, 720);
    else press(w, 1000, 500);
    yield 1.2;
    for (let i = 0; i < 2; i++) {
      const { halfW, halfH } = w.bounds;
      // 가장자리 두 면을 덮는 압착판. 가운데 약 38% 가 남는다.
      const opt = { warn: 1.35, active: 0.45, color: '#7b2cbf' };
      const width = (side ? halfW : halfH) * 0.62;
      for (const s of [-1, 1]) {
        if (side) {
          const x = s * (halfW - width / 2 + 10);
          beam(w, x, -halfH - 40, x, halfH + 40, { ...opt, width });
        } else {
          const y = s * (halfH - width / 2 + 10);
          beam(w, -halfW - 40, y, halfW + 40, y, { ...opt, width });
        }
      }
      yield 1.5;
      windowCmd(w, 'shake', { power: 14, duration: 0.3 });
      aimed(w, e, { n: amount(w, 5, 3), spacing: 70, T: 1.9, color: '#e0aaff', r: 12 });
      ring(w, e, { cx: w.player.x, cy: w.player.y, R: 120, n: amount(w, 14), T: 2.3, color: '#c77dff' });
      yield 0.7;
      // 이어서 가운데를 친다 → 바깥으로
      const center = { warn: 1.2, active: 0.35, width: 110, color: '#ff006e' };
      if (side) beam(w, 0, -halfH - 40, 0, halfH + 40, center);
      else beam(w, -halfW - 40, 0, halfW + 40, 0, center);
      yield 1.7;
    }
    ring(w, e, { R: 150, n: amount(w, 14), gapAt: w.rng.range(0, TAU), T: 2.4, color: '#c77dff' });
    side = !side;
    yield 1.0;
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
  }
}

// 4) 특이점: 가장 좁은 창에서 소용돌이
function* singularity(w, e) {
  yield 0.9;
  let dir = 1;
  for (;;) {
    const beats = amount(w, 13);
    const base = w.rng.range(0, TAU);
    for (let i = 0; i < beats; i++) {
      for (let k = 0; k < 3; k++) {
        const angle = base + (k / 3) * TAU + i * 0.2 * dir;
        swirl(w, e, { cx: w.player.x * 0.7, cy: w.player.y * 0.7, R: 60 + (i % 3) * 70, angle, turn: 3.2 * dir, T: 2.7, color: k ? '#9d4edd' : '#ff4d8d', r: 11 });
      }
      yield 3.6 / beats;
    }
    yield 1.4;
    wall(w, { gapX: safeX(w) * 0.6, gapY: safeY(w) * 0.6, gapR: 100, T: 2.7, color: '#c77dff' });
    yield 1.6;
    zone(w, w.player.x, w.player.y, 80, { warn: 1.2, color: '#ff006e' });
    yield 1.4;
    dir = -dir;
  }
}

export default createBoss({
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
      name: '유압 프레스 「HYDRAULIC PRESS」', hint: '압착판 사이로', hp: 900, time: 38,
      scripts: [pressure({ cycle: 0.8 }), hydraulic, hunter(['snipe', 'line', 'cage'])]
    },
    {
      name: '단편화 「FRAGMENTATION」', hint: '남아 있는 기뢰를 조심', hp: 900, time: 36,
      scripts: [pressure({ cycle: 0.85 }), fragmentation, hunter(['pincer', 'rail', 'cage'])],
      enter(w) { press(w, 760, 600); }
    },
    {
      name: '무손실 압축 「SINGULARITY」', hp: 1050, time: 40,
      scripts: [pressure({ cycle: 1.15 }), singularity, hunter(['cage', 'pincer', 'strike', 'stream'])],
      enter(w) { press(w, 560, 480, 2.0); }
    }
  ]
});
