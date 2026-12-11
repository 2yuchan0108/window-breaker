// 스테이지 4 구역 1 최종 보스: 제로데이. 사라졌다 나타나고, 가짜 분신을 만들고, 창을 낚아챈다.
// e.hidden = 지금 모습을 감춘 상태 (그동안은 무적, 렌더러는 흔적만 그린다).
import { VIEW, TAU } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import { spawnIdiot, spawnBomb, BOMB_TIME } from '../overlays.js';
import { BOMB_TARGETS, spawnWorm } from '../virus.js';
import { amount, pace, aimed, ring, shot, zone, wall, crossBeam, safeX, safeY, predict, pressureLoop, haloLoop, huntLoop, farFrom, heated, ZONERS, huntClear } from '../patterns.js';

const COLOR = '#00f5d4';
const HOME_Z = 700;
const DECOY_LIFE = 6.5;

// 가짜 분신: 쏘지 않고 가끔 깜빡인다. 속아서 부수면 터지며 반격한다.
export const decoy = {
  hp: 30, r: 70, score: 100, sprite: 'boss_zeroday', color: COLOR,
  dropTable: {},
  init(e, w, o) {
    e.hp = e.maxHp = Math.round(e.maxHp * w.diff.enemyHp);
    e.data = { fake: true, t: 0, tx: o.tx, ty: o.ty };
    e.phase = o.phase ?? 0; // 겉모습은 진짜와 같게
    Object.assign(e, { x: o.tx, y: o.ty, z: HOME_Z });
  },
  update(e, dt) {
    const d = e.data;
    d.t += dt;
    e.x = d.tx + Math.sin(d.t * 2) * 8;
    e.y = d.ty + Math.cos(d.t * 1.6) * 6;
    if (d.t % 0.9 < 0.08) e.hitFlash = 0.04; // 가짜의 티
    if (d.t > DECOY_LIFE) e.dead = true;
  },
  onDeath(e, w) {
    if (w.state !== 'playing') return;
    const p = w.player;
    ring(w, e, { cx: p.x, cy: p.y, R: 80, n: amount(w, 8), gapAt: w.rng.range(0, TAU), gapW: 1.3, T: 2.0, color: COLOR, r: 11 });
    w.emit('sfx', { name: 'glitch' });
  }
};

// 압박 층의 발사 지점. 숨은 동안에는 먼 곳 아무 데서나 날아온다(압박이 끊기지 않고, 위치도 새지 않게).
const source = (w, e) => () => (e.hidden
  ? farFrom(w.rng.range(-0.8, 0.8) * w.bounds.halfW, w.rng.range(-0.6, 0.4) * w.bounds.halfH)
  : { x: e.x, y: e.y, z: Math.max(e.z, 750) });
const press = (opt) => (w, e) => pressureLoop(w, source(w, e), opt);
const hunt = (types, { every, delay }) => (w, e) => huntLoop(w, source(w, e), types, { every: heated(w, every), delay });
const rings = (opt) => (w, e) => haloLoop(w, source(w, e), opt);

function blink(w, e, on) {
  e.hidden = on;
  e.invulnerable = on;
  w.emit('sfx', { name: 'glitch' });
  w.emit('fx', { kind: 'spark', x: e.x, y: e.y, z: e.z, color: COLOR });
}

function warp(e, x, y) {
  e.data.override = { x, y, z: HOME_Z };
  Object.assign(e, { x, y, z: HOME_Z });
}

// 감췄다가 나타나며 덮친다.
function* vanish(w, e) {
  blink(w, e, true);
  yield 0.9;
  const { halfW, halfH } = w.bounds;
  warp(e, w.rng.range(-0.7, 0.7) * halfW, w.rng.range(-0.55, 0.15) * halfH);
  blink(w, e, false);
  const aim = predict(w, 0.9, 1, 'linear');
  zone(w, aim.x, aim.y, 76, { warn: 1.25, color: COLOR });
  aimed(w, e, { n: amount(w, 3), spacing: 90, T: 2.0, color: COLOR, r: 12 });
  yield 1.3;
}

// 분신: 진짜와 가짜가 나란히 선다.
function* split(w, e) {
  blink(w, e, true);
  yield 0.8;
  const { halfW, halfH } = w.bounds;
  const slots = [-0.65, 0, 0.65].map((k) => ({ x: k * halfW, y: -halfH * 0.25 + Math.abs(k) * halfH * 0.2 }));
  const real = w.rng.int(0, 2);
  const fakes = [];
  slots.forEach((s, i) => {
    if (i !== real) fakes.push(w.spawnEnemy('decoy', { x: s.x, y: s.y, z: HOME_Z, tx: s.x, ty: s.y, phase: e.phase }));
  });
  warp(e, slots[real].x, slots[real].y);
  blink(w, e, false);
  yield 1.2;
  for (let i = 0; i < 4; i++) {
    aimed(w, e, { n: 1, T: 1.8, kind: 'needle', color: '#ffffff', r: 13 });
    yield pace(w, 0.8);
  }
  yield 1.2;
  for (const f of fakes) f.dead = true;
}

function* glitch(w, e) {
  yield 1.0;
  for (;;) {
    yield* vanish(w, e);
    yield* vanish(w, e);
    yield* split(w, e);
  }
}

// 창 탈취: 창이 순간이동한 직후 새 위치에서 공격한다.
function* hijack(w, e) {
  yield 1.0;
  let narrow = false;
  for (let k = 0; ; k++) {
    windowCmd(w, 'move', { dx: w.rng.sign() * w.rng.range(120, 260), dy: w.rng.range(-100, 100), duration: 0.05 });
    w.emit('sfx', { name: 'glitch' });
    if (k % 3 === 0) {
      narrow = !narrow;
      windowCmd(w, 'resize', { width: narrow ? 700 : 940, height: narrow ? 560 : 660, duration: 0.7 });
    }
    yield 0.6;
    while (!huntClear(w, 'strike')) yield 0.25;
    if (k % 2) {
      const a = w.rng.range(0, Math.PI);
      crossBeam(w, w.player.x, w.player.y, a, { width: 44, warn: 1.3, color: COLOR });
      crossBeam(w, w.player.x, w.player.y, a + Math.PI / 2, { width: 44, warn: 1.3, color: COLOR });
    } else {
      wall(w, { gapX: safeX(w), gapY: safeY(w), gapR: 120, T: 2.7, filter: (x) => Math.abs(x) < 260, color: '#9b5de5' });
    }
    yield 2.0;
    aimed(w, e, { n: amount(w, 3), spacing: 80, T: 1.9, color: '#ffffff', r: 12 });
    yield pace(w, 1.4);
  }
}

// 폭탄이 노리는 종류의 몹을 함께 불러낸다. 그 몹은 피해서 쏴야 한다.
function summonTarget(w, type) {
  if (type === 'worm') spawnWorm(w, { length: 4, fy: 0.2, dir: w.rng.sign() });
  else {
    for (const side of [-1, 1]) {
      w.spawnEnemy(type, { x: 0, y: 0, z: VIEW.Z_FAR, fx: side * 0.55, fy: w.rng.range(-0.3, 0.4) });
    }
  }
}

// 마지막 페이즈: idiot 창과 논리 폭탄
function* chaos(w) {
  spawnIdiot(w);
  yield 2.0;
  for (let k = 0; ; k++) {
    const type = BOMB_TARGETS[k % BOMB_TARGETS.length];
    if (spawnBomb(w, type)) summonTarget(w, type);
    yield BOMB_TIME * 0.6;
    spawnIdiot(w);
    yield BOMB_TIME * 0.6;
  }
}

function* lastGlitch(w, e) {
  yield 1.5;
  for (let k = 0; ; k++) {
    yield* vanish(w, e);
    if (k % 3 === 2) yield* split(w, e);
    else {
      windowCmd(w, 'move', { dx: w.rng.sign() * w.rng.range(90, 200), dy: w.rng.range(-80, 80), duration: 0.05 });
      yield pace(w, 1.6);
      shot(w, e, w.player.x, w.player.y, 2.2, { kind: 'big', r: 18, color: COLOR });
      yield pace(w, 1.0);
    }
  }
}

const base = createBoss({
  name: 'ZERO-DAY',
  title: '아직 아무도 모르는 취약점',
  sprite: 'boss_zeroday',
  color: COLOR,
  r: 90,
  score: 70000,
  phases: [
    {
      name: '미공개 취약점 「GLITCH」', hint: '깜빡이는 것은 가짜다', hp: 600, time: 45,
      scripts: [glitch, press({ cycle: 0.9, color: '#9bf6e5' }),
        hunt(['cage', 'snipe', 'cut', 'stream'], { every: 0.55, delay: 2 }), hunt(ZONERS, { every: 1.5, delay: 4 }), rings({ every: 1.8, color: '#9bf6e5' })]
    },
    {
      name: '창 탈취 「HIJACK」', hint: '창이 튄다. 장판을 보고 움직여라', hp: 750, time: 45,
      scripts: [hijack, press({ cycle: 0.95, color: '#9bf6e5' }),
        hunt(['cage', 'snipe', 'cut', 'pincer'], { every: 0.55, delay: 2 }), rings({ every: 2.0, color: '#c8b6ff' })]
    },
    {
      name: '제로데이 「0-DAY」', hint: 'Danger 창의 몹은 쏘지 마라', hp: 750, time: 55,
      scripts: [lastGlitch, chaos, press({ cycle: 1.0, color: '#9bf6e5' }),
        hunt(['snipe', 'cage', 'pincer'], { every: 0.6, delay: 2.5 }), hunt(ZONERS, { every: 1.7, delay: 5 }), rings({ every: 2.0, color: '#9bf6e5' })],
      enter(w) { windowCmd(w, 'shake', { power: 18, duration: 1.0 }); }
    }
  ]
});

export const zeroday = {
  ...base,
  update(e, dt, w) {
    base.update(e, dt, w);
    if (e.data.state !== 'fight') e.hidden = false;
  }
};
