// 스테이지 1 보스: 문지기. 흔들림과 창 확장.
import { TAU, lerp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import {
  amount, pace, farFrom, safeX, safeY, aimed, ring, wall, spokes, curve, zone, vBeam, hBeam, hunter, pressure
} from '../patterns.js';

// 1) 출입 검문: 플레이어를 둘러싸는 두 겹 고리(틈이 있다) → 숨 고르기
function* accessDenied(w, e) {
  yield 0.6;
  for (;;) {
    const gap = w.rng.range(0, TAU);
    const p = w.player;
    ring(w, e, { cx: p.x, cy: p.y, R: 90, n: amount(w, 13), gapAt: gap, T: 2.4, color: '#ffd166', r: 11 });
    yield 0.5;
    ring(w, e, { cx: p.x, cy: p.y, R: 190, n: amount(w, 22), gapAt: gap + 1.2, T: 2.4, color: '#ffb703', r: 11 });
    yield 0.6;
    for (let i = 0; i < 2; i++) {
      aimed(w, e, { n: amount(w, 3), spacing: 85, T: 1.9, color: '#ff4d8d', r: 12 });
      yield pace(w, 0.5);
    }
    yield pace(w, 1.0);
  }
}

// 2) 포트 스캔: 틈 벽 한 장 → 차례로 훑는 레이저
function* portScan(w, e) {
  yield 0.8;
  for (;;) {
    wall(w, { gapX: safeX(w), gapY: safeY(w) * 0.6, gapR: 125, T: 2.7, color: '#8ecae6' });
    yield 1.5;
    ring(w, e, { cx: w.player.x, cy: w.player.y, R: 200, n: amount(w, 18), gapAt: w.rng.range(0, TAU), T: 2.8, color: '#bde0fe' });
    yield 1.7;
    const dir = w.rng.sign();
    const vertical = w.rng() < 0.6;
    for (let i = 0; i < 5; i++) {
      const k = ((i - 2) / 2.4) * dir;
      if (vertical) vBeam(w, k * w.bounds.halfW, { width: 70, warn: 1.0, active: 0.3 });
      else hBeam(w, k * w.bounds.halfH, { width: 60, warn: 1.0, active: 0.3 });
      yield 0.42;
    }
    for (let i = 0; i < 3; i++) {
      aimed(w, e, { n: amount(w, 3), spacing: 75, T: 1.9, color: '#ffffff', r: 12 });
      yield pace(w, 0.4);
    }
    yield 1.0;
  }
}

// 3) 락다운: 회전 나선 → 돌진 내려찍기
function* lockdownSpiral(w, e) {
  yield 0.8;
  let dir = 1;
  for (;;) {
    const base = w.rng.range(0, TAU);
    const beats = amount(w, 12);
    for (let i = 0; i < beats; i++) {
      spokes(w, e, {
        cx: w.player.x * 0.5, cy: w.player.y * 0.5, arms: 3, radii: [80, 220], rot: base + i * 0.22 * dir,
        T: 2.4, color: i % 2 ? '#ff4d8d' : '#ff8fab', r: 11
      });
      yield 3.0 / beats;
    }
    dir = -dir;
    yield 1.0;

    // 돌진: 예고 원 → 보스가 덮친다 → 충격파
    const tx = w.player.x;
    const ty = w.player.y;
    zone(w, tx, ty, 125, { warn: 1.45, active: 0.3, color: '#ff006e' });
    e.data.override = { x: tx * 0.4, y: ty * 0.4, z: 900 };
    yield 1.0;
    e.data.override = { x: tx, y: ty, z: 170 };
    yield 0.45 / Math.sqrt(w.diff.bulletSpeed);
    w.emit('shake', { power: 16, duration: 0.5 });
    w.emit('sfx', { name: 'bigExplode' });
    windowCmd(w, 'shake', { power: 18, duration: 0.5 });
    ring(w, { x: tx, y: ty, z: 700 }, { cx: tx, cy: ty, R: 240, n: amount(w, 14), T: 2.0, color: '#ffd166' });
    yield 0.3;
    e.data.override = null;
    yield 1.4;
    curve(w, farFrom(-200, 0), w.player.x, w.player.y, { ax: -260, T: 2.4, color: '#ffffff', r: 13 });
    curve(w, farFrom(200, 0), w.player.x, w.player.y, { ax: 260, T: 2.4, color: '#ffffff', r: 13 });
    yield 0.8;
  }
}

export default createBoss({
  name: 'GATEKEEPER',
  title: '부팅 섹터의 문지기',
  sprite: 'boss_gatekeeper',
  color: '#ff4d8d',
  r: 100,
  score: 20000,
  phases: [
    {
      name: '접근 거부 「ACCESS DENIED」', hp: 750, time: 38,
      scripts: [pressure({ cycle: 1.0 }), accessDenied, hunter(['cage', 'strike', 'snipe'], { every: 1.1 })]
    },
    {
      name: '포트 스캔 「PORT SCAN」', hint: '벽의 틈을 찾아라', hp: 750, time: 38,
      scripts: [pressure({ cycle: 1.8 }), portScan, hunter(['line', 'cage'])],
      enter(w) { windowCmd(w, 'resize', { width: 1120, height: 760, duration: 1.2 }); }
    },
    {
      name: '완전 봉쇄 「LOCKDOWN」', hint: '붉은 원에서 벗어나라', hp: 850, time: 42,
      scripts: [pressure({ cycle: 1.15 }), lockdownSpiral, hunter(['pincer', 'cage', 'rail'])],
      enter(w) { windowCmd(w, 'shake', { power: 14, duration: 1.0 }); }
    }
  ]
});
