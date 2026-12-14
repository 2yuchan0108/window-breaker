// 구역 포탈: 깊이에서 다가오는 문. 열림/잠김/완료 상태, 착지 지점 안내, 접근 거부 표시.
import { VIEW, TAU, clamp, project, createRng } from '../core/shared.js';
import { rgba, mix, polyPath, pathPoints, FONT_UI, FONT_MONO } from './util.js';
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
    if (z <= 25 || o.locked || o.cleared || o.cracked > 0 || o.absorbed > 0) return;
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

  // 문마다 고정된 금 모양
  const crackCache = new Map();
  function cracksOf(id) {
    let list = crackCache.get(id);
    if (list) return list;
    const rng = createRng([...String(id)].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) >>> 0);
    list = Array.from({ length: 7 }, (_, i) => {
      let a = (i / 7) * TAU + rng.range(-0.3, 0.3);
      const pts = [[0, 0]];
      for (let s = 1; s <= 5; s++) {
        a += rng.range(-0.45, 0.45);
        const r = (s / 5) * 1.12;
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      return { pts, delay: rng.range(0, 0.35), fork: rng.range(-1, 1) };
    });
    crackCache.set(id, list);
    return list;
  }

  // 0..1: 가운데에서 금이 뻗고 틈으로 빛이 샌다
  function drawCracks(ctx, o, R, k, color, t) {
    drawGlow(ctx, '#ffffff', 0, 0, R * (0.3 + k * 0.8), 0.6 * k);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const c of cracksOf(o.id)) {
      const grow = clamp((k - c.delay) / (1 - c.delay), 0, 1) * (c.pts.length - 1);
      if (grow <= 0) continue;
      const path = () => {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let i = 1; i <= Math.ceil(grow); i++) {
          const u = Math.min(1, grow - (i - 1));
          const [ax, ay] = c.pts[i - 1];
          const [bx, by] = c.pts[i];
          ctx.lineTo((ax + (bx - ax) * u) * R, (ay + (by - ay) * u) * R);
        }
        if (grow > 3) {
          const [x, y] = c.pts[3];
          ctx.moveTo(x * R, y * R);
          ctx.lineTo((x - y * c.fork * 0.45) * R, (y + x * c.fork * 0.45) * R);
        }
      };
      path();
      ctx.strokeStyle = rgba(color, 0.55 + Math.sin(t * 7 + c.delay * 9) * 0.15);
      ctx.lineWidth = Math.max(3, R * 0.09 * k);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, R * 0.022);
      ctx.stroke();
    }
  }

  // 0..1: 문이 여덟 조각으로 부서져 소용돌이치며 화면 가운데(핵)로 빨려 든다
  function swallowed(ctx, view, o, t) {
    const k = clamp(o.absorbed, 0, 1);
    if (k >= 1) return;
    const color = o.color ?? DEFAULTS[o.id]?.[1] ?? '#2bff84';
    const q = project(o.x, o.y, o.z ?? 0, view);
    const R = Math.max(6, (o.r ?? 70) * q.s);
    const cx = view.cx;
    const cy = view.cy;
    const dx = q.x - cx;
    const dy = q.y - cy;
    // 문 자리에서 u 만큼 빨려 든 지점 (나선)
    const at = (u, ox = 0, oy = 0) => {
      const e = u * u;
      const turn = e * 1.9;
      const x = (dx + ox) * (1 - e);
      const y = (dy + oy) * (1 - e);
      return [cx + x * Math.cos(turn) - y * Math.sin(turn), cy + x * Math.sin(turn) + y * Math.cos(turn)];
    };
    ctx.save();
    ctx.lineCap = 'round';
    // 빨려 가는 빛줄기
    const pull = Math.sin(clamp(k * 1.15, 0, 1) * Math.PI);
    for (let i = 0; i < 14; i++) {
      const u = (t * 1.3 + i * 0.137) % 1;
      const ox = Math.cos(i * 2.4) * R * 0.7;
      const oy = Math.sin(i * 2.4) * R * 0.7;
      const a = at(u, ox, oy);
      const b = at(Math.min(1, u + 0.1), ox, oy);
      ctx.strokeStyle = rgba(i % 3 ? color : '#ffffff', 0.85 * pull * (1 - u * 0.4));
      ctx.lineWidth = Math.max(1, 5 * (1 - u));
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
    }
    // 남은 안쪽
    const rest = clamp(1 - k * 2.2, 0, 1);
    if (rest > 0) {
      ctx.save();
      ctx.translate(...at(k * 0.6));
      ctx.scale(rest, rest);
      ctx.fillStyle = rgba(color, 0.35);
      polyPath(ctx, 8, R, Math.PI / 8);
      ctx.fill();
      drawCracks(ctx, o, R, 1, color, t);
      ctx.restore();
    }
    for (let i = 0; i < 8; i++) {
      const u = clamp((k - (i % 4) * 0.07) / 0.78, 0, 1);
      if (u >= 1) continue;
      const a0 = Math.PI / 8 + (i / 8) * TAU;
      const a1 = a0 + TAU / 8;
      const mx = ((Math.cos(a0) + Math.cos(a1)) / 2) * R;
      const my = ((Math.sin(a0) + Math.sin(a1)) / 2) * R;
      const [x, y] = at(u, mx * (1 + u * 0.5), my * (1 + u * 0.5));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(u * (i % 2 ? 5 : -4));
      const s = 1 - u * 0.75;
      ctx.scale(s, s);
      pathPoints(ctx, [
        Math.cos(a0) * R - mx, Math.sin(a0) * R - my,
        Math.cos(a1) * R - mx, Math.sin(a1) * R - my,
        -mx * 0.45, -my * 0.45
      ]);
      ctx.fillStyle = rgba(mix(color, '#0d0a18', 0.55), 0.92);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, R * 0.07);
      ctx.stroke();
      ctx.restore();
    }
    // 가운데로 모이는 빛
    drawGlow(ctx, color, cx, cy, 30 + 120 * k, 0.75 * Math.sin(k * Math.PI));
    ctx.restore();
  }

  function portal(ctx, view, o, t) {
    if (o.absorbed > 0) {
      swallowed(ctx, view, o, t);
      return;
    }
    const cracked = clamp(o.cracked ?? 0, 0, 1);
    const z = o.z ?? 0;
    const color = o.color ?? DEFAULTS[o.id]?.[1] ?? '#2bff84';
    const tint = o.locked ? mix(color, '#5a6470', 0.55) : color;
    const q = project(o.x, o.y, z, view);
    const R = Math.max(6, (o.r ?? 70) * q.s);
    // 지나쳐 간 포탈은 빠르게 사라진다
    const alpha = clamp((VIEW.Z_FAR * 1.4 - z) / 500, 0, 1) * clamp(1 + z / 180, 0, 1);
    if (alpha <= 0.02) return;
    const shaking = denied && denied.id === o.id ? Math.max(0, 1 - denied.age * 2.2) : 0;
    const dx = (shaking ? Math.sin(denied.age * 34) * 7 * shaking : 0) + (cracked ? Math.sin(t * 43 + (o.x ?? 0)) * 4 * cracked : 0);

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

    if (cracked) drawCracks(ctx, o, R, cracked, color, t);

    // 이름표: 겹치지 않게 위쪽 문은 위에, 아래쪽 문은 아래에
    const size = Math.round(clamp(8 + q.s * 8, 10, 15));
    const below = (o.y ?? 0) > 0;
    const labelY = below ? R * 1.12 + size + 8 : -R * 1.12 - size - 8;
    const state = cracked ? '흡수당하는 중' : o.cleared ? '완료' : o.locked ? '잠김' : '진입 가능';
    tag(ctx, 0, labelY, o.label ?? DEFAULTS[o.id]?.[0] ?? '???', state, tint, cracked || o.locked ? '#ff9aae' : o.cleared ? '#8dffbb' : '#d8ff5e', size);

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
