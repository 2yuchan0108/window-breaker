// 스테이지 4 「하드웨어」 구역의 몹: 쿨링 팬, 배터리, USB.
import { VIEW, TAU, clamp, lerp } from '../core/shared.js';
import { setup, hover, telegraph } from './enemies.js';
import { amount, pace, aimed, ring, shot, zone } from './patterns.js';

// ── 쿨링 팬: 나선 탄막을 풀고, 예고 뒤 위나 아래 절반에 센 바람을 일으켜 나와 탄을 민다.
//    대신 바람 속에서는 총이 식는다. 부수면 멎는다. ──
export const FAN_WARN = 1.2;
const FAN_WIND = 220;

function* fanFire(e, w) {
  yield 1.0;
  for (;;) {
    // 노린 자리에서 바깥으로 풀려 나가는 나선: 감기는 반대쪽으로 빠져나간다
    const cx = w.player.x;
    const cy = w.player.y;
    const turn = w.rng.sign();
    const from = w.rng.range(0, TAU);
    const n = amount(w, 10);
    for (let i = 0; i < n; i++) {
      const a = from + turn * i * 0.75;
      const R = 30 + i * 18;
      shot(w, e, cx + Math.cos(a) * R, cy + Math.sin(a) * R, 2.2, { color: '#a0e7ff', r: 11 });
      yield 0.09;
    }
    yield pace(w, 2.2);
  }
}

const fan = {
  hp: 36, r: 48, score: 500, sprite: 'fan', color: '#a0e7ff',
  dropTable: ['power', 'score'],
  init(e, w, o) {
    setup(e, w, o, { hz: 680, stay: o.stay ?? 12, bob: 8 });
    // 왼쪽에 있으면 오른쪽으로 분다
    const dir = o.dir ?? ((o.fx ?? 0) <= 0 ? 1 : -1);
    Object.assign(e.data, { wx: dir * FAN_WIND, wy: o.wy ?? 0, warn: FAN_WARN, blowing: false, band: o.band });
  },
  update(e, dt, w) {
    const d = e.data;
    if (!hover(e, dt, w, fanFire)) {
      d.blowing = false;
      return;
    }
    // 바람 예고를 시작할 때 플레이어가 있는 절반을 고른다. 다른 팬이 쓰는 절반은 피한다.
    if (d.band === undefined) {
      const mine = w.player.y < 0 ? -1 : 1;
      const taken = w.enemies.some((o) => o !== e && o.type === 'fan' && !o.dead && o.data.band === mine);
      d.band = taken ? -mine : mine;
    }
    if (d.warn > 0) {
      d.warn = Math.max(0, d.warn - dt);
      if (d.warn === 0) {
        d.blowing = true;
        w.emit('sfx', { name: 'fan' });
      }
    }
  }
};

// ── 배터리: 터지면 주변에 전기 장판. 오래 두면 스스로 방전한다. ──
function discharge(w, e) {
  if (w.state !== 'playing') return;
  // 화면에 보이는 자리 둘레(플레이어 평면)
  const s = VIEW.FOCAL / (VIEW.FOCAL + Math.max(e.z, 0));
  const { halfW, halfH } = w.bounds;
  const x = clamp(e.x * s, -halfW, halfW);
  const y = clamp(e.y * s, -halfH, halfH);
  zone(w, x, y, 80, { warn: 1.1, color: '#ffe066' });
  const base = w.rng.range(0, TAU);
  for (let i = 0; i < 3; i++) {
    const a = base + (i / 3) * TAU;
    zone(w, clamp(x + Math.cos(a) * 150, -halfW, halfW), clamp(y + Math.sin(a) * 110, -halfH, halfH), 52,
      { warn: 1.3, color: '#ffe066' });
  }
  w.emit('sfx', { name: 'zap' });
}

function* batteryFire(e, w) {
  yield w.rng.range(0.3, 0.9);
  for (;;) {
    yield* telegraph(e, 0.4);
    aimed(w, e, { n: 1, T: 2.1, color: '#ffe066', r: 12 });
    yield pace(w, 1.7);
  }
}

const BATTERY_LIFE = 7;

const battery = {
  hp: 16, r: 36, score: 250, sprite: 'battery', color: '#ffe066',
  dropTable: { score: 0.5, power: 0.1 },
  init: (e, w, o) => setup(e, w, o, { hz: 560, stay: 99, bob: 20, guard: true }),
  update(e, dt, w) {
    if (!hover(e, dt, w, batteryFire)) return;
    e.data.charge = Math.min(1, (e.data.charge ?? 0) + dt / BATTERY_LIFE);
    if (e.data.charge < 1) return;
    e.dead = true;
    discharge(w, e);
  },
  onDeath: (e, w) => discharge(w, e)
};

// ── USB: 돌진하지만 한 번에 안 꽂힌다. 뒤집어서 다시, 가끔은 세 번째가 진짜. ──
const STOP_Z = 260;
const FLIP = 0.6;
const TRY = 0.8;
const PLUG = 1.25;

const usb = {
  hp: 18, r: 32, score: 300, sprite: 'usb', color: '#c0c8d8',
  init(e, w, o) {
    setup(e, w, o, { hz: 700, enter: 1.1, stay: 99, bob: 8 });
    e.contactDamage = 0; // 피해는 예고된 장판이 준다
    Object.assign(e.data, { state: 'wait', wait: o.wait ?? 0.7, st: 0, attempt: 0, tries: w.rng() < 0.3 ? 3 : 2, flipped: false });
  },
  update(e, dt, w) {
    const d = e.data;
    if (d.state === 'wait') {
      if (!hover(e, dt, w) || w.state !== 'playing') return;
      d.wait -= dt;
      if (d.wait <= 0) begin(e, w);
      return;
    }
    d.st += dt;
    if (d.state === 'try') {
      // 헛돌진: 닿기 전에 튕겨 나온다
      const u = Math.min(1, d.st / TRY);
      const k = Math.sin(u * Math.PI);
      e.x = lerp(d.fromX, d.tx, k * 0.7);
      e.y = lerp(d.fromY, d.ty, k * 0.7);
      e.z = lerp(d.fromZ, STOP_Z, k);
      if (u >= 1) {
        d.state = 'flip';
        d.st = 0;
        d.flipped = !d.flipped;
        w.emit('sfx', { name: 'usb' });
      }
    } else if (d.state === 'flip') {
      if (d.st >= FLIP) begin(e, w);
    } else {
      const u = d.st / d.dur;
      e.x = lerp(d.fromX, d.tx, Math.min(1, u));
      e.y = lerp(d.fromY, d.ty, Math.min(1, u));
      e.z = u <= 1 ? d.fromZ * (1 - u * u) : -(u - 1) * d.fromZ * 2;
      if (e.z < VIEW.Z_BEHIND) e.dead = true;
    }
  }
};

function begin(e, w) {
  const d = e.data;
  d.attempt++;
  d.st = 0;
  Object.assign(d, { fromX: e.x, fromY: e.y, fromZ: e.z, tx: w.player.x, ty: w.player.y });
  d.state = d.attempt >= d.tries ? 'plug' : 'try';
  if (d.state === 'plug') {
    d.dur = PLUG / w.diff.bulletSpeed;
    zone(w, d.tx, d.ty, 66, { warn: 1.2, active: 0.2, color: '#c0c8d8' });
    w.emit('sfx', { name: 'usb' });
  }
}

export const HARDWARE_ENEMIES = { fan, battery, usb };
