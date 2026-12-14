// 네트워크 두 번째 보스: Youtube(패러디). 영상을 하나씩 재생하며 재생 조작(버퍼링, 되감기, 2배속)을 걸고,
// 즐겨찾기한 공격을 몰아 재생한다.
import { VIEW, TAU, clamp } from '../../core/shared.js';
import { createBoss } from '../boss.js';
import { clearOverlays } from '../overlays.js';
import { spawnFiber, flock, ready, moveTo, pose, acting } from '../network.js';
import {
  amount, pace, aimed, ring, flower, splitShot, zone, crossBeam, hBeam, predict, pressure, fierce, gated,
  movingBeam, movingZone
} from '../patterns.js';

export const BUFFER_TIME = 1.0;
export const REWIND_TIME = 1.2;
export const FAST_TIME = 3.0;
const ADD_TIME = 3.5;
const CANCEL_DAMAGE = 90; // 추가 중에 이만큼 때리면 취소 (난이도 enemyHp 배율)
const COLOR = '#ff3838';

const video = (w) => w.overlays.find((o) => o.kind === 'video');

function placeVideo(w, o) {
  o.x = 0;
  o.y = -(w.bounds.halfH + VIEW.MARGIN) - o.h / 2 - 8;
}

function setVideo(w, state, progress) {
  const o = video(w);
  if (!o) return;
  o.state = state;
  if (progress !== undefined) o.progress = progress;
}

// ── 즐겨찾기: 앞서 만난 적과 보스의 공격 ──
export const CHANNELS = [
  { name: '문지기의 고리', play: (w, e) => ring(w, e, { cx: w.player.x, cy: w.player.y, R: 150, n: amount(w, 16), gapAt: w.rng.range(0, TAU), gapW: 1.2, T: 2.4, color: '#ffd166' }) },
  { name: '압축기의 분열탄', play: (w, e) => splitShot(w, e, w.player.x, w.player.y, { n: 8, R: 95 }) },
  { name: 'ROOT의 꽃', play: (w, e) => flower(w, e, { cx: w.player.x, cy: w.player.y, R: 210, petals: 6, n: amount(w, 18), color: '#ff006e' }) },
  { name: '바이러스의 조준', play: (w, e) => aimed(w, e, { n: 5, spacing: 70, T: 2.0, color: '#7dff5a', r: 12 }) },
  { name: '랜섬웨어의 자물쇠', play: (w) => zone(w, w.player.x, w.player.y, 74, { warn: 1.3, color: '#ff4d4d' }) },
  { name: '감시 데몬의 레이저', play: (w) => crossBeam(w, w.player.x, w.player.y, w.rng.range(0, Math.PI), { width: 44, warn: 1.3, color: '#4cc9f0' }) }
];

const CONTROLS = {
  buffering: { speed: 0, time: BUFFER_TIME, title: '버퍼링…', subtitle: '곧 몸도 함께 멈춘다. 자리를 잡아라', sfx: 'buffer' },
  rewind: { speed: -1, time: REWIND_TIME, title: '되감기 ⏪', subtitle: '지나간 탄이 돌아온다. 맞으면 아프다', sfx: 'rewind' },
  fast: { speed: 2, time: FAST_TIME, title: '2배속 ▶▶', subtitle: '탄이 두 배로 빨라진다', sfx: 'rewind' }
};

// 재생 조작: 1초 전에 알리고, 끝나면 반드시 원래 속도로. 멈춤/되감기 중에는 조준 층이 쉰다.
function* control(w, e, name) {
  const c = CONTROLS[name];
  const state = c.speed > 0 ? 'play' : name;
  w.emit('banner', { title: c.title, subtitle: c.subtitle, duration: 1.6, style: 'warning' });
  setVideo(w, state, 0);
  w.emit('sfx', { name: 'warn' });
  e.data.hold = c.speed <= 0;
  e.data.freeze = name === 'buffering';
  yield 1.0;
  w.bulletTime = c.speed;
  if (video(w)) video(w).speed = c.speed;
  w.emit('sfx', { name: c.sfx });
  // 2배속에서는 빨라진 영상(고리)이 함께 재생된다
  if (c.speed > 1) {
    let gap = w.rng.range(0, TAU);
    for (let i = 0; i < 4; i++) {
      ring(w, e, { cx: w.player.x, cy: w.player.y, R: 110, n: amount(w, 12), gapAt: gap, gapW: 1.5, T: 2.6, color: '#ffffff', r: 11 });
      gap += 1.0;
      yield c.time / 4;
    }
  } else {
    let t = 0;
    yield (dt) => {
      t += dt;
      setVideo(w, state, Math.min(1, t / c.time));
      return t >= c.time;
    };
  }
  w.bulletTime = 1;
  if (video(w)) video(w).speed = 1;
  e.data.hold = false;
  e.data.freeze = false;
  setVideo(w, 'play', 0);
}

// ── 영상들: 하나가 끝나야 다음이 나온다 ──
const upNext = (w, title) => w.emit('banner', { title: `▶ ${title}`, subtitle: '', duration: 1.4, style: 'spell' });

// 재생 막대: 화면을 훑는 세로 레이저. 버퍼링이 안 된 틈(가운데 구멍)으로 지나보내고, 끝에 닿으면 되감아 온다.
export const BAR_HOLE = 90; // 틈의 절반 높이
const BAR_WARN = 1.25;
const BAR_SWEEP = 2.6;
function* progressBar(w, e) {
  upNext(w, '재생 막대');
  let dir = w.rng.sign();
  for (let pass = 0; pass < 2; pass++) {
    yield* ready(w);
    const { halfW, halfH } = w.bounds;
    const top = -halfH - 60;
    const gap = clamp(w.player.y + w.rng.range(-150, 150), -halfH + 80, halfH - 80);
    const d = dir;
    const x = (u) => d * (-halfW - 30 + (halfW * 2 + 60) * u);
    for (const [y1, y2] of [[top, gap - BAR_HOLE], [gap + BAR_HOLE, -top]]) {
      movingBeam(w, (u) => ({ x1: x(u), y1, x2: x(u), y2 }), { width: 28, warn: BAR_WARN, active: BAR_SWEEP, style: 'bar', color: COLOR });
    }
    // 본체는 재생 위치를 따라 움직인다
    yield* acting(e, 'charge', BAR_WARN);
    yield* acting(e, 'dash', BAR_SWEEP, (u) => { e.data.override = { x: x(u) * 0.85, y: -halfH * 0.5, z: 720 }; });
    dir = -dir;
    yield 0.3;
  }
  e.data.override = null;
  yield 0.8;
}

// 쇼츠: 화면을 위로 넘기듯 가로 띠가 아래부터 차례로 터진다. 빈 띠 하나가 정답.
function* shorts(w, e) {
  upNext(w, '쇼츠 넘기기');
  const BANDS = 5;
  let safe = w.rng.int(1, BANDS - 2);
  for (let swipe = 0; swipe < 3; swipe++) {
    moveTo(e, w, swipe % 2 ? 0.45 : -0.45, swipe % 2 ? 0.25 : -0.45);
    const h = (w.bounds.halfH * 2) / BANDS;
    for (let i = BANDS - 1; i >= 0; i--) {
      if (i !== safe) hBeam(w, -w.bounds.halfH + h * (i + 0.5), { width: h - 24, warn: 1.25, active: 0.25, color: COLOR });
      yield 0.12;
    }
    yield 1.35;
    safe = clamp(safe + w.rng.sign(), 0, BANDS - 1);
  }
  e.data.override = null;
  yield 0.6;
}

// 뮤직비디오: 박자에 맞춰 틈이 돌아가는 고리
function* musicVideo(w, e) {
  upNext(w, '뮤직비디오');
  let gap = w.rng.range(0, TAU);
  const dir = w.rng.sign();
  for (let i = 0; i < 8; i++) {
    ring(w, e, { cx: w.player.x, cy: w.player.y, R: i % 2 ? 190 : 100, n: amount(w, i % 2 ? 22 : 14), gapAt: gap, gapW: 1.25, T: 2.3, color: i % 2 ? '#ff9f9f' : '#ffd0d0', r: 11 });
    gap += 0.75 * dir;
    // 박자에 맞춰 춤춘다
    moveTo(e, w, (i % 2 ? 0.35 : -0.35) * dir, i % 4 < 2 ? -0.35 : 0, i % 2 ? 620 : 760);
    pose(e, 'spin', i / 7);
    yield 0.5;
  }
  pose(e, null);
  e.data.override = null;
  yield 1.4;
}

// 라이브 방송: 채팅창의 새 떼가 몰려온다
function* liveStream(w) {
  upNext(w, '라이브 채팅');
  yield* flock(w, { share: 0.65 });
}

// 스트리밍 케이블: 광섬유가 위아래에서 번갈아
function* cables(w) {
  upNext(w, '초고속 스트리밍');
  for (let i = 0; i < 4; i++) {
    spawnFiber(w, { dir: i % 2 ? 'down' : 'up', offset: i < 2 ? 0 : w.rng.range(-120, 120) });
    yield 1.1;
  }
  yield 2.0;
}

// 즐겨찾기 추가: 저장되는 동안 때리면 취소된다.
function* subscribe(w, e) {
  const o = video(w);
  if (!o) return;
  const channel = CHANNELS[e.data.next++ % CHANNELS.length];
  w.emit('banner', { title: `즐겨찾기 추가 중: ${channel.name}`, subtitle: '지금 집중 사격하면 취소된다', duration: ADD_TIME, style: 'spell' });
  const from = e.data.raw ?? 0;
  const hit = () => (e.data.raw ?? 0) - from;
  const need = CANCEL_DAMAGE * w.diff.enemyHp;
  let t = 0;
  yield (dt) => {
    t += dt;
    setVideo(w, 'adding', Math.min(1, t / ADD_TIME));
    return t >= ADD_TIME || hit() >= need;
  };
  if (hit() >= need) {
    w.emit('banner', { title: '추가 취소', subtitle: channel.name, duration: 1.4, style: 'spell' });
    w.emit('sfx', { name: 'shatter' });
  } else {
    o.favorites.push(channel.name);
    w.emit('sfx', { name: 'subscribe' });
  }
  setVideo(w, 'play', 0);
}

// 모아 둔 공격을 한꺼번에 재생(피할 틈이 있도록 살짝씩 어긋나게).
function* playlist(w, e) {
  const o = video(w);
  if (!o?.favorites.length) return;
  w.emit('banner', { title: '즐겨찾기 재생 ▶', subtitle: o.favorites.join(' + '), duration: 2.2, style: 'warning' });
  yield 1.0;
  for (const name of o.favorites) {
    CHANNELS.find((c) => c.name === name).play(w, e);
    yield 0.55;
  }
  o.favorites.length = 0;
  yield 1.8;
}

function* channel(w, e, steps) {
  yield 1.5;
  for (let k = 0; ; k++) {
    yield* steps[k % steps.length](w, e);
    yield pace(w, 0.8);
  }
}

const buffering = (w, e) => control(w, e, 'buffering');
const rewinding = (w, e) => control(w, e, 'rewind');
const faster = (w, e) => control(w, e, 'fast');
const playing = (...steps) => (w, e) => channel(w, e, steps);

// 영상 사이를 메우는 얇은 층. 멈추거나 되감는 동안에는 조준을 쉰다.
const layers = () => [
  gated('hold', pressure({ cycle: 1.6, color: '#ff9f9f' })),
  gated('hold', fierce(['cage', 'snipe', 'cut'], { every: 0.75, delay: 2 }))
];

// 좋아요: 손이 갈 곳을 내려찍고, 찍힌 자리에서 엄지 조각이 튄다. 탄이 멈춘 동안에도 온다.
export const LIKE_WARN = 1.2;
function* likes(w, e) {
  yield 2.0;
  for (let k = 0; ; k++) {
    yield* ready(w);
    const aim = predict(w, 0.9, 1, k % 3 === 2 ? 'now' : 'curve');
    movingZone(w, () => ({ x: aim.x, y: aim.y, r: 82 }), { warn: LIKE_WARN, active: 0.3, style: 'like', color: COLOR });
    moveTo(e, w, clamp(aim.x / w.bounds.halfW, -0.6, 0.6), -0.55, 650);
    yield LIKE_WARN * 0.85;
    moveTo(e, w, clamp(aim.x / w.bounds.halfW, -0.6, 0.6), 0.1, 520);
    pose(e, 'slam', 1);
    yield 0.45;
    pose(e, null);
    e.data.override = null;
    yield pace(w, 1.4);
  }
}

const base = createBoss({
  gap: { aim: 1, hunt: 0.85 }, // 노리는 탄 간격 (작을수록 자주)
  name: 'Youtube',
  title: '멈출 수 없는 자동 재생 (패러디)',
  sprite: 'boss_youtube',
  color: COLOR,
  r: 105,
  score: 45000,
  phases: [
    {
      name: '자동 재생 「AUTOPLAY」', hint: '영상마다 피하는 법이 다르다', hp: 700, time: 48,
      scripts: [playing(progressBar, shorts, buffering, musicVideo, progressBar, cables, buffering, liveStream), likes, ...layers()]
    },
    {
      name: '재생 조작 「2×  / REWIND」', hint: '빨라지고, 되돌아온다', hp: 780, time: 48,
      scripts: [playing(progressBar, rewinding, faster, shorts, progressBar, musicVideo, rewinding, faster), likes, ...layers()]
    },
    {
      name: '즐겨찾기 「PLAYLIST」', hint: '추가 중일 때 때리면 취소', hp: 820, time: 58,
      scripts: [playing(subscribe, subscribe, playlist, faster, progressBar, subscribe, subscribe, subscribe, playlist, rewinding, liveStream), likes, ...layers()]
    }
  ]
});

export const youtube = {
  ...base,
  init(e, w, o) {
    base.init(e, w, o);
    e.data.next = 0;
    e.data.hold = false;
    clearOverlays(w, ['video']);
    const panel = { id: 'video', kind: 'video', x: 0, y: 0, w: 320, h: 220, state: 'play', progress: 0, favorites: [], t: 0 };
    placeVideo(w, panel);
    w.overlays.push(panel);
  },
  update(e, dt, w) {
    base.update(e, dt, w);
    const panel = video(w);
    if (panel) {
      panel.t += dt;
      placeVideo(w, panel);
    }
    if (e.data.state !== 'fight') {
      e.data.hold = false;
      e.data.pose = null;
      if (panel) setVideo(w, 'play', 0);
    }
  },
  onDeath(e, w) {
    base.onDeath(e, w);
    clearOverlays(w, ['video']);
  }
};
