// 스테이지 4 「데이터베이스」 구역의 몹: 중복 데이터, 인덱스, NULL, SQL 인젝션(과 주사기).
import { VIEW, TAU, clamp } from '../core/shared.js';
import { setup, hover } from './enemies.js';
import { amount, pace, aimed, ring, zone, predict } from './patterns.js';

// ── 중복 데이터: 두 마리가 대칭으로 움직인다. 하나만 없애면 남은 쪽이 되살린다. ──
export const DUPE_REVIVE = 3.0;

function* dupeFire(e, w) {
  yield e.data.second ? 1.5 : 0.7;
  for (;;) {
    aimed(w, e, { n: amount(w, 2), spacing: 70, T: 2.1, color: '#e0b3ff', r: 12 });
    yield pace(w, 1.7);
  }
}

const dupe = {
  hp: 11, r: 34, score: 200, sprite: 'dupe', color: '#c77dff',
  dropTable: { score: 0.4, power: 0.08 },
  init(e, w, o) {
    const fx = o.fx || -0.4;
    setup(e, w, { ...o, fx }, { hz: 580, stay: 12 });
    Object.assign(e.data, { pair: null, revive: 0, second: !!o.twinOf });
    if (o.twinOf) {
      e.data.pair = o.twinOf;
      e.data.phase = o.twinOf.data.phase;
    } else {
      e.data.pair = w.spawnEnemy('dupe', { x: 0, y: 0, z: VIEW.Z_FAR, fx: -fx, fy: o.fy, stay: o.stay, twinOf: e });
    }
  },
  update(e, dt, w) {
    if (!hover(e, dt, w, dupeFire)) return;
    const d = e.data;
    if (d.revive <= 0 || w.state !== 'playing') return;
    d.revive -= dt;
    if (d.revive > 0) return;
    d.revive = 0;
    const lost = d.pair;
    d.pair = w.spawnEnemy('dupe', {
      x: 0, y: 0, z: VIEW.Z_FAR, fx: lost.data.fx, fy: lost.data.fy, stay: Math.max(5, d.enter + d.stay - d.t), twinOf: e
    });
    w.emit('sfx', { name: 'restore' });
  },
  onDeath(e) {
    const other = e.data.pair;
    if (other && !other.dead) other.data.revive = DUPE_REVIVE;
  }
};

// ── 인덱스: 지나온 자리를 색인해 두었다가 한꺼번에 친다. ──
const SAMPLES = 5;

function* indexScan(e, w) {
  yield 0.6;
  for (;;) {
    const marks = (e.data.marks = []);
    for (let i = 0; i < SAMPLES; i++) {
      const { x, y } = w.player;
      if (marks.every((m) => Math.hypot(m.x - x, m.y - y) > 60)) {
        marks.push({ x, y });
        w.emit('fx', { kind: 'spark', x, y, z: 0, color: '#7ee8fa' });
      }
      yield 0.45;
    }
    while (w.query || w.queryPending) yield 0.25;
    for (const m of marks) zone(w, m.x, m.y, 58, { warn: 1.15, color: '#7ee8fa' });
    const next = predict(w, 0.9, 1, 'linear');
    zone(w, next.x, next.y, 58, { warn: 1.15, color: '#7ee8fa' });
    w.emit('sfx', { name: 'query' });
    yield 1.4;
    e.data.marks = [];
    aimed(w, e, { n: amount(w, 3), spacing: 75, T: 2.0, color: '#7ee8fa', r: 12 });
    yield pace(w, 1.4);
  }
}

const index = {
  hp: 28, r: 42, score: 450, sprite: 'index', color: '#7ee8fa',
  dropTable: ['score', 'power'],
  init(e, w, o) {
    setup(e, w, o, { hz: 660, stay: 12, bob: 12 });
    e.data.marks = [];
  },
  update(e, dt, w) {
    hover(e, dt, w, indexScan);
  }
};

// ── NULL: 몸이 보이지 않는다. 조준이 닿거나 맞으면 윤곽이 드러난다. ──
function* nullFire(e, w) {
  yield 0.8;
  for (let k = 0; ; k++) {
    if (k % 2) aimed(w, e, { n: amount(w, 3), spacing: 58, T: 2.0, color: '#f1f2f6', r: 11 });
    else ring(w, e, { cx: w.player.x, cy: w.player.y, R: 95, n: amount(w, 10), gapAt: w.rng.range(0, TAU), gapW: 1.5, T: 2.4, color: '#a4b0be', r: 11 });
    yield pace(w, 1.8);
  }
}

const nullobj = {
  hp: 20, r: 40, score: 400, sprite: 'nullobj', color: '#a4b0be',
  dropTable: { score: 0.6, power: 0.15, bomb: 0.05 },
  init(e, w, o) {
    setup(e, w, o, { hz: 600, stay: 11, bob: 40 });
    e.data.reveal = 0;
  },
  update(e, dt, w) {
    const d = e.data;
    const seen = w.aim?.target === e || e.hitFlash > 0;
    d.reveal = clamp(d.reveal + (seen ? 4 : -1.2) * dt, 0, 1);
    hover(e, dt, w, nullFire);
  }
};

// ── SQL 인젝션: 주사기를 날린다. 맞으면 좌우 조작이 반대. 주사기는 쏘아 떨어뜨릴 수 있다. ──
export const CONFUSE_TIME = 3;
const SYRINGE_T = 1.9;
const COMMIT_Z = 90;  // 여기부터 직선. 코앞까지 따라오므로 쏘거나 대시해야 피한다

function* injectorFire(e, w) {
  yield 0.8;
  for (;;) {
    // 쿼리를 읽는 동안에는 찌르지 않는다
    while (w.query || w.queryPending) yield 0.25;
    // 몸통을 겨눈 탄에 바로 맞아 사라지지 않게 양옆으로 벌려서 던진다
    for (const side of [-1, 1]) w.spawnEnemy('syringe', { x: e.x + side * 170, y: e.y - 40, z: e.z });
    w.emit('sfx', { name: 'inject' });
    yield 1.0;
    aimed(w, e, { n: amount(w, 3), spacing: 90, T: 2.1, color: '#7bed9f', r: 11 });
    yield pace(w, 2.4);
  }
}

const injector = {
  hp: 36, r: 40, score: 450, sprite: 'injector', color: '#7bed9f',
  dropTable: ['score', 'power'],
  init: (e, w, o) => setup(e, w, o, { hz: 640, stay: 12 }),
  update(e, dt, w) {
    hover(e, dt, w, injectorFire);
  }
};

const syringe = {
  hp: 14, r: 28, score: 100, sprite: 'syringe', color: '#7bed9f',
  dropTable: [],
  init(e, w) {
    e.contactDamage = 0;
    e.data = { speed: e.z / (SYRINGE_T / w.diff.bulletSpeed), vx: 0, vy: 0, passed: false };
  },
  update(e, dt, w) {
    if (w.state !== 'playing') return;
    const d = e.data;
    const p = w.player;
    if (e.z > COMMIT_Z) {
      const eta = Math.max(0.15, e.z / d.speed);
      d.vx = (p.x - e.x) / eta;
      d.vy = (p.y - e.y) / eta;
    }
    e.x += d.vx * dt;
    e.y += d.vy * dt;
    e.z -= d.speed * dt;
    if (e.z <= 0 && !d.passed) {
      d.passed = true;
      const dodged = p.invuln > 0 || p.dashTime > 0 || p.bombTime > 0 || w.query;
      if (!dodged && Math.hypot(e.x - p.x, e.y - p.y) < 55) {
        p.confused = CONFUSE_TIME;
        e.dead = true;
        w.emit('sfx', { name: 'inject' });
        w.emit('flash', { color: '#7bed9f', duration: 0.25 });
        w.emit('banner', { title: '조작 반전', subtitle: '좌우가 뒤집혔다', duration: 1.4, style: 'warning' });
      }
    }
    if (e.z < -120) e.dead = true;
  }
};

export const DATABASE_ENEMIES = { dupe, index, nullobj, injector, syringe };
