// 자세 연출: e.data.pose = {name, t} 에 따라 보스/몹 스프라이트를 움직인다.
// t 는 0..1 진행도. open/dash/spin/slam 은 t=1 에서 원래 모습으로 돌아오고, charge 는 t 만큼 차오른다.
// 판정은 바뀌지 않으며, 번쩍임 없이 부드럽게만 변한다.
import { TAU, clamp } from '../core/shared.js';
import { rgba } from './util.js';
import { drawGlow } from './sprites.js';

const smooth = (x) => {
  const k = clamp(x, 0, 1);
  return k * k * (3 - 2 * k);
};
const lerp = (a, b, k) => a + (b - a) * k;

// 내려찍기: 치켜들기(~0.45) → 타격(~0.6) → 복귀
function slam(t) {
  if (t < 0.45) {
    const k = smooth(t / 0.45);
    return { y: -0.35 * k, sx: 1 - 0.1 * k, sy: 1 + 0.14 * k, hit: 0 };
  }
  if (t < 0.6) {
    const k = smooth((t - 0.45) / 0.15);
    return { y: lerp(-0.35, 0.3, k), sx: lerp(0.9, 1.28, k), sy: lerp(1.14, 0.72, k), hit: k };
  }
  const k = smooth((t - 0.66) / 0.34);
  return { y: 0.3 * (1 - k), sx: lerp(1.28, 1, k), sy: lerp(0.72, 1, k), hit: 1 - k };
}

// 돌진: 살짝 뒤로 젖혔다가(음수) 앞으로 기울고, 천천히 일어선다
function lean(t) {
  if (t < 0.14) return -0.25 * Math.sin((t / 0.14) * Math.PI);
  return smooth((t - 0.14) / 0.36) * smooth((1 - t) / 0.45);
}

// 지금 자세 name 이 얼마나 들어갔는지 (0..1). 다른 자세면 0.
export function poseAmount(e, name) {
  const pose = e.data?.pose;
  if (pose?.name !== name) return 0;
  return amount(name, clamp(pose.t ?? 0, 0, 1));
}

function amount(name, t) {
  if (name === 'dash') return lean(t);
  if (name === 'slam') return slam(t).hit;
  if (name === 'charge') return smooth(t);
  return smooth(t / 0.25) * smooth((1 - t) / 0.2);
}

// 스프라이트가 자세를 통째로 직접 연출할 때: {name, t, k(들어간 정도), dir(좌우)}. 자세가 없으면 null.
export function poseState(e, time) {
  const pose = e.data?.pose;
  if (!pose) return null;
  const t = glide(e, pose.name, clamp(pose.t ?? 0, 0, 1), time);
  return { name: pose.name, t, k: amount(pose.name, t), dir: pose.name === 'dash' ? heading(e, 1) : 0 };
}

export { slam as slamShape };

// 이동 방향(좌우). 게임 좌표의 변화로 알아낸다.
const motion = new WeakMap();
function heading(e, fallback) {
  const x = e.x ?? 0;
  let m = motion.get(e);
  if (!m) motion.set(e, (m = { x, dir: Math.sign(fallback) || 1 }));
  const dx = x - m.x;
  if (Math.abs(dx) > 0.5) m.dir = clamp(m.dir + Math.sign(dx) * 0.25, -1, 1);
  m.x = x;
  return m.dir;
}

// 콘텐츠가 t 를 뚝뚝 끊어 올리는 자세(연속 사격 중의 회전 등)는 사이를 이어서 그린다
const shown = new WeakMap();
function glide(e, name, target, time) {
  let s = shown.get(e);
  if (!s || s.name !== name || target < s.t || time - s.time > 0.25) shown.set(e, (s = { name, t: target, time }));
  const gap = target - s.t;
  s.t = gap > 0.08 ? s.t + Math.min(gap, Math.max(0, time - s.time) * Math.max(1.5, gap * 10)) : target;
  s.time = time;
  return s.t;
}

// own: 스프라이트가 직접 연출하는 자세 이름 목록
export function drawPosed(g, draw, R, age, P, e, look, time, own) {
  const { name } = e.data.pose;
  const t = glide(e, name, clamp(e.data.pose.t ?? 0, 0, 1), time);
  const k = amount(name, t);
  const self = own?.includes(name);
  g.save();

  if (name === 'open' && !self && k > 0.01) {
    // 좌우 반쪽이 갈라지고 틈에서 속빛이 새어 나온다
    const gap = R * 0.24 * k;
    drawGlow(g, P.c, 0, 0, R * (0.7 + k * 0.5), 0.6 * k);
    for (const side of [-1, 1]) {
      g.save();
      g.translate(side * gap, 0);
      g.beginPath();
      g.rect(side < 0 ? -R * 3 : 0, -R * 3, R * 3, R * 6);
      g.clip();
      draw(g, R, age, P, e, look);
      g.restore();
    }
    g.strokeStyle = rgba(P.l, 0.7 * k);
    g.lineWidth = Math.max(1, R * 0.03);
    g.beginPath();
    for (const side of [-1, 1]) {
      g.moveTo(side * gap, -R * 0.55);
      g.lineTo(side * gap, R * 0.55);
    }
    g.stroke();
  } else if (name === 'slam') {
    const s = slam(t);
    g.save();
    if (!self) {
      g.translate(0, s.y * R);
      g.scale(s.sx, s.sy);
    }
    draw(g, R, age, P, e, look);
    g.restore();
    // 충격 고리
    if (t > 0.55 && t < 0.95) {
      const u = (t - 0.55) / 0.4;
      g.strokeStyle = rgba(P.l, 0.55 * (1 - u));
      g.lineWidth = Math.max(1.5, R * 0.05 * (1 - u));
      g.beginPath();
      g.ellipse(0, R * 0.95, R * (0.8 + u * 0.9), R * (0.18 + u * 0.22), 0, 0, TAU);
      g.stroke();
    }
  } else if (name === 'spin') {
    const turn = smooth(t) * TAU;
    g.save();
    g.rotate(turn);
    draw(g, R, age, P, e, look);
    g.restore();
    g.strokeStyle = rgba(P.l, 0.5 * k);
    g.lineWidth = Math.max(1.5, R * 0.04);
    for (let i = 0; i < 3; i++) {
      const from = turn + (i / 3) * TAU;
      g.beginPath();
      g.arc(0, 0, R * 1.35, from - 1.1 * k, from);
      g.stroke();
    }
  } else if (name === 'dash') {
    const dir = heading(e, look.x);
    // 뒤로 끌리는 속도선
    g.strokeStyle = rgba(P.l, 0.45 * Math.max(0, k));
    g.lineWidth = Math.max(1.5, R * 0.05);
    g.beginPath();
    for (let i = -2; i <= 2; i++) {
      const y = i * R * 0.34;
      const x = -dir * R * (1.05 + (i % 2 ? 0.15 : 0));
      g.moveTo(x, y);
      g.lineTo(x - dir * R * (0.6 + (i % 2 ? 0.45 : 0.15)) * Math.max(0, k), y);
    }
    g.stroke();
    g.rotate(dir * 0.3 * k);
    g.scale(1 + 0.14 * k, 1 - 0.1 * k);
    draw(g, R, age, P, e, look);
  } else if (name === 'charge') {
    drawGlow(g, P.c, 0, 0, R * (1.3 + k * 0.9), 0.15 + k * 0.45);
    g.save();
    if (!self) g.scale(1 + k * 0.08, 1 + k * 0.08);
    draw(g, R, age, P, e, look);
    g.restore();
    drawGlow(g, P.l, 0, 0, R * 0.6 * k, 0.6 * k);
    // 안으로 모여드는 고리
    g.lineWidth = Math.max(1, R * 0.03);
    for (let i = 0; i < 3; i++) {
      const u = (time * 0.9 + i / 3) % 1;
      g.strokeStyle = rgba(P.l, 0.55 * k * Math.sin(u * Math.PI));
      g.beginPath();
      g.arc(0, 0, R * (2 - u * 1.2), 0, TAU);
      g.stroke();
    }
  } else {
    draw(g, R, age, P, e, look);
  }
  g.restore();
}
