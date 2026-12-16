// 스테이지 6 보스 3종(CRANE, BEAT, JACKPOT)이 함께 쓰는 도구: 뼈 장판, 중력(창을 한쪽으로 끌어 찌그러뜨린다), 공통 층.
// 뼈는 평범한 모양의 장판이다(style 'bone'). 모두 예고(warn)가 먼저 보이고, 솟는 뼈는 예고 중에 끝까지 그려져 있다.
import { clamp, lerp } from '../../core/shared.js';
import { pressure, fierce, movingBeam, rotatingBeam, shot, predict } from '../patterns.js';
import { windowCmd } from '../boss.js';
import { together, conductor } from './displayKit.js';

export { together, conductor };
export const BONE = '#f4f1e6';
export const STOP = '#4de1ff'; // 멈춰 있어야 안전한 뼈
export const GO = '#b6ff3d';   // 움직여야 안전한 뼈

export const layers = (color, { aim = 2.2, hunt = 0.7 } = {}) => [
  pressure({ cycle: aim, color }),
  fierce(['cage', 'snipe', 'cut'], { every: hunt, delay: 2.5 })
];

const warnTime = (w, warn) => warn / Math.sqrt(w.diff.bulletSpeed);
const RISE = 0.12; // 솟는 데 걸리는 시간
const FALL = 0.16; // 들어가는 데 걸리는 시간
const ease = (u) => 1 - (1 - u) * (1 - u);

// ── 변(side): 뼈가 솟아오르는 가장자리. 기본 바닥은 'bottom'. ──
export const SIDES = ['bottom', 'top', 'left', 'right'];
export const OPPOSITE = { bottom: 'top', top: 'bottom', left: 'right', right: 'left' };
const NORMAL = { bottom: [0, 1], top: [0, -1], left: [-1, 0], right: [1, 0] }; // 바깥쪽
export const alongX = (side) => side === 'bottom' || side === 'top'; // 가장자리가 가로로 놓였는지

// 가장자리 한 점. s = 가장자리를 따라 간 위치, inset = 안쪽으로 들어온 깊이(음수면 바깥)
export function edgePoint(w, side, s, inset = -34) {
  const { halfW, halfH } = w.bounds;
  const [nx, ny] = NORMAL[side];
  return alongX(side)
    ? { x: s, y: ny * (halfH - inset) }
    : { x: nx * (halfW - inset), y: s };
}
export const edgeHalf = (w, side) => (alongX(side) ? w.bounds.halfW : w.bounds.halfH);
export const depthMax = (w, side) => (alongX(side) ? w.bounds.halfH : w.bounds.halfW) * 2;

// 색 뼈의 조건: 움직임을 조금 지켜본 뒤에 판정한다(방향을 바꾸는 순간 속도가 0 을 지나가는 것까지 피해로 치지 않는다).
//   STOP: 0.2초 넘게 움직였으면 피해 / GO: 0.3초 넘게 서 있었으면 피해
export const STOP_GRACE = 0.2;
export const GO_GRACE = 0.3;
const SPEED_STILL = 60;
function modal(mode) {
  if (!mode) return {};
  let movingT = 0;
  let stillT = 0;
  return {
    track(p, dt) {
      if (Math.hypot(p.vx || 0, p.vy || 0) > SPEED_STILL) { movingT += dt; stillT = 0; } else { stillT += dt; movingT = 0; }
    },
    condition: () => (mode === 'stop' ? movingT >= STOP_GRACE : stillT >= GO_GRACE)
  };
}

// 뼈 하나. (x1,y1) = 뿌리, (x2,y2) = 끝. grow: 발동하면 뿌리에서 끝까지 솟았다가 마지막에 들어간다.
// mode: 'stop' 이면 움직이는 동안만, 'go' 이면 멈춰 있는 동안만 피해를 준다.
export function bone(w, { x1, y1, x2, y2, width = 46, warn = 1.2, active = 0.5, color = BONE, mode = null, grow = true } = {}) {
  const delay = warnTime(w, warn);
  const m = modal(mode);
  w.emit('sfx', { name: 'warn' });
  return w.spawnHazard({
    shape: 'line', x1, y1, x2, y2, width, warn: delay, active, color, style: 'bone', mode,
    condition: m.condition ?? null,
    update(h, dt, world) {
      m.track?.(world.player, dt);
      if (!grow) return;
      if (h.age < h.warn) { h.x2 = x2; h.y2 = y2; return; }
      const into = clamp((h.age - h.warn) / RISE, 0, 1);
      const out = clamp((h.warn + h.active - h.age) / FALL, 0, 1);
      const k = ease(Math.min(into, out));
      h.x2 = lerp(x1, x2, k);
      h.y2 = lerp(y1, y2, k);
    }
  });
}

// 한 변에서 솟는 뼈 줄. gap(가장자리를 따라 간 위치)에 gapW 만큼 틈. ripple: 뼈마다 늦어지는 시간(물결).
export function comb(w, side, { depth = 190, gap = null, gapW = 170, step = 64, warn = 1.2, active = 0.55, ripple = 0, color = BONE, mode = null, from = null, to = null, jitter = 0.18 } = {}) {
  const half = edgeHalf(w, side);
  const lo = from ?? -half;
  const hi = to ?? half;
  const n = Math.max(1, Math.round((hi - lo) / step));
  const sz = (hi - lo) / n;
  const list = [];
  for (let i = 0; i < n; i++) {
    const s = lo + sz * (i + 0.5);
    if (gap !== null && Math.abs(s - gap) < gapW / 2) continue;
    const root = edgePoint(w, side, s, -40);
    const tip = edgePoint(w, side, s, Math.max(40, depth * (1 + (((i * 7) % 5) / 4 - 0.5) * jitter * 2)));
    list.push(bone(w, { x1: root.x, y1: root.y, x2: tip.x, y2: tip.y, width: sz + 2, warn: warn + ripple * (side === 'bottom' || side === 'right' ? i : n - 1 - i), active, color, mode }));
  }
  return list;
}

// 마주 보는 두 변에서 솟아 가운데에 복도를 남긴다. at = 복도 가운데(가장자리에 수직인 쪽 좌표), width = 복도 폭
export function squeeze(w, side, { at = 0, width = 190, ...opt } = {}) {
  const total = depthMax(w, side);
  const half = total / 2;
  // side 변에서 복도 가까운 끝까지의 깊이. 'bottom'/'right' 는 좌표가 커지는 쪽이 바깥
  const forward = side === 'bottom' || side === 'right';
  const dNear = forward ? half - (at + width / 2) : at - width / 2 + half;
  const dFar = forward ? at - width / 2 + half : half - (at + width / 2);
  const out = [];
  if (dNear > 50) out.push(...comb(w, side, { depth: dNear, ...opt }));
  if (dFar > 50) out.push(...comb(w, OPPOSITE[side], { depth: dFar, ...opt }));
  return out;
}

// 긴 뼈가 화면을 가로질러 훑는다(틈 하나). vertical: 세로 뼈가 좌우로 훑는다. dir 1 = +x/+y 쪽으로.
export function sweepBone(w, { vertical = false, dir = 1, gapAt = 0, gapW = 175, width = 42, warn = 1.35, active = 1.9, color = BONE } = {}) {
  const { halfW, halfH } = w.bounds;
  const lo = vertical ? -halfH - 70 : -halfW - 70;
  const hi = vertical ? halfH + 70 : halfW + 70;
  const a = Math.max(lo + 1, gapAt - gapW / 2);
  const b = Math.min(hi - 1, gapAt + gapW / 2);
  const travel = (halfW + 40) * (vertical ? 1 : 0) + (halfH + 40) * (vertical ? 0 : 1);
  const at = (s1, s2) => (u) => {
    const c = -dir * travel + dir * 2 * travel * u;
    return vertical ? { x1: c, x2: c, y1: s1, y2: s2 } : { x1: s1, x2: s2, y1: c, y2: c };
  };
  return [
    movingBeam(w, at(lo, a), { width, warn, active, color, style: 'bone' }),
    movingBeam(w, at(b, hi), { width, warn, active, color, style: 'bone' })
  ];
}

// 한 점을 도는 뼈 막대. arms 개가 균등하게. from → to(라디안)
export function rotor(w, cx, cy, { arms = 2, from = 0, to = Math.PI * 0.6, length = 380, width = 44, warn = 1.4, active = 2.0, color = BONE } = {}) {
  const out = [];
  for (let i = 0; i < arms; i++) {
    const off = (i / arms) * Math.PI * 2;
    out.push(rotatingBeam(w, cx, cy, from + off, to + off, { length, width, warn, active, color, style: 'bone' }));
  }
  return out;
}

// 위에서 바닥으로 떨어지는 짧은 뼈. side = 바닥 변. s = 가장자리를 따라 간 위치.
export function fallingBone(w, side, s, { length = 190, width = 46, warn = 1.15, active = 0.85, color = BONE } = {}) {
  const top = OPPOSITE[side];
  const a = edgePoint(w, top, s, -length * 0.4);
  const b = edgePoint(w, side, s, -length * 0.4);
  const dx = (b.x - a.x);
  const dy = (b.y - a.y);
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L;
  const uy = dy / L;
  return movingBeam(w, (u) => {
    const px = a.x + dx * u;
    const py = a.y + dy * u;
    return { x1: px, y1: py, x2: px + ux * length, y2: py + uy * length };
  }, { width, warn, active, color, style: 'bone' });
}

// 던진 뼈: 플레이어가 곧 있을 자리를 노린다
export function throwBone(w, from, { mode = 'linear', tau = 0.9, T = 1.9, spread = 0, n = 1, color = BONE } = {}) {
  const at = predict(w, tau, 1, mode);
  for (let i = 0; i < n; i++) {
    const k = (i - (n - 1) / 2) * spread;
    shot(w, from, at.x + k, at.y, T, { kind: 'bone', color, r: 13 });
  }
}

// 색 뼈: 아레나 전체를 덮는 띠. 'stop' 이면 멈춰야, 'go' 이면 움직여야 안전하다.
export function field(w, mode, { warn = 1.4, active = 0.9 } = {}) {
  const { halfW, halfH } = w.bounds;
  const delay = warnTime(w, warn);
  const m = modal(mode);
  w.emit('sfx', { name: 'warn' });
  return w.spawnHazard({
    shape: 'rect', x: 0, y: 0, w: halfW * 2 + 60, h: halfH * 2 + 60, warn: delay, active, damage: 1,
    color: mode === 'stop' ? STOP : GO, style: 'field', mode,
    condition: m.condition,
    // 예고가 끝나기 직전부터 지켜본다: 예고 중에 하던 움직임이 곧바로 피해가 되지는 않는다
    update(h, dt, world) { if (h.age > h.warn - 0.3) m.track(world.player, dt); }
  });
}

// ── 중력: 창이 한쪽으로 끌려가 찌그러진다. 플레이어도 같은 쪽으로 끌린다. ──
export const GRAVITY_PULL = 125;      // 플레이어를 끄는 힘(px/s). 최고 속도 470 의 4분의 1
export const GRAVITY_WARN = 1.6;      // 경고 화살표가 뜨고 끌리기 시작하기까지
const DESK = 1100;                    // 창을 가장자리까지 보내는 이동량(가장자리 밖은 창이 알아서 막는다)
const SQUASH = { left: [760, 720], right: [760, 720], top: [960, 580], bottom: [960, 580] }; // 찌그러진 크기(허용 최소 560×480 보다 크다)
const NAME = { bottom: '아래', top: '위', left: '왼쪽', right: '오른쪽' };
const VEC = { bottom: [0, 1], top: [0, -1], left: [-1, 0], right: [1, 0] };

export const gravityVec = (side) => ({ x: VEC[side][0] * GRAVITY_PULL, y: VEC[side][1] * GRAVITY_PULL });

// 끌려가기 시작. data.gravity = {side, state: 'warn' | 'fall' | 'press'}
export function* gravityOn(w, e, side) {
  const d = e.data;
  d.gravity = { side, state: 'warn', t: 0 };
  w.emit('banner', { title: `중력 ${NAME[side]}`, subtitle: '창이 끌려간다', duration: 1.5, style: 'warning' });
  w.emit('sfx', { name: 'gravity' });
  let t = 0;
  yield (dt) => { d.gravity.t = (t += dt); return t >= GRAVITY_WARN; };
  // 떨어진다: 창이 가장자리로 미끄러지고 플레이어도 끌린다
  d.gravity.state = 'fall';
  d.pull = gravityVec(side);
  windowCmd(w, 'move', { dx: VEC[side][0] * DESK, dy: VEC[side][1] * DESK, duration: 0.75 });
  yield 0.75;
  // 닿아서 짓눌린다
  d.gravity.state = 'press';
  const [sw, sh] = SQUASH[side];
  windowCmd(w, 'resize', { width: sw, height: sh, duration: 0.14 });
  windowCmd(w, 'shake', { power: 16, duration: 0.5 });
  w.emit('shake', { power: 10, duration: 0.4 });
  w.emit('sfx', { name: 'shatter' });
  yield 0.4;
}

// 중력을 푼다: 용수철처럼 한 번 늘었다가 원래 크기로
export function* gravityOff(w, e) {
  const d = e.data;
  d.pull = null;
  if (!d.gravity) return;
  windowCmd(w, 'resize', { width: 1000, height: 750, duration: 0.18 });
  yield 0.2;
  windowCmd(w, 'reset', { duration: 0.6 });
  d.gravity = null;
  w.emit('banner', { title: '중력 해제', subtitle: '', duration: 1.0, style: 'spell' });
  yield 0.8;
}

export const sideName = (s) => NAME[s];
