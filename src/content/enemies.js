// 일반 적. 위치는 bounds 에 대한 비율(fx,fy)로 잡아 창이 줄어도 맞출 수 있게 한다.
import { VIEW, TAU, clamp, lerp } from '../core/shared.js';
import { createScript } from './script.js';
import {
  amount, pace, aimed, ring, spokes, shot, splitShot, curve, wall, zone, crossBeam, safeX, safeY
} from './patterns.js';

const FIRE_MIN_Z = 300; // 이보다 가까우면 쏘지 않는다(코앞 발사 금지)
const ease = (u) => 1 - (1 - u) * (1 - u) * (1 - u);

const homeX = (e, w) => e.data.fx * w.bounds.halfW * 0.85;
const homeY = (e, w) => e.data.fy * w.bounds.halfH * 0.85;

// 등장 보호: 처음 한 번 공격(예고 포함)을 내보이기 전까지는 맞지 않는다. 멀리서 쏜 탄에 등장 직후 죽어
// 공격을 한 번도 못 보여 주는 몹이 없게 한다(광섬유의 예고 시간과 같은 약속: 육각 테두리가 보이면 아직 안 맞는다).
export const GUARD_MAX = 2.2; // 어떤 경우에도 이 시간(등장 후)이 지나면 풀린다
export function release(e) {
  if (!e.data?.guard) return;
  e.data.guard = false;
  e.invulnerable = false;
}

export function setup(e, w, o, { hz = 600, enter = 1.4, stay = 12, bob = 24, guard = false } = {}) {
  // 뒤 스테이지일수록 플레이어 화력이 올라가므로 조금 더 단단하게
  const hp = Math.max(1, Math.round(e.maxHp * w.diff.enemyHp * (1 + 0.25 * w.stageIndex)));
  e.hp = e.maxHp = hp;
  const fx = o.fx ?? 0;
  const fy = o.fy ?? 0;
  e.data = {
    guard, fx, fy, hz: o.hz ?? hz, enter, stay: o.stay ?? stay, bob,
    t: 0, phase: w.rng.range(0, TAU), script: null,
    // 등장 시작점: 따로 주지 않으면 목표 지점의 먼 뒤쪽
    sx: o.sx ?? fx * w.bounds.halfW * 0.4,
    sy: o.sy ?? fy * w.bounds.halfH * 0.4,
    sz: o.sz ?? VIEW.Z_FAR
  };
  e.x = e.data.sx;
  e.y = e.data.sy;
  e.z = e.data.sz;
  e.invulnerable = guard;
}

// 공통 이동: 등장 → 제자리에서 흔들며 행동 → 퇴장. 행동 중이면 true.
export function hover(e, dt, w, behaviour) {
  const d = e.data;
  d.t += dt;
  if (d.guard && d.t > GUARD_MAX) release(e);
  if (d.t < d.enter) {
    const u = ease(d.t / d.enter);
    e.x = lerp(d.sx, homeX(e, w), u);
    e.y = lerp(d.sy, homeY(e, w), u);
    e.z = lerp(d.sz, d.hz, u);
    return false;
  }
  if (d.t > d.enter + d.stay) {
    e.z += 700 * dt;
    e.y -= 120 * dt;
    if (e.z > VIEW.Z_FAR) e.dead = true;
    return false;
  }
  const a = d.t * 1.4 + d.phase;
  e.x = clamp(homeX(e, w) + Math.sin(a) * d.bob, -w.bounds.halfW, w.bounds.halfW);
  e.y = clamp(homeY(e, w) + Math.cos(a * 0.8) * d.bob * 0.6, -w.bounds.halfH, w.bounds.halfH);
  e.z = d.hz;
  if (behaviour && e.z >= FIRE_MIN_Z && w.state === 'playing') {
    d.script ??= createScript(behaviour(e, w));
    d.script.update(dt);
  }
  return true;
}

// ── 보스 연출 도구 ──
// 자세 연출을 sec 초에 걸쳐 진행한다(렌더러가 e.data.pose 를 읽는다).
// 천천히 목표 칸으로 미끄러진다(hover 의 홈 좌표를 옮긴다)
export function* glide(e, w, fx, fy, sec) {
  const d = e.data;
  let t = 0;
  const x0 = d.fx;
  const y0 = d.fy;
  yield (dt) => {
    t += dt;
    const u = Math.min(1, t / sec);
    const k = u * u * (3 - 2 * u);
    d.fx = lerp(x0, fx, k);
    d.fy = lerp(y0, fy, k);
    return u >= 1;
  };
}

export function* pose(e, name, sec) {
  let t = 0;
  yield (dt) => {
    t += dt;
    e.data.pose = { name, t: Math.min(1, t / sec) };
    return t >= sec;
  };
  e.data.pose = null;
}

// 전투가 아닌 상태에서는 자세를 풀어 준다.
export const calmPose = (boss) => ({
  ...boss,
  update(e, dt, w) {
    boss.update(e, dt, w);
    if (e.data.state !== 'fight') e.data.pose = null;
  }
});

// 화면에 보이는 위치를 플레이어 평면 좌표로. 보스 몸에서 뻗는 장판의 시작점.
export function onPlane(e) {
  const s = VIEW.FOCAL / (VIEW.FOCAL + e.z);
  return { x: e.x * s, y: e.y * s };
}

// 평면의 (x,y) 위에 겹쳐 보이도록 z 깊이의 보스 목표 위치를 구한다.
export function above(x, y, z) {
  const k = (VIEW.FOCAL + z) / VIEW.FOCAL;
  return { x: x * k, y: y * k, z };
}

// 사격 예고: 몸이 빛나며 모여들다가(렌더러가 e.data.tele 을 읽는다) 쏜다. 맞아 죽더라도 "쏘려 했다"는 것은 보인다.
export function* telegraph(e, sec, { guard = 0.5 } = {}) {
  let t = 0;
  yield (dt) => {
    t += dt;
    e.data.tele = Math.min(1, t / sec);
    if (t >= sec * guard) release(e); // 예고가 절반쯤 차오르면 맞을 수 있다(막바지까지 보호하면 웨이브가 늘어진다)
    return t >= sec;
  };
  e.data.tele = 0;
  release(e);
}

// ── 행동 스크립트 ──
function* droneFire(e, w) {
  // 편대의 왼쪽부터 차례로 쏜다(등장하자마자 곧 쏘기 시작해야 잡히기 전에 모습이 보인다)
  yield 0.05 + (clamp(e.data.fx, -1, 1) + 1) * 0.25;
  for (let k = 0; ; k++) {
    yield* telegraph(e, 0.35);
    // 평소엔 한두 발, 세 번째마다 부채꼴
    aimed(w, e, { n: k % 3 === 2 ? amount(w, 3, 2) : amount(w, 1), spacing: 80, T: 2.2, color: '#ff4d8d', r: 12 });
    yield pace(w, 1.0);
  }
}

// 편대 비행: 대열을 유지한 채 좌우로 화면을 훑는다.
function flyFormation(e, dt, w) {
  if (!hover(e, dt, w)) return;
  const d = e.data;
  const t = d.t - d.enter;
  const sweep = Math.min(1, d.bob / 24); // 흔들림이 없는 드론은 제자리
  const k = Math.min(1, t) * sweep; // 도착 자리에서 부드럽게 출발
  const { halfW, halfH } = w.bounds;
  e.x = clamp(lerp(homeX(e, w), homeX(e, w) * 0.75 + Math.sin(t * 0.8) * halfW * 0.24, k), -halfW, halfW);
  e.y = clamp(homeY(e, w) + Math.sin(t * 2.2 + d.fx * 2.5) * 30 * k, -halfH, halfH);
  if (e.z >= FIRE_MIN_Z && w.state === 'playing') {
    d.script ??= createScript(droneFire(e, w));
    d.script.update(dt);
  }
}

// 분열 조각: 흩어졌다가 태어난 자리로 다시 뭉치기를 되풀이한다.
function regroup(e, dt, w) {
  if (!hover(e, dt, w, splitletFire)) return;
  const d = e.data;
  const k = 0.1 + 0.9 * (0.5 + 0.5 * Math.cos((d.t - d.enter) * 2.1));
  e.x = lerp(d.sx, homeX(e, w), k);
  e.y = lerp(d.sy, homeY(e, w), k);
}

function* turretFire(e, w) {
  yield 0.1;
  for (let k = 0; ; k++) {
    yield* telegraph(e, 0.45);
    const p = w.player;
    if (k % 2 === 0) {
      ring(w, e, { cx: p.x, cy: p.y, R: 105, n: amount(w, 11), gapAt: w.rng.range(0, TAU), T: 2.5, color: '#ffb703' });
      yield 0.6;
      aimed(w, e, { n: 1, T: 1.9, color: '#ffffff', r: 13 });
    } else {
      const dir = w.rng.sign();
      const base = w.rng.range(0, TAU);
      for (let i = 0; i < amount(w, 5); i++) {
        spokes(w, e, { cx: p.x, cy: p.y, arms: 3, radii: [60, 170], rot: base + i * 0.3 * dir, T: 2.5, color: '#fb8500' });
        yield 0.22;
      }
    }
    yield pace(w, 1.8);
  }
}

function* splitterFire(e, w) {
  yield 0.3;
  for (;;) {
    yield* telegraph(e, 0.5);
    splitShot(w, e, w.player.x, w.player.y, { n: 7, R: 85 });
    yield pace(w, 2.7);
  }
}

function* sniperFire(e, w) {
  yield 0.2;
  for (;;) {
    const p = w.player;
    const angle = w.rng.pick([0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]);
    crossBeam(w, p.x, p.y, angle, { width: 38, warn: 1.3, active: 0.3, color: '#4cc9f0' });
    // 빔이 예고되는 동안 저격수가 충전한다
    yield* telegraph(e, 1.3);
    yield 0.2;
    for (let i = 0; i < amount(w, 3); i++) {
      aimed(w, e, { n: 1, T: 1.6, kind: 'needle', color: '#4cc9f0', r: 8 });
      yield 0.18;
    }
    yield pace(w, 2.0);
  }
}

function* shieldFire(e, w) {
  yield 0.5;
  let vertical = false;
  for (;;) {
    // 가로/세로 띠 모양 벽이 번갈아 밀려온다. 틈 하나.
    const gx = safeX(w);
    const gy = safeY(w);
    const band = vertical
      ? (x) => Math.abs(x - gx) < 200
      : (x, y) => Math.abs(y - gy) < 130;
    wall(w, { gapX: gx, gapY: gy, gapR: 85, T: 2.7, filter: band, color: '#80ffdb' });
    vertical = !vertical;
    yield pace(w, 2.6);
    curve(w, e, w.player.x, w.player.y, { ax: 220, T: 2.2, color: '#72efdd' });
    curve(w, e, w.player.x, w.player.y, { ax: -220, T: 2.2, color: '#72efdd' });
    yield pace(w, 0.8);
  }
}

function* splitletFire(e, w) {
  yield w.rng.range(0.3, 0.9);
  yield* telegraph(e, 0.25);
  aimed(w, e, { n: 1, T: 2.2, color: '#e0aaff', r: 9 });
}

// ── 타입 ── (hp 는 파워 1 에서 초당 약 24 피해 기준)
const drone = {
  hp: 8, r: 30, score: 100, sprite: 'drone', color: '#ff6b9d',
  init: (e, w, o) => setup(e, w, o, { hz: 560, enter: 1.0, stay: 9, guard: true }),
  update: flyFormation
};

const charger = {
  hp: 11, r: 32, score: 150, sprite: 'charger', color: '#ff7b00',
  init(e, w, o) {
    setup(e, w, o, { hz: 700, enter: 0.9, stay: 99, bob: 8, guard: true });
    e.data.mode = 'hover';
    e.data.wait = o.wait ?? 0.6;
  },
  update(e, dt, w) {
    const d = e.data;
    if (d.mode === 'hover') {
      if (!hover(e, dt, w) || w.state !== 'playing') return;
      d.wait -= dt;
      if (d.wait > 0) return;
      d.mode = 'charge';
      release(e);
      d.ct = 0;
      d.dur = 1.35 / w.diff.bulletSpeed;
      d.fromX = e.x; d.fromY = e.y; d.fromZ = e.z;
      d.tx = w.player.x; d.ty = w.player.y;
      zone(w, d.tx, d.ty, 58, { warn: 1.3, active: 0.18, color: '#ff7b00' });
      return;
    }
    d.ct += dt;
    const u = d.ct / d.dur;
    e.x = lerp(d.fromX, d.tx, Math.min(1, u));
    e.y = lerp(d.fromY, d.ty, Math.min(1, u));
    e.z = u <= 1 ? d.fromZ * (1 - u * u) : -(u - 1) * d.fromZ * 2;
    if (e.z < VIEW.Z_BEHIND) e.dead = true;
  }
};

const turret = {
  hp: 66, r: 46, score: 400, sprite: 'turret', color: '#ffb703',
  dropTable: ['power'],
  init: (e, w, o) => setup(e, w, o, { hz: 720, stay: 14, bob: 6, guard: true }),
  update: (e, dt, w) => { hover(e, dt, w, turretFire); }
};

const splitter = {
  hp: 38, r: 46, score: 300, sprite: 'splitter', color: '#c77dff',
  dropTable: { power: 0.4, score: 0.5 },
  init: (e, w, o) => setup(e, w, o, { hz: 640, stay: 14, bob: 50, guard: true }),
  update: (e, dt, w) => { hover(e, dt, w, splitterFire); },
  onDeath(e, w) {
    const n = w.diff.density > 1.1 ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      w.spawnEnemy('splitlet', {
        x: e.x, y: e.y, z: e.z, sx: e.x, sy: e.y, sz: e.z,
        fx: clamp(e.x / (w.bounds.halfW * 0.85) + Math.cos(a) * 0.35, -1, 1),
        fy: clamp(e.y / (w.bounds.halfH * 0.85) + Math.sin(a) * 0.35, -1, 1)
      });
    }
  }
};

const splitlet = {
  hp: 5, r: 22, score: 60, sprite: 'splitlet', color: '#e0aaff',
  dropTable: { score: 0.3 },
  init: (e, w, o) => setup(e, w, o, { hz: 560, enter: 0.6, stay: 6, bob: 18 }),
  update: regroup
};

const sniper = {
  hp: 26, r: 32, score: 350, sprite: 'sniper', color: '#4cc9f0',
  init: (e, w, o) => setup(e, w, o, { hz: 800, stay: 13, bob: 12, guard: true }),
  update: (e, dt, w) => { hover(e, dt, w, sniperFire); }
};

// 기뢰: 천천히 다가와 점화한다. 점화 전에 쏘면 안전.
const mine = {
  hp: 10, r: 30, score: 120, sprite: 'mine', color: '#ff9f1c',
  dropTable: { score: 0.4 },
  init(e, w, o) {
    setup(e, w, o, { hz: 220 });
    e.data.fuse = null;
  },
  update(e, dt, w) {
    const d = e.data;
    e.x = homeX(e, w);
    e.y = homeY(e, w);
    if (d.fuse === null) {
      e.z -= ((VIEW.Z_FAR - 220) / 4.2) * w.diff.bulletSpeed * dt;
      if (e.z <= 220) {
        e.z = 220;
        d.fuse = 1.2 / Math.sqrt(w.diff.bulletSpeed);
        zone(w, e.x, e.y, 90, { warn: 1.2, active: 0.25, color: '#ff9f1c' });
      }
      return;
    }
    d.fuse -= dt;
    if ((d.fuse * 6) % 1 > 0.5) e.hitFlash = 0.05;
    if (d.fuse <= 0) {
      e.dead = true; // 자폭: 점수 없음
      w.emit('fx', { kind: 'explosion', x: e.x, y: e.y, z: e.z, color: '#ff9f1c', size: 40 });
      w.emit('sfx', { name: 'explode' });
      ring(w, { x: e.x, y: e.y, z: 600 }, { cx: e.x, cy: e.y, R: 230, n: amount(w, 8), T: 1.8, color: '#ff9f1c' });
    }
  }
};

const shield = {
  hp: 55, r: 56, score: 600, sprite: 'shield', color: '#80ffdb',
  dropTable: ['power', 'score'],
  init(e, w, o) {
    setup(e, w, o, { hz: 600, stay: 18, bob: 40 });
    e.data.cycle = 2.0; // 처음엔 빈틈부터
  },
  update(e, dt, w) {
    if (!hover(e, dt, w, shieldFire)) { e.invulnerable = false; return; }
    e.data.cycle = (e.data.cycle + dt) % 4.5;
    e.invulnerable = e.data.cycle < 1.8; // 1.8초 방어 / 2.7초 빈틈
    e.data.shieldUp = e.invulnerable;
  }
};

// ROOT 의 감시 창. 게임 속 본체와 바탕화면 위성 창이 함께 움직인다.
const satellite = {
  hp: 36, r: 46, score: 800, sprite: 'satellite', color: '#ff006e',
  dropTable: ['score', 'score'],
  init(e, w, o) {
    setup(e, w, o, { hz: 520, enter: 1.2, stay: 999, bob: 10 });
    Object.assign(e.data, { satId: o.satId, charge: 0, report: 0 });
    w.emit('window', {
      action: 'satellite', id: o.satId, side: o.side ?? 'left', offset: o.offset ?? 0,
      kind: 'eye', title: o.title ?? 'WATCHDOG', text: o.text ?? '감시 중...'
    });
  },
  update(e, dt, w) {
    const d = e.data;
    if (w.state !== 'playing') return;
    if (hover(e, dt, w)) {
      d.charge += dt / pace(w, 3.4);
      d.tele = d.charge > 0.7 ? (d.charge - 0.7) / 0.3 : 0;
      if (d.charge >= 1) {
        d.charge = 0;
        const p = w.player;
        ring(w, e, { cx: p.x, cy: p.y, R: 75, n: amount(w, 6), T: 2.1, color: '#ff006e', r: 9 });
        shot(w, e, p.x, p.y, 2.5, { kind: 'big', r: 17, color: '#ff006e' });
        w.emit('fx', { kind: 'muzzle', x: e.x, y: e.y, z: e.z, color: '#ff006e' });
      }
    }
    d.report -= dt;
    if (d.report <= 0) {
      d.report = 0.12;
      w.emit('window', {
        action: 'satelliteState', id: d.satId,
        hp: clamp(e.hp / e.maxHp, 0, 1), charge: clamp(d.charge, 0, 1)
      });
    }
  },
  onDeath(e, w) {
    w.emit('window', { action: 'closeSatellite', id: e.data.satId, shatter: true });
    w.emit('sfx', { name: 'shatter' });
  }
};

export const BASIC_ENEMIES = {
  drone, charger, turret, splitter, splitlet, sniper, mine, shield, satellite
};
