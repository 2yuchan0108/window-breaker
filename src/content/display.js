// 스테이지 5 「디스플레이」의 몹: 데드 픽셀, 커서, 주사선, 번인(과 그 잔상).
// 모두 등장 보호(guard)와 사격 예고(telegraph)를 쓴다. 화면 부품이라는 주제에서 나온 움직임:
//   픽셀 = 격자 칸으로 순간 이동, 커서 = 드래그 선택 상자, 주사선 = 틈 있는 선이 화면을 훑는다, 번인 = 지나간 자리의 잔상이 뒤늦게 쏜다.
import { clamp, lerp } from '../core/shared.js';
import { setup, hover, telegraph, above } from './enemies.js';
import { amount, pace, aimed, zone, predict, movingBeam } from './patterns.js';
import { ready } from './network.js';

export const DISPLAY_COLORS = { pixel: '#ff4fd8', cursor: '#e8f0ff', raster: '#4df3ff', burnin: '#ffb347', afterimage: '#ffb347' };

// 천천히 목표 칸으로 미끄러진다(hover 의 홈 좌표를 옮긴다)
export function* glide(e, w, fx, fy, sec) {
  const d = e.data;
  let t = 0;
  const x0 = d.fx;
  const y0 = d.fy;
  yield (dt) => {
    t += dt;
    const u = Math.min(1, t / sec);
    const k = u * u * (3 - 2 * u);
    d.fx = lerp(x0, fx, k);
    d.fy = lerp(y0, fy, k);
    return u >= 1;
  };
}

// ── 데드 픽셀: 격자 칸을 순간 이동한다. 가려는 칸에 윤곽이 먼저 뜬다. ──
export const PIXEL_COLS = [-0.78, -0.39, 0, 0.39, 0.78];
export const PIXEL_ROWS = [-0.6, -0.3, 0];
export const PIXEL_GHOST = 0.6; // 윤곽이 뜨고 옮겨 가기까지

function* pixelFire(e, w) {
  const d = e.data;
  yield 0.05 + (clamp(d.fx, -1, 1) + 1) * 0.2;
  for (let k = 0; ; k++) {
    yield* telegraph(e, 0.35);
    aimed(w, e, { n: k % 2 ? amount(w, 3, 2) : amount(w, 2), spacing: 66, T: 2.1, kind: 'pixel', color: '#ff4fd8', r: 12 });
    yield pace(w, 0.9);
    // 옮겨 갈 칸: 지금 칸과 다르고, 플레이어 바로 앞은 피한다
    let to = null;
    for (let tries = 0; tries < 8; tries++) {
      const fx = w.rng.pick(PIXEL_COLS);
      const fy = w.rng.pick(PIXEL_ROWS);
      if (Math.abs(fx - d.fx) < 0.3 && Math.abs(fy - d.fy) < 0.2) continue;
      to = { fx, fy };
      if (Math.hypot(fx * w.bounds.halfW * 0.85 - w.player.x, fy * w.bounds.halfH * 0.85 - w.player.y) > 120) break;
    }
    if (!to) continue;
    d.ghost = { x: to.fx * w.bounds.halfW * 0.85, y: to.fy * w.bounds.halfH * 0.85 };
    yield PIXEL_GHOST;
    d.fx = to.fx;
    d.fy = to.fy;
    d.ghost = null;
    d.snap = 0.3;
    w.emit('fx', { kind: 'spark', x: e.x, y: e.y, z: e.z, color: '#ff4fd8' });
    yield pace(w, 0.5);
  }
}

const pixel = {
  hp: 12, r: 32, score: 160, sprite: 'pixel', color: DISPLAY_COLORS.pixel,
  dropTable: { score: 0.4, power: 0.08 },
  init(e, w, o) {
    setup(e, w, o, { hz: 600, enter: 0.9, stay: 13, bob: 10, guard: true });
    Object.assign(e.data, { ghost: null, snap: 0 });
  },
  update(e, dt, w) {
    e.data.snap = Math.max(0, (e.data.snap ?? 0) - dt);
    hover(e, dt, w, pixelFire);
  }
};

// ── 커서: 선택 상자를 끌어 그린다. 점선 상자가 다 그려지면 클릭하고, 상자 안은 피해를 입는다. ──
export const CURSOR_WARN = 1.4;  // 상자가 보이고 클릭하기까지
export const CURSOR_DRAG = 0.45; // 그중 상자를 끌어 늘리는 시간
const BOX = { w: [190, 260], h: [130, 180] };

function* cursorFire(e, w) {
  const d = e.data;
  yield 0.2;
  for (let k = 0; ; k++) {
    yield* ready(w); // 다른 장판과 겹치지 않을 때만 상자를 그린다
    const { halfW, halfH } = w.bounds;
    const aim = predict(w, 1.0, 1, k % 2 ? 'linear' : 'curve');
    const bw = w.rng.range(...BOX.w);
    const bh = w.rng.range(...BOX.h);
    // 상자의 모서리 한 곳에서 대각선으로 끌어 그린다
    const sx = w.rng.sign();
    const sy = w.rng.sign();
    const cx = clamp(aim.x + w.rng.range(-50, 50), -halfW + bw / 2, halfW - bw / 2);
    const cy = clamp(aim.y + w.rng.range(-40, 40), -halfH + bh / 2, halfH - bh / 2);
    const corner = { x: cx - (sx * bw) / 2, y: cy - (sy * bh) / 2 };
    const at = above(corner.x, corner.y, e.z);
    yield* glide(e, w, clamp(at.x / (halfW * 0.85), -1, 1), clamp(at.y / (halfH * 0.85), -1, 1), 0.55);
    yield* telegraph(e, 0.4);
    const warn = CURSOR_WARN / Math.sqrt(w.diff.bulletSpeed);
    const box = w.spawnHazard({
      shape: 'rect', x: corner.x + (sx * 8) / 2, y: corner.y + (sy * 8) / 2, w: 8, h: 8, warn, active: 0.3, damage: 1,
      color: '#e8f0ff', style: 'select',
      update(h) {
        // 모서리에서 반대 모서리로 끌어 늘린다: 그 뒤에는 모양이 고정이다
        const u = Math.min(1, h.age / CURSOR_DRAG);
        const k2 = u * u * (3 - 2 * u);
        h.w = 8 + (bw - 8) * k2;
        h.h = 8 + (bh - 8) * k2;
        h.x = corner.x + (sx * h.w) / 2;
        h.y = corner.y + (sy * h.h) / 2;
      }
    });
    w.emit('sfx', { name: 'warn' });
    d.drag = { until: w.t + warn };
    // 끌어 그리는 동안 커서도 반대 모서리로 따라간다
    const far = above(corner.x + sx * bw, corner.y + sy * bh, e.z);
    yield* glide(e, w, clamp(far.x / (halfW * 0.85), -1, 1), clamp(far.y / (halfH * 0.85), -1, 1), CURSOR_DRAG);
    yield warn - CURSOR_DRAG;
    d.drag = null;
    // 클릭: 상자에서 튄 조각이 흩어진다
    aimed(w, e, { n: amount(w, 3), spacing: 80, T: 2.0, kind: 'pixel', color: '#e8f0ff', r: 11 });
    d.click = 0.3;
    // 세 번에 한 번은 더블클릭: 작은 장판 둘
    if (k % 3 === 2) {
      const p = predict(w, 1.1, 1, 'linear');
      zone(w, p.x, p.y, 54, { warn: 1.2, color: '#e8f0ff' });
      zone(w, clamp(p.x + w.rng.range(-130, 130), -halfW, halfW), clamp(p.y + w.rng.range(-90, 90), -halfH, halfH), 54, { warn: 1.5, color: '#e8f0ff' });
    }
    yield pace(w, 1.5);
  }
}

const cursor = {
  hp: 26, r: 34, score: 350, sprite: 'cursor', color: DISPLAY_COLORS.cursor,
  dropTable: ['score', 'power'],
  init(e, w, o) {
    setup(e, w, o, { hz: 640, stay: 15, bob: 8, guard: true });
    Object.assign(e.data, { drag: null, click: 0 });
  },
  update(e, dt, w) {
    e.data.click = Math.max(0, (e.data.click ?? 0) - dt);
    hover(e, dt, w, cursorFire);
  }
};

// ── 주사선: 틈이 난 선이 화면을 위에서(또는 아래에서) 훑는다. 틈에 서 있으면 지나간다. ──
export const RASTER_WARN = 1.4;
export const RASTER_SWEEP = 1.9;
export const RASTER_GAP = 170; // 틈의 너비

// 선 하나(왼쪽·오른쪽 두 토막)가 dir 방향으로 훑는다
export function scanLine(w, dir, gapX, { color = '#4df3ff', width = 36, warn = RASTER_WARN, active = RASTER_SWEEP, gap = RASTER_GAP } = {}) {
  const { halfW, halfH } = w.bounds;
  const y0 = -dir * (halfH + 30);
  const y1 = dir * (halfH + 30);
  const left = -halfW - 70;
  const right = halfW + 70;
  const at = (x1, x2) => (u) => ({ x1, x2, y1: lerp(y0, y1, u), y2: lerp(y0, y1, u) });
  const a = Math.max(left + 1, gapX - gap / 2);
  const b = Math.min(right - 1, gapX + gap / 2);
  return [
    movingBeam(w, at(left, a), { width, warn, active, color, style: 'scan' }),
    movingBeam(w, at(b, right), { width, warn, active, color, style: 'scan' })
  ];
}

function* rasterFire(e, w) {
  const d = e.data;
  yield 0.3;
  for (let k = 0; ; k++) {
    yield* telegraph(e, 0.45);
    yield* ready(w); // 선은 한 번에 하나만(다른 장판·벽과 겹치지 않게)
    // 틈은 플레이어 가까이에 둔다: 다른 곳으로 달려가지 않아도 된다
    const lim = w.bounds.halfW - RASTER_GAP / 2 - 20;
    const gapX = clamp(w.player.x + w.rng.range(-110, 110), -lim, lim);
    scanLine(w, d.dir, gapX);
    d.scan = w.t + RASTER_WARN / Math.sqrt(w.diff.bulletSpeed);
    yield RASTER_WARN / Math.sqrt(w.diff.bulletSpeed);
    // 훑기 시작과 함께 틈 양옆으로 작은 조각이 흩어진다
    aimed(w, e, { n: amount(w, 3), spacing: 90, T: 2.0, kind: 'pixel', color: '#4df3ff', r: 11 });
    yield RASTER_SWEEP;
    d.scan = null;
    d.dir = k % 2 ? d.dir0 : -d.dir0; // 번갈아 위·아래에서
    yield pace(w, 1.4);
  }
}

const raster = {
  hp: 30, r: 44, score: 450, sprite: 'raster', color: DISPLAY_COLORS.raster,
  dropTable: ['score', 'power'],
  init(e, w, o) {
    setup(e, w, o, { hz: 700, enter: 1.1, stay: 15, bob: 70, guard: true });
    const dir = (o.fy ?? 0) > 0 ? -1 : 1; // 위에 있으면 아래로 훑는다
    Object.assign(e.data, { dir, dir0: dir, scan: null });
  },
  update(e, dt, w) {
    hover(e, dt, w, rasterFire);
  }
};

// ── 번인: 지나간 자리에 잔상을 남기고, 잔상이 뒤늦게 쏜다. 잔상은 쏘아 없앨 수 있다. ──
export const BURN_LIFE = 1.9;   // 잔상이 남아 있는 시간
export const BURN_MAX = 5;      // 동시에 남는 잔상 수

function* burnFire(e, w) {
  const d = e.data;
  yield 0.2;
  for (let k = 0; ; k++) {
    yield* telegraph(e, 0.4);
    for (let i = 0; i < 3; i++) {
      if (w.enemies.filter((o) => o.type === 'afterimage' && !o.dead).length < BURN_MAX) {
        w.spawnEnemy('afterimage', { x: e.x, y: e.y, z: e.z, sx: e.x, sy: e.y, sz: e.z, life: BURN_LIFE, home: e });
        w.emit('fx', { kind: 'spark', x: e.x, y: e.y, z: e.z, color: '#ffb347' });
      }
      // 다음 자리: 플레이어 쪽으로 호를 그리며 옮겨 간다
      const fx = clamp(w.player.x / (w.bounds.halfW * 0.85) + w.rng.range(-0.6, 0.6), -0.85, 0.85);
      const fy = clamp(d.fy + w.rng.range(-0.25, 0.25), -0.65, 0.1);
      yield* glide(e, w, fx, fy, 0.65);
    }
    aimed(w, e, { n: amount(w, 2), spacing: 70, T: 2.1, kind: 'pixel', color: '#ffb347', r: 12 });
    yield pace(w, 1.3);
  }
}

const burnin = {
  hp: 18, r: 38, score: 320, sprite: 'burnin', color: DISPLAY_COLORS.burnin,
  dropTable: { score: 0.5, power: 0.1 },
  init(e, w, o) {
    setup(e, w, o, { hz: 620, enter: 1.0, stay: 14, bob: 8, guard: true });
  },
  update(e, dt, w) {
    hover(e, dt, w, burnFire);
  }
};

// 잔상: 남은 시간이 끝나면 그 자리에서 조준탄을 쏘고 사라진다. 쏘아서 없애면 쏘지 않는다.
const afterimage = {
  hp: 4, r: 30, score: 40, sprite: 'afterimage', color: DISPLAY_COLORS.afterimage,
  dropTable: { score: 0.2 },
  init(e, w, o) {
    e.hp = e.maxHp = Math.max(1, Math.round(4 * w.diff.enemyHp));
    e.data = { life: o.life ?? BURN_LIFE, t: 0, tele: 0, ghost: true };
  },
  update(e, dt, w) {
    const d = e.data;
    if (w.state !== 'playing') return;
    d.t += dt;
    const left = d.life - d.t;
    d.tele = left < 0.5 ? 1 - left / 0.5 : 0;
    if (left > 0) return;
    e.dead = true;
    aimed(w, e, { n: amount(w, 3), spacing: 64, T: 1.9, kind: 'needle', color: '#ffb347', r: 9 });
    w.emit('fx', { kind: 'explosion', x: e.x, y: e.y, z: e.z, color: '#ffb347', size: 26 });
  }
};

export const DISPLAY_ENEMIES = { pixel, cursor, raster, burnin, afterimage };
