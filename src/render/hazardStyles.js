// h.style 별 장판 그림.
// 선: 원점에서 +x 로 len, 폭 width(= 판정 폭). 원: 원점 중심 반지름 r(= 판정 반지름). 몸체는 이 안을 넘지 않는다.
// (움직임 잔상만 지나온 쪽으로 옅게 남는다.) ghost = 예고용 얇은 선 그림.
// motion = {side, turn}: side 는 진행 방향(로컬 y 부호), turn 은 회전 방향. 둘 다 0 이면 제자리.
import { TAU, clamp } from '../core/shared.js';
import { makeCanvas, mix, rgba, pathPoints } from './util.js';
import { drawGlow } from './sprites.js';

const DARK = '#0b0914';

function tones(color) {
  return {
    c: color,
    l: mix(color, '#ffffff', 0.6),
    m: mix(color, DARK, 0.4),
    d: mix(color, DARK, 0.75),
    hi: mix(color, '#f4f6ff', 0.82),
    metal: mix(color, '#9aa1bd', 0.72),
    metalD: mix(color, '#2c3047', 0.78),
    ink: mix(color, DARK, 0.9)
  };
}

function box(g, x, y, w, h) {
  g.beginPath();
  g.rect(x, y, w, h);
}

function dot(g, x, y, r) {
  g.beginPath();
  g.arc(x, y, Math.max(0, r), 0, TAU);
}

function round(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
  else g.rect(x, y, w, h);
}

function paint(g, fill, stroke, lw = 1) {
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = lw;
    g.stroke();
  }
}

// 위→아래 그라디언트. stops = [위치, 색, ...]
function vgrad(g, y0, y1, ...stops) {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  for (let i = 0; i < stops.length; i += 2) gr.addColorStop(stops[i], stops[i + 1]);
  return gr;
}

function hgrad(g, x0, x1, ...stops) {
  const gr = g.createLinearGradient(x0, 0, x1, 0);
  for (let i = 0; i < stops.length; i += 2) gr.addColorStop(stops[i], stops[i + 1]);
  return gr;
}

// 볼트/리벳: 그림자, 머리, 반사점
function rivet(g, x, y, r, P) {
  dot(g, x + r * 0.25, y + r * 0.35, r * 1.15);
  paint(g, rgba(DARK, 0.7));
  dot(g, x, y, r);
  paint(g, P.metal);
  dot(g, x - r * 0.3, y - r * 0.3, r * 0.42);
  paint(g, P.hi);
}

// 1,2,3… 으로 흔들리는 값 (불꽃 모양 등)
const hash = (n) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

// ── 오프스크린 캐시: 반복되는 몸체는 한 번만 그려 두고 이어 붙인다 ──
const RES = 2;
const cache = new Map();

function sprite(key, w, h, draw) {
  let c = cache.get(key);
  if (!c) {
    c = makeCanvas(Math.ceil(w * RES), Math.ceil(h * RES));
    const g = c.getContext('2d');
    g.scale(c.width / w, c.height / h);
    draw(g);
    if (cache.size > 80) cache.clear();
    cache.set(key, c);
  }
  return c;
}

// 조각(폭 tw, 높이 w, y 원점은 가운데)을 0..len 에 이어 붙인다
function tiles(g, key, len, w, tw, draw) {
  const c = sprite(`${key}|${Math.round(w)}`, tw, w, (tg) => {
    tg.translate(0, w / 2);
    draw(tg, tw, w);
  });
  for (let x = 0; x < len; x += tw) {
    const part = Math.min(tw, len - x);
    g.drawImage(c, 0, 0, (c.width * part) / tw, c.height, x, -w / 2, part + (part < tw ? 0 : 0.5), w);
  }
}

// ── 압착판 ──
// 조각 안에서 +y 가 찍는 쪽: 유압 실린더 → 강철판(리벳, 경고 띠) → 이빨
function pressTeeth(g, tw, h, P) {
  const n = 4;
  const s = tw / n;
  const base = h * 0.48;
  box(g, 0, base - h * 0.04, tw, h * 0.16);
  paint(g, P.metalD);
  for (let i = 0; i < n; i++) {
    const x = i * s;
    const mid = x + s / 2;
    pathPoints(g, [x + 1, base + h * 0.1, mid, h, mid, base + h * 0.1]);
    paint(g, vgrad(g, base, h, 0, P.metal, 1, P.hi));
    pathPoints(g, [mid, base + h * 0.1, mid, h, x + s - 1, base + h * 0.1]);
    paint(g, vgrad(g, base, h, 0, P.metalD, 1, P.metal));
    pathPoints(g, [x + 1, base + h * 0.1, mid, h, x + s - 1, base + h * 0.1], false);
    paint(g, null, DARK, 1);
  }
}

function pressPlate(g, tw, y0, y1, P) {
  box(g, 0, y0, tw, y1 - y0);
  paint(g, vgrad(g, y0, y1, 0, P.metal, 0.12, P.m, 0.55, P.metalD, 1, P.d));
  box(g, 0, y0, tw, 2);
  paint(g, P.hi);
  box(g, 0, y1 - 2.5, tw, 2.5);
  paint(g, DARK);
  // 판 이음매
  box(g, 0, y0, 1.5, y1 - y0);
  paint(g, rgba(DARK, 0.75));
  box(g, 1.5, y0 + 2, 1, y1 - y0 - 4);
  paint(g, rgba('#ffffff', 0.25));
}

// 비스듬한 경고 띠
function hazardBand(g, tw, y0, y1, P, period = 24) {
  g.save();
  box(g, 0, y0, tw, y1 - y0);
  g.clip();
  paint(g, DARK);
  const slant = y1 - y0;
  for (let x = -period * 2; x < tw + period; x += period) {
    pathPoints(g, [x, y0, x + period / 2, y0, x + period / 2 - slant, y1, x - slant, y1]);
    paint(g, P.c);
  }
  box(g, 0, y0, tw, slant * 0.25);
  paint(g, rgba('#ffffff', 0.22));
  g.restore();
}

function pressMoving(g, tw, w, P) {
  const h = w / 2;
  // 실린더가 들어앉은 어두운 골
  box(g, 0, -h, tw, h * 0.66);
  paint(g, vgrad(g, -h, -h * 0.34, 0, P.ink, 1, P.d));
  const cx = tw / 2;
  const bw = tw * 0.2;
  // 유압 호스
  for (const [lw, col] of [[h * 0.11, DARK], [h * 0.05, P.m]]) {
    g.beginPath();
    g.moveTo(cx + bw / 2, -h * 0.84);
    g.bezierCurveTo(cx + tw * 0.34, -h * 1.02, cx + tw * 0.34, -h * 0.3, tw, -h * 0.52);
    g.moveTo(0, -h * 0.52);
    g.bezierCurveTo(tw * 0.1, -h * 0.68, tw * 0.22, -h * 0.4, cx - bw / 2, -h * 0.72);
    paint(g, null, col, lw);
  }
  // 크롬 로드 → 실린더 통 → 플랜지
  box(g, cx - bw * 0.24, -h * 0.64, bw * 0.48, h * 0.32);
  paint(g, hgrad(g, cx - bw * 0.24, cx + bw * 0.24, 0, '#5d6480', 0.35, '#ffffff', 0.6, '#aab1cc', 1, '#3a4058'));
  round(g, cx - bw / 2, -h * 0.96, bw, h * 0.38, 2);
  paint(g, hgrad(g, cx - bw / 2, cx + bw / 2, 0, P.d, 0.3, P.l, 0.55, P.c, 1, P.d), DARK, 1);
  for (const y of [-h, -h * 0.66]) {
    round(g, cx - bw * 0.68, y, bw * 1.36, h * 0.11, 1.5);
    paint(g, vgrad(g, y, y + h * 0.11, 0, P.hi, 1, P.metalD), DARK, 1);
  }
  round(g, cx - bw * 0.46, -h * 0.4, bw * 0.92, h * 0.12, 1.5);
  paint(g, P.metal, DARK, 1);

  pressPlate(g, tw, -h * 0.34, h * 0.5, P);
  hazardBand(g, tw, -h * 0.06, h * 0.24, P);
  for (let x = tw / 8; x < tw; x += tw / 4) {
    rivet(g, x, -h * 0.2, h * 0.055, P);
    rivet(g, x, h * 0.37, h * 0.055, P);
  }
  pressTeeth(g, tw, h, P);
}

// 제자리 도장형: 양쪽에 이빨, 가운데에 위에서 본 피스톤
function pressStamp(g, tw, w, P) {
  const h = w / 2;
  pressPlate(g, tw, -h * 0.52, h * 0.52, P);
  hazardBand(g, tw, -h * 0.46, -h * 0.3, P);
  hazardBand(g, tw, h * 0.3, h * 0.46, P);
  const cx = tw / 2;
  dot(g, cx + 1.5, 2.5, h * 0.27);
  paint(g, rgba(DARK, 0.6));
  dot(g, cx, 0, h * 0.27);
  paint(g, vgrad(g, -h * 0.27, h * 0.27, 0, P.hi, 0.5, P.metal, 1, P.metalD), DARK, 1.5);
  dot(g, cx, 0, h * 0.18);
  paint(g, vgrad(g, -h * 0.18, h * 0.18, 0, P.d, 1, P.c), DARK, 1);
  dot(g, cx, 0, h * 0.09);
  paint(g, vgrad(g, -h * 0.09, h * 0.09, 0, '#ffffff', 1, '#6c7392'));
  for (const x of [cx - h * 0.45, cx + h * 0.45]) {
    rivet(g, x, -h * 0.15, h * 0.05, P);
    rivet(g, x, h * 0.15, h * 0.05, P);
  }
  pressTeeth(g, tw, h, P);
  g.save();
  g.scale(1, -1);
  pressTeeth(g, tw, h, P);
  g.restore();
}

// 끝면: 두꺼운 마구리
function pressCaps(g, len, h, P) {
  for (const x of [0, len - 9]) {
    box(g, x, -h * 0.55, 9, h * 1.05);
    paint(g, hgrad(g, x, x + 9, 0, P.metal, 0.5, P.metalD, 1, P.ink), DARK, 1);
    rivet(g, x + 4.5, -h * 0.35, 2, P);
    rivet(g, x + 4.5, h * 0.3, 2, P);
  }
}

// ── 사슬 ──
function chainLinks(w) {
  const th = Math.max(3, w * 0.2);
  const L = w * 1.3;
  return { th, L, D: L + w * 0.36 };
}

function stadium(g, x, y, w, h) {
  round(g, x, y, w, h, h / 2);
}

// 눕힌 고리(구멍이 보인다)와 세운 고리(옆에서 본 두툼한 마디)가 번갈아 맞물린다
function chainTile(g, tw, w, P) {
  const h = w / 2;
  const { th, L } = chainLinks(w);
  const cx = tw / 2;
  const ry = h - 1.5;
  const ring = () => stadium(g, cx - L / 2 + th / 2, -ry + th / 2, L - th, ry * 2 - th);
  ring();
  paint(g, null, DARK, th + 2.5);
  paint(g, null, vgrad(g, -ry, ry, 0, P.hi, 0.3, P.metal, 0.7, P.metalD, 1, P.c), th);
  g.save();
  g.translate(0, -th * 0.2);
  ring();
  paint(g, null, rgba('#ffffff', 0.6), Math.max(1, th * 0.2));
  g.restore();
  // 세운 고리: 양쪽 고리의 구멍 속에서 시작해 고리의 끝을 타고 넘는다
  const bl = tw - L + th * 3.1;
  const tk = th * 1.5;
  for (const x of [0, tw]) {
    stadium(g, x - bl / 2 + 1, -tk / 2 + 3, bl, tk);
    paint(g, rgba(DARK, 0.6));
    stadium(g, x - bl / 2, -tk / 2, bl, tk);
    paint(g, vgrad(g, -tk / 2, tk / 2, 0, '#ffffff', 0.22, P.hi, 0.5, P.metal, 0.8, P.c, 1, P.d), DARK, 1.8);
    // 가운데를 가르는 홈: 고리가 옆으로 서 있음을 보인다
    stadium(g, x - bl / 2 + tk * 0.55, -0.6, Math.max(1, bl - tk * 1.1), 1.8);
    paint(g, rgba(DARK, 0.45));
  }
}

function padlock(g, x, w, P) {
  const bw = w * 0.86;
  const bh = w * 0.56;
  const top = -w * 0.08;
  for (const [lw, col] of [[w * 0.2, DARK], [w * 0.11, '#cfd4e8']]) {
    g.beginPath();
    g.moveTo(x - bw * 0.27, top + 2);
    g.arc(x, -w * 0.18, bw * 0.27, Math.PI, 0);
    g.lineTo(x + bw * 0.27, top + 2);
    paint(g, null, col, lw);
  }
  round(g, x - bw / 2, top, bw, bh, 3);
  paint(g, vgrad(g, top, top + bh, 0, '#ffe9a3', 0.5, '#e2a82e', 1, '#7a4d10'), DARK, 1.5);
  dot(g, x, top + bh * 0.42, w * 0.085);
  paint(g, DARK);
  box(g, x - w * 0.035, top + bh * 0.45, w * 0.07, bh * 0.34);
  paint(g, DARK);
}

// ── 케이블 ──
// 채찍처럼 출렁이는 심선: 굵기와 흔들림을 더해도 판정 폭을 넘지 않는다
function cableShape(len, w, t) {
  const d = w * 0.5;
  const amp = (w - d) / 2 - 1;
  const plug = Math.min(len * 0.3, Math.max(32, w * 1.7));
  const body = len - plug;
  const wave = Math.max(110, Math.min(240, w * 6));
  const y = (x) => {
    const root = clamp(x / Math.max(1, len * 0.12), 0, 1);
    // 끝의 커넥터 쪽은 흔들림을 줄인다
    const tip = clamp((body - x) / (wave * 0.6), 0, 1);
    const env = root * (0.2 + 0.8 * tip);
    return Math.sin((x / wave) * TAU - t * 11) * amp * env;
  };
  return { d, plug, body, y };
}

function cablePath(g, shape) {
  g.moveTo(0, shape.y(0));
  for (let x = 8; x < shape.body; x += 8) g.lineTo(x, shape.y(x));
  g.lineTo(shape.body, shape.y(shape.body));
}

function clampBand(g, x, w, P) {
  const h = w / 2;
  const bw = Math.max(6, w * 0.24);
  round(g, x - bw / 2, -h * 0.94, bw, h * 1.88, 2);
  paint(g, vgrad(g, -h, h, 0, '#3b4160', 0.3, '#f2f4ff', 0.55, '#8c93b0', 1, '#262a40'), DARK, 1);
  rivet(g, x, 0, Math.max(1.5, w * 0.06), P);
}

// 끝의 커넥터: 주름 고무 → 금속 외피 → 금색 접점
function connector(g, len, w, plug, P) {
  const h = w / 2;
  const x0 = len - plug;
  const boot = plug * 0.34;
  pathPoints(g, [x0, -h * 0.82, x0 + boot, -h * 0.94, x0 + boot, h * 0.94, x0, h * 0.82]);
  paint(g, vgrad(g, -h, h, 0, P.d, 0.35, P.m, 1, P.ink), DARK, 1);
  g.beginPath();
  for (let i = 1; i < 4; i++) {
    g.moveTo(x0 + (boot * i) / 4, -h * 0.8);
    g.lineTo(x0 + (boot * i) / 4, h * 0.8);
  }
  paint(g, null, rgba(DARK, 0.85), 1.5);
  const sx = x0 + boot;
  const sw = plug * 0.42;
  round(g, sx, -h, sw, w, 3);
  paint(g, vgrad(g, -h, h, 0, '#8990ad', 0.25, '#ffffff', 0.5, '#b9bfd8', 1, '#454b68'), DARK, 1.5);
  box(g, sx + sw * 0.3, -h * 0.3, sw * 0.45, h * 0.6);
  paint(g, P.d, P.c, 1);
  const px = sx + sw;
  const pw = plug - boot - sw;
  box(g, px, -h * 0.72, pw, h * 1.44);
  paint(g, '#241c10', DARK, 1);
  for (let i = 0; i < 4; i++) {
    box(g, px, -h * 0.62 + i * h * 0.34, pw * 0.92, h * 0.2);
    paint(g, hgrad(g, px, px + pw, 0, '#8a5a12', 1, '#ffe38a'));
  }
}

// 지직거리는 작은 방전 (초당 12번 모양이 바뀐다)
function sparks(g, x, y, r, t, seed, P, alpha = 0.85) {
  const f = Math.floor(t * 12) + seed * 17;
  g.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = hash(f + i * 3) * TAU;
    const mid = a + (hash(f + i * 7) - 0.5) * 1.4;
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(mid) * r * 0.55, y + Math.sin(mid) * r * 0.55);
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  paint(g, null, rgba(P.c, alpha * 0.55), 3);
  paint(g, null, rgba('#ffffff', alpha), 1);
}

// ── 버스(회로 기판) ──
function busTile(g, tw, w, P) {
  const h = w / 2;
  box(g, 0, -h, tw, w);
  paint(g, vgrad(g, -h, h, 0, P.d, 0.5, P.ink, 1, P.d));
  // 가장자리 접점
  for (let x = 2; x < tw; x += 10) {
    for (const y of [-h + 0.5, h - w * 0.13 - 0.5]) {
      box(g, x, y, 5, w * 0.13);
      paint(g, '#e0b24a');
    }
  }
  // 45도로 꺾이는 배선
  const j = h * 0.22;
  for (const y of [-h * 0.46, h * 0.46]) {
    const s = Math.sign(y);
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(tw * 0.12, y);
    g.lineTo(tw * 0.12 + j, y - s * j);
    g.lineTo(tw * 0.38, y - s * j);
    g.lineTo(tw * 0.38 + j, y);
    g.lineTo(tw, y);
    paint(g, null, rgba(DARK, 0.9), Math.max(3, w * 0.15));
    paint(g, null, P.c, Math.max(1.5, w * 0.08));
    dot(g, tw * 0.92, y, Math.max(2, w * 0.1));
    paint(g, DARK, '#e0b24a', 1.5);
  }
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(tw, 0);
  paint(g, null, P.m, Math.max(1, w * 0.06));
  // 칩
  const cx = tw * 0.68;
  const cw = Math.min(tw * 0.26, w * 1.1);
  g.beginPath();
  for (let i = 0; i < 5; i++) {
    const x = cx - cw / 2 + (cw * (i + 0.5)) / 5;
    g.moveTo(x, -h * 0.56);
    g.lineTo(x, h * 0.56);
  }
  paint(g, null, '#cfd4e8', 1.5);
  round(g, cx - cw / 2, -h * 0.4, cw, h * 0.8, 2);
  paint(g, vgrad(g, -h * 0.4, h * 0.4, 0, '#3a3f58', 1, '#0d0f1a'), '#8c93b0', 1);
  dot(g, cx - cw / 2 + 4, -h * 0.18, 1.5);
  paint(g, P.l);
}

// ── 철문 ──
function gateTile(g, tw, w, P) {
  const h = w / 2;
  const thin = w < 56;
  const rail = w * (thin ? 0.16 : 0.12);
  const lead = w * (thin ? 0.22 : 0.2);
  box(g, 0, -h, tw, w);
  paint(g, rgba(DARK, 0.82));
  // 원통형 창살
  const n = Math.max(1, Math.round(tw / Math.max(14, w * 0.24)));
  const bw = Math.max(5, (tw / n) * 0.42);
  for (let i = 0; i < n; i++) {
    const x = (tw / n) * (i + 0.5);
    box(g, x - bw / 2 + 3, -h + rail, bw, w - rail - lead);
    paint(g, rgba('#000000', 0.5));
    box(g, x - bw / 2, -h + rail, bw, w - rail - lead);
    paint(g, hgrad(g, x - bw / 2, x + bw / 2, 0, P.metalD, 0.3, P.hi, 0.55, P.metal, 1, P.ink), DARK, 1);
  }
  if (!thin) {
    // 가로 보강대
    const y = -h * 0.1;
    box(g, 0, y - w * 0.045, tw, w * 0.09);
    paint(g, vgrad(g, y - w * 0.045, y + w * 0.045, 0, P.hi, 0.4, P.metal, 1, P.metalD), DARK, 1);
    for (let i = 0; i < n; i++) rivet(g, (tw / n) * (i + 0.5), y, w * 0.024, P);
  }
  // 뒤쪽 레일
  box(g, 0, -h, tw, rail);
  paint(g, vgrad(g, -h, -h + rail, 0, P.l, 0.3, P.c, 1, P.d), DARK, 1);
  rivet(g, tw * 0.5, -h + rail / 2, rail * 0.24, P);
  // 앞쪽 범퍼: 경고 빗금 + 강철 날
  hazardBand(g, tw, h - lead, h - w * 0.06, P, tw / 3);
  box(g, 0, h - lead, tw, 1.5);
  paint(g, P.hi);
  box(g, 0, h - w * 0.06, tw, w * 0.06);
  paint(g, vgrad(g, h - w * 0.06, h, 0, P.hi, 1, P.metalD));
}

// 철문 가운데의 방패 자물쇠
function emblem(g, x, w, P) {
  const s = w * 0.27;
  const y = -w * 0.05;
  pathPoints(g, [x - s, y - s, x + s, y - s, x + s, y + s * 0.25, x, y + s * 1.2, x - s, y + s * 0.25]);
  paint(g, vgrad(g, y - s, y + s, 0, P.hi, 0.45, P.metal, 1, P.metalD), DARK, 2);
  pathPoints(g, [x - s * 0.72, y - s * 0.72, x + s * 0.72, y - s * 0.72, x + s * 0.72, y + s * 0.18, x, y + s * 0.86, x - s * 0.72, y + s * 0.18]);
  paint(g, P.d, P.c, 1.5);
  dot(g, x, y - s * 0.18, s * 0.24);
  paint(g, '#ffd76a');
  pathPoints(g, [x - s * 0.1, y - s * 0.1, x + s * 0.1, y - s * 0.1, x + s * 0.17, y + s * 0.42, x - s * 0.17, y + s * 0.42]);
  paint(g, '#ffd76a');
}

// 앞면에 흩어지는 먼지와 불티 (찍는 순간)
function dust(g, len, y, dir, amount, P) {
  const n = Math.min(14, Math.ceil(len / 80));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.3 + hash(i) * 0.4) / n) * len;
    const r = 5 + hash(i + 9) * 7;
    dot(g, x, y - dir * r * 0.4, r * (0.5 + amount * 0.5));
    paint(g, rgba(P.l, 0.22 * (1 - amount * 0.6)));
    g.beginPath();
    for (const s of [-1, 0.2, 1]) {
      const dx = s * (6 + amount * 16);
      g.moveTo(x + dx * 0.5, y - dir * amount * 5);
      g.lineTo(x + dx, y - dir * amount * (11 + hash(i + s) * 6));
    }
    paint(g, null, rgba('#fff1c2', 0.8 * (1 - amount * 0.5)), 1.5);
  }
}

const lines = {
  press(g, len, w, P, t, u, motion) {
    const h = w / 2;
    const tw = clamp(w * 0.9, 56, 112);
    const side = motion?.side ?? 0;
    g.save();
    if (side < 0) g.scale(1, -1);
    if (!side && u < 0.2) g.scale(1, 1 + 0.2 * (1 - u / 0.2) ** 2);
    if (side) tiles(g, `pressM|${P.c}`, len, w, tw, (tg, a, b) => pressMoving(tg, a, b, P));
    else tiles(g, `pressS|${P.c}`, len, w, tw, (tg, a, b) => pressStamp(tg, a, b, P));
    pressCaps(g, len, h, P);
    if (side && u > 0.8) dust(g, len, h, 1, clamp((u - 0.8) / 0.2, 0, 1), P);
    else if (!side && u < 0.7) {
      dust(g, len, h, 1, u / 0.7, P);
      dust(g, len, -h, -1, u / 0.7, P);
    }
    g.restore();
  },

  chain(g, len, w, P) {
    const { D } = chainLinks(w);
    tiles(g, `chain|${P.c}`, len, w, D, (tg, a, b) => chainTile(tg, a, b, P));
    for (let x = D * 2.5; x < len - w; x += D * 7) padlock(g, x, w, P);
  },

  cable(g, len, w, P, t) {
    const h = w / 2;
    const shape = cableShape(len, w, t);
    const { d, plug, body } = shape;
    g.save();
    g.lineJoin = 'round';
    g.beginPath();
    cablePath(g, shape);
    paint(g, null, P.ink, d + 3);
    paint(g, null, P.m, d);
    paint(g, null, P.c, d * 0.66);
    // 감긴 무늬
    g.setLineDash([2.5, 9]);
    paint(g, null, rgba(DARK, 0.45), d);
    g.setLineDash([]);
    g.translate(0, -d * 0.18);
    g.beginPath();
    cablePath(g, shape);
    paint(g, null, rgba('#ffffff', 0.5), Math.max(1, d * 0.16));
    g.translate(0, d * 0.18);
    // 끝으로 흐르는 전류
    g.beginPath();
    cablePath(g, shape);
    g.setLineDash([24, 72]);
    g.lineDashOffset = -t * 260;
    g.lineCap = 'round';
    paint(g, null, rgba('#ffffff', 0.9), Math.max(1.5, d * 0.22));
    g.restore();
    for (let x = 46; x < body - 30; x += 190) {
      g.save();
      g.translate(x, shape.y(x));
      g.rotate(Math.atan2(shape.y(x + 4) - shape.y(x - 4), 8));
      clampBand(g, 0, d * 1.25, P);
      g.restore();
    }
    g.save();
    g.translate(0, shape.y(body));
    connector(g, len, w * 0.78, plug, P);
    g.restore();
    sparks(g, len - 3, shape.y(body), h * 0.8, t, 1, P);
    for (let x = 141, i = 2; x < body - 30; x += 190, i++) {
      if (Math.floor(t * 5 + i) % 3 === 0) sparks(g, x, shape.y(x), h * 0.5, t, i, P, 0.7);
    }
  },

  // 영상 재생 막대: 컨트롤 바 판, 트랙(버퍼/재생), 챕터 틈, 둥근 손잡이
  bar(g, len, w, P, t, u) {
    const h = w / 2;
    const head = clamp(len * (0.15 + u * 0.7), Math.min(h, len / 2), Math.max(len / 2, len - h));
    round(g, 0, -h, len, w, h);
    paint(g, vgrad(g, -h, h, 0, '#3b3a47', 0.18, '#22212b', 1, '#0d0c12'));
    g.beginPath();
    for (let x = h; x < len - h; x += 12) {
      g.moveTo(x, -h * 0.82);
      g.lineTo(x + 2, -h * 0.82);
      g.moveTo(x, h * 0.82);
      g.lineTo(x + 2, h * 0.82);
    }
    paint(g, null, rgba('#ffffff', 0.28), 1.5);
    const th = w * 0.4;
    const track = (to, fill) => {
      round(g, 2, -th / 2, Math.max(th, to - 2), th, th / 2);
      paint(g, fill);
    };
    track(len - 2, '#4b4a58');
    track(Math.min(len - 2, head + len * 0.14), '#8b8998');
    track(head, vgrad(g, -th / 2, th / 2, 0, mix(P.c, '#ffffff', 0.45), 0.4, P.c, 1, mix(P.c, DARK, 0.35)));
    for (let i = 1; i < 5; i++) {
      box(g, (len * i) / 5 - 2, -th / 2 - 0.5, 4, th + 1);
      paint(g, '#1a1922');
    }
    // 손잡이 (지나온 자리에 옅은 꼬리)
    box(g, Math.max(0, head - w * 2.2), -h * 0.6, Math.min(head, w * 2.2), h * 1.2);
    paint(g, hgrad(g, head - w * 2.2, head, 0, rgba(P.c, 0), 1, rgba(P.c, 0.55)));
    dot(g, head + 1, 2, h * 0.92);
    paint(g, rgba('#000000', 0.45));
    dot(g, head, 0, h * 0.95);
    paint(g, vgrad(g, -h, h, 0, mix(P.c, '#ffffff', 0.35), 0.5, P.c, 1, mix(P.c, DARK, 0.4)), '#ffffff', 2);
    pathPoints(g, [head - h * 0.24, -h * 0.42, head + h * 0.46, 0, head - h * 0.24, h * 0.42]);
    paint(g, '#ffffff');
    // 막대 끝(틈의 가장자리)을 분명히
    for (const x of [1, len - 5]) {
      round(g, x, -h, 4, w, 2);
      paint(g, P.l, DARK, 1);
    }
  },

  // 외날 칼: 두꺼운 등, 빛나는 날(+y = 베는 쪽), 뾰족한 끝, 축 나사
  blade(g, len, w, P, t, u, motion) {
    const h = w / 2;
    const tip = Math.min(len * 0.4, w * 2.8);
    g.save();
    if ((motion?.side ?? 0) < 0) g.scale(1, -1);
    const outline = () => {
      g.beginPath();
      g.moveTo(0, -h * 0.74);
      g.lineTo(len - tip * 1.15, -h * 0.82);
      g.lineTo(len - tip * 0.8, -h * 0.5);
      g.quadraticCurveTo(len - tip * 0.35, -h * 0.3, len, h * 0.22);
      g.quadraticCurveTo(len - tip * 0.45, h * 0.98, len - tip, h * 0.96);
      g.lineTo(0, h * 0.86);
      g.closePath();
    };
    outline();
    paint(g, vgrad(g, -h * 0.82, h, 0, P.metalD, 0.16, P.hi, 0.3, P.metal, 0.66, P.m, 0.67, P.hi, 0.86, '#ffffff', 1, P.c), DARK, 2);
    // 피 홈과 구멍
    round(g, w * 1.4, -h * 0.36, Math.max(1, len - tip - w * 2), h * 0.34, h * 0.17);
    paint(g, vgrad(g, -h * 0.36, -h * 0.02, 0, P.ink, 1, P.metalD));
    for (let x = w * 2.4; x < len - tip - w; x += w * 2.6) {
      round(g, x, -h * 0.29, w * 0.7, h * 0.2, h * 0.1);
      paint(g, P.c);
    }
    // 톱니 모양 등
    g.beginPath();
    for (let x = w * 1.6; x < w * 4; x += w * 0.4) {
      g.moveTo(x, -h * 0.8);
      g.lineTo(x + w * 0.2, -h * 0.52);
      g.lineTo(x + w * 0.4, -h * 0.8);
    }
    paint(g, DARK);
    // 날을 따라 흐르는 광택
    g.save();
    outline();
    g.clip();
    const x = ((t * 0.55) % 1) * (len + w * 3) - w * 2;
    pathPoints(g, [x, -h, x + w * 1.1, -h, x + w * 0.4, h, x - w * 0.7, h]);
    paint(g, hgrad(g, x - w * 0.7, x + w * 1.1, 0, rgba('#ffffff', 0), 0.5, rgba('#ffffff', 0.45), 1, rgba('#ffffff', 0)));
    g.restore();
    // 손잡이 뿌리와 축
    round(g, 0, -h, w * 1.05, w, 4);
    paint(g, vgrad(g, -h, h, 0, P.metal, 0.35, P.metalD, 1, P.ink), DARK, 1.5);
    dot(g, w * 0.55, 0, h * 0.6);
    paint(g, vgrad(g, -h * 0.6, h * 0.6, 0, '#ffffff', 0.5, P.metal, 1, P.metalD), DARK, 1.5);
    g.save();
    g.translate(w * 0.55, 0);
    g.rotate(t * 2.5);
    box(g, -h * 0.42, -h * 0.09, h * 0.84, h * 0.18);
    paint(g, P.ink);
    box(g, -h * 0.09, -h * 0.42, h * 0.18, h * 0.84);
    paint(g, P.ink);
    g.restore();
    g.restore();
  },

  bus(g, len, w, P, t) {
    const h = w / 2;
    tiles(g, `bus|${P.c}`, len, w, Math.max(96, w * 3.6), (tg, a, b) => busTile(tg, a, b, P));
    // 배선을 타고 달리는 데이터 패킷
    const gap = 130;
    for (let lane = 0; lane < 2; lane++) {
      const y = (lane ? 0.46 : -0.46) * h;
      const size = Math.max(6, w * 0.24);
      for (let x = (t * (230 + lane * 60) + lane * 61) % gap; x < len; x += gap) {
        box(g, x - 38, y - size * 0.3, 38, size * 0.6);
        paint(g, hgrad(g, x - 38, x, 0, rgba(P.l, 0), 1, rgba(P.l, 0.75)));
        round(g, x, y - size / 2, Math.min(size * 2, len - x), size, 2);
        paint(g, '#ffffff', P.c, 1.5);
      }
    }
    for (const x of [0, len - 7]) {
      box(g, x, -h, 7, w);
      paint(g, hgrad(g, x, x + 7, 0, '#ffe38a', 1, '#8a5a12'), DARK, 1);
    }
  },

  gate(g, len, w, P, t, u, motion) {
    const h = w / 2;
    const tw = Math.max(48, w * 0.9);
    g.save();
    if ((motion?.side ?? 0) < 0) g.scale(1, -1);
    tiles(g, `gate|${P.c}`, len, w, tw, (tg, a, b) => gateTile(tg, a, b, P));
    for (let x = tw * 1.5; x < len - w * 0.5; x += tw * 3) emblem(g, x, w, P);
    for (const x of [0, len - 8]) {
      box(g, x, -h, 8, w);
      paint(g, hgrad(g, x, x + 8, 0, P.metal, 0.4, P.hi, 1, P.metalD), DARK, 1.5);
    }
    if (u > 0.82) dust(g, len, h, 1, clamp((u - 0.82) / 0.18, 0, 1), P);
    g.restore();
  }
};

// ── 예고: 같은 물건의 얇은 선 그림 (색은 호출하는 쪽에서 정한다) ──
const ghosts = {
  press(g, len, w, motion) {
    const h = w / 2;
    const s = clamp(w * 0.9, 56, 112) / 4;
    for (const side of motion?.side ? [motion.side] : [-1, 1]) {
      g.moveTo(0, side * h * 0.5);
      for (let x = 0; x < len; x += s) {
        g.lineTo(Math.min(len, x + s / 2), side * h);
        g.lineTo(Math.min(len, x + s), side * h * 0.5);
      }
    }
    for (const side of [-1, 1]) {
      g.moveTo(0, side * h * 0.34);
      g.lineTo(len, side * h * 0.34);
    }
  },

  chain(g, len, w) {
    const h = w / 2;
    const { th, L, D } = chainLinks(w);
    for (let x = D / 2; x < len; x += D) {
      const a = Math.max(0, x - L / 2);
      const wide = Math.min(len, x + L / 2) - a;
      if (wide < w * 0.5) continue;
      if (g.roundRect) g.roundRect(a, -h + 2, wide, w - 4, Math.min(h - 2, wide / 2));
      else g.rect(a, -h + 2, wide, w - 4);
      g.moveTo(x + L / 2 - th, 0);
      g.lineTo(Math.min(len, x + D - L / 2 + th), 0);
    }
  },

  cable(g, len, w, motion, t) {
    const h = w / 2;
    const shape = cableShape(len, w, t);
    const { d, plug, body } = shape;
    for (const side of [-1, 1]) {
      g.moveTo(0, shape.y(0) + (side * d) / 2);
      for (let x = 8; x < body; x += 8) g.lineTo(x, shape.y(x) + (side * d) / 2);
    }
    const y = shape.y(body);
    g.rect(body, y - h * 0.72, plug * 0.76, h * 1.44);
    g.rect(body + plug * 0.76, y - h * 0.5, plug * 0.24, h);
  },

  bar(g, len, w) {
    const h = w / 2;
    g.moveTo(h, 0);
    g.lineTo(len - h, 0);
    const x = len * 0.15;
    g.moveTo(x + h * 0.8, 0);
    g.arc(x, 0, h * 0.8, 0, TAU);
    g.moveTo(x - h * 0.22, -h * 0.38);
    g.lineTo(x + h * 0.42, 0);
    g.lineTo(x - h * 0.22, h * 0.38);
    g.closePath();
  },

  blade(g, len, w, motion) {
    const h = w / 2;
    const s = (motion?.side ?? 0) < 0 ? -1 : 1;
    const tip = Math.min(len * 0.4, w * 2.8);
    g.moveTo(0, -h * 0.74 * s);
    g.lineTo(len - tip * 1.15, -h * 0.82 * s);
    g.lineTo(len - tip * 0.8, -h * 0.5 * s);
    g.quadraticCurveTo(len - tip * 0.35, -h * 0.3 * s, len, h * 0.22 * s);
    g.quadraticCurveTo(len - tip * 0.45, h * 0.98 * s, len - tip, h * 0.96 * s);
    g.lineTo(0, h * 0.86 * s);
    g.moveTo(w * 1.15, 0);
    g.arc(w * 0.55, 0, h * 0.6, 0, TAU);
  },

  bus(g, len, w) {
    const h = w / 2;
    for (const y of [-h * 0.46, h * 0.46]) {
      g.moveTo(0, y);
      g.lineTo(len, y);
    }
    for (let x = 60; x < len - 20; x += 96) g.rect(x, -h * 0.3, 20, h * 0.6);
  },

  gate(g, len, w, motion) {
    const h = w / 2;
    const s = (motion?.side ?? 0) < 0 ? -1 : 1;
    for (const y of [-h * 0.72, h * 0.6]) {
      g.moveTo(0, y * s);
      g.lineTo(len, y * s);
    }
    for (let x = 12; x < len; x += Math.max(18, w * 0.3)) {
      g.moveTo(x, -h * 0.72 * s);
      g.lineTo(x, h * 0.6 * s);
    }
  }
};

// ── 좋아요 손 (단위: 반지름 100) ──
function thumbHand(g) {
  const skin = vgrad(g, -72, 58, 0, '#ffe3c8', 0.55, '#f6bd92', 1, '#d98e66');
  const edge = '#5a2a1c';
  // 손바닥
  g.beginPath();
  g.moveTo(-36, -2);
  g.bezierCurveTo(-20, -8, -12, -22, -6, -32);
  g.bezierCurveTo(0, -42, -4, -56, 0, -64);
  g.bezierCurveTo(5, -76, 24, -74, 24, -56);
  g.bezierCurveTo(24, -42, 18, -30, 14, -18);
  g.lineTo(26, -14);
  g.lineTo(26, 52);
  g.bezierCurveTo(4, 60, -20, 50, -36, 48);
  g.closePath();
  paint(g, skin, edge, 3.5);
  // 접힌 네 손가락
  for (const [y, right] of [[-17, 62], [1, 66], [19, 61], [37, 52]]) {
    round(g, 4, y, right - 4, 19, 9.5);
    paint(g, vgrad(g, y, y + 19, 0, '#ffe6cd', 0.6, '#f3b68a', 1, '#c97e57'), edge, 3);
    g.beginPath();
    g.moveTo(right - 17, y + 4);
    g.quadraticCurveTo(right - 13, y + 9.5, right - 17, y + 15);
    paint(g, null, rgba(edge, 0.45), 2);
  }
  // 엄지손톱, 관절 주름, 살집 명암
  g.beginPath();
  g.ellipse(12.5, -60, 6.5, 10, 0.12, 0, TAU);
  paint(g, '#fff1ea', '#c4846a', 2);
  g.beginPath();
  g.moveTo(1, -40);
  g.quadraticCurveTo(10, -36, 19, -41);
  g.moveTo(-28, 4);
  g.quadraticCurveTo(-8, 14, -6, 40);
  paint(g, null, rgba(edge, 0.45), 2.5);
  // 소매: 흰 커프스와 진한 옷자락
  round(g, -46, -6, 15, 60, 4);
  paint(g, vgrad(g, -6, 54, 0, '#ffffff', 1, '#b9bfd6'), edge, 3);
  round(g, -66, -10, 22, 68, 5);
  paint(g, vgrad(g, -10, 58, 0, '#5b6cae', 1, '#232b52'), '#141833', 3);
  dot(g, -38, 38, 3.5);
  paint(g, '#8c93b0', edge, 1.5);
}

function likeBadge(g, r, P) {
  dot(g, 0, 0, r);
  paint(g, vgrad(g, -r, r, 0, P.l, 0.5, P.c, 1, P.d));
  dot(g, 0, 0, r * 0.91);
  const face = g.createRadialGradient(-r * 0.25, -r * 0.35, r * 0.1, 0, 0, r);
  face.addColorStop(0, mix(P.c, '#ffffff', 0.12));
  face.addColorStop(0.55, P.m);
  face.addColorStop(1, P.d);
  paint(g, face, rgba(DARK, 0.6), 2);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    dot(g, Math.cos(a) * r * 0.955, Math.sin(a) * r * 0.955, r * 0.018);
    paint(g, rgba('#ffffff', 0.8));
  }
}

// ── 저장 디스크 ──
function discBody(g, r, P) {
  // 톱니 테두리
  g.beginPath();
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const at = (k, rr) => g.lineTo(Math.cos(a + (k / n) * TAU) * r * rr, Math.sin(a + (k / n) * TAU) * r * rr);
    at(0, 0.86);
    at(0.62, 0.995);
    at(0.72, 0.87);
  }
  g.closePath();
  paint(g, P.hi, DARK, 1.5);
  dot(g, 0, 0, r * 0.83);
  paint(g, vgrad(g, -r, r, 0, '#dfe4f7', 0.5, P.metal, 1, P.metalD), DARK, 1.5);
  for (let k = 0.76; k > 0.55; k -= 0.055) {
    dot(g, 0, 0, r * k);
    paint(g, null, rgba(P.d, 0.4), 0.8);
  }
  // 라벨: 저장 아이콘
  dot(g, 0, 0, r * 0.54);
  paint(g, vgrad(g, -r * 0.54, r * 0.54, 0, P.c, 1, P.m), DARK, 1.5);
  const s = r * 0.66;
  pathPoints(g, [-s / 2, -s / 2, s * 0.32, -s / 2, s / 2, -s * 0.32, s / 2, s / 2, -s / 2, s / 2]);
  paint(g, '#1b2140', '#ffffff', 1.5);
  box(g, -s * 0.28, -s / 2, s * 0.5, s * 0.3);
  paint(g, '#cfd4e8', DARK, 1);
  box(g, s * 0.04, -s * 0.46, s * 0.11, s * 0.22);
  paint(g, DARK);
  box(g, -s * 0.34, s * 0.02, s * 0.68, s * 0.42);
  paint(g, '#f2f4ff');
  g.beginPath();
  for (const y of [0.14, 0.26]) {
    g.moveTo(-s * 0.26, s * y);
    g.lineTo(s * 0.26, s * y);
  }
  paint(g, null, P.c, 1.5);
}

// 빛은 고정, 원반만 돈다: 무지갯빛 반사와 테두리 광택
function discSheen(g, r) {
  for (const [a, col] of [[-2.35, '#7df3ff'], [-2.05, '#ff9be0'], [0.8, '#fff08a'], [1.1, '#9dffb0']]) {
    g.beginPath();
    g.arc(0, 0, r * 0.82, a - 0.16, a + 0.16);
    g.arc(0, 0, r * 0.55, a + 0.1, a - 0.1, true);
    g.closePath();
    paint(g, rgba(col, 0.38));
  }
  g.beginPath();
  g.arc(0, 0, r * 0.93, Math.PI * 1.08, Math.PI * 1.55);
  g.lineCap = 'round';
  paint(g, null, rgba('#ffffff', 0.85), 2);
  g.lineCap = 'butt';
}

function handSprite(r) {
  return sprite(`hand|${Math.round(r)}`, r * 2, r * 2, (tg) => {
    tg.translate(r, r);
    tg.scale(r / 100, r / 100);
    thumbHand(tg);
  });
}

// 손이 공중에 떠 있는 자세: lift 1 = 가장 높이(크게), 0 = 바닥에 닿음
function hoverHand(g, r, lift, squash = 0) {
  const s = 1 + 0.7 * lift;
  const floor = r * 0.56;
  g.save();
  g.translate(0, floor - r * 1.5 * lift);
  g.scale(s * (1 + 0.24 * squash), s * (1 - 0.26 * squash));
  g.rotate(-0.28 * lift);
  g.drawImage(handSprite(r), -r, -r - floor, r * 2, r * 2);
  g.restore();
}

// 바닥 그림자: 가까워질수록 작고 진해진다
function handShadow(g, r, near) {
  g.beginPath();
  g.ellipse(0, r * 0.3, r * (0.82 - 0.2 * near), r * (0.5 - 0.12 * near), 0, 0, TAU);
  paint(g, rgba('#000000', 0.18 + 0.34 * near));
}

const circles = {
  like(g, r, P, t, u) {
    const badge = sprite(`badge|${P.c}|${Math.round(r)}`, r * 2 + 4, r * 2 + 4, (tg) => {
      tg.translate(r + 2, r + 2);
      likeBadge(tg, r, P);
    });
    g.drawImage(badge, -r - 2, -r - 2, r * 2 + 4, r * 2 + 4);
    // 위에서 크게 떨어져(~0.2) 눌렸다가(~0.5) 제 모양으로
    const fall = clamp(u / 0.2, 0, 1);
    const q = clamp((u - 0.2) / 0.3, 0, 1);
    const squash = u > 0.2 ? Math.sin(q * Math.PI * 1.5) * (1 - q) * 1.5 : 0;
    handShadow(g, r, fall);
    hoverHand(g, r, 1 - fall * fall, squash);
    // 충격: 두 겹 고리, 튀는 획, 먼지 (판정 원 안)
    if (u >= 0.18 && u < 0.85) {
      const v = (u - 0.18) / 0.67;
      const out = 1 - (1 - v) ** 3;
      dot(g, 0, 0, r * (0.55 + out * 0.44));
      paint(g, null, rgba('#ffffff', 0.8 * (1 - v)), 7 * (1 - v) + 1);
      dot(g, 0, 0, r * (0.35 + out * 0.5));
      paint(g, null, rgba('#ffe38a', 0.6 * (1 - v)), 3 * (1 - v) + 0.5);
      g.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + 0.2;
        const from = r * (0.66 + out * 0.2);
        const to = Math.min(r * 1.05, from + r * 0.24 * (1 - v));
        g.moveTo(Math.cos(a) * from, Math.sin(a) * from);
        g.lineTo(Math.cos(a) * to, Math.sin(a) * to);
      }
      paint(g, null, rgba('#fff1c2', 0.95 * (1 - v)), 3.5);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        dot(g, Math.cos(a) * r * (0.6 + out * 0.25), r * 0.3 + Math.sin(a) * r * (0.3 + out * 0.2), r * 0.07 * (1 - v * 0.5));
        paint(g, rgba(P.l, 0.35 * (1 - v)));
      }
    }
  },

  disc(g, r, P, t, u, motion) {
    const size = r * 2 + 4;
    const body = sprite(`disc|${P.c}|${Math.round(r)}`, size, size, (tg) => {
      tg.translate(r + 2, r + 2);
      discBody(tg, r, P);
    });
    // 지나온 쪽의 잔상
    if (motion?.dx || motion?.dy) {
      const prev = g.globalAlpha;
      for (const i of [2, 1]) {
        g.globalAlpha = prev * (i === 1 ? 0.18 : 0.08);
        g.drawImage(body, -r - 2 - motion.dx * r * 0.45 * i, -r - 2 - motion.dy * r * 0.45 * i, size, size);
      }
      g.globalAlpha = prev;
    }
    g.save();
    g.rotate(t * 7);
    g.drawImage(body, -r - 2, -r - 2, size, size);
    g.restore();
    discSheen(g, r);
    // 회전 획
    for (let i = 0; i < 3; i++) {
      const a = t * 7 + (i / 3) * TAU;
      g.beginPath();
      g.arc(0, 0, r * 0.69, a - 0.8, a);
      paint(g, null, rgba('#ffffff', 0.5), 1.5);
    }
    dot(g, 0, 0, r * 0.13);
    paint(g, DARK, '#ffffff', 2);
  }
};

const circleGhosts = {
  like(g, r) {
    const s = r / 100;
    const move = (x, y) => g.moveTo(x * s, y * s);
    const curve = (a, b, c, d, e, f) => g.bezierCurveTo(a * s, b * s, c * s, d * s, e * s, f * s);
    const line = (x, y) => g.lineTo(x * s, y * s);
    move(-36, -2);
    curve(-20, -8, -12, -22, -6, -32);
    curve(0, -42, -4, -56, 0, -64);
    curve(5, -76, 24, -74, 24, -56);
    curve(24, -42, 18, -30, 14, -17);
    line(52, -17);
    curve(66, -17, 66, 1, 56, 1);
    curve(70, 2, 70, 20, 56, 19);
    curve(65, 21, 64, 38, 50, 37);
    curve(56, 40, 54, 56, 42, 56);
    curve(10, 60, -18, 50, -36, 48);
    g.closePath();
    g.rect(-66 * s, -10 * s, 22 * s, 68 * s);
  },

  disc(g, r) {
    for (const k of [0.83, 0.54, 0.13]) {
      g.moveTo(r * k, 0);
      g.arc(0, 0, r * k, 0, TAU);
    }
    const q = r * 0.66;
    g.moveTo(-q / 2, -q / 2);
    g.lineTo(q * 0.32, -q / 2);
    g.lineTo(q / 2, -q * 0.32);
    g.lineTo(q / 2, q / 2);
    g.lineTo(-q / 2, q / 2);
    g.closePath();
  }
};

export const isLineStyle = (s) => Object.hasOwn(lines, s);
export const isCircleStyle = (s) => Object.hasOwn(circles, s);

// 판정 경계: 선분에서 width/2 이내(양 끝은 둥글다)
export function capsulePath(g, len, width) {
  const h = width / 2;
  g.beginPath();
  g.moveTo(0, -h);
  g.lineTo(len, -h);
  g.arc(len, 0, h, -Math.PI / 2, Math.PI / 2);
  g.lineTo(0, h);
  g.arc(0, 0, h, Math.PI / 2, Math.PI * 1.5);
  g.closePath();
}

// 예고 위에 얹는 선 그림
export function ghostLine(g, style, len, width, color, k, motion, t = 0) {
  g.setLineDash([]);
  g.beginPath();
  ghosts[style](g, len, width, motion, t);
  paint(g, null, rgba(mix(color, '#ffffff', 0.6), 0.5 + k * 0.45), 1.6);
}

export function ghostCircle(g, style, r, color, k) {
  g.setLineDash([]);
  g.beginPath();
  circleGhosts[style](g, r);
  paint(g, null, rgba(mix(color, '#ffffff', 0.6), 0.5 + k * 0.45), 1.8);
  // 손이 위에서 내려오기 시작한다 (끝 위치 = 발동 첫 프레임)
  if (style === 'like' && k > 0.5) {
    const v = (k - 0.5) / 0.5;
    handShadow(g, r, v * 0.3);
    const prev = g.globalAlpha;
    g.globalAlpha = prev * (0.2 + 0.6 * v);
    hoverHand(g, r, 1.3 - 0.3 * v * v);
    g.globalAlpha = prev;
  }
}

// 움직임 잔상: 이미 지나온 쪽(판정 밖)에 옅게만 남긴다
function trail(g, len, w, P, u, motion) {
  const ramp = clamp(u * 4, 0, 1) * clamp((1 - u) * 5, 0, 1);
  if (ramp <= 0) return;
  const h = w / 2;
  if (motion.turn) {
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, len, -motion.turn * (i + 1) * 0.035, 0, motion.turn < 0);
      g.closePath();
      paint(g, rgba(P.c, 0.035 * ramp));
    }
    return;
  }
  if (!motion.side) return;
  const s = -motion.side;
  const far = s * (h + Math.min(60, w * 0.8));
  box(g, 0, Math.min(s * h, far), len, Math.abs(far - s * h));
  paint(g, vgrad(g, s * h, far, 0, rgba(P.c, 0.2 * ramp), 1, rgba(P.c, 0)));
  g.beginPath();
  const n = Math.min(12, Math.ceil(len / 90));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.2 + hash(i + 3) * 0.6) / n) * len;
    g.moveTo(x, s * (h + 2));
    g.lineTo(x, s * (h + Math.min(60, w * 0.8) * (0.4 + hash(i) * 0.6)));
  }
  paint(g, null, rgba(P.l, 0.22 * ramp), 1.5);
}

export function fireLine(g, style, len, width, color, t, u, alpha, motion) {
  const P = tones(color);
  if (motion) trail(g, len, width, P, u, motion);
  g.globalAlpha *= alpha;
  // 판정 폭: 옅은 바탕과 가는 경계선
  capsulePath(g, len, width);
  paint(g, rgba(color, 0.2));
  lines[style](g, len, width, P, t, u, motion);
  capsulePath(g, len, width);
  paint(g, null, rgba(P.l, 0.55), 1);
}

export function fireCircle(g, style, r, color, t, u, alpha, motion) {
  g.globalAlpha *= alpha;
  drawGlow(g, color, 0, 0, r * 1.4, 0.3);
  circles[style](g, r, tones(color), t, u, motion);
  dot(g, 0, 0, r);
  paint(g, null, rgba(mix(color, '#ffffff', 0.75), 0.8), 1.5);
}
