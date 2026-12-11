// 구역 3 「하드웨어」 배경: 위아래의 회로 기판, 깊이로 뻗는 구리 배선과 흐르는 전기, 칩과 축전기
import { VIEW, TAU, clamp, project, createRng } from '../core/shared.js';
import { rgba, FONT_MONO } from './util.js';
import { drawGlow } from './sprites.js';

const DEPTH = VIEW.Z_FAR * 1.5;
// 창 크기와 무관한 치수: 화면이 기울어 배경을 더 크게 그려도 모양이 바뀌지 않는다
const HW = 720;
const HH = 430;
const PERIOD = 800;
const LABELS = ['U1', 'C42', 'R7', 'IC-9', 'Q3', 'J12', 'VRM', 'ROM'];

export function createPcbLayer() {
  const rng = createRng(555);
  const traces = Array.from({ length: 22 }, (_, i) => {
    const x0 = ((i % 11) - 5) / 5 * HW * 0.95 + rng.range(-30, 30);
    const x1 = clamp(x0 + rng.sign() * rng.range(60, 190), -HW, HW);
    const bend = Math.abs(x1 - x0);
    const a = rng.range(40, 180);
    const b = a + bend + rng.range(60, 220);
    // 45도로 꺾였다가 돌아오는 한 주기 [x, z]
    return {
      y: i < 11 ? HH : -HH,
      pts: [[x0, 0], [x0, a], [x1, a + bend], [x1, b], [x0, Math.min(PERIOD, b + bend)], [x0, PERIOD]],
      pulse: rng.range(0, PERIOD * 3), live: i % 3 === 0
    };
  });
  const parts = Array.from({ length: 26 }, (_, i) => {
    const side = rng.sign();
    return {
      z: (i / 26) * DEPTH, x: side * rng.range(260, HW), y: i % 3 === 2 ? -HH : HH,
      cap: i % 4 === 1, w: rng.range(70, 150), d: rng.range(70, 160), h: rng.range(30, 70),
      r: rng.range(24, 44), tall: rng.range(60, 150), label: rng.pick(LABELS)
    };
  });
  const order = [];

  function quad(ctx, a, b, c, d, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // 검은 칩: 윗면, 앞면, 다리
  function chip(ctx, view, p, z, alpha) {
    const up = p.y > 0 ? -1 : 1;
    const top = p.y + up * p.h;
    const x0 = p.x - p.w / 2;
    const x1 = p.x + p.w / 2;
    const at = (x, y, dz) => project(x, y, z + dz, view);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#d9a441';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= 4; i++) {
      const dz = (p.d * i) / 4;
      for (const [x, out] of [[x0, -16], [x1, 16]]) {
        const a = at(x, p.y + up * p.h * 0.4, dz);
        const b = at(x + out, p.y, dz);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
    }
    ctx.stroke();
    const side = p.x > 0 ? x0 : x1;
    quad(ctx, at(side, top, 0), at(side, top, p.d), at(side, p.y, p.d), at(side, p.y, 0), '#0a0f12', '#2e4a48');
    quad(ctx, at(x0, top, 0), at(x1, top, 0), at(x1, p.y, 0), at(x0, p.y, 0), '#11181c', '#3a5a56');
    quad(ctx, at(x0, top, 0), at(x1, top, 0), at(x1, top, p.d), at(x0, top, p.d), '#18222a', '#4a6e66');
    const c = at(p.x, top, p.d * 0.5);
    if (c.s > 0.28) {
      ctx.fillStyle = '#9fc4bc';
      ctx.font = `700 ${Math.round(clamp(24 * c.s, 7, 26))}px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.label, c.x, c.y);
    }
  }

  // 축전기: 원통
  function capacitor(ctx, view, p, z, alpha) {
    const up = p.y > 0 ? -1 : 1;
    const a = project(p.x, p.y, z, view);
    const b = project(p.x, p.y + up * p.tall, z, view);
    const r = p.r * a.s;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#1b3350';
    ctx.fillRect(a.x - r, Math.min(a.y, b.y), r * 2, Math.abs(b.y - a.y));
    ctx.fillStyle = '#2d5278';
    ctx.fillRect(a.x - r * 0.55, Math.min(a.y, b.y), r * 0.45, Math.abs(b.y - a.y));
    ctx.fillStyle = '#9fb8c8';
    ctx.beginPath(); ctx.ellipse(b.x, b.y, r, r * 0.34, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#3d5a6e';
    ctx.lineWidth = Math.max(0.8, 2 * a.s);
    ctx.beginPath();
    ctx.moveTo(b.x - r * 0.6, b.y); ctx.lineTo(b.x + r * 0.6, b.y);
    ctx.moveTo(b.x, b.y - r * 0.2); ctx.lineTo(b.x, b.y + r * 0.2);
    ctx.stroke();
  }

  function draw(ctx, view, w, h, scroll, time, alpha) {
    const flow = scroll * 0.7;
    const off = flow % PERIOD;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // 기판 면의 가로 눈금
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1;
    for (let i = 11; i >= 0; i--) {
      const z = i * 200 - (flow % 200) - 100;
      ctx.strokeStyle = rgba('#1f9e7a', 0.03 + clamp(1 - z / DEPTH, 0, 1) * 0.13);
      ctx.beginPath();
      for (const y of [HH, -HH]) {
        const a = project(-HW * 1.2, y, z, view);
        const b = project(HW * 1.2, y, z, view);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    }
    // 구리 배선: 먼 주기부터
    for (let k = 2; k >= 0; k--) {
      const z0 = k * PERIOD - off - 60;
      const fade = clamp(1 - z0 / DEPTH, 0.05, 1);
      ctx.strokeStyle = rgba('#e0963c', 0.34 * fade);
      ctx.lineWidth = 1 + fade * 2;
      ctx.beginPath();
      for (const tr of traces) {
        tr.pts.forEach(([x, z], i) => {
          const p = project(x, tr.y, z0 + z, view);
          if (i) ctx.lineTo(p.x, p.y);
          else ctx.moveTo(p.x, p.y);
        });
      }
      ctx.stroke();
      // 납땜점
      ctx.fillStyle = rgba('#ffd48a', 0.55 * fade);
      for (const tr of traces) {
        const p = project(tr.pts[2][0], tr.y, z0 + tr.pts[2][1], view);
        const r = Math.max(1, 7 * p.s);
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
      }
    }
    // 배선을 타고 오는 전기
    for (const tr of traces) {
      if (!tr.live) continue;
      const z = DEPTH - ((time * 520 + tr.pulse) % (DEPTH + 300));
      const local = (((z + off + 60) % PERIOD) + PERIOD) % PERIOD;
      let x = tr.pts[0][0];
      for (let i = 1; i < tr.pts.length; i++) {
        const [x1, z1] = tr.pts[i - 1];
        const [x2, z2] = tr.pts[i];
        if (local >= z1 && local <= z2) x = x1 + (x2 - x1) * ((local - z1) / (z2 - z1 || 1));
      }
      const p = project(x, tr.y, z, view);
      ctx.globalAlpha = alpha * clamp(1 - z / DEPTH, 0, 1);
      drawGlow(ctx, '#7fe8ff', p.x, p.y, Math.max(4, 30 * p.s), 0.85);
    }
    // 칩과 축전기
    order.length = 0;
    for (const p of parts) order.push({ p, z: (((p.z - flow) % DEPTH) + DEPTH) % DEPTH - 80 });
    order.sort((a, b) => b.z - a.z);
    for (const { p, z } of order) {
      const a = alpha * clamp(1 - z / DEPTH, 0, 1) * clamp((z + 90) / 220, 0, 1) * 0.85;
      if (a < 0.03) continue;
      if (p.cap) capacitor(ctx, view, p, z, a);
      else chip(ctx, view, p, z, a);
    }
    ctx.globalAlpha = 1;
  }

  return { draw };
}
