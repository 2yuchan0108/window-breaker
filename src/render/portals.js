// 구역 포탈: 깊이에서 다가오는 문. 열림/잠김/완료 상태, 착지 지점 안내, 접근 거부 표시.
import { VIEW, TAU, clamp, project } from '../core/shared.js';
import { rgba, mix, polyPath, FONT_UI, FONT_MONO } from './util.js';
import { drawGlow } from './sprites.js';
import { padlock } from './spritekit.js';

// 이름이나 색이 빠진 포탈의 기본값
const DEFAULTS = {
  virus: ['바이러스', '#7dff5a'], network: ['네트워크', '#4cc9f0'], hardware: ['하드웨어', '#ff9a3d'], database: ['데이터베이스', '#5b9dff'], memory: ['메모리', '#c77dff']
};

export function createPortalView() {
  let denied = null; // {id, age}
  const order = [];

  function reset() {
    denied = null;
  }

  // 'locked' 효과음이 오면 기체에서 가장 가까운 닫힌(잠김/완료) 포탈이 거부 반응을 보인다
  function deny(world) {
    const p = world.player;
    let best = null;
    let d = Infinity;
    for (const o of world.portals ?? []) {
      if (!o.locked && !o.cleared) continue;
      const k = Math.hypot(o.x - p.x, o.y - p.y);
      if (k < d) {
        d = k;
        best = o;
      }
    }
    if (best) denied = { id: best.id, age: 0 };
  }

  function update(dt) {
    if (!denied) return;
    denied.age += dt;
    if (denied.age > 1.2) denied = null;
  }

  // 평면(z=0)에서 어디로 가면 들어가는지
  function guide(ctx, view, o, player, t) {
    const z = o.z ?? 0;
    if (z <= 25 || o.locked || o.cleared) return;
    const q = project(o.x, o.y, 0, view);
    const r = o.r ?? 70;
    const inside = Math.hypot(player.x - o.x, player.y - o.y) < r;
    const near = 1 - clamp(z / VIEW.Z_FAR, 0, 1);
    ctx.strokeStyle = rgba(o.color ?? '#2bff84', (inside ? 0.85 : 0.2) + near * 0.15);
    ctx.lineWidth = inside ? 2.5 : 1.5;
    ctx.setLineDash([10, 9]);
    ctx.lineDashOffset = -t * 22;
    ctx.beginPath();
    ctx.arc(q.x, q.y, r, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    if (inside) {
      ctx.fillStyle = rgba(o.color ?? '#2bff84', 0.1);
      ctx.fill();
      ctx.font = `800 11px ${FONT_UI}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('진입 위치', q.x, q.y + r + 12);
    }
  }

  function tag(ctx, x, y, title, state, color, stateColor, size) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${size}px ${FONT_UI}`;
    const w1 = ctx.measureText(title).width;
    ctx.font = `700 ${Math.max(9, size - 3)}px ${FONT_UI}`;
    const w = Math.max(w1, ctx.measureText(state).width) + 16;
    const h = size * 2 + 8;
    ctx.fillStyle = 'rgba(2,8,6,0.82)';
    ctx.fillRect(x - w / 2, y - h / 2, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, y - h / 2, w, 2);
    ctx.font = `800 ${size}px ${FONT_UI}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(title, x, y - size * 0.42);
    ctx.font = `700 ${Math.max(9, size - 3)}px ${FONT_UI}`;
    ctx.fillStyle = stateColor;
    ctx.fillText(state, x, y + size * 0.66);
  }

  function portal(ctx, view, o, t) {
    const z = o.z ?? 0;
    const color = o.color ?? DEFAULTS[o.id]?.[1] ?? '#2bff84';
    const tint = o.locked ? mix(color, '#5a6470', 0.55) : color;
    const q = project(o.x, o.y, z, view);
    const R = Math.max(6, (o.r ?? 70) * q.s);
    // 지나쳐 간 포탈은 빠르게 사라진다
    const alpha = clamp((VIEW.Z_FAR * 1.4 - z) / 500, 0, 1) * clamp(1 + z / 180, 0, 1);
    if (alpha <= 0.02) return;
    const shaking = denied && denied.id === o.id ? Math.max(0, 1 - denied.age * 2.2) : 0;
    const dx = shaking ? Math.sin(denied.age * 34) * 7 * shaking : 0;

    ctx.save();
    ctx.globalAlpha = alpha;
    // 뒤로 이어지는 통로 고리
    for (let k = 4; k >= 1; k--) {
      const b = project(o.x, o.y, z + k * 85, view);
      ctx.strokeStyle = rgba(tint, (o.locked ? 0.12 : 0.3) * (1 - k / 5));
      ctx.lineWidth = Math.max(1, 3 * b.s);
      polyPath(ctx, 8, (o.r ?? 70) * b.s * (1 - k * 0.07), o.locked ? Math.PI / 8 : t * 0.35 + k * 0.3, b.x, b.y);
      ctx.stroke();
    }
    ctx.translate(q.x + dx, q.y);

    const open = !o.locked && !o.cleared;
    if (open) drawGlow(ctx, color, 0, 0, R * 1.7, 0.45 + Math.sin(t * 1.8) * 0.08);

    // 문 안쪽: 가까이 와도 기체가 보이도록 반투명
    const near = clamp(z / 300, 0.35, 1);
    const grad = ctx.createRadialGradient(0, 0, R * 0.1, 0, 0, R);
    grad.addColorStop(0, rgba('#000000', 0.75 * near));
    grad.addColorStop(0.7, rgba(tint, (o.locked ? 0.1 : 0.2) * near));
    grad.addColorStop(1, rgba(tint, (o.locked ? 0.28 : 0.55) * near));
    ctx.fillStyle = grad;
    polyPath(ctx, 8, R, Math.PI / 8);
    ctx.fill();

    if (open) {
      // 소용돌이
      ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const a0 = t * 0.9 + (i / 5) * TAU;
        ctx.strokeStyle = rgba(mix(color, '#ffffff', 0.4), 0.55 * near);
        ctx.lineWidth = Math.max(1, R * 0.03);
        ctx.beginPath();
        for (let s = 0; s <= 10; s++) {
          const u = s / 10;
          const a = a0 + u * 2.1;
          const r = R * (0.88 - u * 0.7);
          if (s) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.stroke();
      }
    }

    // 테두리
    ctx.lineJoin = 'round';
    polyPath(ctx, 8, R, Math.PI / 8);
    ctx.strokeStyle = tint;
    ctx.lineWidth = Math.max(2, R * 0.085);
    ctx.stroke();
    polyPath(ctx, 8, R * 1.12, Math.PI / 8);
    ctx.strokeStyle = rgba(tint, 0.5);
    ctx.lineWidth = Math.max(1, R * 0.02);
    ctx.setLineDash(open ? [R * 0.22, R * 0.14] : [R * 0.05, R * 0.1]);
    ctx.lineDashOffset = open ? -t * R * 0.3 : 0;
    ctx.stroke();
    ctx.setLineDash([]);

    if (o.cleared) {
      ctx.strokeStyle = '#b8ffd6';
      ctx.lineWidth = Math.max(2, R * 0.12);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-R * 0.4, R * 0.02);
      ctx.lineTo(-R * 0.1, R * 0.32);
      ctx.lineTo(R * 0.44, -R * 0.3);
      ctx.stroke();
    } else if (o.locked) {
      // 가로지른 차단 띠와 자물쇠
      ctx.save();
      ctx.beginPath();
      polyPath(ctx, 8, R * 0.95, Math.PI / 8);
      ctx.clip();
      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.rotate(dir * 0.62);
        ctx.fillStyle = 'rgba(30,34,40,0.9)';
        ctx.fillRect(-R, -R * 0.09, R * 2, R * 0.18);
        ctx.strokeStyle = rgba('#aab6c4', 0.7);
        ctx.lineWidth = Math.max(0.8, R * 0.018);
        for (let x = -R; x < R; x += R * 0.16) {
          ctx.beginPath();
          ctx.ellipse(x, 0, R * 0.1, R * 0.055, 0, 0, TAU);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
      drawGlow(ctx, shaking ? '#ff4668' : '#000000', 0, 0, R * 0.7, 0.8);
      padlock(ctx, 0, R * 0.06, R * 0.46, shaking ? '#ff6a88' : '#c3cfdd');
    }

    // 이름표: 겹치지 않게 위쪽 문은 위에, 아래쪽 문은 아래에
    const size = Math.round(clamp(8 + q.s * 8, 10, 15));
    const below = (o.y ?? 0) > 0;
    const labelY = below ? R * 1.12 + size + 8 : -R * 1.12 - size - 8;
    const state = o.cleared ? '완료' : o.locked ? '잠김' : '진입 가능';
    tag(ctx, 0, labelY, o.label ?? DEFAULTS[o.id]?.[0] ?? '???', state, tint, o.cleared ? '#8dffbb' : o.locked ? '#ff9aae' : '#d8ff5e', size);

    if (shaking) {
      ctx.globalAlpha = alpha * Math.min(1, shaking * 2);
      ctx.font = `900 ${Math.round(clamp(R * 0.24, 14, 26))}px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      const word = o.cleared ? '정화 완료' : '접근 거부';
      ctx.strokeText(word, 0, R * 0.55);
      ctx.fillStyle = o.cleared ? '#8dffbb' : '#ff6a88';
      ctx.fillText(word, 0, R * 0.55);
    }
    ctx.restore();
  }

  function draw(ctx, world, view, t) {
    const list = world.portals;
    if (!list?.length) return;
    order.length = 0;
    order.push(...list);
    order.sort((a, b) => (b.z ?? 0) - (a.z ?? 0));
    for (const o of order) guide(ctx, view, o, world.player, t);
    for (const o of order) portal(ctx, view, o, t);
  }

  return { reset, deny, update, draw };
}
