// 스테이지 6 「아케이드」의 몹: 토큰, 조이스틱, 핀볼, 슬롯머신, 티켓 배출기.
// 모두 등장 보호(guard)와 사격 예고(telegraph)를 쓴다. 각자 오락실 부품의 "규칙"이 곧 공격이다(`arcadePlay.js`):
//   토큰 = 던져 올린 동전이 비틀거리며 안으로 조여 든다(나선), 조이스틱 = 스틱을 기울인 순서대로 유령이 격자를 걷는다,
//   핀볼 = 공이 벽과 범퍼에 튕긴다(경로가 점선으로 미리 보인다), 슬롯 = 멈춘 릴의 그림 칸이 위험하다,
//   티켓 = 종이띠가 구불구불 뽑혀 나와 쌓인다.
import { clamp } from '../core/shared.js';
import { setup, hover, telegraph } from './enemies.js';
import { pace, aimed, predict, shot, flightTime } from './patterns.js';
import { ready } from './network.js';
import { glide } from './display.js';
import { coinSpin, pinballRun, ghostWalk, pickInputs, reelCells, tapeFeed, GRID_COLS, REEL_ROWS } from './arcadePlay.js';

export const ARCADE_COLORS = { token: '#ffd23f', stick: '#ff5a6e', pinball: '#4de1ff', slot: '#b48cff', ticket: '#8cffd0' };

// ── 토큰: 동전. 플레이어 쪽으로 구른 뒤 던져 올린다. 던져 올린 동전은 비틀거리며 안으로 조여 든다(나선 장판), 곧이어 한 닢이 곧장 날아온다. ──
function* tokenFire(e, w) {
  const d = e.data;
  yield 0.1 + (clamp(d.fx, -1, 1) + 1) * 0.2;
  for (let k = 0; ; k++) {
    const fx = clamp(w.player.x / (w.bounds.halfW * 0.85) + w.rng.range(-0.5, 0.5), -0.85, 0.85);
    yield* glide(e, w, fx, d.fy, 0.55);
    yield* telegraph(e, 0.4);
    d.flip = 0.5; // 던져 올린 동전이 뒤집힌다
    d.face = k % 2; // 0 앞면, 1 뒷면(스프라이트)
    coinSpin(w, { color: ARCADE_COLORS.token });
    yield 1.5;
    const at = predict(w, 0.85, 1, 'linear');
    aimed(w, e, { n: 1, spacing: 0, T: 1.9, at, kind: 'coin', color: ARCADE_COLORS.token, r: 12 });
    yield pace(w, 2.6);
  }
}

const token = {
  hp: 14, r: 30, score: 160, sprite: 'token', color: ARCADE_COLORS.token,
  dropTable: { score: 0.45, power: 0.08 },
  init(e, w, o) {
    setup(e, w, o, { hz: 600, enter: 0.9, stay: 13, bob: 10, guard: true });
    Object.assign(e.data, { flip: 0, face: 0 });
  },
  update(e, dt, w) {
    e.data.flip = Math.max(0, (e.data.flip ?? 0) - dt);
    hover(e, dt, w, tokenFire);
  }
};

// ── 조이스틱: 스틱을 한 번에 한 방향(위·아래·왼쪽·오른쪽)으로 네 번 기울인다. 기울인 순서대로 유령이 격자를 걷는다. ──
export const STICK_TILT = 0.5; // 한 번 기울이는 시간(유령의 경로가 한 칸씩 늘어난다)
export const STICK_STEPS = 4;

function* stickFire(e, w) {
  const d = e.data;
  yield 0.25;
  for (let k = 0; ; k++) {
    const col = clamp(Math.round(((e.x / (w.bounds.halfW * 0.8)) + 1) / 2 * (GRID_COLS - 1)), 0, GRID_COLS - 1);
    const start = { c: col, r: 0 };
    const dirs = pickInputs(w, start, STICK_STEPS);
    const run = ghostWalk(w, start, dirs, { color: ARCADE_COLORS.stick, stepTime: STICK_TILT });
    for (let i = 0; i < dirs.length; i++) {
      d.dir = dirs[i] * 2; // 스프라이트의 8방향 눈금 중 위·아래·왼쪽·오른쪽(0, 2, 4, 6)
      d.tilt = 0;
      let t = 0;
      yield (dt) => { d.tele = Math.min(1, (t += dt) / STICK_TILT); d.tilt = d.tele; return t >= STICK_TILT; };
      run.reveal(i);
      w.emit('sfx', { name: 'coin' });
    }
    d.tele = 0;
    d.tilt = 0;
    yield 0.7 + 2.4;
    yield pace(w, 1.4);
  }
}

const stick = {
  hp: 24, r: 34, score: 340, sprite: 'stick', color: ARCADE_COLORS.stick,
  dropTable: ['score', 'power'],
  init(e, w, o) {
    setup(e, w, o, { hz: 620, stay: 15, bob: 8, guard: true });
    Object.assign(e.data, { dir: 0, tilt: 0 });
  },
  update(e, dt, w) {
    hover(e, dt, w, stickFire);
  }
};

// ── 핀볼: 용수철을 당겼다 놓으면 공이 옆 벽에 한 번 튕겨 플레이어에게 온다. ──
const fold = (u, W) => {
  const p = ((((u + W) % (4 * W)) + 4 * W) % (4 * W));
  return p < 2 * W ? p - W : 3 * W - p;
};

// 벽에 한 번 튕겨 T 초 뒤 (tx, ty) 에 닿는 공. 거울 속 목표를 향해 직선으로 날아가고, 벽에서 접힌다.
// 착탄 표시(마지막 0.7초는 직선)가 맞도록, 튕기는 때는 비행 시간의 55% 안이어야 한다(안 되는 쪽 벽이면 반대쪽으로, 둘 다 안 되면 곧장).
export const BANK_LATE = 0.55;
export function bankShot(w, from, tx, ty, T, side, opt = {}) {
  const W = w.bounds.halfW - 12;
  const t = flightTime(w, T);
  const sx = from.x;
  const bounceAt = (s) => (s * W - sx) / (2 * s * W - tx - sx);
  let wall = side;
  if (!(bounceAt(wall) > 0.1 && bounceAt(wall) <= BANK_LATE)) wall = -side;
  if (!(bounceAt(wall) > 0.1 && bounceAt(wall) <= BANK_LATE)) return shot(w, from, tx, ty, T, { kind: 'orb', r: 12, ...opt });
  const mirror = 2 * wall * W - tx;
  return shot(w, from, mirror, ty, T, {
    kind: 'orb', r: 12, ...opt,
    update(b, dt) {
      if (b.age - dt >= t) return;
      const u = Math.min(b.age, t) / t;
      b.vx = (fold(sx + (mirror - sx) * u, W) - b.x) / dt;
    }
  });
}

function* pinballFire(e, w) {
  const d = e.data;
  yield 0.3;
  for (let k = 0; ; k++) {
    d.pull = 0;
    let t = 0;
    yield (dt) => { d.pull = Math.min(1, (t += dt) / 0.55); d.tele = d.pull; return t >= 0.55; };
    d.pull = 0;
    d.tele = 0;
    d.kick = 0.25;
    // 공이 나간다: 벽과 범퍼에 튕기는 길이 점선으로 먼저 보인다
    pinballRun(w, { x: e.x, y: e.y }, { color: ARCADE_COLORS.pinball });
    yield pace(w, 4.4);
  }
}

const pinball = {
  hp: 28, r: 40, score: 420, sprite: 'pinball', color: ARCADE_COLORS.pinball,
  dropTable: ['score', 'power'],
  init(e, w, o) {
    setup(e, w, o, { hz: 640, enter: 1.1, stay: 15, bob: 36, guard: true });
    Object.assign(e.data, { pull: 0, kick: 0 });
  },
  update(e, dt, w) {
    e.data.kick = Math.max(0, (e.data.kick ?? 0) - dt);
    hover(e, dt, w, pinballFire);
  }
};

// ── 슬롯머신: 릴이 돌다 하나씩 멈춘다. 멈춘 그림이 곧 공격이다(체리 = 부채꼴, 종 = 고리, 막대 = 십자 띠, 7 = 대박). ──
export const SLOT_SYMBOLS = ['cherry', 'bell', 'bar', 'seven'];
export const SLOT_SPIN = 0.5;
export const SLOT_STOP = 0.32; // 릴이 하나 멈추는 간격

// 칸 높이의 행 번호(0 위, 1 가운데, 2 아래)
const rowOf = (w, y) => clamp(Math.floor(((y + w.bounds.halfH) / (w.bounds.halfH * 2)) * REEL_ROWS), 0, REEL_ROWS - 1);

function* slotFire(e, w) {
  const d = e.data;
  yield 0.35;
  for (let k = 0; ; k++) {
    yield* ready(w);
    // 첫 릴은 플레이어가 서 있는 행을 노린다. 7 은 대박(두 칸이 위험하고 안전한 행은 하나)
    const jackpot = k % 5 === 4;
    const syms = [0, 1, 2].map((i) => {
      if (jackpot) return 3;
      return i === 0 && w.rng() < 0.45 ? rowOf(w, w.player.y) : w.rng.int(0, 2);
    });
    const safeRow = w.rng.int(0, 2);
    d.reels = [null, null, null];
    d.spin = true;
    d.tele = 0;
    yield SLOT_SPIN;
    for (let i = 0; i < 3; i++) {
      d.reels[i] = syms[i];
      d.tele = (i + 1) / 3;
      // 릴이 멈춘 그림의 칸이 그 자리에서 예고된다(칸 안에 그림이 보인다)
      reelCells(w, i, syms[i], { warn: 1.3, color: ARCADE_COLORS.slot, safeRow });
      w.emit('sfx', { name: 'coin' });
      yield SLOT_STOP;
    }
    d.spin = false;
    d.result = syms[2];
    yield* telegraph(e, 0.3);
    yield 1.6;
    yield pace(w, 1.6);
  }
}

const slot = {
  hp: 34, r: 46, score: 480, sprite: 'slot', color: ARCADE_COLORS.slot,
  dropTable: ['score', 'power'],
  init(e, w, o) {
    setup(e, w, o, { hz: 700, enter: 1.1, stay: 15, bob: 30, guard: true });
    Object.assign(e.data, { reels: [null, null, null], spin: false, result: null });
  },
  update(e, dt, w) {
    hover(e, dt, w, slotFire);
  }
};

// ── 티켓 배출기: 종이띠를 길게 뽑는다. 가로로 한 줄, 곧이어 세로로 한 줄(둘이 만나는 곳이 아닌 칸으로). ──
export const TICKET_WARN = 1.3;

function* ticketFire(e, w) {
  const d = e.data;
  yield 0.3;
  for (let k = 0; ; k++) {
    yield* ready(w);
    d.print = 0;
    let t = 0;
    yield (dt) => { d.tele = Math.min(1, (t += dt) / 0.5); d.print = d.tele; return t >= 0.5; };
    d.tele = 0;
    // 종이띠 셋이 구불구불 뽑혀 나와 쌓인다. 띠 끝에서 경품 동전이 한 닢씩 날아온다
    tapeFeed(w, { rows: 3, color: ARCADE_COLORS.ticket });
    yield TICKET_WARN;
    for (let i = 0; i < 3; i++) {
      d.print = 1;
      aimed(w, e, { n: 1, spacing: 0, T: 2.0, kind: 'orb', color: ARCADE_COLORS.ticket, r: 11 });
      yield 0.7;
    }
    d.print = 0;
    yield 1.4;
    yield pace(w, 1.4);
  }
}

const ticket = {
  hp: 20, r: 36, score: 320, sprite: 'ticket', color: ARCADE_COLORS.ticket,
  dropTable: { score: 0.5, power: 0.1 },
  init(e, w, o) {
    setup(e, w, o, { hz: 620, enter: 1.0, stay: 14, bob: 8, guard: true });
    Object.assign(e.data, { print: 0 });
  },
  update(e, dt, w) {
    hover(e, dt, w, ticketFire);
  }
};

export const ARCADE_ENEMIES = { token, stick, pinball, slot, ticket };
