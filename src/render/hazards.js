// 플레이어 평면(z=0)의 장판과 레이저: 예고 → 발사
import { TAU, clamp, project } from '../core/shared.js';
import { rgba, mix, FONT_UI } from './util.js';
import { drawGlow } from './sprites.js';
import { isLineStyle, isCircleStyle, isRectStyle, capsulePath, ghostLine, ghostCircle, ghostRect, fireLine, fireCircle, fireRect } from './hazardStyles.js';
import { drawWarnLife, drawFireLife } from './hazardLife.js';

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

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const screen = (x, y, view) => project(x, y, 0, view);

// 장판이 움직이는 방향. side: 선의 진행 쪽(로컬 y), turn: 회전 방향, dx/dy: 원의 진행 단위 벡터
function motionOf(h, view) {
  if (!h.path?.length) return null;
  const [a, b] = [h.path[0], h.path[h.path.length - 1]];
  if (h.shape === 'line') {
    const p = screen(a.x1, a.y1, view);
    const q = screen(a.x2, a.y2, view);
    const r = screen(b.x1, b.y1, view);
    const s = screen(b.x2, b.y2, view);
    const from = Math.atan2(q.y - p.y, q.x - p.x);
    const turn = wrap(Math.atan2(s.y - r.y, s.x - r.x) - from);
    if (Math.abs(turn) > 0.01) return { side: Math.sign(turn), turn: Math.sign(turn) };
    const slide = (r.x + s.x - p.x - q.x) * -Math.sin(from) / 2 + (r.y + s.y - p.y - q.y) * Math.cos(from) / 2;
    return { side: Math.abs(slide) > 3 ? Math.sign(slide) : 0, turn: 0 };
  }
  if (h.shape === 'circle') {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    return d > 3 ? { dx: dx / d, dy: dy / d } : null;
  }
  return null;
}

// 점들을 따라 흐르는 작은 꺾쇠
function chevrons(ctx, points, t, color, a) {
  const lens = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  const total = lens.reduce((s, v) => s + v, 0);
  if (total < 24) return;
  const gap = 36;
  for (let d = (t * 46) % gap; d < total; d += gap) {
    let i = 0;
    let rest = d;
    while (rest > lens[i] && i < lens.length - 1) rest -= lens[i++];
    const p = points[i];
    const q = points[i + 1];
    const k = lens[i] ? rest / lens[i] : 0;
    const x = p.x + (q.x - p.x) * k;
    const y = p.y + (q.y - p.y) * k;
    const an = Math.atan2(q.y - p.y, q.x - p.x);
    ctx.strokeStyle = rgba(color, a * Math.min(1, d / gap, (total - d) / gap + 0.25));
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(an + 2.45) * 11, y + Math.sin(an + 2.45) * 11);
    ctx.lineTo(x, y);
    ctx.lineTo(x + Math.cos(an - 2.45) * 11, y + Math.sin(an - 2.45) * 11);
    ctx.stroke();
  }
}

// 움직이는 장판: 어디로 지나갈지 예고 때 보여 준다 (도착 위치의 옅은 윤곽 + 흐르는 꺾쇠)
function drawSweepPath(ctx, h, view, t, k) {
  if (!h.path?.length) return;
  const motion = motionOf(h, view);
  if (!motion || !(motion.side || motion.turn || motion.dx || motion.dy)) return;
  const end = h.path[h.path.length - 1];
  const color = h.color ?? '#ff3b5c';
  const light = mix(color, '#ffffff', 0.55);
  ctx.save();
  ctx.setLineDash([8, 7]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = rgba(light, 0.55 + k * 0.35);
  ctx.fillStyle = rgba(color, 0.08 + k * 0.08);
  // 도착 위치: 실제 판정 폭 그대로
  if (h.shape === 'line') {
    const a = screen(end.x1, end.y1, view);
    const b = screen(end.x2, end.y2, view);
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const width = h.width ?? 30;
    capsulePath(ctx, len, width);
    ctx.fill();
    ctx.stroke();
    // 도착 위치에도 남은 시간이 차오른다
    ctx.fillStyle = rgba(color, 0.18);
    ctx.fillRect(0, (-width / 2) * k, len, width * k);
    ctx.restore();
  } else {
    const c = screen(end.x, end.y, view);
    ctx.beginPath();
    ctx.arc(c.x, c.y, end.r, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = rgba(color, 0.18);
    ctx.beginPath();
    ctx.arc(c.x, c.y, end.r * k, 0, TAU);
    ctx.fill();
  }
  ctx.setLineDash([]);
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const seq = [h, ...h.path];
  if (motion.turn) {
    // 회전: 실제로 쓸고 지나가는 호를 따라간다
    const p = screen(h.x1, h.y1, view);
    const angles = seq.map((s) => {
      const a = screen(s.x1, s.y1, view);
      const b = screen(s.x2, s.y2, view);
      return Math.atan2(b.y - a.y, b.x - a.x);
    });
    const sweep = angles.slice(1).reduce((s, v, i) => s + wrap(v - angles[i]), 0);
    const q = screen(h.x2, h.y2, view);
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    for (const R of [Math.min(len * 0.45, 130), Math.min(len * 0.8, 260)]) {
      const points = [];
      for (let i = 0; i <= 12; i++) {
        const an = angles[0] + (sweep * i) / 12;
        points.push({ x: p.x + Math.cos(an) * R, y: p.y + Math.sin(an) * R });
      }
      chevrons(ctx, points, t, light, 0.9);
    }
  } else if (h.shape === 'line') {
    for (const k of [0.32, 0.68]) {
      chevrons(ctx, seq.map((s) => screen(s.x1 + (s.x2 - s.x1) * k, s.y1 + (s.y2 - s.y1) * k, view)), t, light, 0.9);
    }
  } else {
    chevrons(ctx, seq.map((s) => screen(s.x, s.y, view)), t, light, 0.9);
  }
  ctx.restore();
}

// 정해진 경로를 따라가는 장판(핀볼 공, 동전, 유령): 앞으로 갈 길이 점선으로 보이고 꺾이는 곳에 마름모가 찍힌다
function drawTrace(ctx, h, view, t, k) {
  const tr = h.trace;
  if (!tr || tr.length < 2) return;
  const color = h.color ?? '#ff3b5c';
  const light = mix(color, '#ffffff', 0.55);
  ctx.save();
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([9, 8]);
  ctx.lineDashOffset = -t * 50;
  ctx.strokeStyle = rgba(light, 0.35 + 0.45 * k);
  ctx.beginPath();
  tr.forEach((p, i) => {
    const q = project(p.x, p.y, 0, view);
    if (i) ctx.lineTo(q.x, q.y);
    else ctx.moveTo(q.x, q.y);
  });
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = rgba(light, 0.5 + 0.4 * k);
  for (let i = 1; i < tr.length; i++) {
    if (!tr[i].b) continue;
    const q = project(tr[i].x, tr[i].y, 0, view);
    ctx.beginPath();
    ctx.moveTo(q.x, q.y - 6); ctx.lineTo(q.x + 6, q.y); ctx.lineTo(q.x, q.y + 6); ctx.lineTo(q.x - 6, q.y);
    ctx.closePath();
    ctx.fill();
  }
  // 도착점의 화살촉
  const a = project(tr[tr.length - 2].x, tr[tr.length - 2].y, 0, view);
  const b = project(tr[tr.length - 1].x, tr[tr.length - 1].y, 0, view);
  const an = Math.atan2(b.y - a.y, b.x - a.x);
  ctx.strokeStyle = rgba(light, 0.7 + 0.25 * k);
  ctx.beginPath();
  ctx.moveTo(b.x + Math.cos(an + 2.6) * 12, b.y + Math.sin(an + 2.6) * 12);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(b.x + Math.cos(an - 2.6) * 12, b.y + Math.sin(an - 2.6) * 12);
  ctx.stroke();
  ctx.restore();
}

// 색 뼈 구역(아레나 전체): 'STOP'(멈춰야 안전) / 'GO'(움직여야 안전)를 크게 적는다
function fieldLabel(ctx, h, view, alpha, t) {
  const c = project(h.x ?? 0, h.y ?? 0, 0, view);
  const stop = h.mode === 'stop';
  ctx.save();
  ctx.setLineDash([]);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = rgba(h.color ?? '#ffffff', alpha);
  ctx.font = `900 ${Math.round(150 * c.s)}px ${FONT_UI}`;
  ctx.fillText(stop ? 'STOP' : 'GO', c.x, c.y - 20 * c.s);
  ctx.font = `800 ${Math.round(40 * c.s)}px ${FONT_UI}`;
  ctx.fillStyle = rgba('#ffffff', alpha * 0.9);
  ctx.fillText(stop ? '멈춰 있으면 안전' : '움직이면 안전', c.x, c.y + 70 * c.s + Math.sin(t * 10) * 2);
  ctx.restore();
}

// 경계선 밝기: 점점 또렷해지고, 막바지에는 천천히(약 2Hz) 맥동한다
const closing = (t, k) => clamp(0.6 + k * 0.35 + (k > 0.75 ? Math.sin(t * 13) * 0.12 : 0), 0, 1);

// 모양 있는 선 장판의 예고: 바탕 → 가운데서 차오르는 띠(남은 시간) → 물건의 선 그림 → 판정 경계
function styledWarn(ctx, h, view, len, width, color, t, k) {
  const half = width / 2;
  const light = mix(color, '#ffffff', 0.6);
  ctx.fillStyle = rgba(color, 0.12);
  ctx.fillRect(0, -half, len, width);
  ctx.fillStyle = rgba(color, 0.3);
  ctx.fillRect(0, -half * k, len, width * k);
  ctx.setLineDash([]);
  ctx.strokeStyle = rgba(light, 0.9);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -half * k); ctx.lineTo(len, -half * k);
  ctx.moveTo(0, half * k); ctx.lineTo(len, half * k);
  ctx.stroke();
  ghostLine(ctx, h.style, len, width, color, k, motionOf(h, view), t);
  const edge = closing(t, k);
  capsulePath(ctx, len, width);
  ctx.strokeStyle = rgba(color, edge * 0.55);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([10, 7]);
  ctx.lineDashOffset = -t * (30 + k * 50);
  ctx.strokeStyle = rgba(light, edge);
  ctx.stroke();
}

export function drawHazardWarn(ctx, h, view, t) {
  if (h.firing) return;
  const color = h.color ?? '#ff3b5c';
  const k = clamp((h.age ?? 0) / (h.warn || 1), 0, 1);
  // 등장: 처음 0.16초 동안 서서히 나타난다(뚝 생기지 않는다)
  const outer = ctx.globalAlpha;
  ctx.globalAlpha = outer * (0.2 + 0.8 * clamp((h.age ?? 0) / 0.16, 0, 1));
  drawSweepPath(ctx, h, view, t, k);
  drawTrace(ctx, h, view, t, k);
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
    if (h.style === 'field') fieldLabel(ctx, h, view, 0.14 + k * 0.4, t);
    if (isRectStyle(h.style)) ghostRect(ctx, h.style, x, y, w, hh, color, k, t, h);
    if (isLineStyle(h.style)) {
      const l = rectAsLine(ctx, h, view);
      ghostLine(ctx, h.style, l.len, l.width, color, k, motionOf(h, view), t);
    }
  } else if (h.shape === 'line') {
    const p = project(h.x1, h.y1, 0, view);
    const q = project(h.x2, h.y2, 0, view);
    const width = h.width ?? 30;
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    const styled = isLineStyle(h.style);
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x));
    if (styled) {
      styledWarn(ctx, h, view, len, width, color, t, k);
    } else {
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
    }
  } else if (isCircleStyle(h.style)) {
    const p = project(h.x ?? 0, h.y ?? 0, 0, view);
    const r = h.r ?? 60;
    ctx.translate(p.x, p.y);
    const light = mix(color, '#ffffff', 0.6);
    const near = closing(t, k);
    ctx.fillStyle = rgba(color, 0.1);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    // 안에서 바깥으로 차오르는 원 = 남은 시간
    ctx.fillStyle = rgba(color, 0.3);
    ctx.beginPath(); ctx.arc(0, 0, r * k, 0, TAU); ctx.fill();
    ctx.setLineDash([]);
    ctx.strokeStyle = rgba(light, 0.85);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, r * k, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(color, near);
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba('#ffffff', 0.9);
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
    ghostCircle(ctx, h.style, r, color, k);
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
  drawWarnLife(ctx, h, view, t, k);
  ctx.globalAlpha = outer;
}

export function drawHazardFire(ctx, h, view, t) {
  if (!h.firing) return;
  const color = h.color ?? '#ff3b5c';
  const active = h.active || 0.4;
  const u = clamp(((h.age ?? 0) - (h.warn ?? 1)) / active, 0, 1);
  if (h.trace) {
    // 가는 길은 발동 뒤에도 옅게 남는다
    const prev = ctx.globalAlpha;
    ctx.globalAlpha = prev * 0.45;
    drawTrace(ctx, h, view, t, 0);
    ctx.globalAlpha = prev;
  }
  const grow = Math.min(1, u * 8 + 0.6);
  const fade = u > 0.75 ? (1 - u) / 0.25 : 1;
  ctx.save();
  // style 그림은 판정 폭을 그대로 두고, 끝날 때도 판정이 남으므로 흐려지기만 한다
  const solid = 0.5 + fade * 0.5;
  if (h.shape === 'rect' && isLineStyle(h.style)) {
    const l = rectAsLine(ctx, h, view);
    fireLine(ctx, h.style, l.len, l.width, color, t, u, solid, motionOf(h, view), h);
  } else if (h.shape === 'line' && isLineStyle(h.style)) {
    const p = project(h.x1, h.y1, 0, view);
    const q = project(h.x2, h.y2, 0, view);
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(q.y - p.y, q.x - p.x));
    fireLine(ctx, h.style, Math.hypot(q.x - p.x, q.y - p.y), h.width ?? 30, color, t, u, solid, motionOf(h, view), h);
  } else if (h.shape === 'circle' && isCircleStyle(h.style)) {
    const p = project(h.x ?? 0, h.y ?? 0, 0, view);
    ctx.translate(p.x, p.y);
    fireCircle(ctx, h.style, h.r ?? 60, color, t, u, solid, motionOf(h, view), h);
  } else if (h.shape === 'rect' && isRectStyle(h.style)) {
    const { x, y, w, h: hh } = rectOf(h, view);
    fireRect(ctx, h.style, x, y, w, hh, color, t, u, solid, h);
  } else if (h.shape === 'rect' && h.style === 'field') {
    const { x, y, w, h: hh } = rectOf(h, view);
    ctx.fillStyle = rgba(color, 0.2 * fade);
    ctx.fillRect(x, y, w, hh);
    ctx.strokeStyle = rgba('#ffffff', 0.85 * fade);
    ctx.lineWidth = 5;
    ctx.strokeRect(x + 3, y + 3, Math.max(0, w - 6), Math.max(0, hh - 6));
    fieldLabel(ctx, h, view, 0.5 * fade, t);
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
  drawFireLife(ctx, h, view, t, (h.age ?? 0) - (h.warn ?? 1));
}
