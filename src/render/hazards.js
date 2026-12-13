// 플레이어 평면(z=0)의 장판과 레이저: 예고 → 발사
import { TAU, clamp, project } from '../core/shared.js';
import { rgba, mix } from './util.js';
import { drawGlow } from './sprites.js';
import { isLineStyle, isCircleStyle, capsulePath, ghostLine, ghostCircle, fireLine, fireCircle } from './hazardStyles.js';

// 사각 장판: x,y 중심, w,h 크기
function rectOf(h, view) {
  const p = project(h.x ?? 0, h.y ?? 0, 0, view);
  const w = (h.w ?? 100) * p.s;
  const hh = (h.h ?? 100) * p.s;
  return { x: p.x - w / 2, y: p.y - hh / 2, w, h: hh };
}

// 선 모양 style 이 사각 장판에 붙으면 긴 축을 따라 그린다
function rectAsLine(ctx, h, view) {
  const { x, y, w, h: hh } = rectOf(h, view);
  if (w >= hh) {
    ctx.translate(x, y + hh / 2);
    return { len: w, width: hh };
  }
  ctx.translate(x + w / 2, y);
  ctx.rotate(Math.PI / 2);
  return { len: hh, width: w };
}

// 움직이는 장판: 어디로 지나갈지 예고 때 보여 준다 (도착 위치 윤곽 + 진행 화살표)
function drawSweepPath(ctx, h, view, t) {
  if (!h.path?.length) return;
  const mid = (s) => (s.x1 === undefined ? project(s.x, s.y, 0, view)
    : project((s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2, 0, view));
  const points = [mid(h), ...h.path.map(mid)];
  const moved = points.some((p) => Math.hypot(p.x - points[0].x, p.y - points[0].y) > 30);
  const end = h.path[h.path.length - 1];
  const color = h.color ?? '#ff3b5c';
  ctx.save();
  ctx.setLineDash([6, 8]);
  ctx.lineDashOffset = -t * 30;
  ctx.strokeStyle = rgba(color, 0.55);
  ctx.lineWidth = 2;
  // 도착 위치
  ctx.beginPath();
  if (end.x1 !== undefined) {
    const a = project(end.x1, end.y1, 0, view);
    const b = project(end.x2, end.y2, 0, view);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  } else {
    const c = project(end.x, end.y, 0, view);
    ctx.arc(c.x, c.y, end.r, 0, Math.PI * 2);
  }
  ctx.stroke();
  // 진행 방향 화살표 (중심이 거의 안 움직이는 회전은 끝점이 도착 위치로 대신한다)
  if (moved) {
    ctx.setLineDash([]);
    ctx.strokeStyle = rgba('#ffffff', 0.8);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    const to = points[points.length - 1];
    const from = points[points.length - 2];
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(to.x + Math.cos(angle) * 14, to.y + Math.sin(angle) * 14);
    ctx.lineTo(to.x + Math.cos(angle + 2.5) * 13, to.y + Math.sin(angle + 2.5) * 13);
    ctx.lineTo(to.x + Math.cos(angle - 2.5) * 13, to.y + Math.sin(angle - 2.5) * 13);
    ctx.fill();
  }
  ctx.restore();
}

export function drawHazardWarn(ctx, h, view, t) {
  if (h.firing) return;
  drawSweepPath(ctx, h, view, t);
  const color = h.color ?? '#ff3b5c';
  const k = clamp((h.age ?? 0) / (h.warn || 1), 0, 1);
  const a = 0.35 + k * 0.4 + (k > 0.7 ? Math.sin(t * 18) * 0.1 : 0);
  ctx.save();
  ctx.setLineDash([12, 9]);
  ctx.lineDashOffset = -t * 40;
  if (h.shape === 'rect') {
    const { x, y, w, h: hh } = rectOf(h, view);
    ctx.fillStyle = rgba(color, 0.08);
    ctx.fillRect(x, y, w, hh);
    // 가운데에서 차오르는 칸 = 발동까지 남은 시간
    ctx.fillStyle = rgba(color, 0.12 + k * 0.1);
    ctx.fillRect(x + (w * (1 - k)) / 2, y + (hh * (1 - k)) / 2, w * k, hh * k);
    ctx.strokeStyle = rgba(color, a);
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 2, y + 2, Math.max(0, w - 4), Math.max(0, hh - 4));
    if (isLineStyle(h.style)) {
      const l = rectAsLine(ctx, h, view);
      ghostLine(ctx, h.style, l.len, l.width, color, t, k);
    }
  } else if (h.shape === 'line') {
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
    if (isLineStyle(h.style)) {
      ghostLine(ctx, h.style, len, width, color, t, k);
      // 끝부분까지 판정이 있음을 보인다
      ctx.setLineDash([12, 9]);
      ctx.strokeStyle = rgba(color, a);
      ctx.lineWidth = 1.5;
      capsulePath(ctx, len, width);
      ctx.stroke();
    }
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
    if (isCircleStyle(h.style)) {
      ctx.translate(p.x, p.y);
      ghostCircle(ctx, h.style, r, color, k);
    }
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
  // style 그림은 판정 폭을 그대로 두고, 끝날 때도 판정이 남으므로 흐려지기만 한다
  const solid = 0.5 + fade * 0.5;
  if (h.shape === 'rect' && isLineStyle(h.style)) {
    const l = rectAsLine(ctx, h, view);
    fireLine(ctx, h.style, l.len, l.width, color, t, u, solid);
  } else if (h.shape === 'line' && isLineStyle(h.style)) {
    const p = project(h.x1, h.y1, 0, view);
    const q = project(h.x2, h.y2, 0, view);
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x));
    fireLine(ctx, h.style, Math.hypot(q.x - p.x, q.y - p.y), h.width ?? 30, color, t, u, solid);
  } else if (h.shape === 'circle' && isCircleStyle(h.style)) {
    const p = project(h.x ?? 0, h.y ?? 0, 0, view);
    ctx.translate(p.x, p.y);
    fireCircle(ctx, h.style, h.r ?? 60, color, t, u, solid);
  } else if (h.shape === 'rect') {
    // 삭제: 넓은 면이므로 번쩍이지 않게 어둡게 덮고 테두리만 밝게
    const { x, y, w, h: hh } = rectOf(h, view);
    ctx.fillStyle = rgba(mix(color, '#05030a', 0.45), 0.72 * fade);
    ctx.fillRect(x, y, w, hh);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, hh);
    ctx.clip();
    // 아래로 쓸려 나가는 데이터 조각
    ctx.fillStyle = rgba(mix(color, '#ffffff', 0.5), 0.45 * fade);
    for (let i = 0; i < 14; i++) {
      const px = x + (((i * 53) % 97) / 97) * w;
      const py = y + ((((i * 31) % 89) / 89 + u * (0.6 + (i % 3) * 0.2)) % 1) * hh;
      ctx.fillRect(px, py, 8 + (i % 3) * 6, 3);
    }
    ctx.restore();
    ctx.strokeStyle = rgba(color, 0.95 * fade);
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, y + 1.5, Math.max(0, w - 3), Math.max(0, hh - 3));
    ctx.strokeStyle = rgba('#ffffff', 0.6 * fade);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + w, y + hh);
    ctx.moveTo(x + w, y); ctx.lineTo(x, y + hh);
    ctx.stroke();
  } else if (h.shape === 'line') {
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
