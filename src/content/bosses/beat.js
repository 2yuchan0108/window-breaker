// 스테이지 6 둘째 보스: BEAT(리듬 게임기). 박자에 맞춰 레인에 음표가 떨어지고, 판정선이 훑고, 스피커가 저음을 쏜다.
// 3 페이즈: 예열 → 고조 → 피버. 음표는 박자 순서대로 하나씩 예고되므로 다음 칸을 미리 읽을 수 있다.
//   data: beat = 마지막 박자 이후 시간(스프라이트가 스피커를 울린다), lane = 방금 켜진 레인들
import { clamp } from '../../core/shared.js';
import { createBoss, windowCmd, calmWindow } from '../boss.js';
import { ready, moveTo, acting } from '../network.js';
import { amount, aimed, predict } from '../patterns.js';
import { layers, conductor } from './displayKit.js';
import { beatGates } from '../arcadePlay.js';

const COLOR = '#b6ff3d';
const SHOT = '#e9ffc2';
export const BEAT_MIN = [36, 42, 48];
export const BEAT_SEC = 0.55;   // 한 박자(1페이즈. 2, 3페이즈는 더 빠르다)
const beatSec = (e) => [0.55, 0.5, 0.45][Math.min(e.phase ?? 0, 2)];
export const LANES = 5;
const NOTE_WARN = 1.15;
const noteWarn = (e) => [1.15, 1.08, 1.0][Math.min(e.phase ?? 0, 2)];

const warn = (w, s) => s / Math.sqrt(w.diff.bulletSpeed);

// 레인 하나에 음표(세로 띠). 박자마다 다른 레인에 떨어진다.
function note(w, lane, { warn: wr = NOTE_WARN, active = 0.35 } = {}) {
  const { halfW, halfH } = w.bounds;
  const lw = (halfW * 2) / LANES;
  return w.spawnHazard({
    shape: 'rect', x: -halfW + lw * (lane + 0.5), y: 0, w: lw - 22, h: halfH * 2 + 60,
    warn: warn(w, wr), active, damage: 1, color: COLOR, style: 'note'
  });
}

// 박자표: 각 박자에 켜질 레인 목록. 켜는 레인은 한 박자에 둘 이하, 한 박자 뒤에는 겹치지 않게 비운다.
export const CHARTS = {
  warm: [[0], [2], [4], [1], [3], [0, 4], [2], []],
  steps: [[0, 1], [3], [4, 2], [1], [0, 3], [2], [1, 4], []],
  zigzag: [[0, 2], [4], [1, 3], [0], [2, 4], [1], [3, 0], [2]],
  fever: [[0, 2], [4, 1], [3], [0, 2, 4], [1], [3, 4], [0, 2], [1, 3], [2, 4], []]
};

function* lanes(w, e, chart, { beatShake = false } = {}) {
  yield* ready(w);
  const d = e.data;
  w.emit('banner', { title: '음표', subtitle: '빈 레인으로', duration: 1.1, style: 'spell' });
  const stage = CHARTS[chart];
  for (let i = 0; i < stage.length; i++) {
    for (const lane of stage[i]) note(w, lane, { warn: noteWarn(e) });
    d.beat = 0;
    d.lane = stage[i];
    // 몸이 박자에 맞춰 좌우로 뛴다
    moveTo(e, w, (i % 2 ? 1 : -1) * 0.5, -0.5 - (i % 4) * 0.03, 760);
    if (beatShake && i % 2 === 0) windowCmd(w, 'shake', { power: 5, duration: 0.15 });
    yield beatSec(e);
  }
  d.lane = [];
  yield NOTE_WARN + 0.5; // 마지막 음표가 떨어질 때까지
}

// 판정선: 가로선이 박자에 맞춰 켜졌다 꺼진다(켜지기 직전에 밝아진다). 선마다 켜지는 순간이 어긋나 물결처럼 지나간다.
// 켜진 선에 닿으면 피해이고 꺼진 순간에는 건널 수 있다: 선 사이의 좁은 칸에 머물다 꺼진 틈에 건넌다.
function* judge(w, e, rows = (e.phase ?? 0) >= 1 ? 5 : 4) {
  yield* ready(w);
  w.emit('banner', { title: '판정선', subtitle: '꺼진 순간에 건너라', duration: 1.2, style: 'spell' });
  moveTo(e, w, 0, -0.55, 780);
  const period = [0.9, 0.84, 0.78][Math.min(e.phase ?? 0, 2)];
  const span = w.bounds.halfH * 0.84;
  const run = beatGates(w, { rows, period, active: 4.6, ys: Array.from({ length: rows }, (_, i) => -span + (2 * span * i) / (rows - 1)), width: rows > 4 ? 62 : 70 });
  yield* acting(e, 'charge', warn(w, 1.3));
  for (let i = 0; i < 5; i++) { e.data.beat = 0; yield period; }
  yield Math.max(0.6, run[0].active - period * 5 + 0.5);
}

// 저음: 스피커가 박자마다 조준탄을 쏜다. 앞질러 쏘는 직선과 지금 자리가 번갈아 온다
function* bass(w, e, n = 5 + (e.phase ?? 0) * 2) {
  yield* ready(w);
  w.emit('banner', { title: '베이스', subtitle: '박자를 세어라', duration: 1.1, style: 'spell' });
  for (let i = 0; i < n; i++) {
    moveTo(e, w, w.rng.range(-0.6, 0.6), -0.5, 740);
    yield* acting(e, 'open', BEAT_SEC * 0.8);
    const at = predict(w, 0.85, 1, i % 2 ? 'linear' : 'now');
    aimed(w, e, { n: amount(w, 3, 2), spacing: 80, T: 2.0, at, kind: 'orb', color: SHOT, r: 12 });
    e.data.beat = 0;
    yield BEAT_SEC * 0.3;
  }
  yield 1.0;
}

// 피버: 음표와 박자선이 함께 온다(박자선은 3줄, 음표는 그 사이를 가로지른다)
function* feverMix(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '피버', subtitle: '선과 음표가 함께', duration: 1.4, style: 'warning' });
  const span = w.bounds.halfH * 0.7;
  beatGates(w, { rows: 3, period: 0.9, active: 5.4, ys: [-span, 0, span], width: 66, color: COLOR });
  yield* acting(e, 'charge', warn(w, 1.3));
  for (let i = 0; i < 8; i++) {
    note(w, [1, 3, 0, 4, 2, 1, 3, 0][i], { warn: noteWarn(e) });
    e.data.beat = 0;
    windowCmd(w, 'shake', { power: 6, duration: 0.15 });
    yield BEAT_SEC;
  }
  yield 2.0;
}

const warm = (w, e) => lanes(w, e, 'warm');
const steps = (w, e) => lanes(w, e, 'steps');
const zigzag = (w, e) => lanes(w, e, 'zigzag', { beatShake: true });
const feverLanes = (w, e) => lanes(w, e, 'fever', { beatShake: true });
export { warm, steps, zigzag, feverLanes, judge, bass, feverMix };

const base = createBoss({
  gap: { aim: 0.8, hunt: 0.6 },
  name: 'BEAT',
  title: '리듬 게임기',
  sprite: 'boss_beat',
  color: COLOR,
  r: 112,
  score: 150000,
  minPhase: BEAT_MIN[0],
  phases: [
    {
      name: '예열 「WARM-UP」', hint: '음표는 한 칸씩 먼저 보인다', hp: 800, time: 84, minPhase: BEAT_MIN[0],
      scripts: [conductor([warm, bass, judge, steps], { rest: 0.5 }), ...layers(SHOT, { aim: 2.1, hunt: 0.66 })]
    },
    {
      name: '고조 「CRESCENDO」', hint: '박자가 빨라진다', hp: 920, time: 96, minPhase: BEAT_MIN[1],
      scripts: [conductor([steps, judge, zigzag, feverMix, bass, zigzag, judge], { rest: 0.4 }), ...layers(SHOT, { aim: 2.0, hunt: 0.6 })]
    },
    {
      name: '피버 「FEVER」', hint: '선과 음표가 겹친다', hp: 1050, time: 108, minPhase: BEAT_MIN[2],
      scripts: [conductor([feverLanes, feverMix, zigzag, (w, e) => judge(w, e, 4), bass, feverLanes, feverMix], { rest: 0.3 }), ...layers(SHOT, { aim: 1.9, hunt: 0.56 })]
    }
  ]
});

export const beat = {
  ...base,
  update(e, dt, w) {
    base.update(e, dt, w);
    const d = e.data;
    d.beat = (d.beat ?? 99) + dt;
    if (d.state !== 'fight') Object.assign(d, { lane: [], pose: null });
  },
  onDeath(e, w) {
    base.onDeath(e, w);
    windowCmd(w, 'shake', { power: 20, duration: 1.4 });
    calmWindow(w, 1.2);
    w.emit('sfx', { name: 'bigExplode' });
  }
};
