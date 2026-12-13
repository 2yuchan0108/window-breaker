// 스테이지 4 두 번째 보스: 웜 퀸. 긴 몸통을 끌고 다니며, 바탕화면에 자기 복제 창을 늘린다.
import { VIEW, TAU, clamp, lerp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import { setup, hover, pose, calmPose, above } from '../enemies.js';
import { spawnWorm } from '../virus.js';
import { amount, pace, ring, shot, aimed, zone, curve, predict, pressure, halo, fierce, ZONERS, huntClear, movingBeam } from '../patterns.js';

const SEGMENTS = 8;
const SEG_DELAY = 0.17; // 몸통이 머리를 따라오는 시간차
const BODY_SHARE = 0.4; // 몸통에 준 피해가 본체에 전해지는 비율
const MAX_EGGS = 4;
const HATCH = 8;        // 알이 부화하기까지
const SIDES = ['left', 'right', 'top', 'bottom'];
const COLOR = '#b5ff3d';
let serial = 0;

// ── 몸통 마디: 머리가 지나간 자리를 따라간다. ──
export const wormbody = {
  hp: 100000, r: 36, score: 0, sprite: 'worm', color: COLOR,
  init(e, w, o) {
    e.data = { keep: true, seg: o.seg, head: o.head }; // head = 웜 퀸 본체
    e.r = Math.round(40 - o.seg * 1.8);
    Object.assign(e, { x: o.head.x, y: o.head.y, z: VIEW.Z_FAR });
  },
  update(e, dt, w) {
    const { head, seg } = e.data;
    if (head.dead) {
      e.dead = true;
      w.emit('fx', { kind: 'explosion', x: e.x, y: e.y, z: e.z, color: COLOR, size: e.r });
      return;
    }
    const trail = head.data.trail;
    if (!trail?.length) return;
    const p = trail[Math.max(0, trail.length - 1 - Math.round((seg + 1) * SEG_DELAY * 60))];
    e.x = p.x;
    e.y = p.y;
    e.z = clamp(p.z + (seg + 1) * 34, 200, VIEW.Z_FAR);
  },
  onDamage(e, amount, w) {
    e.hp = e.maxHp;
    // 폭탄은 모든 마디를 한꺼번에 때리므로 전달하지 않는다(본체는 직접 맞는다)
    if (!(w.player.bombTime > 0)) w.damageEnemy(e.data.head, amount * BODY_SHARE);
  }
};

// ── 알: 게임 속 알 하나 = 바탕화면의 복제 창 하나. 부수면 창도 닫힌다. ──
export const egg = {
  hp: 22, r: 40, score: 400, sprite: 'egg', color: '#e8ff9a',
  dropTable: ['score', 'power'],
  init(e, w, o) {
    setup(e, w, o, { hz: 560, enter: 1.0, stay: 999, bob: 8 });
    Object.assign(e.data, { satId: `worm-clone-${++serial}`, charge: 0, report: 0 });
    windowCmd(w, 'satellite', {
      id: e.data.satId, side: SIDES[serial % SIDES.length], offset: w.rng.range(-0.7, 0.7),
      kind: 'popup', title: 'WORM.CLONE', text: '자기 복제 중... 알을 부숴라'
    });
  },
  update(e, dt, w) {
    if (w.state !== 'playing' || !hover(e, dt, w)) return;
    const d = e.data;
    d.charge += dt / HATCH;
    d.report -= dt;
    if (d.report <= 0) {
      d.report = 0.12;
      windowCmd(w, 'satelliteState', { id: d.satId, hp: clamp(e.hp / e.maxHp, 0, 1), charge: clamp(d.charge, 0, 1) });
    }
    if (d.charge < 1) return;
    // 부화: 작은 웜이 튀어나온다
    e.dead = true;
    windowCmd(w, 'closeSatellite', { id: d.satId, shatter: false });
    spawnWorm(w, { length: 3, fy: d.fy, dir: d.fx < 0 ? -1 : 1 });
    w.emit('sfx', { name: 'glitch' });
  },
  onDeath(e, w) {
    windowCmd(w, 'closeSatellite', { id: e.data.satId, shatter: true });
    w.emit('sfx', { name: 'shatter' });
  }
};

const bodyOf = (w) => w.enemies.filter((o) => o.type === 'wormbody' && !o.dead);

// 머리가 크게 8자를 그리며 기어 다닌다. 돌진 중(d.rush)에는 건드리지 않는다.
function* slither(w, e) {
  let t = 0;
  for (;;) {
    t += 1 / 60;
    if (!e.data.rush) {
      const { halfW, halfH } = w.bounds;
      e.data.override = {
        x: Math.sin(t * 1.1) * halfW * 0.7,
        y: -halfH * 0.15 + Math.sin(t * 2.2) * halfH * 0.4,
        z: 700 + Math.cos(t * 1.1) * 120
      };
    }
    yield 0;
  }
}

// 마디가 머리부터 꼬리까지 차례로 뿌린다. 지금 자리와 가는 쪽을 번갈아 노린다.
function* ripple(w) {
  yield 1.5;
  for (;;) {
    const body = bodyOf(w);
    for (let i = 0; i < body.length; i++) {
      const aim = predict(w, 0.7, 1, i % 2 ? 'linear' : 'now');
      aimed(w, body[i], { n: 1, T: 2.0, color: COLOR, r: 13 });
      shot(w, body[i], aim.x, aim.y, 2.2, { color: '#e8ff9a', r: 11 });
      yield 0.16;
    }
    yield pace(w, 1.3);
  }
}

// 점액: 몸통이 지나간 자리와 발밑이 차례로 녹는다.
function* slime(w) {
  yield 2.5;
  for (let k = 0; ; k++) {
    while (!huntClear(w, 'cage')) yield 0.25;
    const body = bodyOf(w);
    const { halfW, halfH } = w.bounds;
    for (let i = k % 2; i < body.length; i += 3) {
      zone(w, clamp(body[i].x, -halfW, halfW), clamp(body[i].y, -halfH, halfH), 62, { warn: 1.3, active: 0.3, color: COLOR });
      yield 0.12;
    }
    const aim = predict(w, 0.9, 1, k % 2 ? 'now' : 'linear');
    zone(w, aim.x, aim.y, 70, { warn: 1.25, color: COLOR });
    yield pace(w, 2.0);
  }
}

// 몸통 돌진: 지나갈 길이 차례로 표시되고 머리가 덮친다.
function* rush(w, e) {
  while (!huntClear(w, 'strike')) yield 0.25;
  const { halfW } = w.bounds;
  const from = w.player.x > 0 ? -1 : 1;
  const to = predict(w, 1.2, 1, 'linear');
  const start = { x: from * halfW * 0.8, y: to.y * 0.3 };
  e.data.rush = true;
  e.data.override = { ...start, z: 800 };
  w.emit('sfx', { name: 'warn' });
  for (let i = 1; i <= 3; i++) {
    const u = i / 3;
    zone(w, start.x + (to.x - start.x) * u, start.y + (to.y - start.y) * u, 70, { warn: 1.15 + i * 0.12, active: 0.25, color: COLOR });
  }
  yield 1.0;
  e.data.override = above(to.x, to.y, 200);
  yield* pose(e, 'dash', 0.6);
  w.emit('shake', { power: 14, duration: 0.4 });
  windowCmd(w, 'shake', { power: 14, duration: 0.4 });
  ring(w, { x: to.x, y: to.y, z: 600 }, { cx: to.x, cy: to.y, R: 210, n: amount(w, 10), T: 2.0, color: '#e8ff9a' });
  yield 0.4;
  e.data.rush = false;
}

// 휘감아 조이기: 머리가 플레이어 둘레를 돌고, 몸 모양의 고리가 좁아진다. 벌어진 두 칸이 출구.
const COIL_SIDES = 10;
function* coil(w, e) {
  while (!huntClear(w, 'strike')) yield 0.25;
  const { halfW, halfH } = w.bounds;
  const c = { x: clamp(w.player.x, -halfW * 0.6, halfW * 0.6), y: clamp(w.player.y, -halfH * 0.5, halfH * 0.5) };
  const exit = w.rng.int(0, COIL_SIDES - 1);
  const turn = w.rng.sign();
  const rot = w.rng.range(0, TAU);
  const warn = 1.2;
  const active = 2.0;
  const radius = (u) => lerp(290, 125, u);
  const angle = (i, u) => rot + (i / COIL_SIDES) * TAU + u * 0.9 * turn;
  for (let i = 0; i < COIL_SIDES; i++) {
    if (i === exit || i === (exit + 1) % COIL_SIDES) continue;
    movingBeam(w, (u) => ({
      x1: c.x + Math.cos(angle(i, u)) * radius(u), y1: c.y + Math.sin(angle(i, u)) * radius(u),
      x2: c.x + Math.cos(angle(i + 1, u)) * radius(u), y2: c.y + Math.sin(angle(i + 1, u)) * radius(u)
    }), { width: 30, warn, active, style: 'cable', color: COLOR });
  }
  // 머리가 고리를 따라 돈다(몸통이 뒤를 이어 감긴다)
  e.data.rush = true;
  const delay = warn / Math.sqrt(w.diff.bulletSpeed);
  let t = 0;
  yield (dt) => {
    t += dt;
    const u = clamp((t - delay) / active, 0, 1);
    const a = angle(exit, u) - turn * (1.2 - t * 2.4);
    e.data.override = above(c.x + Math.cos(a) * radius(u), c.y + Math.sin(a) * radius(u), 450);
    e.data.pose = { name: 'spin', t: Math.min(1, t / (delay + active)) };
    return t >= delay + active;
  };
  e.data.pose = null;
  e.data.rush = false;
}

// 조이기와 돌진을 번갈아
function* squeezeRush(w, e) {
  yield 2.5;
  for (;;) {
    yield* coil(w, e);
    yield pace(w, 1.8);
    yield* rush(w, e);
    yield pace(w, 2.0);
  }
}

function* coils(w, e) {
  yield 4.0;
  for (;;) {
    yield* coil(w, e);
    yield pace(w, 4.5);
  }
}

function* replicate(w) {
  yield 1.5;
  const spots = [[-0.75, -0.4], [0.75, -0.4], [-0.6, 0.45], [0.6, 0.45]];
  for (let k = 0; ; k++) {
    const eggs = w.enemies.filter((o) => o.type === 'egg' && !o.dead);
    const [fx, fy] = spots[k % spots.length];
    if (eggs.length < MAX_EGGS) w.spawnEnemy('egg', { x: 0, y: 0, z: VIEW.Z_FAR, fx, fy });
    yield pace(w, 3.6);
  }
}

// 마지막 페이즈: 휘어 들어오는 송곳니
function* fangs(w, e) {
  yield 2.5;
  for (;;) {
    const p = w.player;
    for (const s of [-1, 1]) curve(w, e, p.x + s * 20, p.y, { ax: s * 260, T: 2.3, color: '#ffffff', r: 13 });
    yield pace(w, 2.2);
  }
}

const base = calmPose(createBoss({
  gap: { aim: 1, hunt: 0.9 }, // 노리는 탄 간격 (작을수록 자주)
  name: 'WORM QUEEN',
  title: '끝없이 복제되는 여왕',
  sprite: 'boss_worm',
  color: COLOR,
  r: 80,
  score: 40000,
  phases: [
    {
      name: '자기 복제 「REPLICATE」', hint: '알을 부수면 복제 창이 닫힌다', hp: 600, time: 45,
      scripts: [slither, replicate, coils, ripple, slime, pressure({ cycle: 1.0, color: COLOR }),
        fierce(['cage', 'snipe', 'line', 'stream'], { every: 0.55, delay: 2 }),
        fierce(ZONERS, { every: 2.2, delay: 3 })]
    },
    {
      name: '몸통 돌진 「CRAWL」', hint: '표시된 길에서 벗어나라', hp: 600, time: 45,
      scripts: [slither, squeezeRush, ripple, pressure({ cycle: 0.95, color: COLOR }),
        fierce(['cut', 'cage', 'pincer', 'stream'], { every: 0.55, delay: 1.5 }), halo({ every: 2.0, color: '#e8ff9a' })]
    },
    {
      name: '대증식 「OUTBREAK」', hp: 650, time: 50,
      scripts: [slither, replicate, squeezeRush, ripple, fangs, pressure({ cycle: 1.1, color: COLOR }),
        fierce(['line', 'cage', 'pincer', 'snipe'], { every: 0.6, delay: 1.5 })],
      enter(w) { windowCmd(w, 'wander', { radius: 60, speed: 0.9, duration: 45 }); }
    }
  ]
}));

export const wormqueen = {
  ...base,
  init(e, w, o) {
    base.init(e, w, o);
    e.data.trail = [];
    e.data.rush = false;
    for (let i = 0; i < SEGMENTS; i++) w.spawnEnemy('wormbody', { x: 0, y: 0, z: VIEW.Z_FAR, seg: i, head: e });
  },
  update(e, dt, w) {
    base.update(e, dt, w);
    const d = e.data;
    if (d.state !== 'fight') d.rush = false;
    d.trail.push({ x: e.x, y: e.y, z: e.z });
    if (d.trail.length > 120) d.trail.shift();
  }
};
