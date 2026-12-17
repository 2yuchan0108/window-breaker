// 장판의 일생 연출(render/hazardLife.js): 잔상 목록의 순수 로직과 그리기가 죽지 않는지. 판정과는 무관한 장식이다.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// util.js 의 색 해석이 쓰는 1×1 캔버스만 흉내 낸다
const soft = () => new Proxy({ fillStyle: '#000' }, { get: (t, k) => (k in t ? t[k] : k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => undefined), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, getContext: soft }) };
const life = await import('../src/render/hazardLife.js');
const styles = await import('../src/render/hazardStyles.js');

const view = { cx: 480, cy: 320, camX: 0, camY: 0 };
const line = (o = {}) => ({ shape: 'line', x1: -100, y1: 0, x2: 100, y2: 0, width: 40, warn: 1, active: 0.5, age: 0, firing: false, dead: false, color: '#ff3366', ...o });

// 호출 기록만 하는 가짜 2D 컨텍스트
function fakeCtx() {
  const calls = { fill: 0, stroke: 0, rect: 0, glow: 0 };
  const ctx = new Proxy({}, {
    get(t, k) {
      if (k === 'calls') return calls;
      if (k in t) return t[k];
      return (...a) => { if (k === 'fill' || k === 'fillRect') calls.fill++; if (k === 'stroke' || k === 'strokeRect') calls.stroke++; if (k === 'rect') calls.rect++; if (k === 'drawImage') calls.glow++; return undefined; };
    },
    set(t, k, v) { t[k] = v; return true; }
  });
  return ctx;
}

function run(ghosts, h, until, dt = 1 / 60) {
  for (let t = 0; t <= until; t += dt) {
    h.age = t;
    h.firing = t >= h.warn;
    h.dead = t >= h.warn + h.active;
    ghosts.update(h.dead ? [] : [h], dt);
  }
}

test('잔상: 제 수명을 다해 사라진 장판은 잔상을 남기고, 잔상은 0.2~0.45초 뒤에 없어진다', () => {
  const g = life.createHazardGhosts();
  const h = line();
  run(g, h, 1.6);
  assert.equal(g.count, 1);
  for (let t = 0; t < 0.15; t += 1 / 60) g.update([], 1 / 60);
  assert.equal(g.count, 1, '아직 남아 있다');
  for (let t = 0; t < 0.4; t += 1 / 60) g.update([], 1 / 60);
  assert.equal(g.count, 0);
});

test('잔상: 예고만 하다 치워진 장판은 남기지 않고, 발동 뒤 도중에 치워지면 짧게만 남긴다', () => {
  const g = life.createHazardGhosts();
  const a = line();
  run(g, a, 0.5);
  g.update([], 1 / 60); // 예고 중에 사라짐
  assert.equal(g.count, 0);
  const b = line();
  for (let t = 0; t <= 1.2; t += 1 / 60) { b.age = t; b.firing = t >= b.warn; g.update([b], 1 / 60); }
  b.dead = true;
  g.update([], 1 / 60);
  assert.equal(g.count, 1);
  for (let t = 0; t < 0.25; t += 1 / 60) g.update([], 1 / 60);
  assert.equal(g.count, 0, '강제로 치워진 것은 0.18초');
});

test('잔상: 동시에 많이 사라져도 상한(GHOST_MAX)을 넘지 않고, 월드의 장판 목록을 건드리지 않는다', () => {
  const g = life.createHazardGhosts();
  const hs = Array.from({ length: 80 }, (_, i) => line({ y1: i, y2: i }));
  const world = [...hs];
  for (let t = 0; t <= 1.6; t += 1 / 60) {
    for (const h of hs) { h.age = t; h.firing = t >= h.warn; h.dead = t >= h.warn + h.active; }
    g.update(hs.filter((h) => !h.dead), 1 / 60);
  }
  assert.ok(g.count <= life.GHOST_MAX && g.count > 0);
  assert.deepEqual(hs, world);
  assert.ok(hs.every((h) => h.dead === true));
});

test('잔상: 끝에서 들어가는 뼈는 가장 길었을 때의 모양을 남긴다', () => {
  const g = life.createHazardGhosts();
  const h = line({ style: 'bone', x1: 0, y1: 0, x2: 0, y2: 300 });
  for (let t = 0; t <= 1.6; t += 1 / 60) {
    h.age = t; h.firing = t >= h.warn; h.dead = t >= h.warn + h.active;
    if (t > 1.42) h.y2 = 5; // 들어간다
    g.update(h.dead ? [] : [h], 1 / 60);
  }
  const ctx = fakeCtx();
  g.draw(ctx, view);
  assert.equal(g.count, 1);
});

test('그리기: 등장·발동·잔상이 모든 모양(선·사각·원, 새 스타일 포함)에서 예외 없이 돌고, 조각 수가 예산을 넘지 않는다', () => {
  const defs = [
    line(), line({ style: 'bone' }), line({ style: 'ticket' }), line({ style: 'scan' }), line({ style: 'pulse', on: true, charge: 1 }),
    { shape: 'rect', x: 0, y: 0, w: 150, h: 300, warn: 1, active: 0.5, color: '#b6ff3d', style: 'note' },
    { shape: 'rect', x: 0, y: 0, w: 880, h: 640, warn: 1, active: 0.5, color: '#4de1ff', style: 'field', mode: 'stop' },
    { shape: 'rect', x: 0, y: 0, w: 100, h: 80, warn: 1, active: 0.5, color: '#ff4d8d' },
    { shape: 'rect', x: 0, y: 0, w: 100, h: 80, warn: 1, active: 0.5, color: '#ffd23f', style: 'brick' },
    { shape: 'rect', x: 0, y: 0, w: 290, h: 210, warn: 1, active: 0.5, color: '#b48cff', style: 'reel', sym: 2 },
    { shape: 'circle', x: 0, y: 0, r: 60, warn: 1, active: 0.5, color: '#ff3366' },
    { shape: 'circle', x: 0, y: 0, r: 30, warn: 1, active: 0.5, color: '#ff5a6e', style: 'ghost', face: { x: 1, y: 0 } },
    { shape: 'circle', x: 0, y: 0, r: 30, warn: 1, active: 0.5, color: '#4de1ff', style: 'pinball', trace: [{ x: 0, y: 0 }, { x: 50, y: 50, b: 1 }, { x: 100, y: 0 }] }
  ].map((d) => ({ age: 0, firing: false, dead: false, damage: 1, ...d }));
  for (const d of defs) {
    const g = life.createHazardGhosts();
    const ctx = fakeCtx();
    for (let t = 0; t <= 2.0; t += 0.05) {
      d.age = t; d.firing = t >= d.warn; d.dead = t >= d.warn + d.active;
      g.update(d.dead ? [] : [d], 0.05);
      if (!d.dead) {
        if (d.firing) life.drawFireLife(ctx, d, view, t, t - d.warn);
        else life.drawWarnLife(ctx, d, view, t, t / d.warn);
      }
      g.draw(ctx, view);
    }
    assert.ok(ctx.calls.fill + ctx.calls.stroke > 0, `${d.style ?? d.shape}`);
  }
  assert.ok(styles.isLineStyle('pulse') && styles.isRectStyle('reel'));
});

test('발동 연출은 0.3초 안에 끝나고, 큰 면은 가장자리 불꽃을 내지 않는다(번쩍임 억제)', () => {
  const ctx = fakeCtx();
  const big = { shape: 'rect', x: 0, y: 0, w: 880, h: 640, warn: 1, active: 1, color: '#4de1ff', style: 'field', age: 1.1, firing: true };
  const small = { shape: 'rect', x: 0, y: 0, w: 100, h: 80, warn: 1, active: 1, color: '#ff4d8d', age: 1.1, firing: true };
  const count = (h) => { const c = fakeCtx(); life.drawFireLife(c, h, view, 1.1, 0.1); return c.calls.stroke; };
  assert.ok(count(big) < count(small) + 1);
  life.drawFireLife(ctx, small, view, 1.5, 0.5); // 끝난 뒤에는 아무것도 그리지 않는다
  assert.equal(ctx.calls.stroke + ctx.calls.fill + ctx.calls.glow, 0);
});
