// 스테이지 4 첫 보스: 랜섬웨어. 체력 대신 제한시간 안에 "해제 포인트"를 모아야 한다.
// 포인트는 내 점수가 아니라 랜섬웨어 창(world.overlays 의 'ransom')에 쌓인다.
import { VIEW, TAU, clamp, lerp } from '../../core/shared.js';
import { setup, hover, pose, onPlane, above } from '../enemies.js';
import { createScript } from '../script.js';
import { sweep, drift, dyingFx, calmWindow, windowCmd } from '../boss.js';
import { clearOverlays } from '../overlays.js';
import { amount, pace, wall, zone, aimed, predict, safeX, safeY, pressure, halo, fierce, huntClear, movingBeam, rotatingBeam } from '../patterns.js';

export const RANSOM_TIME = 90;
export const RANSOM_PENALTY = 3;
export const RANSOM_GOAL = 1450;
export const BODY_POINTS = 0.74; // 본체에 준 피해 1 당
export const FILE_POINTS = 36;   // 암호화 파일 하나
const GOAL_SCALE = { easy: 1, normal: 1, hard: 0.9 };
const INTRO = 3;
const FAILED = 2.2;
const DYING = 2.6;
const HOME_Z = 700;
const COLOR = '#ff4d4d';
const PHASE_NAMES = ['파일 잠금 「ENCRYPT」', '키 암호화 「KEYLOCK」', '최후 통첩 「DEADLINE」'];

const ransomOverlay = (w) => w.overlays.find((o) => o.kind === 'ransom');

// 게임 창 바깥 위쪽
function placeOverlay(w, o) {
  o.x = 0;
  o.y = -(w.bounds.halfH + VIEW.MARGIN) - o.h / 2 - 8;
}

export function addPoints(w, n) {
  const o = ransomOverlay(w);
  if (!o || o.state !== 'locked' || w.state !== 'playing') return;
  o.points = Math.min(o.goal, o.points + n);
}

// ── 암호화 파일: 부수면 포인트. 본체 둘레를 방패처럼 공전하며 조각을 쏜다. ──
function* fileFire(e, w) {
  yield 2.6;
  for (;;) {
    aimed(w, e, { n: 1, T: 1.9, kind: 'shard', color: '#ff8fa3', r: 12 });
    yield pace(w, 2.4);
  }
}

const ORBIT_R = 205;
const ORBIT_STAY = 9;

// 공전 궤도 위의 자리. 앞(플레이어 쪽)으로 조금 나와 본체를 가린다.
function orbitAt(head, angle, w) {
  const { halfW, halfH } = w.bounds;
  return {
    x: clamp(head.x + Math.cos(angle) * ORBIT_R, -halfW, halfW),
    y: clamp(head.y + Math.sin(angle) * ORBIT_R * 0.65, -halfH, halfH),
    z: head.z - 150 - Math.sin(angle) * 60
  };
}

export const cryptfile = {
  hp: 10, r: 32, score: 200, sprite: 'cryptfile', color: '#ff8fa3',
  dropTable: { power: 0.2, score: 0.4 },
  init(e, w, o) {
    setup(e, w, o, { hz: 520, enter: 0.9, stay: 7, bob: 30 });
    if (o.head) Object.assign(e.data, { head: o.head, angle: o.angle });
  },
  update(e, dt, w) {
    const d = e.data;
    if (!d.head) { hover(e, dt, w, fileFire); return; }
    d.t += dt;
    d.angle += dt * 1.2;
    if (d.t > ORBIT_STAY || d.head.dead) {
      // 궤도를 벗어나 사라진다
      e.z += 700 * dt;
      if (e.z > VIEW.Z_FAR || d.head.dead) e.dead = true;
      return;
    }
    const to = orbitAt(d.head, d.angle, w);
    const u = Math.min(1, d.t / d.enter);
    e.x = lerp(d.head.x, to.x, u);
    e.y = lerp(d.head.y, to.y, u);
    e.z = to.z;
    if (u >= 1 && w.state === 'playing') {
      d.script ??= createScript(fileFire(e, w));
      d.script.update(dt);
    }
  },
  onDeath: (e, w) => addPoints(w, FILE_POINTS)
};

// ── 공격 ──
function* files(w, e) {
  yield 1.0;
  for (let k = 0; ; k++) {
    const n = k % 3 === 2 ? 4 : 3;
    const base = w.rng.range(0, TAU);
    for (let i = 0; i < n; i++) {
      w.spawnEnemy('cryptfile', { x: e.x, y: e.y, z: e.z, fx: 0, fy: 0, head: e, angle: base + (i / n) * TAU });
    }
    yield ORBIT_STAY + 0.6;
  }
}

// 사슬 한 가닥. 예고 선이 먼저 뜨고, 그 자리에 사슬이 팽팽하게 걸린다.
function chain(w, x1, y1, x2, y2, { warn = 1.15, active = 0.55 } = {}) {
  movingBeam(w, () => ({ x1, y1, x2, y2 }), { width: 34, warn, active, style: 'chain', color: COLOR });
}

// 사슬 던지기: 몸에서 노린 자리를 꿰뚫어 화면 끝까지. 세 가닥이 차례로 걸린다.
function* throwChains(w, e) {
  const reach = Math.hypot(w.bounds.halfW, w.bounds.halfH) * 2.4;
  e.data.override = above(w.rng.sign() * w.bounds.halfW * 0.6, -w.bounds.halfH * 0.55, 700);
  yield* pose(e, 'charge', 0.8);
  for (let i = 0; i < 3; i++) {
    const from = onPlane(e);
    const aim = predict(w, 0.9, 1, i % 2 ? 'now' : 'curve');
    const a = Math.atan2(aim.y - from.y, aim.x - from.x);
    chain(w, from.x, from.y, from.x + Math.cos(a) * reach, from.y + Math.sin(a) * reach);
    w.emit('sfx', { name: 'locked' });
    yield* pose(e, 'dash', 0.5);
  }
  e.data.override = null;
  yield 1.2;
}

// 구역 잠금: 사슬 네 가닥이 플레이어 둘레에 네모 감옥을 치고, 안쪽에 자물쇠가 떨어진다.
function* vault(w) {
  const half = 125;
  const { halfW, halfH } = w.bounds;
  const cx = clamp(w.player.x, -halfW + half, halfW - half);
  const cy = clamp(w.player.y, -halfH + half, halfH - half);
  for (const s of [-1, 1]) {
    chain(w, cx + s * half, -halfH - 60, cx + s * half, halfH + 60, { warn: 1.0, active: 2.0 });
    chain(w, -halfW - 60, cy + s * half, halfW + 60, cy + s * half, { warn: 1.0, active: 2.0 });
  }
  yield 1.2;
  zone(w, w.player.x, w.player.y, 62, { warn: 1.2, color: COLOR });
  yield 2.3;
}

// 사슬 휘두르기: 몸에 매단 사슬이 아래쪽을 쓸고 간다.
function* swingChain(w, e) {
  const side = w.rng.sign();
  e.data.override = above(side * w.bounds.halfW * 0.3, -w.bounds.halfH * 0.7, 650);
  yield 0.5;
  const from = onPlane(e);
  const down = Math.PI / 2;
  rotatingBeam(w, from.x, from.y, down - side * 1.3, down + side * 1.1, { width: 34, warn: 1.2, active: 1.5, style: 'chain', color: COLOR });
  yield* pose(e, 'spin', 2.6);
  e.data.override = null;
}

// 파일 조각 벽: 가로 띠 한 장, 틈 하나.
function* shardWall(w) {
  const gx = safeX(w);
  const gy = safeY(w);
  wall(w, { gapX: gx, gapY: gy, gapR: 110, T: 2.7, filter: (x, y) => Math.abs(y - gy) < 170, color: '#ff8fa3' });
  yield 3.2;
}

// 키 암호화: 대시나 폭탄을 몇 초 잠근다.
function* encrypt(w, e, dash) {
  const key = dash ? '대시' : '폭탄';
  w.emit('banner', { title: `키 암호화: ${key}`, subtitle: '곧 사용할 수 없게 된다', duration: 1.8, style: 'warning' });
  w.emit('sfx', { name: 'warn' });
  yield 1.4;
  if (dash) w.player.dashLock = 4;
  else w.player.bombLock = 8;
  w.emit('sfx', { name: 'locked' });
  // 잠긴 동안의 공격은 걸어서 피할 수 있는 것만
  for (let i = 0; i < 3; i++) {
    aimed(w, e, { n: amount(w, 3), spacing: 90, T: 2.1, color: '#ffffff', r: 12 });
    yield 0.9;
  }
}

function* cycle(w, e) {
  yield 1.2;
  let dash = true;
  for (;;) {
    yield* throwChains(w, e);
    while (!huntClear(w, 'strike')) yield 0.25;
    yield* shardWall(w);
    yield* vault(w);
    yield* swingChain(w, e);
    if (e.phase >= 1) {
      yield* encrypt(w, e, dash);
      dash = !dash;
    }
    yield pace(w, 2.2);
  }
}

// 층: 파일(목표) + 장판/벽(cycle) + 조준 압박 + 추적 + 고리. 모두 걸어서 피할 수 있어 대시 잠금 중에도 공정하다.
const SCRIPTS = [
  files, cycle,
  pressure({ cycle: 1.0, color: '#ff8fa3' }),
  fierce(['cage', 'snipe', 'cut', 'pincer'], { every: 0.85, delay: 2 }),
  halo({ every: 1.9, color: '#ffb3b3' })
];

function startFight(e, w) {
  const d = e.data;
  d.state = 'fight';
  d.pt = 0;
  ransomOverlay(w).state = 'locked';
  e.invulnerable = false;
  d.scripts = SCRIPTS.map((gen) => createScript(gen(w, e)));
}

function setPhase(e, w, index) {
  e.phase = index;
  e.phaseName = PHASE_NAMES[index];
  w.emit('banner', { title: e.phaseName, subtitle: index ? '' : '파일을 부숴 해제 포인트를 모아라', duration: 2.2, style: 'spell' });
  w.emit('sfx', { name: 'bossPhase' });
}

function release(e, w) {
  w.player.dashLock = 0;
  w.player.bombLock = 0;
  e.data.scripts = [];
  e.data.override = null;
  e.data.pose = null;
  e.invulnerable = true;
  sweep(w, true);
  calmWindow(w);
}

function fail(e, w) {
  const d = e.data;
  release(e, w);
  d.state = 'failed';
  d.pt = 0;
  ransomOverlay(w).state = 'failed';
  w.emit('banner', { title: '시간 초과', subtitle: `체력 -${RANSOM_PENALTY}`, duration: FAILED, style: 'warning' });
  w.emit('flash', { color: COLOR, duration: 0.4 });
  w.emit('sfx', { name: 'locked' });
  windowCmd(w, 'shake', { power: 18, duration: 0.6 });
  w.damagePlayer(RANSOM_PENALTY, 'ransom', { force: true });
}

export const ransomware = {
  hp: 100000, r: 100, score: 35000, sprite: 'boss_ransomware', color: COLOR, isBoss: true,
  dropTable: [{ kind: 'score', count: 10 }, { kind: 'power', count: 2 }, { kind: 'bomb' }, { kind: 'life', count: 2 }],
  init(e, w) {
    const goal = Math.round(RANSOM_GOAL * (GOAL_SCALE[w.difficulty] ?? w.diff.enemyHp));
    Object.assign(e, {
      name: 'RANSOMWARE', title: '파일을 인질로 잡은 자', gauge: true, phase: 0, phaseCount: PHASE_NAMES.length,
      phaseName: '', phaseHp: goal, phaseMaxHp: goal, timeLeft: RANSOM_TIME, invulnerable: true
    });
    e.data = { state: 'intro', t: 0, pt: 0, scripts: [], override: null, boom: 0, gap: { aim: 1.0, hunt: 0.9 } };
    e.x = 0; e.y = -w.bounds.halfH * 0.3; e.z = VIEW.Z_FAR;
    clearOverlays(w, ['ransom']);
    const o = {
      id: 'ransom', kind: 'ransom', x: 0, y: 0, w: 320, h: 190,
      timeLeft: RANSOM_TIME, timeMax: RANSOM_TIME, points: 0, goal, state: 'locked', t: 0
    };
    placeOverlay(w, o);
    w.overlays.push(o);
    w.emit('sfx', { name: 'bossIntro' });
    w.emit('banner', { title: e.name, subtitle: e.title, duration: INTRO, style: 'warning' });
    windowCmd(w, 'shake', { power: 10, duration: 1.0 });
  },
  update(e, dt, w) {
    const o = ransomOverlay(w);
    if (w.state !== 'playing' || !o) return;
    const d = e.data;
    d.t += dt;
    d.pt += dt;
    o.t += dt;
    placeOverlay(w, o);

    if (d.state === 'intro') {
      const u = Math.min(1, d.pt / INTRO);
      e.z = lerp(VIEW.Z_FAR, HOME_Z, 1 - (1 - u) * (1 - u));
      if (u >= 1) {
        startFight(e, w);
        setPhase(e, w, 0);
      }
      return;
    }
    if (d.state === 'dying') {
      dyingFx(e, w, dt, COLOR);
      if (d.pt >= DYING) w.killEnemy(e);
      return;
    }
    drift(e, dt, w);
    if (d.state === 'failed') {
      if (d.pt < FAILED) return;
      // 다시 시작: 모은 포인트는 절반 남는다
      o.points = Math.floor(o.points / 2);
      o.timeLeft = e.timeLeft = o.timeMax;
      e.phaseHp = o.goal - o.points;
      startFight(e, w);
      return;
    }

    o.timeLeft = Math.max(0, o.timeLeft - dt);
    e.timeLeft = o.timeLeft;
    e.phaseHp = o.goal - o.points;
    if (o.points >= o.goal) {
      release(e, w);
      o.state = 'paid';
      d.state = 'dying';
      d.pt = 0;
      w.emit('banner', { title: '잠금 해제', subtitle: '파일을 되찾았다', duration: 2.4, style: 'spell' });
      w.emit('flash', { color: '#8dff4a', duration: 0.3 });
      w.emit('sfx', { name: 'bigExplode' });
      return;
    }
    if (o.timeLeft <= 0) { fail(e, w); return; }
    const phase = Math.floor((o.points / o.goal) * PHASE_NAMES.length);
    if (phase > e.phase) setPhase(e, w, phase);
    for (const s of d.scripts) s.update(dt);
  },
  onDamage(e, amount, w) {
    e.hp = e.maxHp; // 체력으로는 쓰러지지 않는다
    if (e.data.state === 'fight') addPoints(w, amount * BODY_POINTS);
  },
  onDeath(e, w) {
    release(e, w);
    clearOverlays(w, ['ransom']);
    calmWindow(w, 1.2);
    w.emit('music', { track: 'none' });
  }
};
