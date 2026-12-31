// 스테이지 5 최종 보스이자 게임의 마지막 보스: HI-SCORE(최고 기록 전광판). 오락실 맨 위에서 점수를 지키는 대형 전광판.
// 공격은 전부 이 몸에서 나온다: 7세그먼트 화면(숫자 모양의 선), 4색 버튼 패널(눌린 순서대로 내리침),
//   조이스틱(기울인 쪽으로 바닥이 미끄러진다), 화면 전환(작은 창만 남기고 덮는다).
// 4 페이즈: SCORE → COMBO → CONTINUE → HI-SCORE. 모든 장판은 1초 넘게 예고하고, 숫자·순서·구멍이 예고에 먼저 보인다.
//   data: show = 화면에 띄운 숫자(문자열), btn = {k, t} 방금 눌린 버튼, stick = {side, state} 조이스틱 기울기('warn'|'pull'), pull = 플레이어를 미는 힘
import { clamp } from '../../core/shared.js';
import { createBoss, windowCmd, calmWindow } from '../boss.js';
import { ready, moveTo, acting } from '../network.js';
import { warnTime } from '../patterns.js';
import { layers, conductor } from './bossKit.js';
import { digitStrokes } from './segments.js';

export const COLOR = '#ff4f9a';
const SHOT = '#ffc2dc';
export const HISCORE_MIN = [42, 52, 60, 72]; // 페이즈마다 한 바퀴(그 페이즈의 공격 순서)를 다 보이는 최소 시간
export const PANEL_COLORS = ['#ff5a6e', '#4dc3ff', '#7dff6a', '#ffd23f']; // 왼위, 오른위, 왼아래, 오른아래

// 페이즈가 오를수록 예고가 짧다(그래도 1초 이상)
const WARN = [1.35, 1.25, 1.15, 1.1];
const phaseOf = (e) => Math.min(e.phase ?? 0, WARN.length - 1);
const warnOf = (e) => WARN[phaseOf(e)];

export const SEG_WIDTH = 54;       // 숫자 획의 굵기(판정 폭)
export const SEG_ACTIVE = 0.5;
export const STICK_PULL = 125;     // 조이스틱이 미는 힘(px/s). 플레이어 최고 속도 470 의 4분의 1
export const STICK_WARN = 1.5;     // 기울어진 뒤 바닥이 미끄러지기 시작하기까지
export const STICK_HOLD = 2.6;     // 미끄러지는 시간
const STICK_WINDOW_SHIFT = 70;
export const STICK_BARS = [170, 330]; // 막대가 놓이는 거리(플레이어 자리에서 미끄러지는 쪽으로)     // 창이 미끄러지는 양
export const HOLE = { w: 250, h: 220 }; // 화면 전환의 안전한 창

// ── 장판 만들기 ──
// 숫자 글자 하나(0~9)를 중심 (cx,cy) 에 크게 켠다. 켜진 획만 선 장판이다.
export function digit(w, ch, cx, cy, { W, H, warn, active = SEG_ACTIVE }) {
  const list = digitStrokes(ch, cx, cy, W, H, SEG_WIDTH * 0.2);
  w.emit('sfx', { name: 'warn' });
  return list.map((s) => w.spawnHazard({
    shape: 'line', x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2, width: SEG_WIDTH,
    warn: warnTime(w, warn), active, damage: 1, color: COLOR, style: 'seg'
  }));
}

// 사각 장판(중심 x,y)
const slab = (w, x, y, ww, hh, { warn, active, color, style = null, order = 0 }) =>
  w.spawnHazard({ shape: 'rect', x, y, w: ww, h: hh, warn: warnTime(w, warn), active, damage: 1, color, style, order });

// 안전한 창(hole) 하나만 남기고 아레나 전체를 덮는다: 위·아래·왼·오른 네 장
export function wipe(w, hole, { warn, active = 0.45, color = COLOR } = {}) {
  const { halfW, halfH } = w.bounds;
  const pad = 80; // 아레나 밖으로 더 번지는 길이
  const L = hole.x - hole.w / 2;
  const R = hole.x + hole.w / 2;
  const T = hole.y - hole.h / 2;
  const B = hole.y + hole.h / 2;
  const opt = { warn, active, color };
  w.emit('sfx', { name: 'warn' });
  return [
    slab(w, (-halfW - pad + L) / 2, 0, L + halfW + pad, halfH * 2 + pad * 2, opt),
    slab(w, (R + halfW + pad) / 2, 0, halfW + pad - R, halfH * 2 + pad * 2, opt),
    slab(w, hole.x, (-halfH - pad + T) / 2, hole.w, T + halfH + pad, opt),
    slab(w, hole.x, (B + halfH + pad) / 2, hole.w, halfH + pad - B, opt)
  ];
}

// 아레나를 네 칸으로 나눈 한 칸(0 왼위, 1 오른위, 2 왼아래, 3 오른아래)
export function quadrant(w, k, { warn, active = 0.5, order = 0 }) {
  const { halfW, halfH } = w.bounds;
  const sx = k % 2 ? 1 : -1;
  const sy = k < 2 ? -1 : 1;
  w.emit('sfx', { name: 'warn' });
  return slab(w, sx * halfW / 2, sy * halfH / 2, halfW + 8, halfH + 8, { warn, active, color: PANEL_COLORS[k], style: 'pad', order });
}

const digitBox = (w) => ({ W: Math.min(300, w.bounds.halfW * 0.68), H: Math.min(500, w.bounds.halfH * 1.55) });

// ── 공격 ──
// 카운트다운: 큰 숫자가 하나씩 켜진다(3 → 2 → 1). 다음 숫자의 예고는 앞 숫자가 터지는 동안 보인다.
function* countdown(w, e, list = [3, 2, 1]) {
  yield* ready(w);
  const d = e.data;
  w.emit('banner', { title: 'COUNTDOWN', subtitle: '숫자 모양의 선을 피해라', duration: 1.4, style: 'spell' });
  const box = digitBox(w);
  const cx = clamp(w.player.x * 0.5, -110, 110);
  const cy = w.bounds.halfH * 0.12;
  const gap = warnOf(e) * 0.72;
  for (const [i, n] of list.entries()) {
    moveTo(e, w, (i % 2 ? 1 : -1) * 0.55, -0.78, 740); // 숫자를 켜면서 좌우로 옮겨 다닌다
    d.show = String(n);
    digit(w, String(n), cx, cy, { ...box, warn: warnOf(e) });
    yield* acting(e, 'charge', gap);
  }
  yield warnOf(e) - gap + SEG_ACTIVE + 0.7;
  d.show = null;
}

const SCORES = ['07', '31', '25', '60', '94', '81', '46', '03', '79', '58', '88', '40'];
// 두 자리 점수: 글자 두 개가 나란히 켜진다. 획 사이와 고리 안이 비어 있다.
function* score(w, e, count = (e.phase ?? 0) >= 2 ? 3 : 2) {
  yield* ready(w);
  const d = e.data;
  w.emit('banner', { title: 'SCORE', subtitle: '켜지지 않은 곳이 안전하다', duration: 1.4, style: 'spell' });
  const W = Math.min(250, w.bounds.halfW * 0.56);
  const H = Math.min(480, w.bounds.halfH * 1.5);
  const off = W / 2 + 36;
  let last = '';
  for (let i = 0; i < count; i++) {
    let text = w.rng.pick(SCORES);
    if (text === last) text = SCORES[(SCORES.indexOf(text) + 1) % SCORES.length];
    last = text;
    moveTo(e, w, (i % 2 ? 1 : -1) * 0.55, -0.8, 740);
    d.show = text;
    digit(w, text[0], -off, 0, { W, H, warn: warnOf(e) });
    digit(w, text[1], off, 0, { W, H, warn: warnOf(e) });
    yield* acting(e, i % 2 ? 'slam' : 'charge', warnOf(e) * 0.85 + SEG_ACTIVE);
  }
  yield 0.8;
  d.show = null;
}

// 버튼 패널: 버튼이 눌린 순서대로 그 칸이 내리친다. 한 번도 눌리지 않은 칸이 안전하다.
function* panel(w, e, steps = (e.phase ?? 0) >= 2 ? 4 : 3) {
  yield* ready(w);
  const d = e.data;
  w.emit('banner', { title: 'PANEL', subtitle: '눌린 순서대로 내리친다', duration: 1.4, style: 'spell' });
  const order = [0, 1, 2, 3];
  w.rng.shuffle(order);
  const seq = order.slice(0, 3);
  while (seq.length < steps) seq.push(w.rng.pick(order.slice(0, 3)));
  const gap = [0.95, 0.9, 0.85, 0.8][phaseOf(e)];
  for (let i = 0; i < steps; i++) {
    quadrant(w, seq[i], { warn: warnOf(e), order: i + 1 });
    moveTo(e, w, (seq[i] % 2 ? 1 : -1) * 0.55, -0.78, 760); // 누른 버튼 쪽으로 간다
    d.btn = { k: seq[i], t: 0 };
    yield* acting(e, i % 2 ? 'slam' : 'open', gap);
  }
  yield warnOf(e) - gap + 0.9;
}

// 화면 전환: 작은 창 하나만 남기고 모두 덮는다. 다음 창은 앞 창이 터지는 동안 정해진다. 창은 지금 자리에서 한 번은 옮겨 서야 닿는 곳에 난다.
export function pickHole(w, from, avoid = null) {
  const { halfW, halfH } = w.bounds;
  const mx = halfW - HOLE.w / 2 - 20;
  const my = halfH - HOLE.h / 2 - 20;
  let best = null;
  for (let i = 0; i < 12; i++) {
    const a = w.rng.range(0, Math.PI * 2);
    const r = w.rng.range(190, 320);
    const x = clamp(from.x + Math.cos(a) * r, -mx, mx);
    const y = clamp(from.y + Math.sin(a) * r, -my, my);
    const far = Math.hypot(x - from.x, y - from.y);
    const apart = avoid ? Math.hypot(x - avoid.x, y - avoid.y) : 999;
    if (far >= 170 && apart >= 200) return { x, y, w: HOLE.w, h: HOLE.h };
    if (!best || far > best.far) best = { x, y, w: HOLE.w, h: HOLE.h, far };
  }
  return { x: best.x, y: best.y, w: HOLE.w, h: HOLE.h };
}

function* transition(w, e, count = 2 + ((e.phase ?? 0) >= 2 ? 1 : 0)) {
  yield* ready(w);
  w.emit('banner', { title: 'STAGE CLEAR?', subtitle: '남은 창 안으로', duration: 1.4, style: 'spell' });
  let prev = null;
  let from = { x: w.player.x, y: w.player.y };
  for (let i = 0; i < count; i++) {
    const hole = pickHole(w, from, prev);
    wipe(w, hole, { warn: warnOf(e) });
    moveTo(e, w, clamp(hole.x / w.bounds.halfW, -0.7, 0.7), -0.8, 760); // 창이 열릴 쪽으로 간다
    yield* acting(e, i % 2 ? 'slam' : 'charge', warnOf(e) * 0.8 + 0.45 + 0.5);
    prev = hole;
    from = { x: hole.x, y: hole.y };
  }
  yield 0.8;
}

// 조이스틱: 스틱이 기울면 바닥이 그쪽으로 미끄러진다(플레이어가 밀린다). 그쪽에 놓인 막대에 닿기 전에 버텨라. 창도 같이 미끄러진다.
function* stick(w, e, sides = null) {
  yield* ready(w);
  const d = e.data;
  const flip = (e.phase ?? 0) >= 1;
  const first = w.rng.sign();
  const list = sides ?? (flip ? [first, -first] : [first]);
  w.emit('banner', { title: 'JOYSTICK', subtitle: '기울어진 쪽으로 미끄러진다', duration: 1.5, style: 'spell' });
  for (const dir of list) {
    const side = dir > 0 ? 'right' : 'left';
    d.stick = { side, state: 'warn', t: 0 };
    w.emit('sfx', { name: 'gravity' });
    // 막대는 기울 때 놓이고(예고 STICK_WARN), 가만히 있으면 미끄러져 닿을 거리에 있다
    const lim = w.bounds.halfW - 50;
    for (const reach of STICK_BARS) {
      const x = clamp(w.player.x + dir * reach, -lim, lim);
      w.spawnHazard({
        shape: 'line', x1: x, y1: -w.bounds.halfH - 60, x2: x, y2: w.bounds.halfH + 60, width: SEG_WIDTH * 0.8,
        warn: warnTime(w, STICK_WARN), active: STICK_HOLD, damage: 1, color: COLOR, style: 'seg'
      });
    }
    w.emit('sfx', { name: 'warn' });
    yield* acting(e, 'charge', warnTime(w, STICK_WARN));
    // 미끄러진다
    d.stick.state = 'pull';
    moveTo(e, w, dir * 0.5, -0.62, 760);
    d.pull = { x: dir * STICK_PULL, y: 0 };
    windowCmd(w, 'move', { dx: dir * STICK_WINDOW_SHIFT, dy: 0, duration: 0.5 });
    yield STICK_HOLD + 0.3;
    d.pull = null;
    d.stick = null;
    windowCmd(w, 'reset', { duration: 0.5 });
    yield 0.9;
  }
}

export { countdown, score, panel, transition, stick };

// 마지막 페이즈의 이어 치기: 건너뛴 숫자(5 → 3 → 1)의 카운트다운 바로 뒤에 화면 전환이 이어진다
function* overflow(w, e) {
  yield* countdown(w, e, [5, 3, 1]);
  yield* transition(w, e, 2);
}

const base = createBoss({
  gap: { aim: 0.8, hunt: 0.6 },
  name: 'HI-SCORE',
  title: '최고 기록 전광판',
  sprite: 'boss_hiscore',
  color: COLOR,
  r: 116,
  score: 300000,
  minPhase: HISCORE_MIN[0],
  phases: [
    {
      name: '점수 「SCORE」', hint: '켜진 선만 위험하다', hp: 900, time: 104, minPhase: HISCORE_MIN[0],
      scripts: [conductor([countdown, panel, transition, score], { rest: 0.5 }), ...layers(SHOT, { aim: 2.1, hunt: 0.66 })]
    },
    {
      name: '콤보 「COMBO」', hint: '스틱이 기울면 미끄러진다', hp: 1000, time: 116, minPhase: HISCORE_MIN[1],
      scripts: [conductor([score, stick, panel, countdown, transition], { rest: 0.45 }), ...layers(SHOT, { aim: 2.0, hunt: 0.62 })]
    },
    {
      name: '계속? 「CONTINUE」', hint: '창이 줄어든다', hp: 1100, time: 128, minPhase: HISCORE_MIN[2],
      scripts: [conductor([transition, stick, score, panel, countdown], { rest: 0.4 }), ...layers(SHOT, { aim: 2.0, hunt: 0.6 })]
    },
    {
      name: '최고 기록 「HI-SCORE」', hint: '모든 기계가 한꺼번에 켜진다', hp: 1250, time: 140, minPhase: HISCORE_MIN[3],
      scripts: [conductor([panel, stick, overflow, score, transition, countdown], { rest: 0.3 }), ...layers(SHOT, { aim: 1.9, hunt: 0.56 })]
    }
  ]
});

export const hiscore = {
  ...base,
  init(e, w) {
    base.init(e, w);
    Object.assign(e.data, { show: null, btn: null, stick: null, pull: null });
  },
  update(e, dt, w) {
    base.update(e, dt, w);
    const d = e.data;
    if (d.btn) { d.btn.t += dt; if (d.btn.t > 1.2) d.btn = null; }
    if (d.stick) d.stick.t += dt;
    if (d.state !== 'fight') Object.assign(d, { show: null, btn: null, stick: null, pull: null, pose: null });
  },
  onDeath(e, w) {
    base.onDeath(e, w);
    windowCmd(w, 'shake', { power: 22, duration: 1.6 });
    calmWindow(w, 1.4);
    for (let i = 0; i < 10; i++) w.spawnItem('score', e.x + (i - 4.5) * 24, e.y, e.z);
    w.emit('sfx', { name: 'coin' });
  }
};
