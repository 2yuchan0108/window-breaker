// 스테이지 4 「바이러스」 구역의 몹.
import { VIEW, TAU, clamp, lerp } from '../core/shared.js';
import { setup, hover, telegraph } from './enemies.js';
import { notifyKill } from './overlays.js';
import { amount, pace, aimed, ring, shot, predict } from './patterns.js';

// 논리 폭탄이 노릴 수 있는 종류
export const BOMB_TARGETS = ['virus', 'worm', 'trojan'];
const onDeath = (e, w) => notifyKill(w, e.type);

const COPY_AT = 0.4;

// 바이러스체: 지금 위치와 이동 앞쪽을 번갈아 노린다.
function* virusFire(e, w) {
  yield w.rng.range(0.15, 0.7);
  for (let k = 0; ; k++) {
    yield* telegraph(e, 0.3);
    if (k % 3 === 2) {
      aimed(w, e, { n: amount(w, 3, 2), spacing: 85, T: 2.2, color: '#7dff5a', r: 12 });
    } else {
      const aim = k % 3 ? predict(w, 0.8, 1, 'linear') : w.player;
      shot(w, e, aim.x, aim.y, 2.1, { color: '#7dff5a', r: 12 });
    }
    yield pace(w, 1.4);
  }
}

const virus = {
  hp: 10, r: 32, score: 150, sprite: 'virus', color: '#7dff5a',
  init: (e, w, o) => setup(e, w, o, { hz: 580, enter: o.copy ? 0.5 : 1.4, stay: 10, bob: 34, guard: !o.copy }),
  update: (e, dt, w) => { hover(e, dt, w, virusFire); },
  // 죽기 직전에 한 번, 둘로 복제한다
  onDamage(e, amount, w) {
    const d = e.data;
    if (d.copied || e.hp <= 0 || e.hp > e.maxHp * COPY_AT) return;
    d.copied = true;
    const hp = Math.max(1, Math.round(e.maxHp * COPY_AT));
    e.hp = hp;
    const side = d.fx > 0 ? -1 : 1;
    const twin = w.spawnEnemy('virus', {
      x: e.x, y: e.y, z: e.z, sx: e.x, sy: e.y, sz: e.z, copy: true,
      fx: clamp(d.fx + side * 0.35, -1, 1), fy: d.fy, stay: Math.max(3, d.stay - d.t)
    });
    twin.data.copied = true;
    twin.hp = hp;
    w.emit('sfx', { name: 'glitch' });
    w.emit('fx', { kind: 'spark', x: e.x, y: e.y, z: e.z, color: e.color ?? '#7dff5a' });
  },
  onDeath
};

// 웜: 마디 하나가 적 하나. 같은 길을 시간차로 따라간다.
const SEG_DELAY = 0.2;
const WORM_STAY = 11;

const SPLIT_TIME = 0.9;

// 몸통이 끊기면 뒤쪽은 새 웜이 되어 반대 방향, 다른 높이로 갈라진다 (센티피드처럼)
function splitWorm(w, dead) {
  const { leader } = dead.data;
  if (!leader || leader.dead) return; // 머리를 맞으면 갈라질 것이 없다
  const follower = (of) => w.enemies.find((o) => o.type === 'worm' && !o.dead && o.data.leader === of);
  let seg = follower(dead);
  if (!seg) return;
  const dir = -seg.data.dir;
  const fy = seg.data.fy <= 0 ? seg.data.fy + 0.7 : seg.data.fy - 0.7;
  seg.data.leader = null;
  seg.data.shoot = Math.max(seg.data.shoot, 0.8);
  for (; seg; seg = follower(seg)) {
    const d = seg.data;
    Object.assign(d, { dir, fy });
    const to = wormAt(d, w, Math.max(0, d.t));
    // 순간이동하지 않게 지금 자리에서 새 길로 서서히 옮겨 간다
    d.off = { x: seg.x - to.x, y: seg.y - to.y, z: seg.z - to.z, k: 1 };
  }
  w.emit('sfx', { name: 'glitch' });
  w.emit('fx', { kind: 'spark', x: dead.x, y: dead.y, z: dead.z, color: dead.color });
}

function wormAt(d, w, t) {
  const { halfW, halfH } = w.bounds;
  return {
    x: Math.sin(t * 0.9 + d.phase) * halfW * 0.75 * d.dir,
    y: clamp(d.fy * halfH * 0.7 + Math.sin(t * 1.9 + d.phase) * halfH * 0.18, -halfH, halfH),
    z: 620 + Math.cos(t * 0.9 + d.phase) * 140 + Math.max(0, 1.5 - t) * 560 + Math.max(0, t - WORM_STAY) * 800
  };
}

const worm = {
  hp: 5, r: 26, score: 80, sprite: 'worm', color: '#c6ff4d',
  dropTable: { score: 0.3, power: 0.04 },
  init(e, w, o) {
    setup(e, w, o);
    const seg = o.seg ?? 0;
    Object.assign(e.data, {
      seg, leader: o.leader ?? null, dir: o.dir ?? 1, phase: o.phase ?? 0,
      t: -seg * SEG_DELAY, shoot: w.rng.range(0.2, 1.0)
    });
    Object.assign(e, wormAt(e.data, w, 0));
  },
  update(e, dt, w) {
    const d = e.data;
    d.t += dt;
    Object.assign(e, wormAt(d, w, Math.max(0, d.t)));
    if (d.off) {
      d.off.k -= dt / SPLIT_TIME;
      if (d.off.k <= 0) d.off = null;
      else {
        const k = d.off.k * d.off.k * (3 - 2 * d.off.k);
        e.x += d.off.x * k;
        e.y += d.off.y * k;
        e.z += d.off.z * k;
      }
    }
    if (d.t > WORM_STAY && e.z > VIEW.Z_FAR) { e.dead = true; return; }
    // 앞 마디가 사라지면 그다음 마디가 머리가 되어 쏜다
    if ((d.leader && !d.leader.dead) || w.state !== 'playing' || d.t < 1.6 || d.t > WORM_STAY) return;
    d.shoot -= dt;
    d.tele = d.shoot < 0.3 ? 1 - Math.max(0, d.shoot) / 0.3 : 0;
    if (d.shoot > 0) return;
    d.shoot = pace(w, 1.9);
    aimed(w, e, { n: 1, T: 1.8, kind: 'needle', color: '#c6ff4d', r: 11 });
  },
  onDeath(e, w) {
    onDeath(e, w);
    splitWorm(w, e);
  }
};

export function spawnWorm(w, { length = 5, fy = -0.3, dir = 1 } = {}) {
  const phase = w.rng.range(0, TAU);
  const segs = [];
  for (let i = 0; i < length; i++) {
    segs.push(w.spawnEnemy('worm', { x: 0, y: 0, z: VIEW.Z_FAR, seg: i, leader: segs[i - 1], fy, dir, phase }));
  }
  return segs;
}

// 트로이 목마: 아이템처럼 다가오다가 가까워지면 정체를 드러내고 터진다.
const REVEAL_Z = 430;
const FUSE = 0.7;

const trojan = {
  hp: 11, r: 28, score: 250, sprite: 'trojan', color: '#ffd84d',
  dropTable: ['power', 'score'],
  init(e, w, o) {
    setup(e, w, o);
    Object.assign(e.data, { revealed: false, fuse: FUSE });
  },
  update(e, dt, w) {
    const d = e.data;
    d.t += dt;
    if (w.state !== 'playing') return;
    if (!d.revealed) {
      e.z -= 250 * w.diff.bulletSpeed * dt;
      // 자석에 끌리는 아이템처럼 슬금슬금 다가온다
      const k = Math.min(1, dt * 0.7);
      e.x = lerp(e.x, w.player.x * 0.7, k);
      e.y = lerp(e.y, w.player.y * 0.7, k);
      if (e.z <= REVEAL_Z) {
        e.z = REVEAL_Z;
        d.revealed = true;
        w.emit('sfx', { name: 'glitch' });
      }
      return;
    }
    d.fuse -= dt;
    if ((d.fuse * 8) % 1 > 0.5) e.hitFlash = 0.05;
    if (d.fuse > 0) return;
    e.dead = true; // 자폭: 점수 없음, 논리 폭탄도 켜지 않는다
    const p = w.player;
    ring(w, e, { cx: p.x, cy: p.y, R: 95, n: amount(w, 9), gapAt: w.rng.range(0, TAU), gapW: 1.3, T: 1.5, color: '#ffd84d', r: 11 });
    shot(w, e, p.x, p.y, 1.9, { kind: 'big', r: 16, color: '#ff9f1c' });
    w.emit('fx', { kind: 'explosion', x: e.x, y: e.y, z: e.z, color: e.color, size: 40 });
    w.emit('sfx', { name: 'explode' });
  },
  onDeath
};

export const VIRUS_ENEMIES = { virus, worm, trojan };
