// 렌더러 공용 도우미: 색, 오프스크린 캔버스, 글꼴
import { clamp } from '../core/shared.js';

export const FONT_UI = '"Segoe UI", "Malgun Gothic", system-ui, sans-serif';
export const FONT_MONO = 'Consolas, "Cascadia Mono", "Malgun Gothic", monospace';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const rgbCache = new Map();
let probe = null;

// 어떤 CSS 색 문자열이든 [r,g,b] 로
export function toRgb(color) {
  let v = rgbCache.get(color);
  if (v) return v;
  probe ??= makeCanvas(1, 1).getContext('2d');
  probe.fillStyle = '#ff4d8d';
  probe.fillStyle = color;
  const s = probe.fillStyle;
  if (s[0] === '#') {
    v = [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  } else {
    v = (s.match(/[\d.]+/g) ?? [255, 77, 141]).slice(0, 3).map(Number);
  }
  if (rgbCache.size > 600) rgbCache.clear();
  rgbCache.set(color, v);
  return v;
}

export function rgba(color, a = 1) {
  const [r, g, b] = toRgb(color);
  return `rgba(${r},${g},${b},${clamp(a, 0, 1)})`;
}

export function mix(a, b, t) {
  const x = toRgb(a);
  const y = toRgb(b);
  const k = clamp(t, 0, 1);
  const c = (i) => Math.round(x[i] + (y[i] - x[i]) * k);
  return `rgb(${c(0)},${c(1)},${c(2)})`;
}

// 정다각형 경로
export function polyPath(g, n, r, rot = 0, cx = 0, cy = 0) {
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.closePath();
}

export function pathPoints(g, pts, close = true) {
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  if (close) g.closePath();
}

// 폭에 맞게 글자 크기를 줄여서 그린다
export function fitText(g, text, x, y, maxW, size, weight = 700, family = FONT_UI) {
  g.font = `${weight} ${size}px ${family}`;
  const w = g.measureText(text).width;
  if (w > maxW) g.font = `${weight} ${Math.max(8, Math.floor(size * maxW / w))}px ${family}`;
  g.fillText(text, x, y);
}
