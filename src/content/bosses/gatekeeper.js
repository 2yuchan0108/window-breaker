// 스테이지 1 보스: 문지기. 흔들림과 창 확장.
import { TAU, lerp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import {
  amount, pace, farFrom, safeX, safeY, aimed, ring, wall, spokes, curve, zone, vBeam, hBeam,
  ringLayer, hunter
} from '../patterns.js';

// 1) 조준 산탄 + 틈 있는 동심원
function* accessDenied(w, e) {
  yield 0.6;
  for (;;) {
    for (let i = 0; i < 3; i++) {
      aimed(w, e, { n: amount(w, 3), spacing: 85, T: 2.1, color: '#ff4d8d' });
      yield pace(w, 0.55);
    }
    yield 0.5;
    const gap = w.rng.range(0, TAU);
    ring(w, e, { cx: w.player.x, cy: w.player.y, R: 85, n: amount(w, 20), gapAt: gap, T: 2.6, color: '#ffd166' });
    yield 0.35;
    ring(w, e, { R: 240, n: amount(w, 30), gapAt: gap + 0.5, T: 2.6, color: '#ffb703' });
    yield pace(w, 1.6);
  }
}

// 벽 간격: 벽 장수가 곧 탄 수라서 난이도별로 따로 정한다
const wallGap = (w) => (w.diff.density > 1.1 ? 1.6 : w.diff.density < 0.9 ? 3.2 : 2.9);

// 2) 포트 스캔: 틈이 조금씩 옮겨가는 벽 → 차례로 훑는 레이저
function* portScan(w, e) {
  yield 0.8;
  for (;;) {
    let gx = safeX(w);
    let gy = safeY(w) * 0.6;
    for (let i = 0; i < (w.diff.density > 1.1 ? 4 : 3); i++) {
      wall(w, { gapX: gx, gapY: gy, gapR: 110, T: 2.8, color: '#8ecae6' });
      gx = lerp(gx, safeX(w), 0.7);
      gy = lerp(gy, safeY(w), 0.5);
      yield wallGap(w);
    }
    yield 1.4;
    // 벽이 지나간 뒤: 레이저 사이로 회전 고리
    let gap = w.rng.range(0, TAU);
    for (let i = 0; i < 6; i++) {
      ring(w, e, { cx: w.player.x, cy: w.player.y, R: 60 + (i % 3) * 75, n: amount(w, 24), gapAt: gap, T: 2.8, color: '#bde0fe', r: 9 });
      gap += 0.45;
      yield 0.3;
    }
    const dir = w.rng.sign();
    const vertical = w.rng() < 0.6;
    for (let i = 0; i < 5; i++) {
      const k = ((i - 2) / 2.4) * dir;
      if (vertical) vBeam(w, k * w.bounds.halfW, { width: 70, warn: 1.0, active: 0.3 });
      else hBeam(w, k * w.bounds.halfH, { width: 60, warn: 1.0, active: 0.3 });
      yield 0.42;
    }
    aimed(w, e, { n: amount(w, 3), T: 2.0, color: '#ffffff' });
    yield 1.8;
  }
}

// 3) 락다운: 회전 나선 → 돌진 내려찍기
function* lockdownSpiral(w, e) {
  yield 0.8;
  let dir = 1;
  for (;;) {
    const base = w.rng.range(0, TAU);
    const beats = amount(w, 16);
    for (let i = 0; i < beats; i++) {
      spokes(w, e, {
        arms: 3, radii: [80, 170, 270], rot: base + i * 0.17 * dir, T: 2.4,
        color: i % 2 ? '#ff4d8d' : '#ff8fab'
      });
      yield 3.4 / beats;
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
    ring(w, { x: tx, y: ty, z: 700 }, { cx: tx, cy: ty, R: 260, n: amount(w, 20), T: 2.0, color: '#ffd166' });
    yield 0.3;
    e.data.override = null;
    yield 1.6;
  }
}

function* lockdownSide(w) {
  yield 3;
  for (;;) {
    const p = w.player;
    curve(w, farFrom(-200, 0), p.x, p.y, { ax: -260, T: 2.6, color: '#ffffff' });
    curve(w, farFrom(200, 0), p.x, p.y, { ax: 260, T: 2.6, color: '#ffffff' });
    yield pace(w, 2.3);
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
    { name: '접근 거부 「ACCESS DENIED」', hp: 750, time: 38, scripts: [
      accessDenied, hunter(['cage', 'stream']),
      ringLayer({ radii: [0.45, 0.8, 1.15], n: 25, every: 0.48, colors: ['#ff8fab', '#ffc2d1'] })
    ] },
    {
      name: '포트 스캔 「PORT SCAN」', hint: '벽의 틈을 찾아라', hp: 750, time: 38, scripts: [portScan, hunter(['line', 'cage'])],
      enter(w) { windowCmd(w, 'resize', { width: 1120, height: 760, duration: 1.2 }); }
    },
    {
      name: '완전 봉쇄 「LOCKDOWN」', hint: '붉은 원에서 벗어나라', hp: 850, time: 42,
      scripts: [
        lockdownSpiral, lockdownSide, hunter(['pincer', 'cage']),
        ringLayer({ radii: [0.55, 1.15, 0.85], n: 26, every: 0.52, turn: -0.5, colors: ['#ffd166'], delay: 2 })
      ],
      enter(w) { windowCmd(w, 'shake', { power: 14, duration: 1.0 }); }
    }
  ]
});
