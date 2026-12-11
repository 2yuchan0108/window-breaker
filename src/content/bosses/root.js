// 최종 보스: ROOT. 창을 끌고 다니고, 바탕화면에 감시 창과 팝업을 띄운다.
import { TAU } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import {
  amount, pace, farFrom, safeX, safeY, aimed, ring, wall, flower, spokes, lattice, curve,
  retarget, beam, crossBeam, zone,
  ringLayer, spiralLayer, flowerLayer, hunter
} from '../patterns.js';

let serial = 0;
const SIDES = ['left', 'right', 'top', 'bottom'];

// 게임 속 연출용 팝업(장식 위성 창). id 를 돌려준다.
function popup(w, title, text, kind = 'popup') {
  const id = `root-popup-${++serial}`;
  windowCmd(w, 'satellite', { id, side: w.rng.pick(SIDES), offset: w.rng.range(-0.7, 0.7), kind, title, text });
  return id;
}
const closePopup = (w, id) => windowCmd(w, 'closeSatellite', { id, shatter: true });

// 1) 권한 상승: 꽃잎 + 휘어 들어오는 탄
function* sudoFlower(w, e) {
  yield 1.0;
  let rot = 0;
  for (;;) {
    for (let i = 0; i < 3; i++) {
      flower(w, e, {
        cx: i === 1 ? w.player.x : 0, cy: i === 1 ? w.player.y : 0,
        R: Math.min(260, w.bounds.halfH * 0.95) - i * 30, petals: 5 + i, n: amount(w, 36),
        rot, T: 2.6, color: ['#ff006e', '#ff5d8f', '#ffbe0b'][i]
      });
      rot += 0.4;
      yield pace(w, 0.75);
    }
    yield pace(w, 1.8);
  }
}

function* sudoCurves(w, e) {
  yield 3.0;
  for (;;) {
    const p = w.player;
    const n = amount(w, 5);
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1;
      curve(w, e, p.x + s * i * 14, p.y, { ax: s * 280, ay: (i - n / 2) * 40, T: 2.3, color: '#ffffff' });
      yield 0.14;
    }
    yield pace(w, 2.6);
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
  for (;;) {
    lattice(w, { parity, cell: 130, T: 3.0, color: '#8338ec' });
    parity ^= 1;
    yield pace(w, 2.2);
    if (!e.invulnerable) ring(w, e, { R: 160, n: amount(w, 20), gapAt: w.rng.range(0, TAU), T: 2.4, color: '#ff006e' });
    yield pace(w, 1.0);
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
  for (;;) {
    windowCmd(w, 'move', { dx: w.rng.sign() * w.rng.range(90, 220), dy: w.rng.range(-90, 90), duration: 0.5 });
    windowCmd(w, 'shake', { power: 10, duration: 0.3 });
    // 팝업 3개가 차례로 "열린다": 화면 속 사각 장판 + 바깥 장식 창
    const ids = [];
    for (let i = 0; i < 3; i++) {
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
    for (let i = 0; i < 4; i++) {
      aimed(w, e, { n: amount(w, 3), spacing: 80, T: 1.9, color: '#ffbe0b' });
      yield pace(w, 0.45);
    }
    yield 0.8;
    const gap = w.rng.range(0, TAU);
    for (let i = 0; i < 3; i++) {
      ring(w, e, { R: 90 + i * 90, n: amount(w, 16 + i * 8), gapAt: gap + i * 0.4, T: 2.4, color: '#3a86ff' });
      yield 0.3;
    }
    yield 1.6;
  }
}

// 4) 커널 패닉: 모든 것
function* panicSpiral(w, e) {
  yield 1.5;
  let rot = 0;
  let dir = 1;
  for (;;) {
    for (let i = 0; i < amount(w, 14); i++) {
      spokes(w, e, { cx: w.player.x * 0.5, cy: w.player.y * 0.5, arms: Math.min(6, amount(w, 4, 3)), radii: [100, 220], rot, twist: 0.3 * dir, T: 2.4, color: '#ff006e', r: 9 });
      rot += 0.15 * dir;
      yield 0.24;
    }
    dir = -dir;
    yield 2.6;
  }
}

function* panicEvents(w) {
  yield 5.5;
  for (;;) {
    wall(w, { gapX: safeX(w), gapY: safeY(w), gapR: 115, T: 3.0, color: '#8338ec' });
    yield 3.4;
    const p = w.player;
    const a = w.rng.range(0, Math.PI);
    crossBeam(w, p.x, p.y, a, { width: 46, warn: 1.3, color: '#ffbe0b' });
    crossBeam(w, p.x, p.y, a + Math.PI / 2, { width: 46, warn: 1.3, color: '#ffbe0b' });
    yield 2.4;
    const id = popup(w, 'KERNEL PANIC', '*** ROOT 가 비명을 지른다 ***', 'terminal');
    const n = amount(w, 8, 2);
    for (let i = 0; i < n; i++) {
      const s = (i / (n - 1)) * 2 - 1;
      retarget(w, farFrom(), s * w.bounds.halfW * 0.8, -w.bounds.halfH * 0.7, { pause: 0.4 + i * 0.14 });
    }
    yield 3.0;
    closePopup(w, id);
    for (let i = 0; i < 3; i++) {
      zone(w, w.player.x, w.player.y, 70, { warn: 1.1, color: '#ff006e' });
      yield 0.55;
    }
    yield 2.0;
  }
}

export default createBoss({
  name: 'ROOT',
  title: '이 창의 진짜 주인',
  sprite: 'boss_root',
  color: '#ff006e',
  r: 115,
  score: 60000,
  phases: [
    {
      name: '권한 상승 「SUDO」', hp: 1150, time: 40, scripts: [
        sudoFlower, sudoCurves, hunter(['pincer', 'cage']),
        spiralLayer({ arms: 3, radii: [0.3, 0.7, 1.1], every: 0.33, colors: ['#8338ec', '#b79cff'] })
      ],
      enter(w) { windowCmd(w, 'wander', { radius: 70, speed: 0.8, duration: 40 }); }
    },
    {
      name: '감시 데몬 「WATCHDOG」', hint: '감시 창을 먼저 파괴하라', hp: 700, time: 48,
      scripts: [
        watchdog, watchdogBarrage, hunter(['stream', 'line']),
        ringLayer({ radii: [0.4, 0.75, 1.1], n: 28, every: 0.65, colors: ['#ff006e', '#ff5d8f'], delay: 1.2 })
      ],
      enter(w) { windowCmd(w, 'resize', { width: 900, height: 700, duration: 1.0 }); }
    },
    { name: '강제 종료 「KILL -9」', hint: '팝업이 열리는 자리를 피하라', hp: 1200, time: 40, scripts: [
      killProcess, hunter(['cage', 'cut']),
      spiralLayer({ arms: 4, radii: [0.25, 0.65, 1.05], every: 0.3, colors: ['#3a86ff', '#8ecae6'], delay: 0.8, minArms: 3 })
    ] },
    {
      name: '커널 패닉 「KERNEL PANIC」', hint: '마지막 발악', hp: 1400, time: 50,
      scripts: [
        panicSpiral, panicEvents, hunter(['cage', 'pincer', 'line', 'stream'], { every: 0.85 }),
        flowerLayer({ petals: [5, 7, 9], n: 35, every: 1.35, colors: ['#ffbe0b', '#fb5607', '#8338ec'] }),
        ringLayer({ radii: [1.2, 1.45], n: 29, every: 1.3, turn: 0.3, colors: ['#3a86ff'], delay: 1, kind: 'star' })
      ],
      enter(w) {
        windowCmd(w, 'resize', { width: 860, height: 680, duration: 1.0 });
        windowCmd(w, 'wander', { radius: 140, speed: 1.3, duration: 50 });
        windowCmd(w, 'shake', { power: 20, duration: 1.2 });
      }
    }
  ]
});
