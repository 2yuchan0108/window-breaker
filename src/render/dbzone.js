// 구역 4 「데이터베이스」 배경: 위아래로 끝없이 이어지는 표(행·열)와 양옆의 저장 장치 기둥
import { VIEW, clamp, project, createRng } from '../core/shared.js';
import { rgba, FONT_MONO } from './util.js';

const DEPTH = VIEW.Z_FAR * 1.5;
const HW = 760;
const HH = 420;
const COL = 190;       // 열 너비
const ROW = 150;       // 행 깊이
const HEAD_EVERY = 6;  // 이 행마다 머리글 줄
const VALUES = ['id', 'name', 'NULL', '42', 'true', 'KEY', '0x1F', 'user', 'date', 'INT', 'TEXT', '1024'];
const HEADS = ['id', 'name', 'type', 'size', 'owner', 'ts', 'flag', 'ref'];

export function createDbLayer() {
  const rng = createRng(2048);
  const cells = Array.from({ length: 97 }, () => (rng() < 0.55 ? rng.pick(VALUES) : null));
  const pillars = Array.from({ length: 12 }, (_, i) => ({
    side: i % 2 ? 1 : -1, z: (i / 12) * DEPTH, x: rng.range(HW * 0.82, HW * 1.08),
    r: rng.range(52, 84), disks: rng.int(3, 5), lamp: rng.range(0, 6)
  }));
  const order = [];

  function seg(ctx, view, x1, y1, z1, x2, y2, z2) {
    const a = project(x1, y1, z1, view);
    const b = project(x2, y2, z2, view);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }

  function quad(ctx, view, x0, x1, y, z0, z1) {
    const a = project(x0, y, z0, view);
    const b = project(x1, y, z0, view);
    const c = project(x1, y, z1, view);
    const d = project(x0, y, z1, view);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
  }

  function table(ctx, view, y, scroll, alpha) {
    const off = ROW - (scroll % ROW);
    const first = Math.floor(scroll / ROW);
    const cols = Math.round((HW * 2) / COL);
    const left = -(cols * COL) / 2;
    const rows = Math.ceil(DEPTH / ROW);
    // 머리글 줄과 줄무늬
    for (let i = rows; i >= 0; i--) {
      const z = off + i * ROW - ROW;
      const row = first + i;
      const fade = clamp(1 - z / DEPTH, 0, 1);
      const head = row % HEAD_EVERY === 0;
      if (!head && row % 2) continue;
      ctx.fillStyle = head ? rgba('#ffd166', 0.14 * fade) : rgba('#5b9dff', 0.06 * fade);
      quad(ctx, view, left, -left, y, Math.max(-120, z), z + ROW);
    }
    ctx.lineWidth = 1;
    for (let i = rows; i >= 0; i--) {
      const z = off + i * ROW - ROW;
      const fade = clamp(1 - z / DEPTH, 0, 1);
      ctx.strokeStyle = rgba('#5b9dff', 0.05 + fade * 0.25);
      ctx.beginPath();
      seg(ctx, view, left, y, z, -left, y, z);
      ctx.stroke();
    }
    ctx.strokeStyle = rgba('#5b9dff', 0.18);
    ctx.beginPath();
    for (let c = 0; c <= cols; c++) seg(ctx, view, left + c * COL, y, -120, left + c * COL, y, DEPTH);
    ctx.stroke();
    // 가까운 칸의 값
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 6; i >= 0; i--) {
      const z = off + i * ROW - ROW / 2;
      if (z < -40 || z > 900) continue;
      const row = first + i;
      const head = row % HEAD_EVERY === 0;
      const fade = clamp(1 - z / 900, 0, 1);
      for (let c = 0; c < cols; c++) {
        const text = head ? HEADS[c % HEADS.length] : cells[(row * 13 + c * 7 + (y > 0 ? 0 : 41)) % cells.length];
        if (!text) continue;
        const p = project(left + (c + 0.5) * COL, y, z, view);
        ctx.font = `${head ? 800 : 400} ${Math.max(7, Math.round(24 * p.s))}px ${FONT_MONO}`;
        ctx.fillStyle = rgba(head ? '#ffe2a0' : '#a9ccff', (head ? 0.55 : 0.3) * fade);
        ctx.fillText(text, p.x, p.y);
      }
    }
  }

  // 원반을 쌓은 저장 장치 기둥
  function pillar(ctx, view, o, z, time, alpha) {
    const fade = clamp(1 - z / DEPTH, 0, 1);
    ctx.globalAlpha = alpha * (0.15 + fade * 0.7) * clamp((z + 100) / 220, 0, 1);
    const step = (HH * 2) / o.disks;
    for (let i = 0; i < o.disks; i++) {
      const top = project(o.side * o.x, -HH + i * step + step * 0.14, z, view);
      const bottom = project(o.side * o.x, -HH + (i + 1) * step - step * 0.14, z, view);
      const rx = o.r * top.s;
      const ry = rx * 0.3;
      ctx.beginPath();
      ctx.moveTo(top.x - rx, top.y);
      ctx.lineTo(bottom.x - rx, bottom.y);
      ctx.ellipse(bottom.x, bottom.y, rx, ry, 0, Math.PI, 0, true);
      ctx.lineTo(top.x + rx, top.y);
      ctx.closePath();
      ctx.fillStyle = '#0c1838';
      ctx.fill();
      ctx.strokeStyle = '#4d7fd6';
      ctx.lineWidth = Math.max(0.8, 1.6 * top.s);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(top.x, top.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#16295a';
      ctx.fill();
      ctx.stroke();
      // 접근 표시등: 천천히 밝아졌다 어두워진다
      ctx.fillStyle = rgba('#7dffc8', 0.45 + Math.sin(time * 1.4 + o.lamp + i * 1.7) * 0.3);
      const s = Math.max(1.5, 7 * top.s);
      ctx.fillRect(top.x - o.side * rx * 0.55 - s / 2, (top.y + bottom.y) / 2, s, s);
    }
  }

  function draw(ctx, view, w, h, scroll, time, alpha) {
    table(ctx, view, HH, scroll, alpha);
    table(ctx, view, -HH, scroll, alpha);
    order.length = 0;
    for (const o of pillars) order.push({ o, z: ((o.z - scroll) % DEPTH + DEPTH) % DEPTH });
    order.sort((a, b) => b.z - a.z);
    for (const { o, z } of order) pillar(ctx, view, o, z, time, alpha);
    ctx.globalAlpha = alpha;
  }

  return { draw };
}
