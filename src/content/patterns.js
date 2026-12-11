// 탄막/장판 패턴 모음.
// 탄은 "출발점에서 T초 뒤 플레이어 평면의 (tx,ty)에 도착"으로 정의한다.
// 그래서 접근 시간(=반응 시간)이 항상 보장되고, 착탄 모양으로 틈을 설계할 수 있다.
// 엔진은 b.age 를 먼저 올리고 update 를 부른 뒤 속도를 적분한다.
import { VIEW, TAU, lerp } from '../core/shared.js';

export const flightTime = (w, T) => T / w.diff.bulletSpeed;
export const amount = (w, n, min = 1) => Math.max(min, Math.round(n * w.diff.density));
export const pace = (w, sec) => sec / Math.pow(w.diff.density, 0.25); // 발사 간격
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
export function aimed(w, from, { n = 3, spacing = 60, T = 2.0, ...opt } = {}) {
  const { x: tx, y: ty } = w.player;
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

const WALL_MAX = 170;

// 틈이 있는 벽. 틈은 (gapX,gapY) 중심의 원. 정면에서 통째로 밀려온다.
// 탄이 크고 촘촘해서 큰 틈이 정답이고, 탄 사이를 비집는 건 고수의 선택.
export function wall(w, { gapX = 0, gapY = 0, gapR = 95, spacing = 52, T = 2.8, filter = null, ...opt } = {}) {
  const { halfW, halfH } = w.bounds;
  const hole = gapR / Math.pow(w.diff.density, 0.3);
  // 창이 커져도 한 장이 WALL_MAX 발 안팎을 넘지 않게 간격을 벌린다
  const step = Math.max(spacing / Math.pow(w.diff.density, 0.3), Math.sqrt((4 * halfW * halfH) / (WALL_MAX * Math.sqrt(w.diff.density))));
  const r = Math.min(26, Math.max(20, step * 0.42));
  const nx = Math.ceil((halfW * 2) / step);
  const ny = Math.ceil((halfH * 2) / step);
  // 틈은 다른 탄이나 보스에 가려지기 쉬우므로 통과 지점을 도착할 때까지 표시한다
  w.emit('fx', { kind: 'gap', x: gapX, y: gapY, z: 0, size: hole, life: flightTime(w, T) });
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= ny; j++) {
      const x = -halfW + (i / nx) * halfW * 2;
      const y = -halfH + (j / ny) * halfH * 2;
      if (Math.hypot(x - gapX, y - gapY) < hole) continue;
      if (filter && !filter(x, y)) continue;
      shot(w, farFrom(x, y), x, y, T, { r, ...opt });
    }
  }
}

// 격자(체커보드). parity 0/1 을 번갈아 쏘면 칸을 옮겨 다녀야 한다.
export function lattice(w, { parity = 0, cell = 120, T = 2.6, ...opt } = {}) {
  const { halfW, halfH } = w.bounds;
  const nx = Math.ceil(halfW / cell);
  const ny = Math.ceil(halfH / cell);
  for (let i = -nx; i <= nx; i++) {
    for (let j = -ny; j <= ny; j++) {
      if (((i + j) & 1) !== parity) continue;
      const x = i * cell;
      const y = j * cell;
      if (Math.abs(x) > halfW + 20 || Math.abs(y) > halfH + 20) continue;
      shot(w, farFrom(x * 0.4, y * 0.4), x, y, T, { kind: 'ring', r: 22, ...opt });
    }
  }
}

// 휘어지는 탄: 옆으로 (ax,ay) 만큼 부풀었다가 목표에 꽂힌다.
export function curve(w, from, tx, ty, { ax = 0, ay = 0, T = 2.4, ...opt } = {}) {
  const t = flightTime(w, T);
  const s = { x: from.x, y: from.y, z: from.z };
  return w.spawnBullet({
    x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: -s.z / t, r: 10, kind: 'needle', ...opt,
    update(b, dt) {
      if (b.age - dt >= t) return;
      const u = Math.min(1, b.age / t);
      const bulge = Math.sin(Math.PI * u);
      b.vx = (lerp(s.x, tx, u) + ax * bulge - b.x) / dt;
      b.vy = (lerp(s.y, ty, u) + ay * bulge - b.y) / dt;
    }
  });
}

// 소용돌이: (cx,cy) 둘레를 turn 라디안 돌며 반경 R 의 착탄점으로 풀려나간다.
export function swirl(w, from, { cx = 0, cy = 0, R = 180, angle = 0, turn = 3, T = 2.8, ...opt } = {}) {
  const t = flightTime(w, T);
  const s = { x: from.x, y: from.y, z: from.z };
  return w.spawnBullet({
    x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: -s.z / t, r: 10, ...opt,
    update(b, dt) {
      if (b.age - dt >= t) return;
      const u = Math.min(1, b.age / t);
      const a = angle + turn * (1 - u);
      const rr = R * (0.25 + 0.75 * u) * Math.min(1, u * 4);
      b.vx = (lerp(s.x, cx, u) + Math.cos(a) * rr - b.x) / dt;
      b.vy = (lerp(s.y, cy, u) + Math.sin(a) * rr - b.y) / dt;
    }
  });
}

// 멈췄다가 재조준하는 탄.
export function retarget(w, from, mx, my, { T1 = 1.1, pause = 0.7, T2 = 1.7, zStop = 640, color = '#ffd166', ...opt } = {}) {
  const t1 = flightTime(w, T1);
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

// ── 배경 탄막 층: 보스/먼 곳에서 계속 흘려보내는 읽기 쉬운 모양 ──
// 반경은 전장 크기에 대한 비율이라 창이 줄어도 같은 모양이 유지된다.
const unit = (w) => Math.min(w.bounds.halfW, w.bounds.halfH);
const muzzle = (e) => ({ x: e.x, y: e.y, z: Math.max(e.z, 750) }); // 돌진 중에도 코앞에서 쏘지 않는다

// 회전하는 틈을 가진 고리가 반경을 바꿔 가며 밀려온다.
export const ringLayer = ({
  radii = [0.35, 0.7, 1.05], n = 24, every = 0.6, T = 3.1, turn = 0.4, gapW = 1.1,
  colors = ['#ff8fab'], delay = 0.3, kind = 'orb', r = 9
} = {}) => function* (w, e) {
  yield delay;
  let gap = w.rng.range(0, TAU);
  const dir = w.rng.sign();
  for (let i = 0; ; i++) {
    ring(w, muzzle(e), {
      R: radii[i % radii.length] * unit(w), n: amount(w, n, 8), rot: i * 0.13 * dir,
      gapAt: gap, gapW, T, color: colors[i % colors.length], kind, r
    });
    gap += turn * dir;
    yield every;
  }
};

// 회전 나선. 갈래 수만 난이도를 탄다.
export const spiralLayer = ({
  arms = 3, radii = [0.2, 0.5, 0.8, 1.1], every = 0.3, T = 3.0, spin = 0.2, twist = 0.22,
  colors = ['#c77dff'], delay = 0.3, kind = 'orb', r = 9, flip = 5, minArms = 2
} = {}) => function* (w, e) {
  yield delay;
  let rot = w.rng.range(0, TAU);
  let dir = w.rng.sign();
  let clock = 0;
  for (let i = 0; ; i++) {
    spokes(w, muzzle(e), {
      arms: amount(w, arms, minArms), radii: radii.map((k) => k * unit(w)), rot, twist: twist * dir,
      T, color: colors[i % colors.length], kind, r
    });
    rot += spin * dir;
    clock += every;
    if (clock >= flip) { clock = 0; dir = -dir; }
    yield every;
  }
};

// 꽃이 번갈아 비틀리며 피어난다.
export const flowerLayer = ({
  R = 1.05, petals = [5, 6], n = 36, every = 0.9, T = 3.1, colors = ['#ffbe0b'], delay = 0.5, kind = 'orb', r = 9
} = {}) => function* (w, e) {
  yield delay;
  for (let i = 0; ; i++) {
    flower(w, muzzle(e), {
      R: R * unit(w), petals: petals[i % petals.length], n: amount(w, n, 12), rot: i * 0.45,
      T, color: colors[i % colors.length], kind, r
    });
    yield every;
  }
};

// ── 장판 / 레이저 (플레이어 평면). 선 레이저의 발사음은 엔진이 낸다. ──
const warnTime = (w, warn) => warn / Math.sqrt(w.diff.bulletSpeed);

function hazard(w, o) {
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
