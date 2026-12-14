// 지원 아이콘: 전장을 떠다니는 아군 오브젝트. 쏴서 부수면 특수 효과를 준다. 놓치면 사라진다.
// 적(world.enemies)과 따로 둔다(world.supports): 웨이브 종료 판정, 폭탄, 적 탄과 섞이지 않는다.
//
// world.supports: 화면의 아이콘 {support:true, kind, x,y,z, r, hp, maxHp, age, life, hitFlash, dead, velX, velY, velZ}
// world.buffs: {shield(남은 횟수), scan, slow, helper(남은 초)}
// world.bulletSlow: 적 탄 속도 배율. 보스가 쓰는 world.bulletTime(정지·되감기·배속)은 건드리지 않고 곱해진다.
// 원복: 아이콘과 효과는 게임이 끝날 때(clearSupports)만 지운다. 페이즈 전환·보스 처치·구역 이동에서는
//       효과가 유지된다(직접 얻어 낸 것이므로). 보호막은 맞을 때까지, 나머지는 시간이 다 될 때까지.
import { VIEW, clamp, lerp, createRng } from '../core/shared.js';

export const SUPPORT_KINDS = {
  shield: { name: '보호막', color: '#46d9ff', time: 0, get: '다음 피격 한 번을 막는다' },
  scan: { name: '백신', color: '#5dffc0', time: 2, get: '탄과 장판을 지운다' },
  slow: { name: '감속', color: '#b79bff', time: 6, get: '적 탄이 느려진다' },
  helper: { name: '도우미', color: '#ffc14d', time: 10, get: '지원기 2대가 함께 쏜다' },
  restore: { name: '복원', color: '#ff6fb5', time: 0, get: '체력 +2' }
};
export const BUFF_KINDS = ['shield', 'slow', 'helper', 'scan']; // HUD 에 보이는 순서

export const SUPPORT = {
  z: 420,           // 떠다니는 깊이
  r: 52,            // 판정 반지름(월드)
  hp: 12,           // 부수는 데 필요한 피해 (파워 1 로 약 0.5초)
  life: 9,          // 화면에 머무는 시간
  first: 9,         // 첫 등장까지의 전투 시간
  every: [16, 22],  // 웨이브 중 간격(초)
  bossEvery: [12, 16],
  lowRush: 1.7,     // 체력이 적으면 간격이 이 배만큼 빨리 흐른다
  restoreGap: 40,   // 복원을 얻은 뒤 다시 나오기까지
  heal: 2,
  slow: 0.55,
  shieldInvuln: 1.4,
  droneDamage: 0.6,
  droneEvery: 0.14
};

const SCREEN = 1 - VIEW.CAM_FOLLOW;
const DEPTH = VIEW.FOCAL / (VIEW.FOCAL + SUPPORT.z);
const KEEP = 44; // 아이콘의 화면 반지름(라벨 포함). 지워진 곳·분할선에서 이만큼 떨어진다

const noBuffs = () => ({ shield: 0, scan: 0, slow: 0, helper: 0 });

export function initSupports(w, seed) {
  w.supports = [];
  w.buffs = noBuffs();
  w.bulletSlow = 1;
  // 따로 난수를 둔다: 지원 아이콘이 적의 공격 순서를 바꾸지 않게
  w.support = {
    rng: createRng(Number.isFinite(seed) ? (seed ^ 0x5a17c9) >>> 0 : undefined),
    wait: SUPPORT.first, last: null, restoreAt: 0, drone: 0, seen: 0
  };
}

export function clearSupports(w) {
  w.supports.length = 0;
  w.buffs = noBuffs();
  w.bulletSlow = 1;
}

// 지원기 i(0,1) 의 위치 (기체 양옆)
export function droneAt(w, i) {
  const p = w.player;
  return { x: p.x + (i ? 66 : -66), y: p.y + 6 + Math.sin(w.t * 3 + i * Math.PI) * 8 };
}

// 아이콘이 다닐 수 있는 화면 영역(창 중심 기준). 창이 분열됐으면 내가 있는 조각 안.
export function supportRegion(w) {
  const halfW = w.bounds.halfW + VIEW.MARGIN;
  const halfH = w.bounds.halfH + VIEW.MARGIN;
  const box = {
    x0: -halfW + 80, x1: halfW - 80,
    y0: -halfH + 170, // HUD 와 보스 바 아래
    y1: Math.max(-halfH + 230, halfH * 0.22)
  };
  const cut = w.split;
  if (!cut) return box;
  const reach = cut.gap / 2 + KEEP;
  if (cut.x !== null && cut.x !== undefined) {
    if (w.player.x * SCREEN < cut.x) box.x1 = Math.min(box.x1, cut.x - reach);
    else box.x0 = Math.max(box.x0, cut.x + reach);
  }
  if (cut.y !== null && cut.y !== undefined) {
    // 위아래로 갈라지면 조각이 낮다: 조각 전체(HUD 아래)를 쓴다
    if (w.player.y * SCREEN < cut.y) {
      box.y1 = Math.min(box.y1, cut.y - reach);
      box.y0 = Math.min(box.y0, box.y1);
    } else {
      box.y0 = Math.max(box.y0, cut.y + reach);
      box.y1 = Math.max(box.y1, Math.min(halfH - 100, box.y0 + 80));
    }
  }
  return box;
}

const visible = (w, x, y) => !(w.erased ?? []).some((r) =>
  x > r.x - KEEP && x < r.x + r.w + KEEP && y > r.y - KEEP && y < r.y + r.h + KEEP);

// 지금 있어야 할 화면 위치: 한쪽에서 반대쪽으로 흘러간다
function wanted(w, s) {
  const box = supportRegion(w);
  const u = s.age / s.life;
  const along = 0.06 + 0.88 * (s.dir > 0 ? u : 1 - u);
  const bob = Math.sin(s.age * 1.7) * 0.09;
  const at = (fx, fy) => ({ x: lerp(box.x0, box.x1, fx), y: lerp(box.y0, box.y1, clamp(fy, 0, 1)) });
  for (const fy of [s.fy + bob, 0.9, 0.5, 0.1]) {
    const p = at(along, fy);
    if (visible(w, p.x, p.y)) return p;
  }
  return { x: 0, y: 0 }; // 창 한가운데는 도려내지 않는다
}

// 화면 위치를 유지하도록 월드 좌표를 정한다(카메라가 기체를 따라가도 제자리)
function settle(w, s) {
  s.x = s.sx / DEPTH + w.player.x * VIEW.CAM_FOLLOW;
  s.y = s.sy / DEPTH + w.player.y * VIEW.CAM_FOLLOW;
}

export function spawnSupport(w, kind, o = {}) {
  if (!SUPPORT_KINDS[kind]) throw new Error(`unknown support: ${kind}`);
  const rng = w.support.rng;
  const s = {
    support: true, kind, x: 0, y: 0, z: SUPPORT.z, r: SUPPORT.r, hp: SUPPORT.hp, maxHp: SUPPORT.hp,
    color: SUPPORT_KINDS[kind].color, age: 0, life: SUPPORT.life, hitFlash: 0, dead: false,
    dir: rng.sign(), fy: rng.range(0.1, 0.9), velX: 0, velY: 0, velZ: 0,
    first: w.support.seen === 0, // 처음 보는 아이콘에는 "쏘면 획득" 안내
    ...o
  };
  w.support.seen++;
  const p = wanted(w, s);
  s.sx = p.x;
  s.sy = p.y;
  settle(w, s);
  w.supports.push(s);
  w.emit('sfx', { name: 'support' });
  w.emit('support', { phase: 'spawn', kind, x: s.x, y: s.y, z: s.z });
  return s;
}

const WEIGHTS = { shield: 3, scan: 2, slow: 2, helper: 2, restore: 2 };
export const lowHp = (w) => w.player.hp <= Math.max(2, w.player.maxHp * 0.4);

export function pickKind(w) {
  const p = w.player;
  const low = lowHp(w);
  let list = Object.keys(SUPPORT_KINDS).filter((k) => {
    if (k === 'restore') return p.hp < p.maxHp && w.t >= w.support.restoreAt;
    return !(w.buffs[k] > 0);
  });
  if (list.length > 1) list = list.filter((k) => k !== w.support.last);
  if (!list.length) return null;
  const weight = (k) => (low && k === 'restore' ? 6 : low && k === 'shield' ? 5 : WEIGHTS[k]);
  let roll = w.support.rng() * list.reduce((n, k) => n + weight(k), 0);
  return list.find((k) => (roll -= weight(k)) < 0) ?? list[list.length - 1];
}

function collect(w, s) {
  const p = w.player;
  const kind = SUPPORT_KINDS[s.kind];
  if (s.kind === 'shield') w.buffs.shield = 1;
  else if (s.kind === 'restore') {
    p.hp = Math.min(p.maxHp, p.hp + SUPPORT.heal);
    w.support.restoreAt = w.t + SUPPORT.restoreGap;
  } else {
    w.buffs[s.kind] = kind.time;
    if (s.kind === 'scan') purge(w);
    if (s.kind === 'slow') w.bulletSlow = SUPPORT.slow;
  }
  w.emit('support', { phase: 'get', kind: s.kind, x: s.x, y: s.y, z: s.z });
  w.emit('sfx', { name: 'supportGet' });
  w.emit('fx', { kind: 'explosion', x: s.x, y: s.y, z: s.z, color: s.color, size: s.r * 0.8 });
  w.emit('flash', { color: s.color, duration: 0.12 });
}

// 백신: 적 탄을 점수로 바꾸고 장판을 걷는다. 지워진 칸(floor)과 쿼리의 삭제 칸은 문제의 일부라 남긴다.
function purge(w) {
  w.clearBullets({ toScore: true });
  if (w.query || w.queryPending) return;
  for (const h of w.hazards) if (!h.floor) h.dead = true;
}

export function damageSupport(w, s, amount) {
  if (!s || s.dead || !(amount > 0) || w.state !== 'playing') return false;
  s.hp -= amount;
  s.hitFlash = 0.08;
  if (s.hp <= 0) {
    s.dead = true;
    collect(w, s);
  }
  return true;
}

// 보호막이 피해 한 번을 대신 받는다. 엔진의 damagePlayer 가 부른다.
export function absorbHit(w) {
  if (!(w.buffs?.shield > 0)) return false;
  w.buffs.shield = 0;
  const p = w.player;
  p.invuln = Math.max(p.invuln, SUPPORT.shieldInvuln);
  p.hitInvuln = Math.max(p.hitInvuln, SUPPORT.shieldInvuln);
  w.emit('support', { phase: 'block', kind: 'shield', x: p.x, y: p.y, z: 0 });
  w.emit('sfx', { name: 'shieldBreak' });
  w.emit('shake', { power: 8, duration: 0.25 });
  w.emit('flash', { color: SUPPORT_KINDS.shield.color, duration: 0.18 });
  return true;
}

function fireDrones(w, dt) {
  const state = w.support;
  state.drone -= dt;
  if (state.drone > 0 || !w.player.alive) return;
  if (!w.enemies.some((e) => !e.dead && !e.invulnerable && !e.hidden)) return;
  state.drone = SUPPORT.droneEvery;
  for (const i of [0, 1]) {
    const at = droneAt(w, i);
    // 유도탄: 조준하지 않아도 알아서 적을 쫓는다. drone 샷은 지원 아이콘을 건드리지 않는다
    w.shots.push({
      kind: 'homing', drone: true, x: at.x, y: at.y, z: 0, prevZ: -30, vx: i ? 120 : -120, vy: 0, vz: 1500,
      power: SUPPORT.droneDamage, r: 16, age: 0, dead: false
    });
    w.stats.shotsFired++;
  }
}

function updateBuffs(w, dt) {
  const buffs = w.buffs;
  for (const kind of ['scan', 'slow', 'helper']) {
    if (!(buffs[kind] > 0)) continue;
    // 탄이 멎었거나 되감기는 동안에는 감속 시간이 줄지 않는다
    if (kind === 'slow' && w.bulletTime <= 0) continue;
    buffs[kind] = Math.max(0, buffs[kind] - dt);
    if (buffs[kind] === 0) {
      w.emit('support', { phase: 'end', kind, x: w.player.x, y: w.player.y, z: 0 });
      if (kind !== 'scan') w.emit('sfx', { name: 'buffEnd' });
    }
  }
  w.bulletSlow = buffs.slow > 0 ? SUPPORT.slow : 1;
  if (buffs.scan > 0) w.clearBullets({ toScore: true });
  if (buffs.helper > 0) fireDrones(w, dt);
}

// 새 아이콘을 띄워도 되는 때: 싸우는 중. 쿼리를 읽는 중, 포탈 선택, 보스 연출 중에는 쉰다.
function fighting(w) {
  if (w.quiet || w.query) return false;
  if (w.boss) return w.boss.data?.state === 'fight';
  return !w.portals?.length && w.enemies.some((e) => !e.dead);
}

export function updateSupports(w, dt) {
  if (w.state !== 'playing' || !w.player.alive) return;
  updateBuffs(w, dt);
  for (const s of w.supports) {
    if (s.dead) continue;
    s.age += dt;
    s.hitFlash = Math.max(0, s.hitFlash - dt);
    if (s.age >= s.life) {
      s.dead = true;
      w.emit('support', { phase: 'miss', kind: s.kind, x: s.x, y: s.y, z: s.z });
      continue;
    }
    const to = wanted(w, s);
    const k = Math.min(1, dt * 6);
    const fromX = s.x;
    const fromY = s.y;
    s.sx += (to.x - s.sx) * k;
    s.sy += (to.y - s.sy) * k;
    settle(w, s);
    s.velX = (s.x - fromX) / dt;
    s.velY = (s.y - fromY) / dt;
  }

  const state = w.support;
  if (!fighting(w)) return;
  state.wait -= dt * (lowHp(w) ? SUPPORT.lowRush : 1);
  if (state.wait > 0 || w.supports.some((s) => !s.dead)) return; // 한 번에 하나만
  const kind = pickKind(w);
  if (!kind) return;
  state.last = kind;
  state.wait = state.rng.range(...(w.boss ? SUPPORT.bossEvery : SUPPORT.every));
  spawnSupport(w, kind);
}
