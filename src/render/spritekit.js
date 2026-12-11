// 스프라이트를 그릴 때 함께 쓰는 도형 도우미
import { TAU } from '../core/shared.js';
import { drawGlow } from './sprites.js';

// 채우고 테두리
export function paint(g, fill, stroke, lw) {
  g.fillStyle = fill;
  g.fill();
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = lw;
    g.stroke();
  }
}

export function circle(g, x, y, r, fill, stroke, lw) {
  g.beginPath();
  g.arc(x, y, Math.max(0, r), 0, TAU);
  paint(g, fill, stroke, lw);
}

// 플레이어를 바라보는 눈
export function eye(g, x, y, r, P, look, iris = P.c) {
  circle(g, x, y, r, P.k, P.l, Math.max(1, r * 0.14));
  const ix = x + look.x * r * 0.34;
  const iy = y + look.y * r * 0.34;
  circle(g, ix, iy, r * 0.56, iris);
  circle(g, ix + look.x * r * 0.08, iy + look.y * r * 0.08, r * 0.26, P.k);
  circle(g, ix - r * 0.2, iy - r * 0.2, r * 0.15, P.w);
  drawGlow(g, iris, ix, iy, r * 1.5, 0.35);
}

// 자물쇠 아이콘. (x, y) = 몸통 중심, s = 몸통 너비
export function padlock(g, x, y, s, color, hole = '#0d0b17', open = false) {
  g.save();
  g.translate(x, y);
  g.strokeStyle = color;
  g.lineWidth = Math.max(1, s * 0.16);
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-s * 0.28, -s * 0.3);
  g.lineTo(-s * 0.28, -s * 0.46);
  g.arc(0, -s * 0.46, s * 0.28, Math.PI, 0);
  g.lineTo(s * 0.28, open ? -s * 0.5 : -s * 0.3);
  g.stroke();
  g.fillStyle = color;
  g.fillRect(-s / 2, -s * 0.34, s, s * 0.74);
  g.fillStyle = hole;
  g.beginPath();
  g.arc(0, -s * 0.04, s * 0.12, 0, TAU);
  g.fill();
  g.fillRect(-s * 0.05, -s * 0.02, s * 0.1, s * 0.24);
  g.restore();
}
