// 아이템: 파워 / 점수 / 폭탄 / 생명
import { TAU, clamp, project } from '../core/shared.js';
import { pathPoints, polyPath, rgba, FONT_UI } from './util.js';
import { drawGlow } from './sprites.js';

const COLORS = { power: '#5dff9b', score: '#ffd45e', bomb: '#ff9142', life: '#ff6fb5' };

export function drawItem(ctx, it, view, t) {
  const z = it.z ?? 0;
  const p = project(it.x, it.y, z, view);
  const R = Math.max(5, 15 * p.s);
  const color = COLORS[it.kind] ?? '#ffffff';
  const bob = Math.sin(t * 4 + it.x * 0.05) * R * 0.15;
  ctx.save();
  ctx.translate(p.x, p.y + bob);
  ctx.globalAlpha = z < 0 ? clamp(1 + z / 180, 0.2, 1) : 1;
  drawGlow(ctx, color, 0, 0, R * 2.4, 0.55);
  // 회전하는 괄호: 탄(꽉 찬 원)과 헷갈리지 않게
  ctx.strokeStyle = rgba(color, 0.7);
  ctx.lineWidth = 1.3;
  for (const off of [0, Math.PI]) {
    ctx.beginPath(); ctx.arc(0, 0, R * 1.45, t * 3 + off, t * 3 + off + 1.6); ctx.stroke();
  }
  ctx.lineWidth = Math.max(1, R * 0.12);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = color;
  let label = '';
  if (it.kind === 'score') {
    ctx.scale(0.35 + Math.abs(Math.cos(t * 3 + it.y)) * 0.65, 1);
    pathPoints(ctx, [0, -R, R * 0.78, 0, 0, R, -R * 0.78, 0]);
    ctx.fill(); ctx.stroke();
    pathPoints(ctx, [0, -R * 0.45, R * 0.34, 0, 0, R * 0.45, -R * 0.34, 0]);
    ctx.fillStyle = '#fff6cf'; ctx.fill();
  } else if (it.kind === 'life') {
    ctx.beginPath();
    ctx.moveTo(0, R * 0.85);
    ctx.bezierCurveTo(-R * 1.4, -R * 0.1, -R * 0.65, -R * 1.15, 0, -R * 0.4);
    ctx.bezierCurveTo(R * 0.65, -R * 1.15, R * 1.4, -R * 0.1, 0, R * 0.85);
    ctx.fill(); ctx.stroke();
  } else if (it.kind === 'bomb') {
    ctx.beginPath(); ctx.arc(0, 0, R * 0.9, 0, TAU); ctx.fill(); ctx.stroke();
    label = 'B';
  } else {
    polyPath(ctx, 4, R * 1.15, Math.PI / 4);
    ctx.fill(); ctx.stroke();
    label = 'P';
  }
  if (label) {
    ctx.fillStyle = '#10142a';
    ctx.font = `900 ${Math.max(7, R * 1.2)}px ${FONT_UI}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, R * 0.06);
  }
  ctx.restore();
}
