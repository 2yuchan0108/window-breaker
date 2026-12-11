// 데이터베이스 첫 보스: 데드락. 쌍둥이가 서로를 잠그고 있어, 한쪽만 때리면 다른 쪽이 회복한다.
// 본체(A)가 체력을 갖고, 쌍둥이(B)가 받은 피해도 본체로 간다.
// data.side = 마지막으로 맞은 쪽, data.streak = 그쪽만 때린 누적, data.locked = 잠겨서 회복 중.
import { VIEW, TAU, clamp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import { amount, pace, aimed, ring, curve, vBeam, hBeam, crossBeam, predict, pressure, fierce, huntClear } from '../patterns.js';
import { queryLoop } from '../query.js';

const COLOR = '#ff6bcb';
const TWIN = '#6be3ff';
export const LOCK_LIMIT = 0.18; // 한쪽만 이만큼(최대 체력 비율) 때리면 잠긴다
export const LOCK_HEAL = 0.4;   // 잠긴 쪽을 때리면 피해의 이 비율만큼 회복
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
    yield pace(w, 0.65);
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
    yield pace(w, 0.8);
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
  Object.assign(e.data, { side: null, streak: 0, locked: false });
  if (!twinOf(w)) w.spawnEnemy('deadtwin', { x: -e.x, y: e.y, z: e.z, owner: e });
  for (const s of SATS) {
    windowCmd(w, 'satellite', { id: s.id, side: s.side, offset: 0, kind: 'terminal', title: s.title, text: '상대의 잠금을 기다리는 중... (게임 속 연출)' });
  }
}

const layers = () => [
  report, volley,
  pressure({ cycle: 1.25, color: '#ffb3e6' }),
  fierce(['cage', 'snipe', 'cut'], { every: 0.55, delay: 2.5 })
];

const base = createBoss({
  name: 'DEADLOCK',
  title: '서로를 놓지 않는 쌍둥이',
  sprite: 'boss_deadlock',
  color: COLOR,
  r: 78,
  score: 45000,
  phases: [
    { name: '상호 배제 「MUTEX」', hint: '번갈아 때려라', hp: 390, time: 65, scripts: [crosslock, ...layers()], enter: lockUp },
    { name: '점유 대기 「HOLD & WAIT」', hint: '먼저 터진 쪽으로 빠져라', hp: 430, time: 65, scripts: [standoff, cycle, ...layers()], enter: lockUp },
    {
      name: '순환 대기 「CIRCULAR WAIT」', hint: '문장을 읽고 안전한 칸으로', hp: 460, time: 75,
      scripts: [(w) => queryLoop(w, 2, { delay: 3, every: 5 }), crosslock, cycle, ...layers()], enter: lockUp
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
      d.override = { x: -spread(w), y: -w.bounds.halfH * 0.1 + Math.sin(d.t * 0.9) * 40, z: 700 };
    }
    base.update(e, dt, w);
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
    e.x = clamp(b.x + spread(w) * 2, -w.bounds.halfW, w.bounds.halfW);
    e.y = b.y;
    e.z = Math.min(b.z, VIEW.Z_FAR);
  },
  onDamage(e, amount, w) {
    e.hp = e.maxHp;
    hit(e.data.owner, 'B', amount, w);
  }
};
