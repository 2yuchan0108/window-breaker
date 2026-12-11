// 하드웨어 두 번째 보스: 그래픽 카드. 게임 화면을 기울이고 돌리며, 도형(폴리곤)과 와이어프레임을 그린다.
// 기울기는 data.tilt 에 목표만 적고, effects.updateAmbient 가 천천히 따라간다.
import { TAU, clamp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import { amount, pace, shot, zone, vBeam, hBeam, predict, pressure, fierce, huntClear } from '../patterns.js';

const COLOR = '#a55eea';

// 정다각형 탄막: 변 위에 점을 찍고 한 변을 비운다.
function polygon(w, from, { sides, R, rot, T = 2.4, color = '#d6a2ff' }) {
  const per = amount(w, sides > 3 ? 4 : 5, 3);
  const skip = w.rng.int(0, sides - 1);
  const corner = (i) => ({ x: Math.cos(rot + (i / sides) * TAU) * R, y: Math.sin(rot + (i / sides) * TAU) * R });
  for (let i = 0; i < sides; i++) {
    if (i === skip) continue;
    const a = corner(i);
    const b = corner(i + 1);
    for (let k = 0; k < per; k++) {
      const u = k / per;
      shot(w, from, w.player.x + a.x + (b.x - a.x) * u, w.player.y + a.y + (b.y - a.y) * u, T, { kind: 'shard', color, r: 11 });
    }
  }
}

function* polygons(w, e) {
  yield 1.5;
  for (let k = 0; ; k++) {
    for (let i = 0; i < 3; i++) {
      polygon(w, e, { sides: 3 + ((k + i) % 3), R: 95 + i * 40, rot: k * 0.5 + i * 0.7 });
      yield 0.55;
    }
    yield pace(w, 1.8);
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

// 렌더링 부하: 발밑이 깨져 나간다.
function* artifacts(w) {
  yield 2.5;
  for (let k = 0; ; k++) {
    while (!huntClear(w, 'cage')) yield 0.25;
    const aim = predict(w, 0.9, 1, k % 3 === 2 ? 'now' : 'curve');
    zone(w, aim.x, aim.y, 68, { warn: 1.25, color: '#ff5fd2' });
    yield pace(w, 1.4);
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
  artifacts,
  pressure({ cycle: 1.4, color: '#d6a2ff' }),
  fierce(['cage', 'snipe', 'line'], { every: 0.5, delay: 2.5 })
];

const base = createBoss({
  name: 'GPU',
  title: '화면을 마음대로 그리는 자',
  sprite: 'boss_gpu',
  color: COLOR,
  r: 110,
  score: 45000,
  phases: [
    {
      name: '기울기 「PERSPECTIVE」', hint: '화면이 기울어도 조작은 그대로', hp: 620, time: 48,
      scripts: [tilting([0.35], 4.0, 3.5), polygons, ...layers()]
    },
    {
      name: '와이어프레임 「WIREFRAME」', hint: '격자 한 칸 안으로', hp: 660, time: 48,
      scripts: [tilting([0.45, -0.45], 3.0, 3.0), polygons, wireframe, ...layers()]
    },
    {
      name: '렌더링 폭주 「360°」', hp: 700, time: 58,
      scripts: [spin, polygons, wireframe, ...layers()],
      enter(w) { windowCmd(w, 'shake', { power: 16, duration: 0.8 }); }
    }
  ]
});

export const gpu = {
  ...base,
  update(e, dt, w) {
    base.update(e, dt, w);
    if (e.data.state !== 'fight') e.data.tilt = 0;
    // 각도는 항상 한 바퀴 안
    if (w.tilt) w.tilt = clamp(w.tilt, -TAU, TAU);
  }
};
