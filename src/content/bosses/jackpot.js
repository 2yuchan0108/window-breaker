// 스테이지 6 최종 보스이자 게임의 마지막 보스: JACKPOT(마지막 동전). 오락실을 지키는 장난꾸러기 동전 도깨비.
// 규칙: 체력 1. 하지만 모든 탄을 피한다(phantom: 샷이 몸을 그냥 지나가고 "MISS" 가 뜬다).
//   공격은 뼈(예고가 보이는 장판)와 던진 뼈. 라운드 6번 = 페이즈 6개를 버티면 지쳐서 7초 동안 몸을 내준다(open). 그때 한 발이면 끝난다.
//   라운드는 체력이 아니라 공격 순서가 끝나야 넘어간다(data.prog 0..1 이 HUD 의 피로도 막대). 3라운드 끝에는 가짜로 지친 척한다(bait).
// data: open/openLeft = 맞을 수 있는 때, bait = 가짜 휴식, mood = 표정, trail = 피할 때 남는 잔상, misses = 떠오르는 MISS,
//       gravity = {side, state, t} (창이 끌려가는 중), pull = 플레이어를 끄는 힘(effects.js 가 바람처럼 처리한다)
import { clamp } from '../../core/shared.js';
import { createBoss, windowCmd, calmWindow } from '../boss.js';
import { ready, moveTo, acting } from '../network.js';
import { amount, pace } from '../patterns.js';
import {
  BONE, comb, squeeze, sweepBone, rotor, fallingBone, throwBone, field, edgeHalf, depthMax, alongX,
  gravityOn, gravityOff, sideName, OPPOSITE, SIDES
} from './arcadeKit.js';

const COLOR = '#ffe14d';
export const JACKPOT_ROUNDS = 6;       // 페이즈 수(마지막은 몸을 내주는 라운드)
export const OPEN_TIME = 7;            // 지친 뒤 몸을 내주는 시간
export const TIRED_WARN = 1.4;         // 지쳤다는 예고(맞지 않는 상태) 시간
export const JACKPOT_MIN_PHASE = 40;

const floorOf = (e) => e.data.gravity?.side ?? 'bottom';
const WARN = 1.25;

// 틈은 플레이어 가까이(너무 가깝지 않게) 난다: 한 번은 옮겨 서야 한다
function gapFor(w, side, near = [150, 330]) {
  const lim = edgeHalf(w, side) - 110;
  const pc = alongX(side) ? w.player.x : w.player.y;
  const g = pc + w.rng.sign() * w.rng.range(...near);
  return clamp(Math.abs(g) > lim ? pc - Math.sign(g) * w.rng.range(...near) : g, -lim, lim);
}
const rest = (w, s = 0.6) => pace(w, s);
const away = (e, w) => moveTo(e, w, w.rng.range(-0.55, 0.55), w.rng.range(-0.55, -0.35), 760);

// ── 뼈 공격 ──
// 틈 하나만 남기고 한 변에서 끝까지 솟는 뼈의 벽
function* wall(w, e, side = floorOf(e), { ripple = 0, gap = true } = {}) {
  yield* ready(w);
  away(e, w);
  comb(w, side, { depth: depthMax(w, side) * 0.96, gap: gap ? gapFor(w, side) : null, gapW: 185, warn: WARN, ripple });
  yield* acting(e, 'slam', 1.0);
  yield 0.9 + ripple * 14;
}

// 바닥의 뼈가죽: 깊이가 절반쯤이라 바닥에서 떨어져 있으면 맞지 않는다. 물결처럼 왼쪽부터 솟는다
function* spikes(w, e, side = floorOf(e)) {
  yield* ready(w);
  away(e, w);
  comb(w, side, { depth: depthMax(w, side) * 0.46, warn: WARN, ripple: 0.07, active: 0.6 });
  yield* acting(e, 'charge', 1.1);
  yield 1.4;
}

// 위아래(또는 좌우)에서 솟아 복도만 남긴다. 둘째 복도는 첫째가 끝나기 전에 예고된다
function* corridor(w, e, side = floorOf(e)) {
  yield* ready(w);
  away(e, w);
  const half = (alongX(side) ? w.bounds.halfH : w.bounds.halfW) - 120;
  const a = clamp(w.rng.range(-half, half), -half, half);
  squeeze(w, side, { at: a, width: 200, warn: WARN });
  yield* acting(e, 'charge', 1.0);
  yield 0.8;
  const b = clamp(a + (a > 0 ? -1 : 1) * w.rng.range(150, 230), -half, half);
  squeeze(w, side, { at: b, width: 200, warn: WARN });
  yield* acting(e, 'slam', 1.2);
  yield 1.2;
}

// 긴 뼈가 화면을 가로질러 훑는다. 둘째 줄은 세로로 어긋나서 온다
function* sweeps(w, e, crossing = false) {
  yield* ready(w);
  away(e, w);
  const gx = clamp(w.player.x + w.rng.range(-110, 110), -w.bounds.halfW + 140, w.bounds.halfW - 140);
  sweepBone(w, { vertical: false, dir: w.rng.sign(), gapAt: gx });
  yield* acting(e, 'charge', 1.3);
  if (crossing) {
    const gy = clamp(w.player.y + w.rng.range(-70, 70), -w.bounds.halfH + 120, w.bounds.halfH - 120);
    sweepBone(w, { vertical: true, dir: w.rng.sign(), gapAt: gy, warn: 1.3 });
    yield* acting(e, 'slam', 1.0);
    yield 1.4;
  } else {
    yield 2.0;
  }
}

// 돌아가는 뼈 막대
function* spin(w, e, arms = 2) {
  yield* ready(w);
  const cx = clamp(w.player.x * 0.4 + w.rng.range(-100, 100), -150, 150);
  const cy = clamp(w.player.y * 0.4 + w.rng.range(-60, 60), -90, 90);
  moveTo(e, w, cx / w.bounds.halfW, -0.45, 760);
  const turn = w.rng.sign() * Math.PI * (arms > 2 ? 0.45 : 0.62);
  const from = w.rng.range(0, Math.PI);
  rotor(w, cx, cy, { arms, from, to: from + turn, length: 330, warn: 1.4, active: 2.0 });
  yield* acting(e, 'charge', 1.4);
  yield 2.3;
}

// 뼈비: 한 변에서 반대쪽 바닥으로 짧은 뼈가 하나씩 떨어진다
function* rain(w, e, side = floorOf(e), n = 7) {
  yield* ready(w);
  away(e, w);
  let s = alongX(side) ? w.player.x : w.player.y;
  const lim = edgeHalf(w, side) - 70;
  for (let i = 0; i < n; i++) {
    // 앞 뼈에서 한 칸 이상 떨어진 곳
    s = clamp(s + w.rng.sign() * w.rng.range(90, 230), -lim, lim);
    fallingBone(w, side, s, { warn: 1.15 });
    if (i % 2 === 0) e.data.pose = { name: 'slam', t: 0.3 };
    yield 0.34;
  }
  e.data.pose = null;
  yield 2.0;
}

// 던진 뼈: 곧 있을 자리를 노린다. 세 번 던지고 마지막은 부채꼴
function* thrown(w, e) {
  yield* ready(w);
  away(e, w);
  for (let i = 0; i < 3; i++) {
    yield* acting(e, 'open', 0.55);
    throwBone(w, { x: e.x, y: e.y, z: Math.max(e.z, 700) }, { mode: i === 1 ? 'curve' : 'linear', n: i === 2 ? amount(w, 3, 2) : 1, spread: 110 });
    yield 0.45;
  }
  yield 1.6;
}

// 멈춰/움직여 뼈: 색을 읽는다
function* stopGo(w, e, pairs = 1) {
  yield* ready(w);
  moveTo(e, w, 0, -0.5, 760);
  for (let i = 0; i < pairs * 2; i++) {
    const mode = i % 2 === 0 ? 'stop' : 'go';
    w.emit('banner', { title: mode === 'stop' ? 'STOP' : 'GO', subtitle: mode === 'stop' ? '멈춰 있어라' : '움직여라', duration: 1.2, style: 'spell' });
    field(w, mode, { warn: 1.45, active: 0.85 });
    yield* acting(e, mode === 'stop' ? 'charge' : 'dash', 1.5);
    yield 1.2;
  }
  yield 0.4;
}

// 두 변에서 동시에 솟는 벽(틈이 서로 엇갈린다)
function* crossWalls(w, e) {
  yield* ready(w);
  away(e, w);
  const gx = gapFor(w, 'bottom', [120, 260]);
  const gy = gapFor(w, 'left', [100, 200]);
  comb(w, 'bottom', { depth: depthMax(w, 'bottom') * 0.96, gap: gx, gapW: 200, warn: 1.35 });
  comb(w, 'right', { depth: depthMax(w, 'right') * 0.5, gap: gy, gapW: 200, warn: 1.35, ripple: 0.06 });
  yield* acting(e, 'slam', 1.1);
  yield 1.6;
}

// ── 중력 ──
const gravity = (side, inner) => function* (w, e) {
  yield* ready(w);
  moveTo(e, w, 0, -0.5, 780);
  yield* gravityOn(w, e, side);
  e.data.gravity.hold = true;
  yield* inner(w, e, side);
  yield* gravityOff(w, e);
  yield 0.5;
};
const gSpikes = function* (w, e, side) { yield* spikes(w, e, side); yield* rain(w, e, side, 6); };
const gWall = function* (w, e, side) { yield* wall(w, e, side); yield* thrown(w, e); };
const gAll = function* (w, e, side) { yield* spikes(w, e, side); yield* wall(w, e, side, { ripple: 0.05 }); yield* rain(w, e, side, 6); };

// ── 가짜 휴식: 지친 척하지만 샷은 계속 빗나간다(낚시) ──
export const BAIT_TIME = 4.2;
function* bait(w, e) {
  yield* ready(w);
  const d = e.data;
  moveTo(e, w, 0, -0.25, 640);
  w.emit('banner', { title: '…휴우', subtitle: '지친 것 같다?', duration: 2.2, style: 'spell' });
  d.bait = true;
  d.mood = 'sleep';
  yield BAIT_TIME;
  d.bait = false;
  d.mood = 'laugh';
  w.emit('banner', { title: '낚였지?', subtitle: '아직 한참 남았다', duration: 1.8, style: 'warning' });
  w.emit('sfx', { name: 'coin' });
  windowCmd(w, 'shake', { power: 8, duration: 0.4 });
  yield 0.9;
  throwBone(w, { x: e.x, y: e.y, z: Math.max(e.z, 700) }, { mode: 'now', n: amount(w, 3, 2), spread: 130 });
  yield 1.6;
  d.mood = null;
}

// ── 라운드: 공격 순서를 한 번 다 보이고 끝낸다 ──
const round = (list, { rest: gap = 0.6 } = {}) => function* (w, e) {
  const d = e.data;
  yield 1.4;
  for (let i = 0; i < list.length; i++) {
    d.prog = i / list.length;
    yield* list[i](w, e);
    yield rest(w, gap);
  }
  d.prog = 1;
  yield* ready(w);
  yield 0.6;
  e.timeLeft = 0; // 라운드 종료(boss.js 가 다음 페이즈로 넘긴다)
};

const R1 = [wall, thrown, (w, e) => wall(w, e, 'top'), sweeps, rain, spikes, (w, e) => wall(w, e, 'bottom', { ripple: 0.05 }), thrown];
const R2 = [corridor, spin, thrown, (w, e) => crossWalls(w, e), (w, e) => sweeps(w, e, true), rain, (w, e) => corridor(w, e, 'left'), spikes];
const R3 = [gravity('bottom', gSpikes), gravity('left', gWall), gravity('right', gAll), bait];
const R4 = [stopGo, spikes, (w, e) => stopGo(w, e, 2), thrown, corridor, (w, e) => stopGo(w, e, 2), crossWalls, (w, e) => spin(w, e, 3)];
const R5 = [gravity('top', gAll), (w, e) => sweeps(w, e, true), spin, gravity('right', gSpikes), crossWalls, (w, e) => stopGo(w, e, 2), gravity('left', gAll), (w, e) => corridor(w, e, 'right'), thrown];

// ── 마지막 라운드: 지쳐서 몸을 내준다. 놓치면 다시 달리고(짧은 라운드) 한 번 더 지친다. ──
function* openWindow(w, e) {
  const d = e.data;
  yield* ready(w);
  d.prog = 1;
  moveTo(e, w, 0, -0.1, 620);
  w.emit('banner', { title: '지쳤다!', subtitle: '지금 쏴라', duration: 2.4, style: 'warning' });
  w.emit('sfx', { name: 'warn' });
  d.tiredWarn = TIRED_WARN;
  d.mood = 'tired';
  yield TIRED_WARN;
  d.tiredWarn = 0;
  d.open = true;
  d.openLeft = OPEN_TIME;
  d.openMax = OPEN_TIME;
  w.emit('sfx', { name: 'supportGet' });
  yield () => {
    d.openLeft = Math.max(0, d.openLeft - 1 / 60);
    return d.openLeft <= 0;
  };
  d.open = false;
  d.mood = 'laugh';
  w.emit('banner', { title: '아쉽다!', subtitle: '다시 달린다', duration: 1.8, style: 'spell' });
  yield 1.2;
  d.mood = null;
}

function* finale(w, e) {
  const d = e.data;
  yield 1.4;
  // 지친 라운드: 느슨한 공격 몇 개 뒤 몸을 내준다
  const loop = [(w2, e2) => wall(w2, e2, 'bottom'), thrown, spikes, (w2, e2) => corridor(w2, e2)];
  for (let cycle = 0; ; cycle++) {
    d.prog = 0.5;
    const n = cycle === 0 ? 2 : 1;
    for (let i = 0; i < n; i++) yield* loop[(cycle + i) % loop.length](w, e);
    yield rest(w, 0.5);
    yield* openWindow(w, e);
  }
}

// 피하기: 곧 닿을 샷을 보면 옆으로 한 걸음(잔상을 남기며) 비킨다. 샷은 phantom 이라 어차피 지나간다.
const BLINK_COOL = 0.45;
function dodge(e, dt, w) {
  const d = e.data;
  d.blinkCd = Math.max(0, (d.blinkCd ?? 0) - dt);
  d.missCd = Math.max(0, (d.missCd ?? 0) - dt);
  for (const t of d.trail) t.t += dt;
  while (d.trail.length && d.trail[0].t > 0.4) d.trail.shift();
  for (const m of d.misses) m.t += dt;
  while (d.misses.length && d.misses[0].t > 0.9) d.misses.shift();
  if (d.blinkCd > 0) return;
  const threats = [];
  for (const s of w.shots ?? []) {
    if (s.dead || !(s.vz > 0) || s.z >= e.z) continue;
    const tt = (e.z - s.z) / s.vz;
    if (tt > 0.32) continue;
    const px = s.x + s.vx * tt;
    const py = s.y + s.vy * tt;
    if (Math.hypot(px - e.x, py - e.y) < e.r + s.r + 20) threats.push(px);
  }
  if (!threats.length) return;
  const lim = w.bounds.halfW * 0.85;
  let best = null;
  for (const dx of [-250, -170, 170, 250]) {
    const x = clamp(e.x + dx, -lim, lim);
    const score = Math.min(...threats.map((px) => Math.abs(px - x)));
    if (!best || score > best.score) best = { x, score };
  }
  d.trail.push({ x: e.x, y: e.y, z: e.z, t: 0 }, { x: (e.x + best.x) / 2, y: e.y, z: e.z, t: 0.12 });
  e.x = best.x;
  d.blinkCd = BLINK_COOL;
  d.blink = 0.3;
  w.emit('fx', { kind: 'spark', x: e.x, y: e.y, z: e.z, color: COLOR });
  w.emit('sfx', { name: 'miss' });
}

const base = createBoss({
  gap: { aim: 2, hunt: 2 },
  name: 'JACKPOT',
  title: '마지막 동전',
  sprite: 'boss_jackpot',
  color: COLOR,
  r: 100,
  score: 300000,
  minPhase: JACKPOT_MIN_PHASE,
  phases: [
    { name: '라운드 1 「INSERT」', hint: '뼈는 솟기 전에 보인다. 총알은 닿지 않는다', hp: 1, time: Infinity, scripts: [round(R1)] },
    { name: '라운드 2 「COMBO」', hint: '예고가 겹쳐 온다', hp: 1, time: Infinity, scripts: [round(R2)] },
    { name: '라운드 3 「GRAVITY」', hint: '창이 끌려간다. 뼈는 바닥에서 솟는다', hp: 1, time: Infinity, scripts: [round(R3)] },
    { name: '라운드 4 「STOP / GO」', hint: '하늘색은 멈추고, 연두색은 움직여라', hp: 1, time: Infinity, scripts: [round(R4)] },
    { name: '라운드 5 「OVERLOAD」', hint: '모든 것이 한꺼번에', hp: 1, time: Infinity, scripts: [round(R5)] },
    { name: '마지막 「LAST COIN」', hint: '지치면 쏴라. 한 발이면 끝난다', hp: 1, time: Infinity, scripts: [finale] }
  ]
});

export const jackpot = {
  ...base,
  hp: 1,
  init(e, w) {
    base.init(e, w);
    e.maxHp = 1;
    Object.assign(e.data, { open: false, bait: false, trail: [], misses: [], prog: 0, mood: null, blink: 0, gravity: null, pull: null });
    e.phantom = false;
  },
  update(e, dt, w) {
    base.update(e, dt, w);
    const d = e.data;
    d.blink = Math.max(0, (d.blink ?? 0) - dt);
    if (d.state === 'fight') {
      // 맞을 수 있는 때는 지쳐서 몸을 내준 동안뿐이다
      e.invulnerable = !d.open;
      e.phantom = !d.open;
      e.phaseMaxHp = 1;
      e.phaseHp = d.open ? 0.03 : Math.max(0.06, 1 - (e.phase + (d.prog ?? 0)) / JACKPOT_ROUNDS);
      if (!d.open) dodge(e, dt, w);
    } else {
      e.phantom = false;
      d.open = false;
      d.bait = false;
      d.pull = null;
      d.gravity = null;
      if (d.state !== 'dying') d.mood = null;
    }
  },
  // 몸을 내준 동안의 직격만 통한다. 폭탄과 도우미 지원기의 샷은 닿지 않는다.
  onDamage(e, amount, w) {
    const d = e.data;
    if (d.state === 'fight' && d.open && !(w.player.bombTime > 0) && !w.damageSource?.drone) {
      d.budget = 1e9;
      d.mood = 'shock';
      return base.onDamage(e, amount, w);
    }
    e.hp = Math.min(e.maxHp, e.hp + amount);
  },
  // 빗나감: 샷이 지나가거나(phantom) 폭탄이 닿았을 때
  onMiss(e, amount, w) {
    const d = e.data;
    if (d.state !== 'fight' || d.missCd > 0) return;
    d.missCd = 0.14;
    d.misses.push({ t: 0, dx: w.rng.range(-0.8, 0.8) });
    if (d.misses.length > 5) d.misses.shift();
    w.emit('sfx', { name: 'miss' });
  },
  onDeath(e, w) {
    base.onDeath(e, w);
    windowCmd(w, 'shake', { power: 22, duration: 1.6 });
    calmWindow(w, 1.4);
    for (let i = 0; i < 10; i++) w.spawnItem('score', e.x + (i - 4.5) * 24, e.y, e.z);
    w.emit('sfx', { name: 'coin' });
  }
};

export { SIDES, OPPOSITE, sideName, BONE };
