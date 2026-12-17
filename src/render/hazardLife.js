// 장판의 일생: 등장(예고) → 발동 → 소멸 의 장식 연출. 판정(hitbox)·시간·피해는 world.js 의 것이고 여기서는 읽기만 한다.
//  - 등장: 가장자리가 그려져 들어오고(둘레를 따라 두 갈래로), 원점에 "삽입" 섬광이 한 번 번쩍인다.
//  - 예고: 모서리 괄호(또는 끝 마개, 눈금)가 판정선으로 조여 든다. 발동 직전 안쪽이 밝아진다(깜빡이지 않는다).
//  - 발동: 판정 경계 밖으로 번지는 충격 고리, 가장자리 불꽃, 원점 섬광(0.3초).
//  - 소멸: 장판이 사라진 뒤 렌더러가 잔상(ghost)을 0.2~0.4초 남긴다. 윤곽이 오므라들며 흐려지고 네모 조각이 흩어진다.
// 모두 평평한 네온 선화다. 번쩍임은 낮은 대비·짧은 시간·화면 일부에만(3Hz 넘는 깜빡임 없음).
import { TAU, clamp, project } from '../core/shared.js';
import { rgba, mix } from './util.js';
import { drawGlow } from './sprites.js';

export const GHOST_MAX = 28;     // 동시에 남기는 잔상 수(상한)
export const SHARD_BUDGET = 260; // 한 프레임에 그리는 조각 수(상한)
export const INTRO = 0.3;        // 등장: 가장자리가 그려지는 시간
export const BURST = 0.3;        // 발동: 충격 고리가 번지는 시간

// 스타일별 소멸 모양. n: 조각 수, size: 조각 크기, speed: 흩어지는 속도, kind: 'sq'(네모) | 'paper'(긴 종이) | 'dash'(금), life: 잔상 시간, collapse: 폭이 오므라드는 정도
const FX = {
  default: { n: 12, size: 4, speed: 90, kind: 'sq', life: 0.36, collapse: 0.8 },
  bone: { n: 14, size: 3.2, speed: 80, kind: 'sq', life: 0.32, collapse: 0.5 },
  note: { n: 12, size: 7, speed: 120, kind: 'paper', life: 0.34, collapse: 0.7, drift: 'down' },
  ticket: { n: 14, size: 7, speed: 100, kind: 'paper', life: 0.4, collapse: 0.7, drift: 'along' },
  scan: { n: 4, size: 3, speed: 40, kind: 'sq', life: 0.3, collapse: 0.95 },
  crack: { n: 14, size: 7, speed: 130, kind: 'dash', life: 0.4, collapse: 0.4 },
  field: { n: 0, size: 0, speed: 0, kind: 'sq', life: 0.22, collapse: 0, quiet: true },
  reel: { n: 8, size: 5, speed: 90, kind: 'sq', life: 0.34, collapse: 0.6 },
  brick: { n: 10, size: 6, speed: 130, kind: 'sq', life: 0.38, collapse: 0.5 },
  belt: { n: 6, size: 4, speed: 60, kind: 'sq', life: 0.3, collapse: 0.8 }
};
export const fxOf = (style) => FX[style] ?? FX.default;

const hash = (i, s = 0) => {
  const x = Math.sin((i + 1) * 12.9898 + s * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

// 장판 → 화면 좌표의 모양(재사용하는 작업 객체). hazards.js 의 rectOf 와 같은 환산이다.
export function frameOf(h, view, out = {}) {
  if (h.shape === 'rect') {
    const p = project(h.x ?? 0, h.y ?? 0, 0, view);
    const w = (h.w ?? 100) * p.s;
    const hh = (h.h ?? 100) * p.s;
    out.kind = 'rect'; out.x = p.x - w / 2; out.y = p.y - hh / 2; out.w = w; out.h = hh; out.cx = p.x; out.cy = p.y;
  } else if (h.shape === 'line') {
    const p = project(h.x1, h.y1, 0, view);
    const q = project(h.x2, h.y2, 0, view);
    out.kind = 'line'; out.x = p.x; out.y = p.y; out.len = Math.hypot(q.x - p.x, q.y - p.y);
    out.ang = Math.atan2(q.y - p.y, q.x - p.x); out.width = h.width ?? 30; out.cx = (p.x + q.x) / 2; out.cy = (p.y + q.y) / 2;
  } else {
    const p = project(h.x ?? 0, h.y ?? 0, 0, view);
    out.kind = 'circle'; out.x = p.x; out.y = p.y; out.r = h.r ?? 60; out.cx = p.x; out.cy = p.y;
  }
  return out;
}

// 로컬 좌표계로 옮기고 사각 상자(x0..x1, y0..y1)와 원점(ox, oy)을 돌려준다. 선은 시작점이 원점, 사각형은 윗변 가운데.
const BOX = { x0: 0, y0: 0, x1: 0, y1: 0, ox: 0, oy: 0 };
function enter(g, f) {
  if (f.kind === 'rect') {
    g.translate(f.x, f.y);
    BOX.x0 = 0; BOX.y0 = 0; BOX.x1 = f.w; BOX.y1 = f.h; BOX.ox = f.w / 2; BOX.oy = 0;
  } else {
    g.translate(f.x, f.y);
    g.rotate(f.ang);
    BOX.x0 = 0; BOX.y0 = -f.width / 2; BOX.x1 = f.len; BOX.y1 = f.width / 2; BOX.ox = 0; BOX.oy = 0;
  }
  return BOX;
}

// 원점에서 시작해 둘레를 한 바퀴 도는 점들
function ring(b, kind) {
  const { x0, y0, x1, y1, ox } = b;
  return kind === 'rect'
    ? [[ox, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0], [ox, y0]]
    : [[x0, 0], [x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, 0]];
}

// 둘레 비율 a..b 구간만 긋는다
function pathFrac(g, pts, a, b) {
  const lens = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    lens[i] = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    total += lens[i];
  }
  const s0 = a * total;
  const s1 = b * total;
  let acc = 0;
  let started = false;
  g.beginPath();
  for (let i = 0; i < lens.length; i++) {
    const end = acc + lens[i];
    if (end > s0 && acc < s1 && lens[i] > 0) {
      const t0 = (Math.max(s0, acc) - acc) / lens[i];
      const t1 = (Math.min(s1, end) - acc) / lens[i];
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      if (!started) { g.moveTo(ax + (bx - ax) * t0, ay + (by - ay) * t0); started = true; }
      g.lineTo(ax + (bx - ax) * t1, ay + (by - ay) * t1);
    }
    acc = end;
  }
  if (started) g.stroke();
}

const FW = {};
const area = (f, view) => (f.kind === 'rect' ? f.w * f.h : f.kind === 'line' ? f.len * f.width : TAU / 2 * f.r * f.r) / Math.max(1, view.cx * view.cy * 4);

// 모서리 괄호: 판정 밖에서 안쪽으로 조여 든다
function brackets(g, b, off, arm) {
  g.beginPath();
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const px = (sx < 0 ? b.x0 : b.x1) + sx * off;
      const py = (sy < 0 ? b.y0 : b.y1) + sy * off;
      g.moveTo(px - sx * arm, py);
      g.lineTo(px, py);
      g.lineTo(px, py - sy * arm);
    }
  }
  g.stroke();
}

// ── 예고(warn)에 얹는 등장·조임·충전 ──
export function drawWarnLife(ctx, h, view, t, k) {
  const age = h.age ?? 0;
  const f = frameOf(h, view, FW);
  const color = h.color ?? '#ff3b5c';
  const light = mix(color, '#ffffff', 0.6);
  const p = clamp(age / INTRO, 0, 1);
  const big = area(f, view) > 0.35; // 아레나를 덮는 장판은 괄호와 가장자리만(면을 번쩍이지 않는다)
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (f.kind === 'circle') {
    ctx.translate(f.x, f.y);
    if (p < 1) {
      // 위에서 두 갈래로 호가 그려져 내려온다
      ctx.strokeStyle = rgba(light, 0.95 * (1 - p * 0.45));
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, f.r, -Math.PI / 2 - p * Math.PI, -Math.PI / 2 + p * Math.PI);
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, color, 0, 0, f.r * (0.5 + 0.7 * p), 0.4 * (1 - p));
      ctx.globalCompositeOperation = 'source-over';
    }
    // 바깥 눈금 네 개가 고리로 조여 든다
    const off = 5 + (1 - k) * (1 - k) * 26;
    ctx.strokeStyle = rgba(light, 0.45 + 0.45 * k);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = t * 0.5 + (i * TAU) / 4;
      ctx.moveTo(Math.cos(a) * (f.r + off), Math.sin(a) * (f.r + off));
      ctx.lineTo(Math.cos(a) * (f.r + off + 11), Math.sin(a) * (f.r + off + 11));
    }
    ctx.stroke();
    if (k > 0.7) {
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, color, 0, 0, f.r * 1.15, ((k - 0.7) / 0.3) * 0.22);
    }
    ctx.restore();
    return;
  }
  const b = enter(ctx, f);
  const bw = b.x1 - b.x0;
  const bh = b.y1 - b.y0;
  if (p < 1) {
    // 둘레가 원점에서 두 갈래로 그려져 반대편에서 만난다
    const pts = ring(b, f.kind);
    ctx.strokeStyle = rgba(light, 0.95 * (1 - p * 0.4));
    ctx.lineWidth = 3;
    pathFrac(ctx, pts, 0, p / 2);
    pathFrac(ctx, pts, 1 - p / 2, 1);
    // "삽입" 섬광: 원점에서 작은 고리가 번진다
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(light, 0.55 * (1 - p));
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.ox, f.kind === 'rect' ? b.oy : 0, 6 + p * 26, 0, TAU);
    ctx.stroke();
    drawGlow(ctx, color, b.ox, f.kind === 'rect' ? b.oy : 0, 30 * (0.6 + p), 0.5 * (1 - p));
    ctx.globalCompositeOperation = 'source-over';
  }
  // 모서리 괄호가 조여 든다
  const arm = clamp(Math.min(bw, bh) * 0.32, 5, 18);
  const off = 3 + (1 - k) * (1 - k) * 18;
  ctx.strokeStyle = rgba(light, 0.4 + 0.5 * k);
  ctx.lineWidth = 2.5;
  brackets(ctx, b, off, arm);
  // 종류별 진행 표시: 음표는 머리가 레인을 따라 내려오고, 티켓은 종이가 나온다
  if (h.style === 'note' && bh > bw) {
    const y = b.y0 + k * bh;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = rgba(light, (0.5 - i * 0.12) * (0.5 + 0.5 * k));
      ctx.fillRect(b.x0 + 8, y - 12 - i * 16, bw - 16, 8);
    }
    ctx.fillStyle = rgba('#ffffff', 0.55 + 0.35 * k);
    ctx.fillRect(b.x0 + 4, y - 4, bw - 8, 6);
    ctx.globalCompositeOperation = 'source-over';
  } else if (h.style === 'ticket' || h.style === 'belt') {
    const x = b.x0 + k * bw;
    ctx.strokeStyle = rgba('#ffffff', 0.55 + 0.3 * k);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, b.y0 + 3); ctx.lineTo(x, b.y1 - 3);
    ctx.stroke();
  }
  // 발동 직전 안쪽이 밝아진다(깜빡임 없이 점점)
  if (k > 0.7 && !big) {
    ctx.fillStyle = rgba(color, ((k - 0.7) / 0.3) * 0.1);
    ctx.fillRect(b.x0, b.y0, bw, bh);
  }
  ctx.restore();
}

// ── 발동 순간(0.3초): 충격 고리, 가장자리 불꽃, 원점 섬광 ──
export function drawFireLife(ctx, h, view, t, since) {
  if (!(since >= 0) || since >= BURST) return;
  const p = since / BURST;
  const e = 1 - p;
  const f = frameOf(h, view, FW);
  const color = h.color ?? '#ff3b5c';
  const light = mix(color, '#ffffff', 0.6);
  const seed = ((f.cx * 0.013 + f.cy * 0.007) % 7) + 1;
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineCap = 'round';
  if (f.kind === 'circle') {
    ctx.translate(f.x, f.y);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(light, 0.65 * e);
    ctx.lineWidth = 1 + 4 * e;
    ctx.beginPath();
    ctx.arc(0, 0, f.r * (1 + 0.45 * p), 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = rgba('#ffffff', 0.8 * e);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + hash(i, seed) * 0.5;
      const r0 = f.r * (1.02 + 0.2 * p);
      const r1 = r0 + 7 + hash(i, seed + 1) * 14;
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }
  const b = enter(ctx, f);
  const bw = b.x1 - b.x0;
  const bh = b.y1 - b.y0;
  const big = area(f, view) > 0.35;
  ctx.globalCompositeOperation = 'lighter';
  // 판정 경계 밖으로 번지는 고리
  const out = 2 + 16 * p;
  ctx.strokeStyle = rgba(light, (big ? 0.3 : 0.6) * e);
  ctx.lineWidth = 1 + 3 * e;
  ctx.strokeRect(b.x0 - out, b.y0 - out, bw + out * 2, bh + out * 2);
  if (!big) {
    // 가장자리 불꽃: 둘레 위의 점에서 바깥으로
    ctx.strokeStyle = rgba('#ffffff', 0.75 * e);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const n = clamp(Math.round((bw + bh) / 70), 6, 16);
    for (let i = 0; i < n; i++) {
      const s = hash(i, seed) * (bw * 2 + bh * 2);
      let x; let y; let nx = 0; let ny = 0;
      if (s < bw) { x = b.x0 + s; y = b.y0; ny = -1; }
      else if (s < bw + bh) { x = b.x1; y = b.y0 + (s - bw); nx = 1; }
      else if (s < bw * 2 + bh) { x = b.x0 + (s - bw - bh); y = b.y1; ny = 1; }
      else { x = b.x0; y = b.y0 + (s - bw * 2 - bh); nx = -1; }
      const l0 = 2 + 8 * p;
      const l1 = l0 + 6 + hash(i, seed + 2) * 12;
      ctx.moveTo(x + nx * l0, y + ny * l0);
      ctx.lineTo(x + nx * l1, y + ny * l1);
    }
    ctx.stroke();
    // 원점 섬광
    const oy = f.kind === 'rect' ? b.oy : 0;
    drawGlow(ctx, color, b.ox, oy, Math.min(90, Math.max(bw, bh) * 0.4 + 24) * (1 - p * 0.3), 0.5 * e);
    if (f.kind === 'line') drawGlow(ctx, color, b.x1, 0, Math.max(30, bh * 1.2), 0.35 * e);
  } else {
    // 큰 면은 모서리만 반짝인다
    ctx.strokeStyle = rgba('#ffffff', 0.6 * e);
    ctx.lineWidth = 2.5;
    brackets(ctx, b, 4 + 8 * p, 26);
  }
  ctx.restore();
}

// ── 잔상 목록: 순수 로직(그리기와 분리). 죽은 장판은 월드에 남기지 않고 모양만 베껴 둔다 ──
const GEOM = ['shape', 'x', 'y', 'w', 'h', 'x1', 'y1', 'x2', 'y2', 'r', 'width', 'color', 'style', 'mode'];

let budget = 0; // 이번 프레임에 남은 조각 수

export function createHazardGhosts() {
  const tracked = new Map();
  const ghosts = [];
  let stamp = 0;

  function copy(e, h) {
    // 뼈처럼 끝에서 쑥 들어가는 장판은 가장 길었을 때의 모양을 남긴다
    if (h.shape === 'line') {
      const len = Math.hypot(h.x2 - h.x1, h.y2 - h.y1);
      if (len < (e.maxLen ?? 0) * 0.6 && e.s.shape) return;
      e.maxLen = Math.max(e.maxLen ?? 0, len);
    }
    for (const key of GEOM) e.s[key] = h[key];
  }

  function update(hazards, dt) {
    stamp++;
    for (const h of hazards ?? []) {
      if (h.dead) continue;
      let e = tracked.get(h);
      if (!e) { e = { s: {}, stamp, maxLen: 0, fired: false }; tracked.set(h, e); }
      e.stamp = stamp;
      e.fired = !!h.firing;
      copy(e, h);
    }
    for (const [h, e] of tracked) {
      if (e.stamp === stamp) continue;
      tracked.delete(h);
      if (!e.fired) continue; // 예고만 하다 치워진 것은 남기지 않는다
      const natural = (h.age ?? 0) >= (h.warn ?? 0) + (h.active ?? 0) - 1e-3;
      const fx = fxOf(e.s.style);
      ghosts.push({ s: e.s, age: 0, life: natural ? fx.life : 0.18, quiet: !natural });
      if (ghosts.length > GHOST_MAX) ghosts.shift();
    }
    for (let i = ghosts.length - 1; i >= 0; i--) {
      ghosts[i].age += dt;
      if (ghosts[i].age >= ghosts[i].life) ghosts.splice(i, 1);
    }
  }

  const FG = {};

  function draw(ctx, view) {
    budget = SHARD_BUDGET;
    for (const g of ghosts) drawGhost(ctx, g, view, FG);
  }

  function reset() {
    tracked.clear();
    ghosts.length = 0;
  }

  return { update, draw, reset, get count() { return ghosts.length; } };
}

// 조각 하나의 위치: 상자 안 임의 점에서 바깥으로 밀려 나간다
function drawGhost(ctx, g, view, F) {
  const u = clamp(g.age / g.life, 0, 1);
  const e = 1 - u;
  const fx = fxOf(g.s.style);
  const f = frameOf(g.s, view, F);
  const color = g.s.color ?? '#ff3b5c';
  const light = mix(color, '#ffffff', 0.6);
  const slide = 1 - e * e; // 빠르게 시작해 느려진다
  const a = (fx.quiet ? 0.4 : 0.85) * e * e;
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineCap = 'round';
  const shards = g.quiet || fx.quiet ? 0 : Math.min(fx.n, Math.floor(budget / 2));
  if (f.kind === 'circle') {
    ctx.translate(f.x, f.y);
    const r = f.r * (1 - 0.35 * u);
    ctx.fillStyle = rgba(color, 0.2 * e * e);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(light, a);
    ctx.lineWidth = 1.5 + 2.5 * e;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    if (shards) {
      const n = Math.max(shards, 8);
      budget -= n;
      ctx.fillStyle = rgba(u < 0.5 ? '#ffffff' : light, e * 0.9);
      const size = fx.size * (1 - u * 0.6);
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * TAU + hash(i) * 0.6;
        const d = f.r * (0.2 + hash(i, 1) * 0.7) + (fx.speed + hash(i, 2) * 80) * g.life * slide * 0.5;
        ctx.rect(Math.cos(ang) * d - size / 2, Math.sin(ang) * d - size / 2, size, size);
      }
      ctx.fill();
    }
    ctx.restore();
    return;
  }
  const b = enter(ctx, f);
  const bw = b.x1 - b.x0;
  const bh = b.y1 - b.y0;
  // 윤곽이 가운데로 오므라든다
  const sx = f.kind === 'line' ? 0 : Math.min(bw, bh) * 0.25 * u * fx.collapse;
  const sy = f.kind === 'line' ? (bh / 2) * u * fx.collapse : sx;
  const x0 = b.x0 + sx;
  const y0 = b.y0 + sy;
  const w = bw - sx * 2;
  const h = Math.max(1.5, bh - sy * 2);
  if (!fx.quiet) {
    ctx.fillStyle = rgba(color, 0.2 * e * e);
    ctx.fillRect(x0, y0, w, h);
  }
  ctx.strokeStyle = rgba(light, a);
  ctx.lineWidth = 1.5 + 2.5 * e;
  ctx.strokeRect(x0, y0, w, h);
  if (g.s.style === 'scan') {
    // 주사선: 가는 한 줄로 오므라들며 양끝으로 빨려 나간다
    ctx.strokeStyle = rgba('#ffffff', 0.8 * e);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bw * 0.5 * u, 0); ctx.lineTo(bw - bw * 0.5 * u, 0);
    ctx.stroke();
  }
  if (shards) {
    const n = Math.min(shards, f.kind === 'line' ? clamp(Math.round(bw / 55), fx.n, fx.n + 8) : fx.n);
    budget -= n;
    const seed = (f.cx * 0.013 + f.cy * 0.007) % 5;
    const size = fx.size * (1 - u * 0.55);
    const cyBox = (b.y0 + b.y1) / 2;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = rgba(light, e * 0.9);
    ctx.strokeStyle = rgba(light, e * 0.9);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const s = f.kind === 'line' ? (i + hash(i, seed)) / n : hash(i, seed);
      const px = b.x0 + s * bw;
      const py = b.y0 + hash(i, seed + 1) * bh;
      const side = py < cyBox ? -1 : 1;
      let dx = (hash(i, seed + 3) - 0.5) * 40;
      let dy = side * (fx.speed * (0.4 + hash(i, seed + 2))) * 0.5;
      if (fx.drift === 'down' && f.kind === 'rect') { dx *= 0.3; dy = Math.abs(dy) * 1.4; }
      if (fx.drift === 'along') { dx = fx.speed * (0.4 + hash(i, seed + 2)) * 0.8; dy *= 0.5; }
      const x = px + dx * g.life * slide;
      const y = py + dy * g.life * slide;
      if (fx.kind === 'paper') ctx.rect(x - size, y - size * 0.22, size * 2, size * 0.44);
      else if (fx.kind === 'dash') { ctx.moveTo(x, y); ctx.lineTo(x + (hash(i, 7) - 0.5) * size * 2.4, y + (hash(i, 8) - 0.5) * size * 2.4); }
      else ctx.rect(x - size / 2, y - size / 2, size, size);
    }
    if (fx.kind === 'dash') ctx.stroke();
    else ctx.fill();
  }
  // 원점에 남는 불씨
  if (!fx.quiet) {
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, color, b.ox, f.kind === 'rect' ? b.oy : 0, Math.max(26, Math.min(70, bh * 0.9)), 0.4 * e * e);
  }
  ctx.restore();
}
