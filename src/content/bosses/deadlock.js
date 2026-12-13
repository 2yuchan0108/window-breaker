// 데이터베이스 첫 보스: 데드락. 쌍둥이가 서로를 잠그고 있어, 한쪽만 때리면 다른 쪽이 회복한다.
// 본체(A)가 체력을 갖고, 쌍둥이(B)가 받은 피해도 본체로 간다.
// data.side = 마지막으로 맞은 쪽, data.streak = 그쪽만 때린 누적, data.locked = 잠겨서 회복 중.
import { VIEW, TAU, clamp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import { amount, pace, aimed, ring, curve, vBeam, hBeam, crossBeam, predict, pressure, fierce, huntClear, movingBeam } from '../patterns.js';
import { ready, acting } from '../network.js';
import { queryLoop } from '../query.js';

const COLOR = '#ff6bcb';
const TWIN = '#6be3ff';
export const LOCK_LIMIT = 0.28; // 한쪽만 이만큼(최대 체력 비율) 때리면 잠긴다
export const LOCK_HEAL = 0.3; // 잠긴 쪽을 때리면 피해의 이 비율만큼 회복
const SATS = [
  { id: 'deadlock-a', side: 'left', title: 'LOCK A' },
  { id: 'deadlock-b', side: 'right', title: 'LOCK B' }
];

const spread = (w) => Math.min(w.bounds.halfW * 0.5, 220);
const twinOf = (w) => w.enemies.find((o) => o.type === 'deadtwin' && !o.dead);
const muzzles = (w, e) => [e, twinOf(w) ?? e];

// ── 공격: 두 쪽이 번갈아 ──
function* volley(w, e) {
  yield 1.2;
  for (let i = 0; ; i++) {
    const from = muzzles(w, e)[i % 2];
    for (let k = 0; k < 2; k++) {
      aimed(w, from, { n: amount(w, 3), spacing: 66, T: 2.0, color: i % 2 ? TWIN : COLOR, r: 12 });
      yield 0.25;
    }
    yield pace(w, 1.5);
  }
}

// 교착: 앞길을 X 로 묶는다
function* crosslock(w) {
  yield 2.5;
  for (let k = 0; ; k++) {
    while (!huntClear(w, 'strike')) yield 0.25;
    const aim = predict(w, 0.95, 1, k % 2 ? 'now' : 'linear');
    const tilt = k % 2 ? 0 : Math.PI / 4;
    crossBeam(w, aim.x, aim.y, tilt, { width: 46, warn: 1.3, active: 0.25, color: COLOR });
    crossBeam(w, aim.x, aim.y, tilt + Math.PI / 2, { width: 46, warn: 1.3, active: 0.25, color: TWIN });
    yield pace(w, 2.6);
  }
}

// 상호 대기: 양옆(위아래)을 먼저 잠그고, 늦게 가운데를 친다. 먼저 터진 쪽으로 빠져나간다.
function* standoff(w) {
  yield 4.0;
  for (let k = 0; ; k++) {
    while (!huntClear(w, 'strike')) yield 0.25;
    const vertical = k % 2 === 0;
    const draw = vertical ? vBeam : hBeam;
    const at = vertical ? w.player.x : w.player.y;
    draw(w, at - 130, { width: 90, warn: 1.2, active: 0.25, color: COLOR });
    draw(w, at + 130, { width: 90, warn: 1.2, active: 0.25, color: TWIN });
    draw(w, at, { width: 110, warn: 2.2, active: 0.25, color: '#ffffff' });
    yield pace(w, 4.0);
  }
}

// 순환 대기: 서로를 향해 휘어 들어간다
function* cycle(w, e) {
  yield 2.0;
  for (let i = 0; ; i++) {
    const [a, b] = muzzles(w, e);
    curve(w, a, w.player.x, w.player.y, { ax: 240, ay: i % 2 ? 80 : -80, color: COLOR, r: 12 });
    curve(w, b, w.player.x, w.player.y, { ax: -240, ay: i % 2 ? -80 : 80, color: TWIN, r: 12 });
    if (i % 4 === 3) {
      ring(w, i % 8 === 3 ? a : b, { cx: w.player.x, cy: w.player.y, R: 120, n: amount(w, 14), gapAt: w.rng.range(0, TAU), gapW: 1.4, T: 2.5, color: '#ffffff', r: 11 });
    }
    yield pace(w, 1.5);
  }
}

// ── 둘을 잇는 사슬 ── data.lane: 본체가 선 쪽(-1 왼쪽, 1 오른쪽), data.arc: 위아래 어긋남(쌍둥이는 반대)
export const CHAIN_WARN = 1.3;
const SKIP = 2.4; // 줄넘기 한 번
const SWAP = 2.6; // 자리 바꾸기
export const KNOT = 95; // 자리를 바꿀 때 사슬 가운데 매듭의 빈 반경

// 줄넘기: 가운데를 축으로 사슬이 시소처럼 뒤집힌다. 가운데 위나 아래(사슬이 거의 안 움직이는 곳)로.
function* skipRope(w, e) {
  const d = e.data;
  yield* ready(w);
  const { halfW, halfH } = w.bounds;
  const A = halfH * 0.62 * -d.lane;
  const end = halfW + 40;
  movingBeam(w, (u) => {
    const k = A * Math.cos(u * Math.PI);
    return { x1: -end, y1: -k, x2: end, y2: k };
  }, { width: 26, warn: CHAIN_WARN, active: SKIP, style: 'chain', color: COLOR });
  const side = d.lane;
  yield* acting(e, 'charge', CHAIN_WARN, (u) => { d.arc = side * A * u; });
  yield* acting(e, 'spin', SKIP, (u) => { d.arc = side * A * Math.cos(u * Math.PI); });
  yield* acting(e, 'open', 0.4, (u) => { d.arc = -side * A * (1 - u); });
  d.arc = 0;
}

// 자리 바꾸기: 둘이 위아래로 엇갈려 지나가며 사슬이 반 바퀴 돈다. 매듭 안에 머물거나 같은 방향으로 돈다.
function* trade(w, e) {
  const d = e.data;
  yield* ready(w);
  const L = Math.hypot(w.bounds.halfW, w.bounds.halfH) * 1.3;
  const dir = w.rng.sign();
  const a0 = Math.atan2(w.player.y, w.player.x) + Math.PI / 2;
  for (const half of [0, Math.PI]) {
    movingBeam(w, (u) => {
      const a = a0 + half + dir * Math.PI * u;
      return { x1: Math.cos(a) * KNOT, y1: Math.sin(a) * KNOT, x2: Math.cos(a) * L, y2: Math.sin(a) * L };
    }, { width: 26, warn: CHAIN_WARN, active: SWAP, style: 'chain', color: TWIN });
  }
  w.emit('banner', { title: '자리 교환', subtitle: '매듭 안으로, 아니면 사슬을 따라 돌아라', duration: 1.6, style: 'spell' });
  yield* acting(e, 'charge', CHAIN_WARN);
  const from = d.lane;
  yield* acting(e, 'dash', SWAP, (u) => {
    d.lane = from * Math.cos(u * Math.PI);
    d.arc = Math.sin(u * Math.PI) * 170;
  });
  d.lane = -from;
  d.arc = 0;
}

function* dance(w, e) {
  yield 5.0;
  for (let k = e.phase; ; k++) {
    yield* (k % 2 ? trade : skipRope)(w, e);
    yield pace(w, 1.6);
  }
}

// 위성 창: 두 창의 charge 가 잠금 게이지
function* report(w, e) {
  for (;;) {
    const d = e.data;
    const gauge = clamp(d.streak / (e.maxHp * LOCK_LIMIT), 0, 1);
    SATS.forEach((s, i) => windowCmd(w, 'satelliteState', {
      id: s.id, hp: clamp(e.hp / e.maxHp, 0, 1), charge: d.side === 'AB'[i] ? gauge : 0
    }));
    yield 0.15;
  }
}

function lockUp(w, e) {
  Object.assign(e.data, { side: null, streak: 0, locked: false, lane: -1, arc: 0 });
  if (!twinOf(w)) w.spawnEnemy('deadtwin', { x: -e.x, y: e.y, z: e.z, owner: e });
  for (const s of SATS) {
    windowCmd(w, 'satellite', { id: s.id, side: s.side, offset: 0, kind: 'terminal', title: s.title, text: '상대의 잠금을 기다리는 중... (게임 속 연출)' });
  }
}

const layers = () => [
  report, volley, dance,
  pressure({ cycle: 2.2, color: '#ffb3e6' }),
  fierce(['cage', 'snipe', 'cut'], { every: 0.75, delay: 2.5 })
];

const base = createBoss({
  gap: { aim: 0.9, hunt: 0.75 }, // 노리는 탄 간격 (작을수록 자주)
  name: 'DEADLOCK',
  title: '서로를 놓지 않는 쌍둥이',
  sprite: 'boss_deadlock',
  color: COLOR,
  r: 78,
  score: 45000,
  phases: [
    { name: '상호 배제 「MUTEX」', hint: '번갈아 때려라', hp: 330, time: 45, scripts: [crosslock, ...layers()], enter: lockUp },
    { name: '점유 대기 「HOLD & WAIT」', hint: '먼저 터진 쪽으로 빠져라', hp: 360, time: 45, scripts: [standoff, cycle, ...layers()], enter: lockUp },
    {
      name: '순환 대기 「CIRCULAR WAIT」', hint: '문장을 읽고 안전한 칸으로', hp: 390, time: 50,
      scripts: [(w) => queryLoop(w, 2, { delay: 3, every: 9 }), crosslock, cycle, ...layers()], enter: lockUp
    }
  ]
});

// 한쪽(side)을 amount 만큼 때렸다. 같은 쪽만 계속 때리면 반대쪽이 회복시킨다.
function hit(boss, side, amount, w) {
  const d = boss.data;
  if (d.state !== 'fight') return;
  if (d.side !== side) {
    d.side = side;
    d.streak = 0;
    d.locked = false;
  }
  // 이미 한도를 넘긴 뒤의 타격부터 잠긴다. 폭탄은 양쪽을 함께 치므로 잠기지 않는다.
  const locked = w.player.bombTime <= 0 && d.streak >= boss.maxHp * LOCK_LIMIT;
  d.streak = w.player.bombTime > 0 ? 0 : d.streak + amount;
  if (locked) {
    if (!d.locked) {
      d.locked = true;
      w.emit('sfx', { name: 'locked' });
      w.emit('banner', { title: 'LOCKED', subtitle: '반대쪽을 때려라', duration: 1.2, style: 'warning' });
    }
    boss.hp = Math.min(boss.maxHp, boss.hp + amount * LOCK_HEAL);
    boss.phaseHp = d.lastHp = boss.hp;
    return;
  }
  boss.hp -= amount;
  base.onDamage(boss, amount, w);
}

export const deadlock = {
  ...base,
  update(e, dt, w) {
    const d = e.data;
    if (d.state === 'fight' || d.state === 'break') {
      d.override = { x: (d.lane ?? -1) * spread(w), y: -w.bounds.halfH * 0.1 + Math.sin(d.t * 0.9) * 40 + (d.arc ?? 0), z: 700 };
    }
    base.update(e, dt, w);
    if (d.state !== 'fight') {
      d.pose = null;
      d.arc = 0;
    }
  },
  onDamage(e, amount, w) {
    if (e.data.state !== 'fight') {
      base.onDamage(e, amount, w);
      return;
    }
    e.hp += amount; // 판정은 hit 가 한다
    hit(e, 'A', amount, w);
  },
  onDeath(e, w) {
    for (const o of w.enemies) if (o.type === 'deadtwin') o.dead = true;
    base.onDeath(e, w);
  }
};

export const deadtwin = {
  hp: 1000, r: 78, score: 0, sprite: 'boss_deadlock', color: TWIN,
  dropTable: [],
  init(e, w, o) {
    e.data = { keep: true, owner: o.owner, side: 'B' };
    e.invulnerable = true;
    e.contactDamage = 0;
  },
  update(e, dt, w) {
    const b = e.data.owner;
    if (b.dead) {
      e.dead = true;
      return;
    }
    e.invulnerable = b.invulnerable;
    // 본체와 거울처럼 마주 선다
    e.x = clamp(-b.x, -w.bounds.halfW, w.bounds.halfW);
    e.y = clamp(b.y - (b.data.arc ?? 0) * 2, -w.bounds.halfH, w.bounds.halfH);
    e.data.pose = b.data.pose;
    e.z = Math.min(b.z, VIEW.Z_FAR);
  },
  onDamage(e, amount, w) {
    e.hp = e.maxHp;
    hit(e.data.owner, 'B', amount, w);
  }
};
