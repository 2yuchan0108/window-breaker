// 네트워크 두 번째 보스: Youtube(패러디). 버퍼링(탄 정지), 되감기, 즐겨찾기한 공격 몰아 재생.
import { VIEW, TAU } from '../../core/shared.js';
import { createBoss } from '../boss.js';
import { clearOverlays } from '../overlays.js';
import {
  amount, pace, aimed, ring, flower, splitShot, zone, crossBeam, predict, pressure, halo, fierce, ZONERS, gated
} from '../patterns.js';

export const BUFFER_TIME = 1.0;
export const REWIND_TIME = 1.2;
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

// 탄이 멈추거나 거꾸로 간다. 1초 전에 알리고, 그동안 새 탄은 쏘지 않는다.
function* freeze(w, e, rewind) {
  const state = rewind ? 'rewind' : 'buffering';
  w.emit('banner', {
    title: rewind ? '되감기 ⏪' : '버퍼링…', subtitle: rewind ? '지나간 탄이 돌아온다' : '탄이 잠시 멈춘다',
    duration: 1.6, style: 'warning'
  });
  setVideo(w, state, 0);
  w.emit('sfx', { name: 'warn' });
  e.data.hold = true;
  yield 1.0;
  w.bulletTime = rewind ? -1 : 0;
  w.emit('sfx', { name: rewind ? 'rewind' : 'buffer' });
  const length = rewind ? REWIND_TIME : BUFFER_TIME;
  let t = 0;
  yield (dt) => {
    t += dt;
    setVideo(w, state, Math.min(1, t / length));
    return t >= length;
  };
  w.bulletTime = 1;
  e.data.hold = false;
  setVideo(w, 'play', 0);
}

// 즐겨찾기 추가: 저장되는 동안 때리면 취소된다.
function* subscribe(w, e) {
  const o = video(w);
  if (!o) return;
  const channel = CHANNELS[e.data.next++ % CHANNELS.length];
  w.emit('banner', { title: `즐겨찾기 추가 중: ${channel.name}`, subtitle: '지금 집중 사격하면 취소된다', duration: ADD_TIME, style: 'spell' });
  const from = e.hp;
  const need = CANCEL_DAMAGE * w.diff.enemyHp;
  let t = 0;
  yield (dt) => {
    t += dt;
    setVideo(w, 'adding', Math.min(1, t / ADD_TIME));
    return t >= ADD_TIME || from - e.hp >= need;
  };
  if (from - e.hp >= need) {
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

function* chapter(w, e, steps) {
  yield 3.0;
  for (let k = 0; ; k++) {
    yield* steps[k % steps.length](w, e);
    yield pace(w, 5.0);
  }
}

const buffering = (w, e) => freeze(w, e, false);
const rewinding = (w, e) => freeze(w, e, true);
const program = (...steps) => (w, e) => chapter(w, e, steps);

// 멈춘 동안에는 층도 쉰다
const live = (script) => gated('hold', script);
const layers = (every, cycle) => [
  live(pressure({ cycle, color: '#ff9f9f' })),
  live(fierce(['cage', 'snipe', 'cut', 'stream'], { every, delay: 2 })),
  fierce(ZONERS, { every: 0.8, delay: 3 }), // 장판은 탄이 멈춰도 온다
  live(halo({ every: 1.7, color: '#ffb8b8' }))
];

// 영상 추천: 갈 곳을 앞질러 막는 장판. 탄이 멈춘 동안에도 계속 온다.
function* recommend(w) {
  yield 2.0;
  for (let k = 0; ; k++) {
    const aim = predict(w, 0.9, 1, k % 3 === 2 ? 'now' : 'curve');
    zone(w, aim.x, aim.y, 70, { warn: 1.25, color: COLOR });
    // 세 번에 한 번은 지나갈 길까지 긋는다
    if (k % 3 === 1) crossBeam(w, aim.x, aim.y, w.rng.range(0, Math.PI), { width: 36, warn: 1.5, color: COLOR });
    yield pace(w, 1.15);
  }
}

const base = createBoss({
  name: 'Youtube',
  title: '멈출 수 없는 자동 재생 (패러디)',
  sprite: 'boss_youtube',
  color: COLOR,
  r: 105,
  score: 45000,
  phases: [
    {
      name: '자동 재생 「BUFFERING」', hint: '멈춘 탄 사이에 자리를 잡아라', hp: 900, time: 45,
      scripts: [program(buffering), recommend, ...layers(0.32, 0.85)]
    },
    {
      name: '되감기 「REWIND」', hint: '지나간 탄도 다시 온다', hp: 950, time: 45,
      scripts: [program(rewinding, buffering, rewinding), recommend, ...layers(0.32, 0.85)]
    },
    {
      name: '즐겨찾기 「PLAYLIST」', hint: '추가 중일 때 때리면 취소', hp: 1000, time: 55,
      scripts: [program(subscribe, subscribe, playlist, rewinding, subscribe, subscribe, subscribe, playlist, buffering), recommend, ...layers(0.32, 0.9)]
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
      if (panel) setVideo(w, 'play', 0);
    }
  },
  onDeath(e, w) {
    base.onDeath(e, w);
    clearOverlays(w, ['video']);
  }
};
