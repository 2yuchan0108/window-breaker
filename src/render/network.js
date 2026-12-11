// 구역 2 「네트워크」 배경: 깊이로 뻗은 회선, 서로 이어진 노드, 회선을 타고 흐르는 패킷 불빛
import { VIEW, TAU, clamp, project, createRng } from '../core/shared.js';
import { rgba, polyPath, FONT_MONO } from './util.js';
import { drawGlow } from './sprites.js';

const DEPTH = VIEW.Z_FAR * 1.5;
const RINGS = 10;
const PER_RING = 6;
const SPAN = DEPTH / RINGS;
const NAMES = ['10.0.0.1', 'GATE', 'DNS', '192.168.0.7', 'PROXY', 'HUB', 'NODE-42', 'RELAY'];

export function createNetworkLayer() {
  const rng = createRng(2048);
  const rings = Array.from({ length: RINGS }, (_, r) => Array.from({ length: PER_RING }, (_, i) => {
    const a = ((i + rng.range(0.15, 0.85)) / PER_RING) * TAU + r * 0.5;
    const rad = rng.range(430, 800);
    return {
      x: Math.cos(a) * rad * 1.2, y: Math.sin(a) * rad * 0.85, dz: rng.range(-60, 60),
      size: rng.range(9, 20), name: rng() < 0.3 ? rng.pick(NAMES) : '',
      link: rng.int(0, PER_RING - 1), warm: rng() < 0.3, phase: rng()
    };
  }));
  const cables = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * TAU + 0.26;
    return { x: Math.cos(a) * 660, y: Math.sin(a) * 450, speed: rng.range(0.7, 1.6), off: rng.range(0, DEPTH), back: i % 3 === 0 };
  });

  function draw(ctx, view, w, h, scroll, time, alpha) {
    ctx.lineCap = 'round';
    // 회선
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(76,150,240,0.17)';
    ctx.beginPath();
    for (const c of cables) {
      const a = project(c.x, c.y, -80, view);
      const b = project(c.x, c.y, DEPTH, view);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();

    // 노드와 링크: 먼 고리부터
    const flow = scroll * 0.45;
    const base = Math.floor(flow / SPAN);
    const off = flow % SPAN;
    for (let k = RINGS - 1; k >= 0; k--) {
      const ring = rings[(base + k) % RINGS];
      const next = rings[(base + k + 1) % RINGS];
      const z = k * SPAN - off;
      const fade = clamp(1 - z / DEPTH, 0, 1) * clamp((z + SPAN) / SPAN, 0, 1);
      for (let i = 0; i < PER_RING; i++) {
        const n = ring[i];
        const p = project(n.x, n.y, z + n.dz, view);
        const color = n.warm ? '#ffb347' : '#4cc9f0';
        const targets = [ring[(i + 1) % PER_RING], next[n.link]];
        for (let j = 0; j < 2; j++) {
          if (j === 1 && k === RINGS - 1) continue;
          const m = targets[j];
          const q = project(m.x, m.y, z + m.dz + j * SPAN, view);
          // 고리 안 연결은 화면 가운데를 가로지르지 않을 때만
          if (j === 0 && Math.hypot(n.x - m.x, n.y - m.y) > 760) continue;
          ctx.globalAlpha = alpha * fade * 0.28;
          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(0.6, 1.6 * p.s);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.stroke();
          // 링크를 건너는 패킷
          if ((i + j) % 2 === 0) {
            const u = (time * 0.35 + n.phase + j * 0.4) % 1;
            ctx.globalAlpha = alpha * fade * 0.75;
            drawGlow(ctx, color, p.x + (q.x - p.x) * u, p.y + (q.y - p.y) * u, Math.max(2.5, 11 * p.s), 0.8);
          }
        }
        const r = n.size * p.s;
        ctx.globalAlpha = alpha * fade * 0.7;
        ctx.fillStyle = '#061228';
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(0.8, 2 * p.s);
        polyPath(ctx, 6, r, Math.PI / 6, p.x, p.y);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.fillRect(p.x - r * 0.2, p.y - r * 0.2, r * 0.4, r * 0.4);
        if (n.name && z < 900 && r > 5) {
          ctx.globalAlpha = alpha * fade * 0.5;
          ctx.font = `700 ${Math.round(clamp(14 * p.s, 8, 16))}px ${FONT_MONO}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'alphabetic';
          ctx.fillStyle = '#bfe6ff';
          ctx.fillText(n.name, p.x, p.y - r - 5);
        }
      }
    }

    // 회선을 따라 달리는 패킷 불빛
    for (const c of cables) {
      const run = (scroll * c.speed * 1.4 + c.off) % DEPTH;
      const z = c.back ? run : DEPTH - run;
      const a = project(c.x, c.y, z, view);
      const b = project(c.x, c.y, z + (c.back ? -150 : 150), view);
      const fade = clamp(1 - z / DEPTH, 0, 1);
      ctx.globalAlpha = alpha * (0.15 + fade * 0.5);
      ctx.strokeStyle = rgba(c.back ? '#ffb347' : '#6fe0ff', 0.9);
      ctx.lineWidth = Math.max(1, 5 * a.s);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      drawGlow(ctx, c.back ? '#ffb347' : '#6fe0ff', a.x, a.y, Math.max(3, 22 * a.s), 0.7);
    }
    ctx.globalAlpha = 1;
  }

  return { draw };
}
