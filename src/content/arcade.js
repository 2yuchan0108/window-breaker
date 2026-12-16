// 스테이지 6 「아케이드」의 몹: 토큰, 조이스틱, 핀볼, 슬롯머신, 티켓 배출기.
// 모두 등장 보호(guard)와 사격 예고(telegraph)를 쓴다. 오락실 부품이라는 주제에서 나온 움직임:
//   토큰 = 던져 올린 동전(앞뒷면), 조이스틱 = 8방향으로만 기울여 쏜다, 핀볼 = 벽에 튕겨 오는 공,
//   슬롯 = 릴이 멈춘 그림이 곧 공격, 티켓 = 길게 뽑은 종이띠가 가로·세로로 놓인다.
import { clamp } from '../core/shared.js';
import { setup, hover, telegraph } from './enemies.js';
import { amount, pace, aimed, ring, zone, predict, shot, flightTime, movingBeam } from './patterns.js';
import { ready } from './network.js';
import { glide } from './display.js';

export const ARCADE_COLORS = { token: '#ffd23f', stick: '#ff5a6e', pinball: '#4de1ff', slot: '#b48cff', ticket: '#8cffd0' };

// ── 토큰: 동전. 플레이어 쪽으로 구른 뒤 던져 올린다. 앞면은 부채꼴, 뒷면은 앞질러 쏘는 직선. ──
function* tokenFire(e, w) {
  const d = e.data;
  yield 0.1 + (clamp(d.fx, -1, 1) + 1) * 0.2;
  for (let k = 0; ; k++) {
    const fx = clamp(w.player.x / (w.bounds.halfW * 0.85) + w.rng.range(-0.5, 0.5), -0.85, 0.85);
    yield* glide(e, w, fx, d.fy, 0.55);
    yield* telegraph(e, 0.4);
    d.flip = 0.5; // 던져 올린 동전이 뒤집힌다
    d.face = k % 2; // 0 앞면(조준 부채꼴), 1 뒷면(앞질러 쏘기)
    if (k % 2 === 0) {
      aimed(w, e, { n: amount(w, 3, 2), spacing: 72, T: 2.1, kind: 'coin', color: ARCADE_COLORS.token, r: 12 });
    } else {
      const at = predict(w, 0.85, 1, 'linear');
      aimed(w, e, { n: amount(w, 2, 2), spacing: 120, T: 1.9, at, kind: 'coin', color: ARCADE_COLORS.token, r: 12 });
    }
    yield pace(w, 1.1);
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

// ── 조이스틱: 8방향으로만 기울인다. 기울인 방향으로 줄지어 쏘고, 곧 옆 방향으로 이어서 기운다. ──
export const STICK_TILT = 0.85; // 기울이고 쏘기까지
const STEP = Math.PI / 4;

function* stickFire(e, w) {
  const d = e.data;
  yield 0.25;
  for (let k = 0; ; k++) {
    const toward = Math.atan2(w.player.y - e.y, w.player.x - e.x);
    let dir = Math.round(toward / STEP);
    const turn = k % 2 ? 1 : -1;
    const dist = Math.max(160, Math.hypot(w.player.x - e.x, w.player.y - e.y));
    for (let s = 0; s < 3; s++) {
      d.dir = dir; // 8방향 번호(스프라이트가 읽는다)
      d.tilt = 0;
      let t = 0;
      yield (dt) => { d.tele = Math.min(1, (t += dt) / STICK_TILT); d.tilt = d.tele; return t >= STICK_TILT; };
      d.tele = 0;
      const a = dir * STEP;
      for (let i = 0; i < amount(w, 4, 3); i++) {
        shot(w, e, e.x + Math.cos(a) * dist, e.y + Math.sin(a) * dist, 2.0 + i * 0.12, { kind: 'orb', color: ARCADE_COLORS.stick, r: 11 });
        yield 0.1;
      }
      dir += turn; // 다음 방향으로 한 칸
    }
    d.tilt = 0;
    yield pace(w, 1.5);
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
    for (let n = 0; n < 2; n++) {
      d.pull = 0;
      let t = 0;
      yield (dt) => { d.pull = Math.min(1, (t += dt) / 0.55); d.tele = d.pull; return t >= 0.55; };
      d.pull = 0;
      d.tele = 0;
      d.kick = 0.25;
      // 두 번째 공은 반대쪽 벽
      const side = n === 0 ? (w.player.x > e.x ? 1 : -1) : (w.player.x > e.x ? -1 : 1);
      const at = predict(w, 0.9, 1, k % 2 ? 'linear' : 'now');
      bankShot(w, e, clamp(at.x, -w.bounds.halfW * 0.9, w.bounds.halfW * 0.9), at.y, 2.3, side, { color: ARCADE_COLORS.pinball });
      yield pace(w, 0.5);
    }
    yield pace(w, 1.4);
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

function* slotFire(e, w) {
  const d = e.data;
  yield 0.35;
  for (let k = 0; ; k++) {
    const sym = k % 5 === 4 ? 3 : w.rng.int(0, 2);
    d.reels = [null, null, null];
    d.spin = true;
    d.tele = 0;
    yield SLOT_SPIN;
    for (let i = 0; i < 3; i++) {
      d.reels[i] = sym;
      d.tele = (i + 1) / 3;
      w.emit('sfx', { name: 'coin' });
      yield SLOT_STOP;
    }
    d.spin = false;
    d.result = sym;
    yield* telegraph(e, 0.3);
    const at = predict(w, 1.0, 1, 'linear');
    if (sym === 0) {
      aimed(w, e, { n: amount(w, 5, 3), spacing: 62, T: 2.1, kind: 'coin', color: ARCADE_COLORS.slot, r: 12 });
    } else if (sym === 1) {
      ring(w, e, { cx: at.x, cy: at.y, R: 150, n: amount(w, 12, 8), gapAt: Math.atan2(w.player.y - at.y, w.player.x - at.x) + w.rng.range(-1, 1), gapW: 1.3, T: 2.3, kind: 'coin', color: ARCADE_COLORS.slot, r: 11 });
    } else if (sym === 2) {
      yield* ready(w);
      movingBeam(w, () => ({ x1: -w.bounds.halfW - 60, y1: at.y, x2: w.bounds.halfW + 60, y2: at.y }), { width: 56, warn: 1.3, active: 0.5, color: ARCADE_COLORS.slot, style: 'ticket' });
      movingBeam(w, () => ({ x1: at.x, y1: -w.bounds.halfH - 60, x2: at.x, y2: w.bounds.halfH + 60 }), { width: 56, warn: 1.5, active: 0.5, color: ARCADE_COLORS.slot, style: 'ticket' });
    } else {
      // 7 7 7: 장판 둘과 고리. 대박이지만 읽을 시간은 길다
      yield* ready(w);
      zone(w, at.x, at.y, 62, { warn: 1.3, color: ARCADE_COLORS.slot });
      zone(w, clamp(at.x + w.rng.sign() * 170, -w.bounds.halfW, w.bounds.halfW), clamp(at.y + w.rng.range(-90, 90), -w.bounds.halfH, w.bounds.halfH), 62, { warn: 1.6, color: ARCADE_COLORS.slot });
      ring(w, e, { cx: w.player.x, cy: w.player.y, R: 170, n: amount(w, 14, 9), gapAt: w.rng.range(0, 6.28), gapW: 1.2, T: 2.5, kind: 'coin', color: ARCADE_COLORS.slot, r: 11 });
    }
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
    const { halfW, halfH } = w.bounds;
    const at = predict(w, 1.0, 1, k % 2 ? 'linear' : 'now');
    d.print = 0;
    let t = 0;
    yield (dt) => { d.tele = Math.min(1, (t += dt) / 0.5); d.print = d.tele; return t >= 0.5; };
    d.tele = 0;
    const horizontal = k % 2 === 0;
    const line = horizontal
      ? { x1: -halfW - 60, y1: clamp(at.y, -halfH * 0.8, halfH * 0.8), x2: halfW + 60, y2: clamp(at.y, -halfH * 0.8, halfH * 0.8) }
      : { x1: clamp(at.x, -halfW * 0.8, halfW * 0.8), y1: -halfH - 60, x2: clamp(at.x, -halfW * 0.8, halfW * 0.8), y2: halfH + 60 };
    movingBeam(w, () => line, { width: 50, warn: TICKET_WARN, active: 0.5, color: ARCADE_COLORS.ticket, style: 'ticket' });
    yield 0.8;
    aimed(w, e, { n: amount(w, 3, 2), spacing: 80, T: 2.0, kind: 'orb', color: ARCADE_COLORS.ticket, r: 11 });
    yield pace(w, 1.6);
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
