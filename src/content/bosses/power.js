// 하드웨어 최종 보스: 전원 버튼. 화면이 꺼져 커서 주변만 보인다.
// 어둠 속에서도 착탄 표시와 장판 예고는 보이므로, 직선탄과 예고 장판만 쓴다.
import { TAU } from '../../core/shared.js';
import { createBoss, windowCmd, calmWindow } from '../boss.js';
import { amount, pace, aimed, ring, wall, zone, crossBeam, safeX, safeY, predict, pressure, fierce, huntClear } from '../patterns.js';

const COLOR = '#2ed573';

// 어둠의 깊이. data.dark 에 목표만 적고 effects.updateAmbient 가 천천히 따라간다.
const dim = (w, e, value) => {
  if (e.data.dark !== value) w.emit('sfx', { name: value > (e.data.dark ?? 0) ? 'powerdown' : 'reboot' });
  e.data.dark = value;
};

// 대기 전력: 플레이어를 둘러싸는 고리
function* standby(w, e) {
  yield 1.5;
  let gap = w.rng.range(0, TAU);
  for (;;) {
    ring(w, e, { cx: w.player.x, cy: w.player.y, R: 120, n: amount(w, 14), gapAt: gap, gapW: 1.4, T: 2.5, color: '#7bed9f', r: 12 });
    gap += 1.1;
    yield pace(w, 1.15);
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
    yield pace(w, 1.15);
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
  sparks,
  pressure({ cycle: 1.2, color: '#7bed9f' }),
  fierce(['cage', 'snipe', 'cut'], { every: 0.5, delay: 2.5 })
];

const base = createBoss({
  name: 'POWER',
  title: '모든 것을 끄는 버튼',
  sprite: 'boss_power',
  color: COLOR,
  r: 100,
  score: 70000,
  phases: [
    {
      name: '절전 「SLEEP」', hint: '커서가 손전등이 된다', hp: 560, time: 48,
      scripts: [standby, ...layers()],
      enter(w, e) { dim(w, e, 0.7); }
    },
    {
      name: '전원 차단 「SHUTDOWN」', hint: '표시와 예고는 어둠 속에서도 보인다', hp: 600, time: 48,
      scripts: [standby, shrink, ...layers()],
      enter(w, e) { dim(w, e, 0.9); }
    },
    {
      name: '강제 재부팅 「REBOOT」', hp: 640, time: 58,
      scripts: [standby, reboot, ...layers()],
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
    if (e.data.state !== 'fight') e.data.dark = 0;
  }
};
