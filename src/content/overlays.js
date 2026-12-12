// 스테이지 4 의 창형 객체(world.overlays): "You are an idiot" 창, 논리 폭탄, 스팸 광고창.
// 규칙과 판정은 전부 여기서 한다. 창 효과가 꺼져 있어도 똑같이 동작한다.
import { VIEW, TAU, clamp, closeButton } from '../core/shared.js';

export const MAX_IDIOTS = 3;
export const MAX_BOMBS = 2;
export const MAX_ADS = 8;
export const BOMB_TIME = 10;   // Danger 창이 남아 있는 시간
export const BOMB_ARM = 1;     // 돌진 전 예고
export const BOMB_CHARGE = 0.45;
const IDIOT_EXPLODE = 0.6;
const TITLEBAR = 30;           // 게임 창 드래그 바. X 버튼이 여기에 걸치지 않게 한다.

let serial = 0;

// 게임 창의 절반 크기 (overlay 좌표는 창 중심 기준 논리 px)
const halfWin = (w) => ({ x: w.bounds.halfW + VIEW.MARGIN, y: w.bounds.halfH + VIEW.MARGIN });

const idiots = (w) => w.overlays.filter((o) => o.kind === 'idiot');

function idiotRange(w, o) {
  const h = halfWin(w);
  const x = Math.max(0, h.x - o.w / 2);
  const bottom = Math.max(0, h.y - o.h / 2);
  return { x, top: Math.min(bottom, -h.y + TITLEBAR + o.h / 2), bottom };
}

// 지금 위치·플레이어·다른 창에서 가장 먼 후보를 고른다.
function placeIdiot(w, o, from) {
  const range = idiotRange(w, o);
  const others = idiots(w).filter((i) => i !== o);
  let best = null;
  let bestScore = -1;
  for (let i = 0; i < 12; i++) {
    const x = w.rng.range(-range.x, range.x);
    const y = w.rng.range(range.top, range.bottom);
    let score = Math.hypot(x - w.player.x, y - w.player.y);
    if (from) score = Math.min(score, Math.hypot(x - from.x, y - from.y));
    for (const other of others) score = Math.min(score, Math.hypot(x - other.x, y - other.y));
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  o.x = best.x;
  o.y = best.y;
  o.vx = w.rng.sign() * w.rng.range(55, 90);
  o.vy = w.rng.sign() * w.rng.range(45, 75);
}

export function spawnIdiot(w) {
  // 작은 창에서는 두 개까지만 (화면의 절반 이상을 가리지 않게)
  const h = halfWin(w);
  const max = h.x * h.y * 4 < 450000 ? MAX_IDIOTS - 1 : MAX_IDIOTS;
  if (w.state !== 'playing' || idiots(w).length >= max) return null;
  const o = { id: `idiot-${++serial}`, kind: 'idiot', x: 0, y: 0, w: 220, h: 170, hitsLeft: 3, state: 'open', t: 0 };
  placeIdiot(w, o);
  w.overlays.push(o);
  w.emit('sfx', { name: 'window' });
  return o;
}

export function spawnBomb(w, targetType) {
  const bombs = w.overlays.filter((o) => o.kind === 'bomb');
  if (w.state !== 'playing' || bombs.length >= MAX_BOMBS || bombs.some((b) => b.targetType === targetType)) return null;
  // 화면 아무 곳(게임 창 바깥 포함). 한가운데만 피해서 시야를 막지 않는다.
  const h = halfWin(w);
  const side = bombs.length ? -Math.sign(bombs[0].x || 1) : w.rng.sign();
  const o = {
    id: `bomb-${++serial}`, kind: 'bomb', w: 200, h: 210, targetType, state: 'warn',
    x: side * w.rng.range(h.x * 0.75, h.x + 230), y: w.rng.range(-h.y - 60, h.y + 60),
    timeLeft: BOMB_TIME, timeMax: BOMB_TIME, t: 0
  };
  w.overlays.push(o);
  w.emit('sfx', { name: 'warn' });
  return o;
}

// 스팸 광고창: 움직이지 않는다. 한가운데는 비워 두고, 되도록 겹치지 않게.
export function spawnAd(w, owner) {
  const ads = w.overlays.filter((o) => o.kind === 'ad');
  if (w.state !== 'playing' || ads.length >= MAX_ADS) return null;
  const h = halfWin(w);
  let best = null;
  let bestScore = -1;
  for (let i = 0; i < 24 && (i < 10 || !best); i++) {
    const x = w.rng.range(-h.x - 200, h.x + 200);
    const y = w.rng.range(-h.y - 90, h.y + 90);
    if (Math.abs(x) < h.x * 0.55 && Math.abs(y) < h.y * 0.6) continue;
    const score = ads.reduce((m, a) => Math.min(m, Math.hypot(x - a.x, y - a.y)), 1000);
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  const o = { id: `ad-${++serial}`, kind: 'ad', w: 230, h: 150, ...(best ?? { x: h.x, y: -h.y }), variant: serial % 6, owner, t: 0 };
  w.overlays.push(o);
  w.emit('sfx', { name: 'window' });
  return o;
}

export function closeAds(w, owner) {
  const list = w.overlays;
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].kind === 'ad' && list[i].owner === owner) list.splice(i, 1);
  }
}

// 대상 종류의 몹을 없애면 폭탄이 켜진다. (몹의 onDeath 에서 호출)
export function notifyKill(w, type) {
  if (w.state !== 'playing') return;
  for (const o of w.overlays ?? []) {
    if (o.kind !== 'bomb' || o.state !== 'warn' || o.targetType !== type) continue;
    o.state = 'armed';
    o.timeLeft = o.timeMax = BOMB_ARM;
    w.emit('sfx', { name: 'warn' });
    w.emit('banner', { title: '논리 폭탄 발동', subtitle: '돌진해 올 때 대시로 피하라', duration: 1.4, style: 'warning' });
  }
}

// false 를 돌려주면 창을 닫는다.
function updateBomb(w, o, dt) {
  o.timeLeft = Math.max(0, o.timeLeft - dt);
  if (o.state === 'warn') {
    return o.timeLeft > 0; // 건드리지 않으면 그냥 사라진다
  }
  if (o.state === 'armed') {
    if (o.timeLeft <= 0) {
      Object.assign(o, { state: 'charge', timeLeft: BOMB_CHARGE, timeMax: BOMB_CHARGE, fromX: o.x, fromY: o.y, dodged: false });
      w.emit('sfx', { name: 'dash' });
    }
    return true;
  }
  const u = 1 - o.timeLeft / o.timeMax;
  o.x = o.fromX * (1 - u * u);
  o.y = o.fromY * (1 - u * u);
  if (w.player.invuln > 0) o.dodged = true; // 돌진해 오는 동안 대시하면 회피
  if (o.timeLeft > 0) return true;
  w.emit('fx', { kind: 'explosion', x: 0, y: 0, z: 40, color: '#ff3355', size: 90 });
  w.emit('sfx', { name: 'bigExplode' });
  w.emit('shake', { power: 14, duration: 0.4 });
  w.emit('window', { action: 'shake', power: 16, duration: 0.4 });
  if (!o.dodged) w.damagePlayer(1, 'logicbomb');
  return false;
}

// 창은 항상 게임 창 안에 완전히 들어가 있어야 한다(밖으로 밀리면 X 와 클릭 판정이 어긋난다).
// 벽에 닿으면 튕긴다.
function clampIdiot(w, o) {
  const range = idiotRange(w, o);
  if (Math.abs(o.x) > range.x) {
    o.vx = -Math.sign(o.x) * Math.abs(o.vx);
    o.x = clamp(o.x, -range.x, range.x);
  }
  if (o.y < range.top || o.y > range.bottom) {
    o.vy = (o.y < range.top ? 1 : -1) * Math.abs(o.vy);
    o.y = clamp(o.y, range.top, range.bottom);
  }
}

function updateIdiot(w, o, dt) {
  if (o.state === 'exploding') return o.t - o.boomAt < IDIOT_EXPLODE;
  o.x += o.vx * dt;
  o.y += o.vy * dt;
  clampIdiot(w, o);
  return true;
}

// 클릭 한 번은 맨 위(나중에 생긴) 창 하나에만 들어간다.
function handleClick(w) {
  const c = w.click;
  if (!c) return;
  for (let i = w.overlays.length - 1; i >= 0; i--) {
    const o = w.overlays[i];
    if (o.kind !== 'idiot' || o.state !== 'open') continue;
    const b = closeButton(o);
    if (Math.hypot(c.x - b.x, c.y - b.y) > b.r) continue;
    o.hitsLeft--;
    w.emit('sfx', { name: 'click' });
    if (o.hitsLeft > 0) {
      placeIdiot(w, o, { x: o.x, y: o.y });
    } else {
      o.state = 'exploding';
      o.boomAt = o.t;
      w.emit('sfx', { name: 'shatter' });
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * TAU;
        w.emit('fx', { kind: 'explosion', x: o.x + Math.cos(a) * 50, y: o.y + Math.sin(a) * 40, z: 0, color: '#ffd166', size: 40 });
      }
    }
    return;
  }
}

export function updateOverlays(w, dt) {
  const list = w.overlays;
  if (!list?.length) return;
  for (const o of list) if (o.kind === 'idiot') clampIdiot(w, o); // 창이 줄었으면 즉시 안으로
  handleClick(w);
  for (const o of [...list]) {
    // 여기서 관리하는 것은 idiot / bomb / ad 뿐이다. 나머지(ransom, video, query 등)는 만든 쪽이 갱신하고 닫는다.
    // 게임 종료로 목록이 비워졌으면 건너뛴다.
    if (!['idiot', 'bomb', 'ad'].includes(o.kind) || !list.includes(o)) continue;
    o.t += dt;
    // 광고창은 뿌린 스팸이 사라지면(처치든 정리든) 함께 닫힌다
    const alive = o.kind === 'bomb' ? updateBomb(w, o, dt)
      : o.kind === 'idiot' ? updateIdiot(w, o, dt)
        : w.enemies.some((e) => e.data.id === o.owner && !e.dead);
    const i = list.indexOf(o);
    if (!alive && i >= 0) list.splice(i, 1);
  }
}

// kinds 를 주면 그 종류만 닫는다.
export function clearOverlays(w, kinds = null) {
  const list = w.overlays;
  if (!list) return;
  for (let i = list.length - 1; i >= 0; i--) {
    if (!kinds || kinds.includes(list[i].kind)) list.splice(i, 1);
  }
}
