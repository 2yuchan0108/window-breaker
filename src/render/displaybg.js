// 스테이지 5 「디스플레이」 배경: 모니터 속. 화소 격자 터널, RGB 부화소 줄, 멀리 떠 있는 죽은 픽셀, 화면을 훑는 리프레시 띠.
import { VIEW, TAU, clamp, project, createRng } from '../core/shared.js';
import { rgba } from './util.js';

const DEPTH = VIEW.Z_FAR * 1.5;
const HW = 760;
const HH = 470;
// 부화소 세 줄: 한 가지 색(자홍·하늘·흰빛)이 번갈아
const STRIPES = ['#ff4fd8', '#4df3ff', '#e8e0ff'];

export function createDisplayLayer() {
  const rng = createRng(909);
  const pixels = Array.from({ length: 38 }, (_, i) => ({
    x: rng.range(-1.2, 1.2) * HW, y: rng.range(-1.2, 1.2) * HH, z: (i / 38) * DEPTH,
    s: rng.range(60, 150), tone: rng.int(0, 2), lit: rng.range(0, 1) < 0.3, phase: rng.range(0, TAU)
  }));
  const order = [];

  function draw(ctx, view, w, h, scroll, time, alpha) {
    // 터널: 앞으로 다가오는 사각 고리(화소 줄)와 뒤로 뻗는 부화소 줄
    const gap = 230;
    const off = gap - (scroll % gap);
    const base = Math.floor(scroll / gap);
    ctx.lineWidth = 1;
    for (let i = 11; i >= 0; i--) {
      const z = off + i * gap - 120;
      const fade = clamp(1 - z / DEPTH, 0, 1);
      const a = project(-HW, -HH, z, view);
      const b = project(HW, HH, z, view);
      ctx.strokeStyle = rgba((base + i) % 3 ? '#4df3ff' : '#ff4fd8', 0.05 + fade * 0.22);
      ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    }
    // 길이 방향 줄: 바닥·천장은 가로 위치마다, 벽은 세로 위치마다 색이 돈다
    for (let i = -8; i <= 8; i++) {
      const x = (i / 8) * HW;
      ctx.strokeStyle = rgba(STRIPES[(i + 8) % 3], 0.1);
      ctx.beginPath();
      for (const y of [-HH, HH]) {
        const p = project(x, y, -100, view);
        const q = project(x, y, DEPTH, view);
        ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
      }
      ctx.stroke();
    }
    for (let i = -5; i <= 5; i++) {
      const y = (i / 5) * HH;
      ctx.strokeStyle = rgba(STRIPES[(i + 5) % 3], 0.08);
      ctx.beginPath();
      for (const x of [-HW, HW]) {
        const p = project(x, y, -100, view);
        const q = project(x, y, DEPTH, view);
        ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
      }
      ctx.stroke();
    }
    // 먼 곳의 죽은 픽셀: 켜진 것은 천천히 깜빡인다
    order.length = 0;
    for (const p of pixels) order.push({ p, z: (((p.z - scroll * 0.8) % DEPTH) + DEPTH) % DEPTH });
    order.sort((a, b) => b.z - a.z);
    for (const { p, z } of order) {
      const q = project(p.x, p.y, z, view);
      const fade = clamp(1 - z / DEPTH, 0, 1);
      const s = p.s * q.s;
      if (q.x < -s || q.x > w + s || q.y < -s || q.y > h + s) continue;
      const tone = STRIPES[p.tone];
      const pulse = 0.5 + 0.5 * Math.sin(time * 1.3 + p.phase);
      ctx.strokeStyle = rgba(tone, 0.1 + fade * 0.4);
      ctx.lineWidth = Math.max(1, 2 * q.s);
      ctx.strokeRect(q.x - s / 2, q.y - s / 2, s, s);
      if (p.lit) {
        ctx.fillStyle = rgba(tone, (0.05 + fade * 0.2) * (0.4 + pulse));
        ctx.fillRect(q.x - s / 2, q.y - s / 2, s, s);
      }
    }
    // 리프레시 띠: 화면 전체를 위에서 아래로 천천히 훑는다
    const sweep = ((time * 0.22) % 1.4) - 0.2;
    const y = sweep * h;
    const g = ctx.createLinearGradient(0, y - 90, 0, y + 20);
    g.addColorStop(0, 'rgba(120,230,255,0)');
    g.addColorStop(0.85, `rgba(120,230,255,${0.07 * alpha})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y - 90, w, 110);
  }

  return { draw };
}
