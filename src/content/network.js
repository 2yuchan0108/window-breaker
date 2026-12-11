// 스테이지 4 「네트워크」 구역의 몹: 스팸, 방화벽, 패킷.
import { VIEW, clamp } from '../core/shared.js';
import { setup, hover } from './enemies.js';
import { spawnAd, closeAds } from './overlays.js';
import { pace, aimed, farFrom, shot, safeX, safeY, flightTime, noteWall } from './patterns.js';

const AD_EVERY = 2.5;
let serial = 0;

// ── 스팸: 죽을 때까지 바탕화면에 광고창을 뿌린다. ──
function* spamFire(e, w) {
  yield 1.2;
  for (;;) {
    aimed(w, e, { n: 1, T: 2.2, color: '#ff9ff3', r: 12 });
    yield pace(w, 2.2);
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
    e.data.ad -= dt;
    if (e.data.ad > 0) return;
    e.data.ad = AD_EVERY;
    spawnAd(w, e.data.id);
  },
  onDeath: (e, w) => closeAds(w, e.data.id)
};

// ── 패킷: 줄지어 가로지르며 조준탄. ──
const CROSS = 6.5;

const packet = {
  hp: 6, r: 26, score: 120, sprite: 'packet', color: '#48dbfb',
  dropTable: { score: 0.3, power: 0.06 },
  init(e, w, o) {
    setup(e, w, o);
    Object.assign(e.data, { dir: o.dir ?? 1, t: -(o.wait ?? 0), shoot: 1.2 });
    Object.assign(e, { x: -e.data.dir * w.bounds.halfW * 1.3, y: e.data.fy * w.bounds.halfH * 0.8, z: 620 });
  },
  update(e, dt, w) {
    const d = e.data;
    d.t += dt;
    const u = Math.max(0, d.t) / CROSS;
    e.x = d.dir * (u * 2.6 - 1.3) * w.bounds.halfW;
    e.y = clamp(d.fy * w.bounds.halfH * 0.8 + Math.sin(u * 9) * 24, -w.bounds.halfH, w.bounds.halfH);
    if (u >= 1) { e.dead = true; return; }
    if (d.t < 0 || w.state !== 'playing' || Math.abs(e.x) > w.bounds.halfW) return;
    d.shoot -= dt;
    if (d.shoot > 0) return;
    d.shoot = pace(w, 2.6);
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

export const NETWORK_ENEMIES = { spam, firewall, packet };
