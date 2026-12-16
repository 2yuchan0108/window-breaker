// 스테이지 6 「아케이드」 배경: 불 꺼진 오락실. 줄지어 선 기계의 화면, 바닥 카펫의 점무늬, 떠다니는 동전, 멀리서 깜빡이는 간판.
import { VIEW, TAU, clamp, project, createRng } from '../core/shared.js';
import { rgba, FONT_MONO } from './util.js';

const DEPTH = VIEW.Z_FAR * 1.5;
const HW = 760;
const HH = 470;
const SCREENS = ['#ffd23f', '#ff5a6e', '#4de1ff', '#b48cff', '#8cffd0'];

export function createArcadeLayer() {
  const rng = createRng(606);
  // 양쪽 벽을 따라 늘어선 기계들
  const cabinets = Array.from({ length: 26 }, (_, i) => ({
    side: i % 2 ? 1 : -1, z: (i / 26) * DEPTH, w: rng.range(120, 190), h: rng.range(0.55, 0.95), tone: rng.int(0, 4), phase: rng.range(0, TAU)
  }));
  const coins = Array.from({ length: 30 }, (_, i) => ({
    x: rng.range(-1, 1) * HW, y: rng.range(-1, 0.6) * HH, z: (i / 30) * DEPTH, s: rng.range(34, 70), phase: rng.range(0, TAU)
  }));
  const order = [];

  function draw(ctx, view, w, h, scroll, time, alpha) {
    // 바닥 카펫: 앞으로 흘러오는 줄과 점
    const gap = 210;
    const off = gap - (scroll % gap);
    const base = Math.floor(scroll / gap);
    ctx.lineWidth = 1;
    for (let i = 11; i >= 0; i--) {
      const z = off + i * gap - 120;
      const fade = clamp(1 - z / DEPTH, 0, 1);
      const a = project(-HW, HH, z, view);
      const b = project(HW, HH, z, view);
      ctx.strokeStyle = rgba(SCREENS[(base + i) % 5], 0.05 + fade * 0.2);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      // 카펫의 점무늬
      for (let k = -6; k <= 6; k++) {
        const p = project((k / 6) * HW, HH, z, view);
        ctx.fillStyle = rgba(SCREENS[(k + 6 + base + i) % 5], 0.1 + fade * 0.4);
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      }
    }
    for (let i = -8; i <= 8; i++) {
      ctx.strokeStyle = rgba('#ffd23f', 0.07);
      const p = project((i / 8) * HW, HH, -100, view);
      const q = project((i / 8) * HW, HH, DEPTH, view);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
    // 기계: 앞면 사각 + 빛나는 화면. 멀리 있는 것부터
    order.length = 0;
    for (const c of cabinets) order.push({ c, z: (((c.z - scroll * 0.85) % DEPTH) + DEPTH) % DEPTH });
    order.sort((a, b) => b.z - a.z);
    for (const { c, z } of order) {
      const fade = clamp(1 - z / DEPTH, 0, 1);
      const x0 = c.side * (HW + 40);
      const left = project(x0 - c.w * (c.side > 0 ? 0 : 1) , HH, z, view);
      const right = project(x0 + c.w * (c.side > 0 ? 1 : 0), HH - c.h * HH * 1.5, z, view);
      const bx = Math.min(left.x, right.x);
      const by = Math.min(left.y, right.y);
      const bw = Math.abs(right.x - left.x);
      const bh = Math.abs(right.y - left.y);
      if (bx > w + bw || bx + bw < -bw) continue;
      ctx.fillStyle = rgba('#05030c', 0.7 * (0.4 + fade));
      ctx.fillRect(bx, by, bw, bh);
      const tone = SCREENS[c.tone];
      ctx.strokeStyle = rgba(tone, 0.12 + fade * 0.4);
      ctx.lineWidth = Math.max(1, 2 * left.s);
      ctx.strokeRect(bx, by, bw, bh);
      // 화면(깜빡임)
      const flick = 0.55 + 0.45 * Math.sin(time * 2.3 + c.phase);
      ctx.fillStyle = rgba(tone, (0.05 + fade * 0.22) * flick);
      ctx.fillRect(bx + bw * 0.14, by + bh * 0.12, bw * 0.72, bh * 0.38);
      ctx.fillStyle = rgba(tone, (0.1 + fade * 0.4) * (0.4 + flick * 0.6));
      ctx.fillRect(bx + bw * 0.22, by + bh * 0.2, bw * 0.12, bh * 0.08);
      ctx.fillRect(bx + bw * 0.5, by + bh * 0.3, bw * 0.16, bh * 0.05);
      // 조이스틱 줄
      ctx.fillStyle = rgba(tone, 0.1 + fade * 0.3);
      ctx.fillRect(bx + bw * 0.3, by + bh * 0.62, bw * 0.08, bh * 0.1);
    }
    // 떠다니는 동전(앞뒤로 도는 타원)
    order.length = 0;
    for (const c of coins) order.push({ c, z: (((c.z - scroll * 0.6) % DEPTH) + DEPTH) % DEPTH });
    order.sort((a, b) => b.z - a.z);
    for (const { c, z } of order) {
      const q = project(c.x, c.y, z, view);
      const fade = clamp(1 - z / DEPTH, 0, 1);
      const s = c.s * q.s;
      if (q.x < -s || q.x > w + s || q.y < -s || q.y > h + s) continue;
      const turn = Math.abs(Math.cos(time * 1.4 + c.phase));
      ctx.strokeStyle = rgba('#ffd23f', 0.1 + fade * 0.45);
      ctx.lineWidth = Math.max(1, 2 * q.s);
      ctx.beginPath(); ctx.ellipse(q.x, q.y, Math.max(1, s * turn), s, 0, 0, TAU); ctx.stroke();
      if (turn > 0.5) { ctx.fillStyle = rgba('#ffd23f', (0.04 + fade * 0.2) * turn); ctx.fill(); }
    }
    // 먼 곳의 간판
    const z = DEPTH * 0.82;
    const sp = project(0, -HH * 0.55, z, view);
    const on = Math.sin(time * 3.1) > -0.4;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.max(10, Math.round(210 * sp.s))}px ${FONT_MONO}`;
    ctx.fillStyle = rgba('#ff5a6e', on ? 0.4 * alpha : 0.1);
    ctx.fillText('INSERT COIN', sp.x, sp.y);
    ctx.restore();
    // 리프레시 띠 대신 CRT 주사선: 화면 전체에 옅게
    ctx.fillStyle = rgba('#000000', 0.07);
    for (let y = (time * 18) % 6; y < h; y += 6) ctx.fillRect(0, y, w, 2);
  }

  return { draw };
}
