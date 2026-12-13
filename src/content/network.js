// 스테이지 4 「네트워크」 구역의 몹: 스팸, 방화벽, 패킷, 광섬유, 트위터.
import { VIEW, TAU, clamp, lerp } from '../core/shared.js';
import { setup, hover } from './enemies.js';
import { spawnAd, closeAds } from './overlays.js';
import { pace, aimed, farFrom, shot, safeX, safeY, flightTime, noteWall, amount, zone, huntClear } from './patterns.js';

// ── 보스 고유 공격의 연출 도우미 (network/hardware/database 보스 공용) ──
// 다른 장판·벽·쿼리와 겹치지 않을 때까지 기다린다.
export function* ready(w) {
  while (!huntClear(w, 'strike')) yield 0.25;
}
export const asking = (w) => !!(w.query || w.queryPending);
// (fx,fy) 는 이동 영역에 대한 비율
export function moveTo(e, w, fx, fy, z = 700) {
  e.data.override = { x: fx * w.bounds.halfW, y: fy * w.bounds.halfH, z };
}
export const pose = (e, name, t = 0) => { e.data.pose = name ? { name, t: clamp(t, 0, 1) } : null; };
// sec 초 동안 자세를 0→1 로. step(u) 로 같은 박자의 움직임을 얹는다.
export function* acting(e, name, sec, step) {
  let t = 0;
  yield (dt) => {
    t += dt;
    const u = Math.min(1, t / sec);
    pose(e, name, u);
    step?.(u);
    return u >= 1;
  };
  pose(e, null);
}

const AD_EVERY = 2.5;
let serial = 0;

// ── 스팸: 죽을 때까지 바탕화면에 광고창을 뿌린다. 봉투를 열어 광고 조각을 흩고 몸통으로 들이받는다. ──
export const SPAM_DASH = 1.1; // 돌진 예고
function* spamFire(e, w) {
  yield 1.2;
  for (;;) {
    yield* acting(e, 'open', 0.7);
    const n = amount(w, 5, 3);
    const gap = w.rng.int(0, n - 1); // 조각 하나 자리는 비어 있다
    for (let i = 0; i < n; i++) {
      if (i === gap) continue;
      const k = i - (n - 1) / 2;
      shot(w, e, w.player.x + k * 85, w.player.y + Math.abs(k) * 22, 2.1, { kind: 'shard', color: '#ff9ff3', r: 12 });
    }
    yield pace(w, 1.6);
    while (asking(w)) yield 0.25;
    const { x, y } = w.player;
    const from = { x: e.x, y: e.y, z: e.z };
    zone(w, x, y, 58, { warn: SPAM_DASH, active: 0.25, color: '#ff9ff3' });
    // 예고 원으로 내리꽂았다가 튕겨 돌아온다
    let t = 0;
    yield (dt) => {
      t += dt;
      const u = Math.min(1, t / (SPAM_DASH * 2));
      const k = Math.sin(u * Math.PI) ** 2;
      pose(e, 'dash', u);
      e.data.lunge = { x: lerp(from.x, x, k), y: lerp(from.y, y, k), z: lerp(from.z, 130, k) };
      return u >= 1;
    };
    e.data.lunge = null;
    pose(e, null);
    yield pace(w, 1.2);
  }
}

const spam = {
  hp: 30, r: 40, score: 600, sprite: 'spam', color: '#ff9ff3',
  dropTable: ['power', 'score'],
  init(e, w, o) {
    setup(e, w, o, { hz: 700, stay: 999, bob: 30 });
    Object.assign(e.data, { id: `spam-${++serial}`, ad: 1.0 });
  },
  update(e, dt, w) {
    if (!hover(e, dt, w, spamFire) || w.state !== 'playing') return;
    if (e.data.lunge) Object.assign(e, e.data.lunge);
    e.data.ad -= dt;
    if (e.data.ad > 0) return;
    e.data.ad = AD_EVERY;
    spawnAd(w, e.data.id);
  },
  onDeath: (e, w) => closeAds(w, e.data.id)
};

// ── 패킷: 한 회선(물결)을 따라 줄지어 흘러가며, 같은 지점을 지날 때 차례로 쏜다. ──
const CROSS = 6.5;
const PORTS = [-0.55, 0, 0.55]; // 쏘는 지점 (halfW 비율, 진행 방향 기준)

const packet = {
  hp: 6, r: 26, score: 120, sprite: 'packet', color: '#48dbfb',
  dropTable: { score: 0.3, power: 0.06 },
  init(e, w, o) {
    setup(e, w, o);
    Object.assign(e.data, { dir: o.dir ?? 1, t: -(o.wait ?? 0), port: 0 });
    Object.assign(e, { x: -e.data.dir * w.bounds.halfW * 1.3, y: e.data.fy * w.bounds.halfH * 0.8, z: 620 });
  },
  update(e, dt, w) {
    const d = e.data;
    d.t += dt;
    const u = Math.max(0, d.t) / CROSS;
    e.x = d.dir * (u * 2.6 - 1.3) * w.bounds.halfW;
    // 모두 같은 곡선 위를 흐른다
    const bend = Math.sin((e.x / w.bounds.halfW) * Math.PI * 1.4) * w.bounds.halfH * 0.22;
    e.y = clamp(d.fy * w.bounds.halfH * 0.8 + bend, -w.bounds.halfH, w.bounds.halfH);
    if (u >= 1) { e.dead = true; return; }
    if (d.t < 0 || w.state !== 'playing' || d.port >= PORTS.length) return;
    if (d.dir * e.x < PORTS[d.port] * w.bounds.halfW) return;
    d.port++;
    aimed(w, e, { n: 1, T: 1.8, kind: 'needle', color: '#48dbfb', r: 11 });
  }
};

export function spawnPackets(w, { n = 5, fy = 0, dir = 1, gap = 0.45 } = {}) {
  return Array.from({ length: n }, (_, i) =>
    w.spawnEnemy('packet', { x: 0, y: 0, z: VIEW.Z_FAR, fy, dir, wait: i * gap }));
}

// ── 방화벽: 벽의 구멍을 막고 함께 날아온다. 닿기 전에 부수면 구멍이 열린다. ──
const WALL_T = 3.6;
const PASSED_Z = 30;

const firewall = {
  hp: 45, r: 58, score: 800, sprite: 'firewall', color: '#ff6b35',
  dropTable: ['score', 'score'],
  init(e, w, o) {
    e.hp = e.maxHp = Math.round(e.maxHp * w.diff.enemyHp);
    e.contactDamage = 0; // 피해는 함께 오는 벽 탄이 준다
    e.data = { t: 0, flight: o.flight, broken: false };
  },
  update(e, dt, w) {
    if (w.bulletTime <= 0) return;
    const d = e.data;
    d.t += dt;
    e.z = VIEW.Z_FAR * (1 - d.t / d.flight);
    if (e.z <= PASSED_Z) e.dead = true;
  },
  onDeath(e, w) {
    const d = e.data;
    d.broken = true;
    w.emit('fx', { kind: 'gap', x: e.x, y: e.y, z: 0, size: 80, life: Math.max(0.2, d.flight - d.t) });
    w.emit('sfx', { name: 'shatter' });
  }
};

// 구멍이 방화벽으로 막힌 벽 한 장. 부수지 못하면 도착하는 순간 대시로 뚫고 지나간다.
export function firewallWall(w, { color = '#ff9f43' } = {}) {
  const { halfW, halfH } = w.bounds;
  const gx = safeX(w);
  const gy = safeY(w) * 0.7;
  const step = Math.max(86, Math.sqrt((4 * halfW * halfH) / 48));
  const r = clamp(step * 0.4, 30, 42);
  const hole = r + 70;
  const flight = flightTime(w, WALL_T);
  const guard = w.spawnEnemy('firewall', { x: gx, y: gy, z: VIEW.Z_FAR, flight });
  const nx = Math.max(1, Math.round((halfW * 2) / step));
  const ny = Math.max(1, Math.round((halfH * 2) / step));
  const unplug = (b) => { if (guard.data.broken) b.dead = true; };
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= ny; j++) {
      const x = -halfW + (i / nx) * halfW * 2;
      const y = -halfH + (j / ny) * halfH * 2;
      const plug = Math.hypot(x - gx, y - gy) < hole;
      shot(w, farFrom(x, y), x, y, WALL_T, {
        kind: 'ring', r, color: plug ? '#ff6b35' : color, ...(plug && { plug: true, update: unplug })
      });
    }
  }
  noteWall(w, w.t + flight);
  w.emit('sfx', { name: 'warn' });
  return guard;
}

export function* firewalls(w, count) {
  for (let i = 0; i < count; i++) {
    const guard = firewallWall(w);
    let t = 0;
    yield (dt) => (t += dt) >= guard.data.flight + 0.4;
  }
}

// ── 광섬유: 창의 아래나 위에서 들어와 지그재그로 가로지른다. 거의 플레이어 평면에 있다. ──
export const FIBER_Z = 120;
export const FIBER_WARN = 1.0;
const FIBER_SPEED = 430;
const FIBER_SCALE = VIEW.FOCAL / (VIEW.FOCAL + FIBER_Z);

const fiber = {
  hp: 16, r: 32, score: 300, sprite: 'fiber', color: '#00ffc8',
  dropTable: { score: 0.5, power: 0.1 },
  init(e, w, o) {
    e.hp = e.maxHp = Math.round(e.maxHp * w.diff.enemyHp);
    e.contactDamage = 0; // 닿는 판정은 아래에서 직접 한다
    e.invulnerable = true;
    e.data = { path: o.path, warn: FIBER_WARN, dir: o.dir, next: 1 };
    Object.assign(e, { x: o.path[0].x, y: o.path[0].y, z: FIBER_Z });
  },
  update(e, dt, w) {
    const d = e.data;
    if (w.state !== 'playing') return;
    if (d.warn > 0) {
      d.warn -= dt;
      if (d.warn <= 0) {
        d.warn = 0;
        e.invulnerable = false;
        w.emit('sfx', { name: 'dash' });
      }
      return;
    }
    let step = FIBER_SPEED * Math.sqrt(w.diff.bulletSpeed) * dt;
    while (step > 0) {
      const to = d.path[d.next];
      if (!to) { e.dead = true; return; }
      const dist = Math.hypot(to.x - e.x, to.y - e.y);
      if (dist > step) {
        e.x += ((to.x - e.x) / dist) * step;
        e.y += ((to.y - e.y) / dist) * step;
        break;
      }
      e.x = to.x;
      e.y = to.y;
      step -= dist;
      d.next++;
      // 꺾일 때마다 한 발
      if (d.next % 2 === 0 && Math.abs(e.y) < w.bounds.halfH) {
        aimed(w, { x: e.x, y: e.y, z: 700 }, { n: 1, T: 1.8, kind: 'needle', color: '#00ffc8', r: 11 });
      }
    }
    // 화면에 보이는 위치끼리 비교해 판정한다(원근 때문에 월드 좌표와 어긋난다)
    const p = w.player;
    const camX = p.x * VIEW.CAM_FOLLOW;
    const camY = p.y * VIEW.CAM_FOLLOW;
    const dx = (e.x - camX) * FIBER_SCALE - (p.x - camX);
    const dy = (e.y - camY) * FIBER_SCALE - (p.y - camY);
    if (Math.hypot(dx, dy) < e.r * FIBER_SCALE * 0.8 + p.hitR) w.damagePlayer(1, 'fiber');
  }
};

// dir 'up' = 아래에서 들어와 위로. rect(월드 이동 영역)를 주면 그 안에서만 지그재그.
export function spawnFiber(w, { dir = 'up', offset = 0, rect = null } = {}) {
  const p = w.player;
  const { halfW, halfH } = w.bounds;
  const area = rect ?? { x0: -halfW, x1: halfW, y0: -halfH, y1: halfH };
  const amp = Math.min(105, (area.x1 - area.x0) * 0.3);
  const cx = clamp(p.x + offset, area.x0 + amp, Math.max(area.x0 + amp, area.x1 - amp));
  // 한 마디의 한가운데(x = cx)가 지금 플레이어 높이를 지나도록 꺾는 점을 놓는다
  const STEP = 125;
  const up = dir === 'up' ? -1 : 1;
  const mid = clamp(p.y, area.y0, area.y1);
  const before = Math.ceil(((up < 0 ? area.y1 + 70 - mid : mid - (area.y0 - 70))) / STEP - 0.5);
  const after = Math.ceil(((up < 0 ? mid - (area.y0 - 70) : area.y1 + 70 - mid)) / STEP - 0.5);
  const side = w.rng.sign();
  const camX = p.x * VIEW.CAM_FOLLOW;
  const camY = p.y * VIEW.CAM_FOLLOW;
  // 보이는 자리가 (x, y) 가 되도록 z=FIBER_Z 의 좌표로 바꾼다
  const path = Array.from({ length: before + after + 2 }, (_, i) => {
    const x = cx + (i % 2 ? amp : -amp) * side;
    const y = mid + up * (i - before - 0.5) * STEP;
    return { x: (x - camX) / FIBER_SCALE + camX, y: (y - camY) / FIBER_SCALE + camY };
  });
  w.emit('sfx', { name: 'warn' });
  return w.spawnEnemy('fiber', { x: path[0].x, y: path[0].y, z: FIBER_Z, path, dir });
}

// ── 트위터: 군집을 이루다가 한 마리씩 돌격한다. 따돌릴 수 없고, 조준해서 쏘아 없애야 한다. ──
// 정면(내 사선)으로 오면 겨누지 않아도 맞으므로, 옆구리로 돌아 들어와 마지막에 덮친다.
export const FLOCK_WAIT = 2.2;
export const CHARGE_TIME = 1.35;
const POUNCE = 0.1;
const HOLD_Z = 120;
const FLANK = 200;

const bird = {
  hp: 1, r: 28, score: 90, sprite: 'bird', color: '#4fc3f7',
  dropTable: { score: 0.15 },
  init(e, w, o) {
    e.contactDamage = 0;
    e.data = {
      state: 'flock', t: 0, at: o.at, ct: 0, pounce: 0, hx: o.hx, hy: o.hy, hz: o.hz,
      side: Math.sign(o.hx) || 1, drop: o.drop ?? -50, phase: w.rng.range(0, TAU)
    };
    Object.assign(e, { x: o.hx, y: o.hy, z: VIEW.Z_FAR });
  },
  update(e, dt, w) {
    const d = e.data;
    if (w.state !== 'playing') return;
    d.t += dt;
    if (d.state === 'flock') {
      const a = d.t * 2.2 + d.phase;
      e.x = d.hx + Math.sin(a) * 28;
      e.y = d.hy + Math.cos(a * 1.3) * 20;
      e.z = lerp(VIEW.Z_FAR, d.hz, Math.min(1, d.t / 1.0));
      if (d.t >= d.at) {
        Object.assign(d, { state: 'charge', fx: e.x, fy: e.y, fz: e.z });
        e.color = '#ff5c7a';
        w.emit('sfx', { name: 'dash' });
      }
      return;
    }
    const p = w.player;
    // 옆구리 자리. 화면 밖이 되면 반대쪽으로.
    if (Math.abs(p.x + d.side * FLANK) > w.bounds.halfW) d.side = -Math.sign(p.x || 1);
    const gx = p.x + d.side * FLANK;
    const gy = clamp(p.y + d.drop, -w.bounds.halfH, w.bounds.halfH);
    d.ct += dt;
    // 무적인 동안에는 코앞(z=120)에서 기다렸다가 덮친다
    if (d.ct >= CHARGE_TIME && p.invuln <= 0) d.pounce += dt;
    else d.pounce = 0;
    const u = Math.min(1, d.ct / CHARGE_TIME);
    const v = d.pounce / POUNCE;
    e.x = lerp(lerp(d.fx, gx, u), p.x, Math.min(1, v));
    e.y = lerp(lerp(d.fy, gy, u), p.y, Math.min(1, v));
    e.z = lerp(lerp(d.fz, HOLD_Z, u), 0, Math.min(1, v));
    if (v >= 1) {
      e.dead = true;
      w.damagePlayer(1, 'bird');
      w.emit('fx', { kind: 'spark', x: e.x, y: e.y, z: 0, color: '#ff5c7a' });
    }
  }
};

// 군집 하나. 돌격 순서는 한쪽에서 다른 쪽으로 훑어 조준을 이어 갈 수 있게 한다.
export function spawnFlock(w, { share = 1 } = {}) {
  const n = Math.max(4, Math.round(w.diff.flock * share));
  const { halfW, halfH } = w.bounds;
  const dir = w.rng.sign();
  w.emit('banner', { title: '트위터 군집', subtitle: '돌격은 피할 수 없다. 하나씩 쏘아 떨어뜨려라', duration: FLOCK_WAIT, style: 'warning' });
  w.emit('sfx', { name: 'warn' });
  return Array.from({ length: n }, (_, i) => w.spawnEnemy('bird', {
    x: 0, y: 0, z: VIEW.Z_FAR,
    hx: dir * ((i / (n - 1)) * 1.5 - 0.75) * halfW,
    hy: (-0.5 + (i % 3) * 0.22) * halfH,
    hz: 620 + (i % 2) * 90,
    drop: [-110, -30, 50][i % 3],
    at: FLOCK_WAIT + i * w.diff.flockGap
  }));
}

// 군집이 모두 사라질 때까지 기다린다.
export function* flock(w, opt) {
  const birds = spawnFlock(w, opt);
  yield () => birds.every((e) => e.dead);
  yield 0.8;
}

export const NETWORK_ENEMIES = { spam, firewall, packet, fiber, bird };
