// 스테이지 6 「아케이드」 고유 공격 도구. 오락실 게임의 규칙을 그대로 장판으로 옮긴 것들이다.
// 이전 스테이지의 링/부채꼴/벽/훑는 선과 겹치지 않도록 각자 "자기만의 규칙"이 있다:
//   핀볼   = 공이 벽과 범퍼에 튕긴다(경로가 점선으로 미리 보인다)
//   코인   = 동전이 비틀거리며 돌다 눕는다(안으로 조여 드는 나선)
//   조이스틱 = 스틱을 기울인 순서대로 유령이 격자를 걷는다(기울이는 모습이 곧 예고)
//   슬롯   = 릴이 멈춘 그림 칸만 위험하다(칸마다 그림이 보인다)
//   티켓   = 종이띠가 구불구불 뽑혀 나와 쌓인다(머리가 지나가도 남아 있다)
//   컨베이어 = 띠 위의 경품이 줄지어 지나간다(레인마다 방향이 다르다)
//   블록   = 떨어진 조각이 바닥에 쌓인다(앞 조각 위에 얹힌다)
//   박자선 = 선이 박자에 맞춰 켜지고 꺼진다(꺼진 순간에만 건널 수 있다)
// 모두 평범한 장판(예고 ≥ 1초)이고 판정은 world.js 의 것이다. 경로 계산은 순수 함수라 테스트한다.
import { clamp, lerp } from '../core/shared.js';

const warnTime = (w, warn) => warn / Math.sqrt(w.diff.bulletSpeed);
const SIM_DT = 1 / 60;

// ── 공통: 경로를 따라가는 장판 ──
// path = {pts: [{x,y,b?}], hits: [{t,x,y,kind,i}]} 를 SIM_DT 간격으로 샘플한 것. 장판은 예고 중에는 시작점, 발동하면 경로를 따라간다.
function follow(h, path, w, { onHit = null } = {}) {
  let next = 0;
  h.route = path.pts; // 정해진 경로(예측용: 렌더·판정에는 쓰지 않는다)
  h.update = (hz, dt, world) => {
    if (hz.age < hz.warn) return;
    const s = (hz.age - hz.warn) / SIM_DT;
    const i = Math.min(path.pts.length - 1, Math.floor(s));
    const j = Math.min(path.pts.length - 1, i + 1);
    const k = clamp(s - i, 0, 1);
    const p = path.pts[i];
    const q = path.pts[j];
    const px = hz.x;
    const py = hz.y;
    hz.x = lerp(p.x, q.x, k);
    hz.y = lerp(p.y, q.y, k);
    const dx = hz.x - px;
    const dy = hz.y - py;
    if (dx * dx + dy * dy > 0.01) hz.face = { x: dx, y: dy };
    hz.roll = (hz.roll ?? 0) + Math.hypot(dx, dy) / Math.max(10, hz.r);
    while (next < path.hits.length && path.hits[next].t <= hz.age - hz.warn) {
      onHit?.(path.hits[next], world);
      next++;
    }
  };
}

// ── 핀볼 ──
// 벽과 범퍼에 튕기는 공의 경로. (x,y,vx,vy) 에서 출발해 duration 초 동안.
export function simBounce(start, { r = 26, bumpers = [], halfW, halfH, duration = 2.8, boost = 1.06, maxSpeed = 520 } = {}) {
  let { x, y, vx, vy } = start;
  const pts = [{ x, y }];
  const hits = [];
  const n = Math.round(duration / SIM_DT);
  for (let i = 1; i <= n; i++) {
    x += vx * SIM_DT;
    y += vy * SIM_DT;
    let bounced = null;
    if (x < -halfW + r) { x = -halfW + r; vx = Math.abs(vx); bounced = 'wall'; }
    else if (x > halfW - r) { x = halfW - r; vx = -Math.abs(vx); bounced = 'wall'; }
    if (y < -halfH + r) { y = -halfH + r; vy = Math.abs(vy); bounced = 'wall'; }
    else if (y > halfH - r) { y = halfH - r; vy = -Math.abs(vy); bounced = 'wall'; }
    if (bounced) hits.push({ t: i * SIM_DT, x, y, kind: 'wall', i: -1 });
    bumpers.forEach((b, bi) => {
      const dx = x - b.x;
      const dy = y - b.y;
      const d = Math.hypot(dx, dy);
      const min = r + b.r;
      if (d >= min || d === 0) return;
      const nx = dx / d;
      const ny = dy / d;
      const dot = vx * nx + vy * ny;
      if (dot >= 0) return;
      vx -= 2 * dot * nx;
      vy -= 2 * dot * ny;
      const sp = Math.hypot(vx, vy);
      const k = Math.min(boost, maxSpeed / sp);
      vx *= k; vy *= k;
      x = b.x + nx * min;
      y = b.y + ny * min;
      bounced = 'bumper';
      hits.push({ t: i * SIM_DT, x, y, kind: 'bumper', i: bi });
    });
    pts.push({ x, y, b: bounced ? 1 : 0 });
  }
  return { pts, hits };
}

// 접힌 지점(튕기는 곳)과 주기적인 점들만 남긴 표시용 경로
export function traceOf(path, every = 8) {
  const out = [];
  path.pts.forEach((p, i) => { if (i === 0 || p.b || i % every === 0 || i === path.pts.length - 1) out.push({ x: p.x, y: p.y, b: p.b ? 1 : 0 }); });
  return out;
}

// 핀볼 한 번: 공(원 장판) + 범퍼 둘. from = 발사 위치(몹), 공은 플레이어 쪽으로 간다.
export const PINBALL_WARN = 1.4;
export const PINBALL_TIME = 2.8;
export function pinballRun(w, from, { color = '#4de1ff', warn = PINBALL_WARN, duration = PINBALL_TIME, speed = 400, bumperR = 34 } = {}) {
  const { halfW, halfH } = w.bounds;
  const p = w.player;
  const sx = clamp(from.x, -halfW + 70, halfW - 70);
  const sy = -halfH + 60;
  // 범퍼: 공의 길 옆에 둘. 플레이어 바로 위(너무 가까운 곳)는 피한다
  const bumpers = [];
  for (let tries = 0; bumpers.length < 2 && tries < 40; tries++) {
    const b = { x: w.rng.range(-halfW * 0.65, halfW * 0.65), y: w.rng.range(-halfH * 0.35, halfH * 0.55), r: bumperR };
    if (Math.hypot(b.x - p.x, b.y - p.y) < 150) continue;
    if (Math.hypot(b.x - sx, b.y - sy) < 160) continue;
    if (bumpers.some((o) => Math.hypot(o.x - b.x, o.y - b.y) < 230)) continue;
    bumpers.push(b);
  }
  const aim = Math.atan2(p.y - sy, p.x - sx) + w.rng.range(-0.35, 0.35);
  const path = simBounce({ x: sx, y: sy, vx: Math.cos(aim) * speed, vy: Math.sin(aim) * speed }, { bumpers, halfW, halfH, duration });
  const dw = warnTime(w, warn);
  const trace = traceOf(path);
  const hazards = [];
  const bumpHz = bumpers.map((b) => w.spawnHazard({
    shape: 'circle', x: b.x, y: b.y, r: b.r, warn: dw, active: duration, damage: 1, color, style: 'bumper', kick: 0,
    update(h, dt) { h.kick = Math.max(0, (h.kick ?? 0) - dt); }
  }));
  const ball = w.spawnHazard({ shape: 'circle', x: sx, y: sy, r: 26, warn: dw, active: duration, damage: 1, color, style: 'pinball', trace, roll: 0, face: { x: 0, y: 1 } });
  follow(ball, path, w, {
    onHit: (hit, world) => {
      if (hit.kind === 'bumper') {
        if (bumpHz[hit.i]) bumpHz[hit.i].kick = 0.3;
        world.emit('fx', { kind: 'pickup', x: hit.x, y: hit.y, z: 0, color: '#ffffff' });
        world.emit('sfx', { name: 'coin' });
      } else {
        world.emit('fx', { kind: 'spark', x: hit.x, y: hit.y, z: 0, color });
      }
    }
  });
  hazards.push(ball, ...bumpHz);
  w.emit('sfx', { name: 'warn' });
  return { ball, bumpers: bumpHz, path, hazards };
}

// ── 동전 돌리기: 비틀거리며 안으로 조여 드는 나선 ──
export function simSpiral({ cx, cy, R0 = 230, angle = 0, dir = 1, duration = 3.0, w0 = 1.5, halfW, halfH, r = 34 }) {
  const pts = [];
  let a = angle;
  const n = Math.round(duration / SIM_DT);
  for (let i = 0; i <= n; i++) {
    const R = R0 * (1 - i / n);
    const om = Math.min(8, w0 * Math.pow(R0 / Math.max(R, 24), 0.7));
    a += dir * om * SIM_DT;
    pts.push({
      x: clamp(cx + Math.cos(a) * R, -halfW + r, halfW - r),
      y: clamp(cy + Math.sin(a) * R, -halfH + r, halfH - r)
    });
  }
  return { pts, hits: [] };
}

export const COIN_WARN = 1.4;
export const COIN_TIME = 3.0;
export function coinSpin(w, { color = '#ffd23f', warn = COIN_WARN, duration = COIN_TIME } = {}) {
  const { halfW, halfH } = w.bounds;
  const p = w.player;
  const cx = clamp(p.x * 0.8, -halfW * 0.55, halfW * 0.55);
  const cy = clamp(p.y * 0.8, -halfH * 0.45, halfH * 0.45);
  // 시작 각도: 플레이어와 반대쪽에서 들어온다(플레이어는 안쪽이 아니라 바깥에서 피한다)
  const angle = Math.atan2(p.y - cy, p.x - cx) + Math.PI + w.rng.range(-0.5, 0.5);
  const path = simSpiral({ cx, cy, angle, dir: w.rng.sign(), duration, halfW, halfH });
  const start = path.pts[0];
  const coin = w.spawnHazard({ shape: 'circle', x: start.x, y: start.y, r: 34, warn: warnTime(w, warn), active: duration, damage: 1, color, style: 'coin', trace: traceOf(path, 10), roll: 0, face: { x: 1, y: 0 } });
  follow(coin, path, w);
  w.emit('sfx', { name: 'warn' });
  return { coin, path };
}

// ── 조이스틱: 스틱 입력 순서대로 유령이 격자를 걷는다 ──
export const GRID_COLS = 5;
export const GRID_ROWS = 4;
export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // 0 오른쪽, 1 아래, 2 왼쪽, 3 위 (스틱 기울기 번호 = 2 × 이 번호: 0, 2, 4, 6)
export const gridPoint = (w, c, r) => ({
  x: lerp(-w.bounds.halfW * 0.8, w.bounds.halfW * 0.8, c / (GRID_COLS - 1)),
  y: lerp(-w.bounds.halfH * 0.75, w.bounds.halfH * 0.75, r / (GRID_ROWS - 1))
});
// 입력 열(dirs: 0~3)대로 걷는 격자 경로. 격자 밖으로 나가는 입력은 튕겨 반대쪽으로 간다(경로는 늘 격자 위)
export function routeOf(start, dirs) {
  let { c, r } = start;
  const nodes = [{ c, r }];
  for (const d of dirs) {
    let [dc, dr] = DIRS[d];
    if (c + dc < 0 || c + dc >= GRID_COLS || r + dr < 0 || r + dr >= GRID_ROWS) { dc = -dc; dr = -dr; }
    c += dc; r += dr;
    nodes.push({ c, r });
  }
  return nodes;
}
// 플레이어 쪽으로 걷는 입력 열을 고른다(되돌아가기는 피한다)
export function pickInputs(w, start, steps, rng = w.rng) {
  const p = w.player;
  const dirs = [];
  let cur = { ...start };
  for (let i = 0; i < steps; i++) {
    const here = gridPoint(w, cur.c, cur.r);
    const scored = DIRS.map((d, k) => {
      const reverse = dirs.length && (dirs[dirs.length - 1] + 2) % 4 === k;
      const nc = cur.c + d[0];
      const nr = cur.r + d[1];
      const out = nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS;
      const q = gridPoint(w, clamp(nc, 0, GRID_COLS - 1), clamp(nr, 0, GRID_ROWS - 1));
      const dist = Math.hypot(q.x - p.x, q.y - p.y);
      return { k, score: dist + (reverse ? 400 : 0) + (out ? 900 : 0) + rng.range(0, 160), here };
    });
    scored.sort((a, b) => a.score - b.score);
    const k = scored[0].k;
    dirs.push(k);
    const [dc, dr] = DIRS[k];
    cur = { c: cur.c + dc, r: cur.r + dr };
  }
  return dirs;
}

export const GHOST_SPEED = 330;
// 유령 하나. 호출한 쪽(몹)이 경로를 한 칸씩 알려 준다: add(dir) 를 부를 때마다 경로(trace)가 한 칸 길어진다.
export function ghostWalk(w, start, dirs, { color = '#ff5a6e', lead = 0.7, stepTime = 0.5 } = {}) {
  const nodes = routeOf(start, dirs);
  const pts = nodes.map((n) => gridPoint(w, n.c, n.r));
  // 걷는 경로: 마디마다 일정한 속도
  const samples = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    const n = Math.max(1, Math.round(len / GHOST_SPEED / SIM_DT));
    for (let k = 0; k < n; k++) samples.push({ x: lerp(pts[i].x, pts[i + 1].x, k / n), y: lerp(pts[i].y, pts[i + 1].y, k / n) });
  }
  samples.push({ ...pts[pts.length - 1] });
  const warn = dirs.length * stepTime + lead;
  const ghost = w.spawnHazard({
    shape: 'circle', x: pts[0].x, y: pts[0].y, r: 30, warn: warnTime(w, warn), active: samples.length * SIM_DT + 0.35, damage: 1, color, style: 'ghost',
    trace: [{ ...pts[0], b: 0 }], face: { x: 0, y: 1 }, roll: 0
  });
  follow(ghost, { pts: samples, hits: [] }, w);
  return {
    ghost, pts,
    // 입력 i 가 들어왔다: 경로를 한 칸 늘린다
    reveal: (i) => { ghost.trace = pts.slice(0, i + 2).map((p, k) => ({ x: p.x, y: p.y, b: k > 0 && k <= i + 1 ? 1 : 0 })); }
  };
}

// ── 슬롯: 멈춘 릴의 그림 칸만 위험하다 ──
export const REEL_COLS = 3;
export const REEL_ROWS = 3;
// 그림 → 위험한 행: 체리 = 위, 종 = 가운데, 막대 = 아래, 7 = 두 칸(안전한 행은 하나만)
export const dangerRows = (sym, row = 0) => (sym === 3 ? [0, 1, 2].filter((r) => r !== row) : [sym]);
export function reelCells(w, col, sym, { warn = 1.3, active = 0.8, color = '#b48cff', safeRow = 1 } = {}) {
  const { halfW, halfH } = w.bounds;
  const cw = (halfW * 2) / REEL_COLS;
  const ch = (halfH * 2) / REEL_ROWS;
  const out = [];
  for (const r of dangerRows(sym, safeRow)) {
    out.push(w.spawnHazard({
      shape: 'rect', x: -halfW + cw * (col + 0.5), y: -halfH + ch * (r + 0.5), w: cw - 14, h: ch - 14,
      warn: warnTime(w, warn), active, damage: 1, color, style: 'reel', sym
    }));
  }
  w.emit('sfx', { name: 'warn' });
  return out;
}

// ── 티켓: 구불구불 뽑혀 나와 쌓이는 종이띠 ──
// rows 개의 가로 띠. 띠마다 반대쪽 벽에서 시작해 반대쪽 끝에 틈을 남긴다. 머리가 지나가도 한꺼번에 사라질 때까지 남는다(쌓임).
export const TAPE_WARN = 1.3;
export function tapeFeed(w, { rows = 3, color = '#8cffd0', gap = 210, stagger = 0.7, hold = 1.3, aimY = null, width = 46 } = {}) {
  const { halfW, halfH } = w.bounds;
  const base = aimY ?? clamp(w.player.y, -halfH * 0.4, halfH * 0.4);
  const spacing = 190;
  // 띠 하나가 플레이어 높이에 걸리도록 위아래로 펼친다
  const first = clamp(base - spacing * Math.floor(rows / 2) + spacing / 2, -halfH * 0.85, halfH * 0.85 - spacing * (rows - 1));
  const dir0 = w.rng.sign();
  const end = TAPE_WARN + stagger * (rows - 1) + hold + 0.6;
  const list = [];
  for (let i = 0; i < rows; i++) {
    const dir = i % 2 ? -dir0 : dir0;
    const y = first + spacing * i;
    const xa = -dir * (halfW + 60);
    const xb = dir * (halfW - gap);
    const warn = warnTime(w, TAPE_WARN + stagger * i);
    const feed = 0.55;
    const h = w.spawnHazard({
      shape: 'line', x1: xa, y1: y, x2: xb, y2: y, width, warn, active: Math.max(0.6, end - warn), damage: 1, color, style: 'ticket', feed: 0, head: i,
      update(hz) {
        if (hz.age < hz.warn) { hz.x2 = xb; return; }
        const u = clamp((hz.age - hz.warn) / feed, 0, 1);
        hz.x2 = lerp(xa, xb, u * (2 - u));
      }
    });
    list.push(h);
  }
  w.emit('sfx', { name: 'warn' });
  return { list, rows: list.map((h) => h.y1), end };
}

// ── 컨베이어: 띠 위의 경품이 줄지어 지나간다 ──
// 레인(rect, 판정 없음)과 그 위의 경품(원 장판). 레인마다 방향이 다르고, 경품 사이의 틈을 따라 슬라이드해야 한다.
export const BELT_WARN = 1.4;
export function beltLanes(w, { lanes = 4, speed = 140, color = '#ff7a45', active = 5.2, r = 48, perLane = 4 } = {}) {
  const { halfW, halfH } = w.bounds;
  const laneH = (halfH * 2) / lanes;
  const out = { lanes: [], prizes: [] };
  const warn = warnTime(w, BELT_WARN);
  const dir0 = w.rng.sign();
  const lim = halfW + 150;            // 이 밖으로 나가면 반대쪽에서 돌아 들어온다
  const P = lim * 2;
  const gapX = P / perLane;           // 경품 사이 간격(레인마다 같다)
  for (let l = 0; l < lanes; l++) {
    const dir = l % 2 ? -dir0 : dir0;
    const y = -halfH + laneH * (l + 0.5);
    out.lanes.push(w.spawnHazard({
      shape: 'rect', x: 0, y, w: halfW * 2 + 60, h: laneH - 8, warn, active, damage: 1, color, style: 'belt', dir,
      condition: () => false
    }));
    const phase = w.rng.range(0, gapX);
    for (let k = 0; k < perLane; k++) {
      out.prizes.push(w.spawnHazard({
        shape: 'circle', x: -lim + ((phase + k * gapX) % P), y, r, warn, active, damage: 1, color, style: 'prize', vel: { x: dir * speed, y: 0 }, face: { x: dir, y: 0 }, roll: 0,
        update(h, dt) {
          if (h.age < h.warn) return;
          h.x += dir * speed * dt;
          h.roll += dir * dt * 2;
          if (h.x > lim) h.x -= P;
          else if (h.x < -lim) h.x += P;
        }
      }));
    }
  }
  w.emit('sfx', { name: 'warn' });
  return out;
}

// ── 블록 쌓기: 조각이 떨어져 바닥에 쌓인다 ──
export const BLOCK_COLS = 8;
export const BLOCK_H = 74;
export const PIECES = {
  I: { cells: [[0, 0], [1, 0], [2, 0], [3, 0]], color: '#4de1ff' },
  O: { cells: [[0, 0], [1, 0], [0, 1], [1, 1]], color: '#ffd23f' },
  L: { cells: [[0, 0], [1, 0], [2, 0], [2, 1]], color: '#ff9a3d' },
  T: { cells: [[0, 0], [1, 0], [2, 0], [1, 1]], color: '#b48cff' },
  S: { cells: [[0, 0], [1, 0], [1, 1], [2, 1]], color: '#5cff9a' }
};
// 조각을 열 c0 에 떨어뜨렸을 때 놓이는 칸들(아래에서 센 행). heights 는 열마다 쌓인 높이(갱신한다). maxRows 를 넘으면 null.
export function landPiece(heights, name, c0, maxRows = 4) {
  const cells = PIECES[name].cells;
  const cols = [...new Set(cells.map(([dc]) => dc))];
  if (c0 < 0 || c0 + Math.max(...cols) >= heights.length) return null;
  const lo = {};
  for (const [dc, dr] of cells) lo[dc] = Math.min(lo[dc] ?? 99, dr);
  const base = Math.max(...cols.map((dc) => heights[c0 + dc] - lo[dc]), 0);
  const placed = cells.map(([dc, dr]) => ({ col: c0 + dc, row: base + dr }));
  if (Math.max(...placed.map((p) => p.row)) + 1 > maxRows) return null;
  for (const p of placed) heights[p.col] = Math.max(heights[p.col], p.row + 1);
  return placed;
}
export const BLOCK_WARN = 1.15;
// 조각 n 개가 BLOCK_GAP 간격으로 떨어진다. 마지막 조각까지 쌓이고 나면 한꺼번에 지워진다(줄 삭제).
export const BLOCK_GAP = 0.9;
export function blockStack(w, { n = 4, maxRows = 4 } = {}) {
  const { halfW, halfH } = w.bounds;
  const cw = (halfW * 2) / BLOCK_COLS;
  const heights = new Array(BLOCK_COLS).fill(0);
  const names = Object.keys(PIECES);
  const end = BLOCK_WARN + BLOCK_GAP * (n - 1) + 1.5;
  const list = [];
  let px = clamp(Math.floor(((w.player.x + halfW) / (halfW * 2)) * BLOCK_COLS), 0, BLOCK_COLS - 1);
  for (let i = 0; i < n; i++) {
    let placed = null;
    let name = null;
    for (let tries = 0; tries < 20 && !placed; tries++) {
      name = w.rng.pick(names);
      // 조각은 플레이어 열 근처로, 앞 조각 가까이에 얹힌다
      const c0 = clamp(px + w.rng.int(-2, 1), 0, BLOCK_COLS - 1);
      placed = landPiece(heights, name, c0, maxRows);
    }
    if (!placed) break;
    px = clamp(Math.round(placed.reduce((s, p) => s + p.col, 0) / placed.length) + w.rng.int(-3, 3), 0, BLOCK_COLS - 1);
    const warn = warnTime(w, BLOCK_WARN + BLOCK_GAP * i);
    for (const c of placed) {
      list.push(w.spawnHazard({
        shape: 'rect', x: -halfW + cw * (c.col + 0.5), y: halfH - BLOCK_H * (c.row + 0.5), w: cw - 6, h: BLOCK_H - 6,
        warn, active: Math.max(0.5, end - warn), damage: 1, color: PIECES[name].color, style: 'brick', piece: i
      }));
    }
  }
  w.emit('sfx', { name: 'warn' });
  return { list, heights, end };
}

// ── 박자선: 박자에 맞춰 켜지고 꺼지는 가로선 ──
// 선 하나는 period 마다 on 초 동안 켜진다(damage 는 켜진 동안만). 선마다 위상이 달라 물결처럼 지나간다.
export const BEAT_ON = 0.3;
export const BEAT_CHARGE = 0.28; // 켜지기 직전 밝아지는 시간(예고)
export function isOn(age, warn, period, on, phase) {
  if (age < warn) return false;
  return ((age - warn + phase) % period + period) % period < on;
}
export function beatGates(w, { rows = 3, period = 0.9, on = BEAT_ON, active = 4.4, color = '#b6ff3d', width = 58, ys = null, shift = 0.3 } = {}) {
  const { halfW, halfH } = w.bounds;
  const out = [];
  for (let i = 0; i < rows; i++) {
    const y = ys?.[i] ?? lerp(-halfH * 0.6, halfH * 0.6, rows === 1 ? 0.5 : i / (rows - 1));
    const phase = period - (i * shift) % period; // 켜지는 순간을 선마다 어긋나게
    const h = w.spawnHazard({
      shape: 'line', x1: -halfW - 60, y1: y, x2: halfW + 60, y2: y, width, warn: warnTime(w, 1.3), active, damage: 1, color, style: 'pulse',
      on: false, charge: 0, period, onTime: on,
      condition: (p, hz) => hz.on,
      update(hz) {
        const t = hz.age - hz.warn;
        hz.on = isOn(hz.age, hz.warn, period, on, phase);
        // 켜지기 직전 = 밝아지는 예고(0..1). 예고 중에도 다음 켜짐까지 얼마나 남았는지 보인다
        const toNext = ((period - ((t + phase) % period)) % period + period) % period;
        hz.charge = hz.on ? 1 : clamp(1 - toNext / BEAT_CHARGE, 0, 1);
      }
    });
    out.push(h);
  }
  w.emit('sfx', { name: 'warn' });
  return out;
}
