// 플레이어 평면(z=0)의 장판과 레이저: 예고 → 발사
import { TAU, clamp, project } from '../core/shared.js';
import { rgba, mix } from './util.js';
import { drawGlow } from './sprites.js';

export function drawHazardWarn(ctx, h, view, t) {
  if (h.firing) return;
  const color = h.color ?? '#ff3b5c';
  const k = clamp((h.age ?? 0) / (h.warn || 1), 0, 1);
  const a = 0.35 + k * 0.4 + (k > 0.7 ? Math.sin(t * 18) * 0.1 : 0);
  ctx.save();
  ctx.setLineDash([12, 9]);
  ctx.lineDashOffset = -t * 40;
  if (h.shape === 'line') {
    const p = project(h.x1, h.y1, 0, view);
    const q = project(h.x2, h.y2, 0, view);
    const width = h.width ?? 30;
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x));
    ctx.fillStyle = rgba(color, 0.07 + k * 0.08);
    ctx.fillRect(0, -width / 2, len, width);
    // 중심에서 차오르는 띠 = 발사까지 남은 시간
    ctx.fillStyle = rgba(color, 0.16 + k * 0.1);
    ctx.fillRect(0, (-width / 2) * k, len, width * k);
    ctx.strokeStyle = rgba(color, a);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -width / 2); ctx.lineTo(len, -width / 2);
    ctx.moveTo(0, width / 2); ctx.lineTo(len, width / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = rgba('#ffffff', 0.25 + k * 0.4);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, 0); ctx.stroke();
  } else {
    const p = project(h.x ?? 0, h.y ?? 0, 0, view);
    const r = h.r ?? 60;
    ctx.fillStyle = rgba(color, 0.08);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = rgba(color, 0.14 + k * 0.12);
    ctx.beginPath(); ctx.arc(p.x, p.y, r * k, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(color, a);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    const c = Math.min(14, r * 0.3);
    ctx.beginPath();
    ctx.moveTo(p.x - c, p.y); ctx.lineTo(p.x + c, p.y);
    ctx.moveTo(p.x, p.y - c); ctx.lineTo(p.x, p.y + c);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawHazardFire(ctx, h, view, t) {
  if (!h.firing) return;
  const color = h.color ?? '#ff3b5c';
  const active = h.active || 0.4;
  const u = clamp(((h.age ?? 0) - (h.warn ?? 1)) / active, 0, 1);
  const grow = Math.min(1, u * 8 + 0.6);
  const fade = u > 0.75 ? (1 - u) / 0.25 : 1;
  ctx.save();
  if (h.shape === 'line') {
    const p = project(h.x1, h.y1, 0, view);
    const q = project(h.x2, h.y2, 0, view);
    const width = (h.width ?? 30) * grow * (0.35 + fade * 0.65);
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x));
    const jit = Math.sin(t * 50) * 1.2;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = rgba(color, 0.18 * fade);
    ctx.fillRect(0, -width * 0.8 - jit, len, width * 1.6 + jit * 2);
    ctx.fillStyle = rgba(color, 0.62 * fade);
    ctx.fillRect(0, -width / 2, len, width);
    ctx.fillStyle = rgba(mix(color, '#ffffff', 0.8), 0.75 * fade);
    ctx.fillRect(0, -width * 0.16, len, width * 0.32);
    // 흐르는 에너지 줄기
    ctx.strokeStyle = rgba('#ffffff', 0.5 * fade);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = -((t * 900) % 90); x < len; x += 90) {
      ctx.moveTo(x, -width * 0.38); ctx.lineTo(x + 34, -width * 0.3);
      ctx.moveTo(x + 45, width * 0.38); ctx.lineTo(x + 79, width * 0.3);
    }
    ctx.stroke();
    // 경계선: 실제 판정 폭
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = rgba('#ffffff', 0.8 * fade);
    ctx.beginPath();
    ctx.moveTo(0, -width / 2); ctx.lineTo(len, -width / 2);
    ctx.moveTo(0, width / 2); ctx.lineTo(len, width / 2);
    ctx.stroke();
    drawGlow(ctx, color, 0, 0, width * 1.4, fade);
    drawGlow(ctx, color, len, 0, width * 1.4, fade);
  } else {
    const p = project(h.x ?? 0, h.y ?? 0, 0, view);
    const r = (h.r ?? 60) * grow;
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, color, p.x, p.y, r * 1.4, 0.7 * fade);
    ctx.fillStyle = rgba(color, 0.38 * fade);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = rgba('#ffffff', 0.85 * fade);
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(color, 0.8 * fade);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, r * (0.35 + u * 0.6), 0, TAU); ctx.stroke();
  }
  ctx.restore();
}
