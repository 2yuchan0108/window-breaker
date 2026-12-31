// 탄막/장판 패턴 모음.
// 탄은 "출발점에서 T초 뒤 플레이어 평면의 (tx,ty)에 도착"으로 정의한다.
// 그래서 접근 시간(=반응 시간)이 항상 보장되고, 착탄 모양으로 틈을 설계할 수 있다.
// 엔진은 b.age 를 먼저 올리고 update 를 부른 뒤 속도를 적분한다.
import { VIEW, TAU, clamp, lerp } from '../core/shared.js';
import { createScript } from './script.js';

export const flightTime = (w, T) => T / w.diff.bulletSpeed;
// w.thin: 구역별로 탄을 덜어내는 배율 (effects.js 가 정한다)
export const amount = (w, n, min = 1) => Math.max(min, Math.round(n * w.diff.density * (w.thin ?? 1)));
export const pace = (w, sec) => sec / Math.pow(w.diff.density, 0.25) / Math.pow(w.thin ?? 1, 0.7); // 발사 간격
export const farFrom = (x = 0, y = 0) => ({ x, y, z: VIEW.Z_FAR });

// 창이 560×480 까지 줄어도 닿을 수 있는 중앙 영역(틈 위치용).
export const safeHalfW = (w) => Math.max(40, Math.min(w.bounds.halfW - 80, 170));
export const safeHalfH = (w) => Math.max(40, Math.min(w.bounds.halfH - 80, 120));
export const safeX = (w) => w.rng.range(-safeHalfW(w), safeHalfW(w));
export const safeY = (w) => w.rng.range(-safeHalfH(w), safeHalfH(w));

export function shot(w, from, tx, ty, T, opt = {}) {
  const t = flightTime(w, T);
  return w.spawnBullet({
    x: from.x, y: from.y, z: from.z,
    vx: (tx - from.x) / t, vy: (ty - from.y) / t, vz: -from.z / t,
    r: 10, ...opt
  });
}

// 조준 산탄: 플레이어 위치를 중심으로 spacing 간격의 부채꼴.
export function aimed(w, from, { n = 3, spacing = 60, T = 2.0, at = null, ...opt } = {}) {
  const { x: tx, y: ty } = at ?? w.player; // at: 노릴 지점(없으면 지금 플레이어 자리). predict() 의 결과를 주면 앞질러 쏜다
  let px = -(ty - from.y);
  let py = tx - from.x;
  const len = Math.hypot(px, py);
  if (len < 1) { px = 1; py = 0; } else { px /= len; py /= len; }
  for (let i = 0; i < n; i++) {
    const k = (i - (n - 1) / 2) * spacing;
    shot(w, from, tx + px * k, ty + py * k, T, opt);
  }
}

const angleDiff = (a, b) => Math.abs(((((a - b) % TAU) + TAU * 1.5) % TAU) - TAU / 2);

// 원형 링. gapAt/gapW(라디안)를 주면 그 방향을 비운다.
export function ring(w, from, { cx = 0, cy = 0, R = 180, n = 24, T = 2.4, rot = 0, gapAt = null, gapW = 0.9, ...opt } = {}) {
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    if (gapAt !== null && angleDiff(a, gapAt) < gapW / 2) continue;
    shot(w, from, cx + Math.cos(a) * R, cy + Math.sin(a) * R, T, opt);
  }
}

// 꽃 모양 (장미 곡선).
export function flower(w, from, { cx = 0, cy = 0, R = 240, petals = 5, n = 40, rot = 0, T = 2.6, ...opt } = {}) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const rr = R * (0.4 + 0.6 * Math.abs(Math.cos((a * petals) / 2)));
    shot(w, from, cx + Math.cos(a + rot) * rr, cy + Math.sin(a + rot) * rr, T, opt);
  }
}

// 나선의 한 박자: arms 갈래의 바퀴살. 연속 호출하며 rot 을 늘리면 회전 나선이 된다.
export function spokes(w, from, { cx = 0, cy = 0, arms = 4, radii = [90, 180, 270], rot = 0, twist = 0.18, T = 2.4, ...opt } = {}) {
  for (let k = 0; k < arms; k++) {
    radii.forEach((R, j) => {
      const a = rot + (k / arms) * TAU + j * twist;
      shot(w, from, cx + Math.cos(a) * R, cy + Math.sin(a) * R, T, opt);
    });
  }
}

const WALL_MAX = 54;

// 틈이 있는 벽. 크고 드문 탄이 통째로 밀려온다. 점선 원으로 표시되는 큰 틈이 정답.
export function wall(w, { gapX = 0, gapY = 0, gapR = 120, T = 2.8, filter = null, ...opt } = {}) {
  const { halfW, halfH } = w.bounds;
  // 창 크기와 무관하게 한 장이 WALL_MAX 발 안팎
  const step = Math.max(80, Math.sqrt((4 * halfW * halfH) / (WALL_MAX * Math.sqrt(w.diff.density))));
  const r = clamp(step * 0.4, 30, 42);
  const hole = Math.max(gapR / Math.pow(w.diff.density, 0.3), r + 62);
  const nx = Math.max(1, Math.round((halfW * 2) / step));
  const ny = Math.max(1, Math.round((halfH * 2) / step));
  noteWall(w, w.t + flightTime(w, T));
  // 틈은 다른 탄이나 보스에 가려지기 쉬우므로 통과 지점을 도착할 때까지 표시한다
  w.emit('fx', { kind: 'gap', x: gapX, y: gapY, z: 0, size: hole - r * 0.35, life: flightTime(w, T) });
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= ny; j++) {
      const x = -halfW + (i / nx) * halfW * 2;
      const y = -halfH + (j / ny) * halfH * 2;
      if (Math.hypot(x - gapX, y - gapY) < hole) continue;
      if (filter && !filter(x, y)) continue;
      shot(w, farFrom(x, y), x, y, T, { kind: 'ring', r, ...opt });
    }
  }
}

// 격자(체커보드). parity 0/1 을 번갈아 쏘면 칸을 옮겨 다녀야 한다.
export function lattice(w, { parity = 0, cell = 170, T = 2.6, ...opt } = {}) {
  const { halfW, halfH } = w.bounds;
  const nx = Math.ceil(halfW / cell);
  const ny = Math.ceil(halfH / cell);
  for (let i = -nx; i <= nx; i++) {
    for (let j = -ny; j <= ny; j++) {
      if (((i + j) & 1) !== parity) continue;
      const x = i * cell;
      const y = j * cell;
      if (Math.abs(x) > halfW + 20 || Math.abs(y) > halfH + 20) continue;
      shot(w, farFrom(x * 0.4, y * 0.4), x, y, T, { kind: 'ring', r: 30, ...opt });
    }
  }
}

// 휘는 탄은 착탄 STRAIGHT 초 전부터 반드시 직선이 된다.
// 착탄 마커가 현재 속도를 직선으로 늘려 그리므로, 이래야 마커가 거짓말하지 않는다.
const STRAIGHT = 0.85;
const bendEnd = (t) => Math.max(0.3, 1 - STRAIGHT / t);

// 휘어지는 탄: 옆으로 약 (ax,ay) 만큼 벌어졌다가 대각선으로 파고든다.
export function curve(w, from, tx, ty, { ax = 0, ay = 0, T = 2.4, ...opt } = {}) {
  const t = flightTime(w, T);
  const s = { x: from.x, y: from.y, z: from.z };
  const uL = bendEnd(t);
  // f(u): uL 까지는 포물선, 그 뒤는 (1-u) 에 비례(=직선). 두 구간의 기울기가 이어진다.
  const peak = (((2 - uL) * uL) / 2);
  const fAt = (u) => ((2 - uL) * u) / uL - (u * u) / (uL * uL);
  const c = 1 / fAt(peak);
  return w.spawnBullet({
    x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: -s.z / t, r: 10, kind: 'needle', ...opt,
    update(b, dt) {
      if (b.age - dt >= t) return;
      const u = Math.min(1, b.age / t);
      const bulge = c * (u < uL ? fAt(u) : 1 - u);
      b.vx = (lerp(s.x, tx, u) + ax * bulge - b.x) / dt;
      b.vy = (lerp(s.y, ty, u) + ay * bulge - b.y) / dt;
    }
  });
}

// 소용돌이: (cx,cy) 둘레를 돌다가 반경 R 의 착탄점으로 곧게 풀려나간다.
export function swirl(w, from, { cx = 0, cy = 0, R = 180, angle = 0, turn = 3, T = 2.8, ...opt } = {}) {
  const t = flightTime(w, T);
  const s = { x: from.x, y: from.y, z: from.z };
  const uL = bendEnd(t);
  let free = false;
  return w.spawnBullet({
    x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: -s.z / t, r: 10, ...opt,
    update(b, dt) {
      if (free) return;
      const u = b.age / t;
      if (u >= uL) {
        free = true;
        const left = Math.max(dt, t - b.age + dt);
        b.vx = (cx + Math.cos(angle) * R - b.x) / left;
        b.vy = (cy + Math.sin(angle) * R - b.y) / left;
        return;
      }
      const a = angle + turn * (1 - u / uL);
      const rr = R * (0.25 + 0.75 * u) * Math.min(1, u * 4);
      b.vx = (lerp(s.x, cx, u) + Math.cos(a) * rr - b.x) / dt;
      b.vy = (lerp(s.y, cy, u) + Math.sin(a) * rr - b.y) / dt;
    }
  });
}

// 멈췄다가 재조준하는 탄.
export function retarget(w, from, mx, my, { T1 = 1.1, pause = 0.7, T2 = 1.7, zStop = 640, color = '#ffd166', ...opt } = {}) {
  // 멈추기 전에는 착탄 마커(0.7초 전부터)가 뜨지 않을 만큼 느리게 다가온다
  const t1 = Math.max(flightTime(w, T1), (0.75 * (from.z - zStop)) / zStop);
  return w.spawnBullet({
    x: from.x, y: from.y, z: from.z,
    vx: (mx - from.x) / t1, vy: (my - from.y) / t1, vz: -(from.z - zStop) / t1,
    r: 10, kind: 'star', color, data: { stage: 0 }, ...opt,
    update(b, dt, world) {
      const d = b.data;
      if (d.stage === 0 && b.age >= t1) {
        d.stage = 1;
        b.vx = b.vy = b.vz = 0;
        b.color = '#ffffff';
      } else if (d.stage === 1 && b.age >= t1 + pause) {
        d.stage = 2;
        const t2 = flightTime(world, T2);
        b.vx = (world.player.x - b.x) / t2;
        b.vy = (world.player.y - b.y) / t2;
        b.vz = -b.z / t2;
        b.color = '#ff7b00';
      }
    }
  });
}

// 분열탄: zSplit 에서 터져 착탄점 둘레 R 의 고리로 퍼진다(가운데는 안전).
export function splitShot(w, from, tx, ty, { T = 2.8, zSplit = 800, n = 8, R = 90, color = '#c77dff', childColor = '#e0aaff' } = {}) {
  const t = flightTime(w, T);
  const kids = amount(w, n, 5);
  const burstZ = Math.min(zSplit, from.z * 0.6); // 출발점이 가까우면 더 앞에서 터진다
  return w.spawnBullet({
    x: from.x, y: from.y, z: from.z,
    vx: (tx - from.x) / t, vy: (ty - from.y) / t, vz: -from.z / t,
    r: 18, kind: 'big', color,
    update(b, dt, world) {
      if (b.z > burstZ) return;
      b.dead = true;
      const left = Math.max(0.8, -b.z / b.vz);
      for (let i = 0; i < kids; i++) {
        const a = (i / kids) * TAU;
        world.spawnBullet({
          x: b.x, y: b.y, z: b.z,
          vx: (tx + Math.cos(a) * R - b.x) / left,
          vy: (ty + Math.sin(a) * R - b.y) / left,
          vz: -b.z / left, r: 9, kind: 'shard', color: childColor
        });
      }
      world.emit('fx', { kind: 'spark', x: b.x, y: b.y, z: b.z, color });
    }
  });
}

// 평면에 내려앉아 hold 초 동안 남는 기뢰탄.
export function floorMine(w, from, tx, ty, { T = 2.4, hold = 2.5, color = '#ff9f1c', r = 18 } = {}) {
  const t = flightTime(w, T);
  return w.spawnBullet({
    x: from.x, y: from.y, z: from.z,
    vx: (tx - from.x) / t, vy: (ty - from.y) / t, vz: -from.z / t,
    r, kind: 'mine', color, life: t + hold,
    update(b, dt) {
      if (b.vz < 0 && b.z + b.vz * dt <= 0.5) {
        b.vz = -b.z / dt;
        b.vx = (tx - b.x) / dt;
        b.vy = (ty - b.y) / dt;
      } else if (b.z <= 0.5) {
        b.z = 0;
        b.vx = b.vy = b.vz = 0;
      }
    }
  });
}

// ── 추적 공격 ──
// 플레이어의 움직임(속도와 선회)을 기록해 두고 조금 뒤의 위치를 읽는다.
const motion = new WeakMap();
const walls = new WeakMap();

export function trackMotion(w, dt) {
  const p = w.player;
  const vx = p.vx || 0;
  const vy = p.vy || 0;
  let m = motion.get(w);
  if (!m) motion.set(w, (m = { vx, vy, turn: 0 }));
  let rate = 0;
  if (Math.hypot(vx, vy) > 60 && Math.hypot(m.vx, m.vy) > 60) {
    rate = Math.atan2(m.vx * vy - m.vy * vx, m.vx * vx + m.vy * vy) / dt;
    if (Math.abs(rate) > 8) rate = 0; // 급반전은 선회로 보지 않는다
  }
  m.turn += (rate - m.turn) * Math.min(1, dt * 5);
  m.vx = vx;
  m.vy = vy;
}

// tau 초 뒤 예상 위치.
// mode: 'curve' = 선회까지 읽기, 'linear' = 직선 연장, 'now' = 지금 위치. lead 는 앞서 읽는 비율.
export const AIM_MODES = ['curve', 'now', 'curve', 'linear'];
export function predict(w, tau, lead = 1, mode = 'curve') {
  if (mode === 'now') lead = 0;
  const p = w.player;
  let vx = p.vx || 0;
  let vy = p.vy || 0;
  const speed = Math.hypot(vx, vy);
  if (speed > 470) { vx *= 470 / speed; vy *= 470 / speed; }
  const o = mode === 'curve' ? clamp(motion.get(w)?.turn ?? 0, -3, 3) : 0;
  let dx = vx * tau;
  let dy = vy * tau;
  if (Math.abs(o) > 0.2) {
    const sn = Math.sin(o * tau) / o;
    const cs = (1 - Math.cos(o * tau)) / o;
    dx = vx * sn - vy * cs;
    dy = vx * cs + vy * sn;
  }
  const { halfW, halfH } = w.bounds;
  return { x: clamp(p.x + dx * lead, -halfW, halfW), y: clamp(p.y + dy * lead, -halfH, halfH) };
}

// 유도탄: 연두색 별인 동안은 따라오고(via 가 있으면 그 지점으로 벌어지고),
// z≈560 에서 붉게 바뀌며 궤도를 확정한 뒤에는 끝까지 직선이다.
const HOMING_TIME = 1.3;
export function lockShot(w, from, { dx = 0, dy = 0, lead = 1, mode = 'curve', via = null, T1 = HOMING_TIME, r = 19 } = {}) {
  const t1 = flightTime(w, T1);
  const z0 = clamp(from.z, 450, 1000);
  const zLock = Math.min(560, z0 * 0.8);
  const sx = from.x;
  const sy = from.y;
  let locked = false;
  return w.spawnBullet({
    x: sx, y: sy, z: z0, vx: 0, vy: 0, vz: -(z0 - zLock) / t1, r, kind: 'star', color: '#8dff4a',
    update(b, dt, world) {
      if (locked) return;
      if (b.age >= t1) {
        locked = true;
        const tau = world.diff.lockTime;
        const aim = predict(world, tau, lead, mode);
        b.vx = (aim.x + dx - b.x) / tau;
        b.vy = (aim.y + dy - b.y) / tau;
        b.vz = -b.z / tau;
        b.color = '#ff2b4e';
        b.kind = 'orb';
        return;
      }
      const u = b.age / t1;
      const k = via ? Math.sin((u * Math.PI) / 2) : u * u;
      const goal = via ?? { x: world.player.x + dx, y: world.player.y + dy };
      b.vx = (lerp(sx, goal.x, k) - b.x) / dt;
      b.vy = (lerp(sy, goal.y, k) - b.y) / dt;
    }
  });
}

const spread = (w, from, offsets, opt) => {
  for (const [dx, dy] of offsets) lockShot(w, from, { dx, dy, ...opt });
};
const circle = (n, R) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * TAU) * R, Math.sin((i / n) * TAU) * R]);
// 난이도별 값
const pick = (w, easy, normal, hard) => (w.diff.density < 0.9 ? easy : w.diff.density > 1.1 ? hard : normal);
// 이동 방향(멈춰 있으면 무작위 방향)
function heading(w) {
  const { vx = 0, vy = 0 } = w.player;
  const len = Math.hypot(vx, vy);
  if (len > 60) return [vx / len, vy / len];
  const a = w.rng.range(0, TAU);
  return [Math.cos(a), Math.sin(a)];
}

export const HUNTS = {
  // 그물: 노린 자리를 덮는 작은 다발. 통째로 벗어나야 한다.
  cage(w, from, mode) {
    spread(w, from, [[0, 0], ...circle(pick(w, 4, 5, 7), pick(w, 40, 42, 48))], { mode });
  },
  // 길목: 이동 방향을 따라 늘어선 줄
  line(w, from, mode) {
    const [hx, hy] = heading(w);
    const n = pick(w, 3, 4, 6);
    spread(w, from, Array.from({ length: n }, (_, i) => {
      const k = (i - (n - 1) / 2) * 40;
      return [hx * k, hy * k];
    }), { mode });
  },
  // 퇴로 차단: 앞길을 가로막는 줄 + 노린 자리 한 발
  cut(w, from, mode) {
    const [hx, hy] = heading(w);
    const n = pick(w, 2, 3, 5);
    spread(w, from, Array.from({ length: n }, (_, i) => {
      const k = (i - (n - 1) / 2) * 44;
      return [hx * 55 - hy * k, hy * 55 + hx * k];
    }), { mode });
    spread(w, from, [[0, 0]], { mode: 'now' });
  },
  // 집게: 좌우 가장자리로 크게 벌어졌다가 대각선으로 파고든다
  pincer(w, from, mode) {
    const { halfW } = w.bounds;
    const n = pick(w, 1, 2, 3);
    for (const side of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const k = i - (n - 1) / 2;
        lockShot(w, from, {
          via: { x: side * halfW * 1.15, y: w.player.y + k * 110 }, dx: side * 24, dy: k * 42, mode
        });
      }
    }
  },
  // 조준 연사: 한 발씩 이어서 따라온다. 계속 움직여야 한다.
  *stream(w, from) {
    const n = pick(w, 3, 5, 7);
    for (let i = 0; i < n; i++) {
      lockShot(w, from(), { mode: AIM_MODES[i % AIM_MODES.length], T1: 1.2 });
      yield 0.2;
    }
  },
  // 저격: 처음부터 직선인 빠른 바늘 몇 발
  snipe(w, from, mode) {
    const T = 1.7;
    const aim = predict(w, 0.8, 1, mode);
    const n = pick(w, 2, 3, 4);
    for (let i = 0; i < n; i++) {
      shot(w, from, aim.x + (i - (n - 1) / 2) * 46, aim.y, T, { kind: 'needle', r: 15, color: '#ffffff' });
    }
  },
  // 포격: 노린 자리에 예고 원
  strike(w, from, mode) {
    const aim = predict(w, 0.9, 1, mode);
    zone(w, aim.x, aim.y, pick(w, 64, 74, 82), { warn: 1.3, active: 0.25, color: '#ff2b4e' });
  },
  // 관통 레이저: 노린 자리를 이동 방향에 수직으로 긋는다
  rail(w, from, mode) {
    const aim = predict(w, 0.95, 1, mode);
    const [hx, hy] = heading(w);
    crossBeam(w, aim.x, aim.y, Math.atan2(hx, -hy), { width: pick(w, 40, 48, 56), warn: 1.3, active: 0.25 });
  },
  // 몰이: 가려는 쪽을 장판으로 막고 지금 자리를 저격
  pin(w, from) {
    const [hx] = heading(w);
    vBeam(w, w.player.x + (hx >= 0 ? 125 : -125), { width: 140, warn: 1.3, active: 0.5, color: '#ffbe0b' });
    HUNTS.snipe(w, from, 'now');
  }
};
const HAZARD_HUNTS = new Set(['strike', 'rail', 'pin']);

export function noteWall(w, arrival) {
  const list = (walls.get(w) ?? []).filter((t) => t > w.t - 1);
  list.push(arrival);
  walls.set(w, list);
}

// 벽이나 넓은 장판과 동시에 도착하면 피할 수 없게 되므로 그런 때는 쏘지 않는다.
export function huntClear(w, type = 'cage') {
  // 쿼리를 읽는 동안에는 새로 조준하는 공격을 쉰다. 이미 날아오는 탄은 그대로다.
  if (w.query || w.queryPending) return false;
  // 트위터가 돌격하는 동안에는 조준해서 쏘아 막는 데 집중할 수 있게 다른 추적을 쉰다.
  if (w.enemies?.some((e) => e.type === 'bird' && !e.dead && e.data.state === 'charge')) return false;
  const hazard = HAZARD_HUNTS.has(type);
  const arrive = w.t + (hazard ? 1.35 : type === 'snipe' ? flightTime(w, 1.7) : flightTime(w, HOMING_TIME) + w.diff.lockTime);
  // 추적 장판은 다른 장판이 없을 때만 (겹치면 갇힌다)
  if (hazard && (w.hazards.some((h) => !h.floor && !h.dead) || w.query || w.queryPending)) return false;
  if ((walls.get(w) ?? []).some((t) => Math.abs(t - arrive - 0.3) < 0.9)) return false;
  return !w.hazards.some((h) => (h.width > 90 || h.r > 90) && Math.abs(w.t + h.warn - h.age - arrive - 0.3) < 0.8);
}

// 추적 공격을 번갈아 실행하는 층. source() 는 발사 지점. 조준 방식도 돌려 가며 쓴다.
export function* huntLoop(w, source, types, { every = 1, delay = 1.2 } = {}) {
  yield delay;
  for (let i = 0; ; i++) {
    const type = types[i % types.length];
    while (!huntClear(w, type)) yield 0.25;
    if (type === 'stream') yield* HUNTS.stream(w, source);
    else HUNTS[type](w, source(), AIM_MODES[(i + Math.floor(i / types.length)) % AIM_MODES.length]);
    yield (w.diff.hunt * every) / (w.thin ?? 1);
  }
}
// 조준 압박: 짧은 연사 세 번 → 휴식. 부채꼴과 작은 고리를 번갈아, 조준 방식도 섞는다.
export function* pressureLoop(w, source, { cycle = 1.4, delay = 0.8, color = '#ff9ebb' } = {}) {
  yield delay;
  for (let i = 0; ; i++) {
    while (!huntClear(w, 'snipe')) yield 0.25;
    const ringShape = i % 3 === 2;
    const T = w.rng.range(1.8, 2.6); // 도착 박자는 매번 다르게
    for (let k = 0; k < 3; k++) {
      const from = source();
      // 압박탄은 지금 위치와 직선 예측만 쓴다(선회 읽기는 유도탄의 몫)
      const aim = predict(w, 0.75, 1, (i + k) % 2 ? 'linear' : 'now');
      if (ringShape) {
        ring(w, from, { cx: aim.x, cy: aim.y, R: 62, n: amount(w, 4, 3), rot: k * 0.6, T, color, r: 13 });
      } else {
        const n = amount(w, 4, 2);
        for (let j = 0; j < n; j++) {
          shot(w, from, aim.x + (j - (n - 1) / 2) * 68, aim.y + (k - 1) * 26, T, { color, r: 13 });
        }
      }
      yield 0.2;
    }
    yield Math.max(0.2, pace(w, cycle) - 0.6);
  }
}
export const pressure = (opt = {}) => (w, e) => pressureLoop(w, () => muzzle(e), { ...opt, cycle: (opt.cycle ?? 1.4) * gapOf(e, 'aim') });

const muzzle = (e) => ({ x: e.x, y: e.y, z: Math.max(e.z, 750) }); // 돌진 중에도 코앞에서 쏘지 않는다
export const hunter = (types, opt = {}) => (w, e) => huntLoop(w, () => muzzle(e), types, { ...opt, every: (opt.every ?? 1) * gapOf(e, 'hunt') });

// 최종 스테이지의 추적 층. 간격에 난이도별 heat 를 곱하고, 예고 장판(strike/rail) 층을 따로 얹는다.
export const heated = (w, every) => every * (w.diff.heat ?? 1);
export const fierce = (types, { every = 1, delay } = {}) => (w, e) =>
  huntLoop(w, () => muzzle(e), types, { every: heated(w, every * gapOf(e, 'hunt')), delay });
// 보스 공통 층 한 벌: 조준 압박(aim 초 주기) + 추적 공격(hunt 초 간격). 보스마다 색·주기·종류만 다르다.
export const bossLayers = (color, { aim, hunt, types = ['cage', 'snipe', 'cut'], delay = 2.5 }) => [
  pressure({ cycle: aim, color }),
  fierce(types, { every: hunt, delay })
];
export const ZONERS = ['strike', 'rail'];

// e.data[flag] 가 참인 동안에는 층을 멈춘다(창 분할, 버퍼링 등).
export const gated = (flag, factory) => (w, e) => {
  const inner = createScript(factory(w, e));
  return (function* () {
    yield (dt) => {
      if (!e.data[flag]) inner.update(dt);
      return false;
    };
  })();
};

// 배경 고리: 플레이어를 둘러싸되 틈이 돌아간다. 탄 수는 적고 계속 자리를 옮기게 만든다.
export function* haloLoop(w, source, { every = 1.6, R = 140, n = 12, delay = 1.5, color = '#ffd166' } = {}) {
  yield delay;
  let gap = w.rng.range(0, TAU);
  for (let i = 0; ; i++) {
    while (!huntClear(w, 'snipe')) yield 0.25;
    ring(w, source(), { cx: w.player.x, cy: w.player.y, R: R + (i % 2) * 60, n: amount(w, n), gapAt: gap, gapW: 1.1, T: 2.6, color, r: 11 });
    gap += 1.1;
    yield pace(w, every);
  }
}
export const halo = (opt) => (w, e) => haloLoop(w, () => muzzle(e), opt);

// ── 장판 / 레이저 (플레이어 평면). 선 레이저의 발사음은 엔진이 낸다. ──
export const warnTime = (w, warn) => warn / Math.sqrt(w.diff.bulletSpeed);

function hazard(w, o) {
  // 쿼리가 떠 있는(곧 뜨는) 동안에는 안전한 칸을 가리지 않도록 다른 장판을 만들지 않는다
  if (w.query || w.queryPending) return null;
  let fired = false;
  w.emit('sfx', { name: 'warn' });
  return w.spawnHazard({
    damage: 1, color: '#ff3366', ...o,
    warn: warnTime(w, o.warn),
    update(h, dt, world) {
      if (fired || h.age < h.warn) return;
      fired = true;
      world.emit('shake', { power: 4, duration: 0.2 });
    }
  });
}

export function zone(w, x, y, r, { warn = 1.2, active = 0.35, color } = {}) {
  return hazard(w, { shape: 'circle', x, y, r, warn, active, ...(color && { color }) });
}

export function beam(w, x1, y1, x2, y2, { width = 44, warn = 1.2, active = 0.45, color } = {}) {
  return hazard(w, { shape: 'line', x1, y1, x2, y2, width, warn, active, ...(color && { color }) });
}

export function vBeam(w, x, opt) {
  const h = w.bounds.halfH + 60;
  return beam(w, x, -h, x, h, opt);
}

export function hBeam(w, y, opt) {
  const hw = w.bounds.halfW + 60;
  return beam(w, -hw, y, hw, y, opt);
}

// 점 (x,y)를 지나 화면을 가로지르는 레이저.
export function crossBeam(w, x, y, angle, opt) {
  const L = Math.hypot(w.bounds.halfW, w.bounds.halfH) * 2 + 80;
  const dx = Math.cos(angle) * L;
  const dy = Math.sin(angle) * L;
  return beam(w, x - dx, y - dy, x + dx, y + dy, opt);
}

// ── 보스 고유 공격용 도구 ──
// 보스에 깔리는 공통층(pressure/hunter/fierce)은 이 배율만큼 드문드문: 고유 공격이 주인공이다.
export const COMMON_SPACING = 2;
// 보스마다 다르게: 고유 공격만으로 위협이 약한 보스는 노리는 탄을 더 자주 쏜다
const gapOf = (e, key) => e?.data?.gap?.[key] ?? COMMON_SPACING;

// 움직이는 선 장판(휩쓰는 레이저, 채찍, 압착판). at(u) 는 u=0..1 에 대한 {x1,y1,x2,y2}.
// 예고(warn) 동안은 시작 위치에 머물고, 발동하면 active 초에 걸쳐 끝까지 움직인다.
// style 은 그림 모양: 'press'|'chain'|'cable'|'bar'|'blade'|'bus' (없으면 레이저)
export function movingBeam(w, at, { width = 44, warn = 1.1, active = 1.6, color, style, damage = 1 } = {}) {
  const delay = warnTime(w, warn);
  w.emit('sfx', { name: 'warn' });
  return w.spawnHazard({
    shape: 'line', ...at(0), path: [at(0.5), at(1)], width, warn: delay, active, damage, style, color: color ?? '#ff3366',
    update(h) {
      if (h.age >= h.warn) Object.assign(h, at(Math.min(1, (h.age - h.warn) / active)));
    }
  });
}

// 중심 (cx,cy) 에서 도는 선. from → to 라디안.
export function rotatingBeam(w, cx, cy, from, to, { length, ...opt } = {}) {
  const L = length ?? Math.hypot(w.bounds.halfW, w.bounds.halfH) * 1.3;
  return movingBeam(w, (u) => {
    const a = from + (to - from) * u;
    return { x1: cx, y1: cy, x2: cx + Math.cos(a) * L, y2: cy + Math.sin(a) * L };
  }, opt);
}

// 움직이는 원 장판(내려찍는 손, 구르는 원반). at(u) → {x,y,r}
export function movingZone(w, at, { warn = 1.1, active = 1.2, color, style, damage = 1 } = {}) {
  const delay = warnTime(w, warn);
  w.emit('sfx', { name: 'warn' });
  return w.spawnHazard({
    shape: 'circle', ...at(0), path: [at(0.5), at(1)], warn: delay, active, damage, style, color: color ?? '#ff3366',
    update(h) {
      if (h.age >= h.warn) Object.assign(h, at(Math.min(1, (h.age - h.warn) / active)));
    }
  });
}
