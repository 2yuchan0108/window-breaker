// 미리 렌더한 글로우/탄 스프라이트 캐시. 프레임마다 shadowBlur·그라데이션을 만들지 않기 위함.
import { TAU } from '../core/shared.js';
import { makeCanvas, rgba, mix, polyPath } from './util.js';

const glowCache = new Map();

// 부드러운 원형 광원 (64px)
export function glowSprite(color) {
  let c = glowCache.get(color);
  if (c) return c;
  c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, rgba(color, 1));
  grad.addColorStop(0.28, rgba(color, 0.6));
  grad.addColorStop(0.62, rgba(color, 0.16));
  grad.addColorStop(1, rgba(color, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  if (glowCache.size > 200) glowCache.clear();
  glowCache.set(color, c);
  return c;
}

export function drawGlow(ctx, color, x, y, r, alpha = 1) {
  if (alpha <= 0.01 || r <= 0.3) return;
  const prev = ctx.globalAlpha;
  ctx.globalAlpha = prev * Math.min(1, alpha);
  ctx.drawImage(glowSprite(color), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = prev;
}

// 탄 본체 반지름 = BODY px, 캔버스 반폭 = BODY * 2 (바깥은 글로우)
const BODY = 24;
export const SIZE = BODY * 4;

let lean = false; // 탄이 아주 많을 때 쓰는, 바깥 광원 없는 판

function halo(g, color, cx, cy, r, a) {
  if (lean) return;
  const grad = g.createRadialGradient(cx, cy, r * 0.35, cx, cy, r);
  grad.addColorStop(0, rgba(color, a));
  grad.addColorStop(1, rgba(color, 0));
  g.fillStyle = grad;
  g.beginPath();
  g.arc(cx, cy, r, 0, TAU);
  g.fill();
}

function disc(g, r, fill) {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.fill();
}

const painters = {
  orb(g, color) {
    halo(g, color, 0, 0, BODY * 2, 0.7);
    disc(g, BODY * 1.08, 'rgba(10,4,20,0.85)');
    disc(g, BODY * 0.95, color);
    disc(g, BODY * 0.58, mix(color, '#ffffff', 0.7));
    disc(g, BODY * 0.34, '#ffffff');
  },
  ring(g, color) {
    halo(g, color, 0, 0, BODY * 1.9, 0.45);
    g.lineWidth = BODY * 0.52;
    g.strokeStyle = 'rgba(10,4,20,0.85)';
    g.beginPath(); g.arc(0, 0, BODY * 0.82, 0, TAU); g.stroke();
    g.lineWidth = BODY * 0.36;
    g.strokeStyle = color;
    g.beginPath(); g.arc(0, 0, BODY * 0.82, 0, TAU); g.stroke();
    g.lineWidth = BODY * 0.13;
    g.strokeStyle = '#ffffff';
    g.beginPath(); g.arc(0, 0, BODY * 0.82, 0, TAU); g.stroke();
    disc(g, BODY * 0.16, mix(color, '#ffffff', 0.5));
  },
  big(g, color) {
    halo(g, color, 0, 0, BODY * 1.95, 0.75);
    disc(g, BODY * 1.05, 'rgba(10,4,20,0.8)');
    disc(g, BODY * 0.96, color);
    disc(g, BODY * 0.72, mix(color, '#000000', 0.45));
    g.strokeStyle = mix(color, '#ffffff', 0.65);
    g.lineWidth = BODY * 0.11;
    g.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      g.beginPath(); g.arc(0, 0, BODY * 0.55, a, a + 1.25); g.stroke();
    }
    disc(g, BODY * 0.3, '#ffffff');
  },
  mine(g, color) {
    halo(g, color, 0, 0, BODY * 1.9, 0.5);
    g.fillStyle = color;
    for (let i = 0; i < 8; i++) {
      g.save();
      g.rotate((i / 8) * TAU);
      g.beginPath();
      g.moveTo(BODY * 0.6, -BODY * 0.2);
      g.lineTo(BODY * 1.35, 0);
      g.lineTo(BODY * 0.6, BODY * 0.2);
      g.fill();
      g.restore();
    }
    disc(g, BODY * 0.82, '#1a0d24');
    g.lineWidth = BODY * 0.16;
    g.strokeStyle = color;
    g.beginPath(); g.arc(0, 0, BODY * 0.78, 0, TAU); g.stroke();
    disc(g, BODY * 0.36, mix(color, '#ffffff', 0.4));
    disc(g, BODY * 0.17, '#ffffff');
  },
  star(g, color) {
    halo(g, color, 0, 0, BODY * 1.9, 0.6);
    const star = (outer, inner) => {
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i / 10) * TAU;
        const r = i % 2 ? inner : outer;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
    };
    star(BODY * 1.4, BODY * 0.62);
    g.fillStyle = color; g.fill();
    g.lineWidth = BODY * 0.1; g.strokeStyle = 'rgba(10,4,20,0.8)'; g.stroke();
    star(BODY * 0.8, BODY * 0.38);
    g.fillStyle = '#ffffff'; g.fill();
  },
  shard(g, color) {
    halo(g, color, 0, 0, BODY * 1.8, 0.5);
    const tri = (r) => polyPath(g, 3, r, -Math.PI / 2);
    tri(BODY * 1.4);
    g.fillStyle = color; g.fill();
    g.lineWidth = BODY * 0.12; g.strokeStyle = 'rgba(10,4,20,0.8)'; g.stroke();
    tri(BODY * 0.68);
    g.fillStyle = mix(color, '#ffffff', 0.75); g.fill();
  },
  // 디스플레이 구역의 네모 탄: 어두운 칸 + 색 테두리 + 밝은 속
  pixel(g, color) {
    halo(g, color, 0, 0, BODY * 1.8, 0.55);
    const sq = (h) => { g.beginPath(); g.rect(-h, -h, h * 2, h * 2); };
    sq(BODY * 1.02);
    g.fillStyle = 'rgba(10,4,20,0.85)'; g.fill();
    sq(BODY * 0.92);
    g.fillStyle = color; g.fill();
    sq(BODY * 0.56);
    g.fillStyle = mix(color, '#ffffff', 0.7); g.fill();
    sq(BODY * 0.26);
    g.fillStyle = '#ffffff'; g.fill();
  },
  // 아케이드의 동전 탄: 톱니 테두리의 금화
  coin(g, color) {
    halo(g, color, 0, 0, BODY * 1.8, 0.55);
    const disc2 = (r, fill) => { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fillStyle = fill; g.fill(); };
    disc2(BODY * 1.1, 'rgba(10,4,20,0.85)');
    disc2(BODY * 0.98, color);
    disc2(BODY * 0.66, mix(color, '#05030a', 0.55));
    g.strokeStyle = mix(color, '#ffffff', 0.7); g.lineWidth = BODY * 0.12;
    g.beginPath(); g.arc(0, 0, BODY * 0.66, 0, TAU); g.stroke();
    g.fillStyle = '#ffffff'; g.fillRect(-BODY * 0.07, -BODY * 0.34, BODY * 0.14, BODY * 0.68);
  },
  // 뼈: 길이 방향 = +x. 양 끝이 둥근 마디 둘
  bone(g, color) {
    halo(g, color, 0, 0, BODY * 1.6, 0.4);
    const L = BODY * 1.5;
    const k = BODY * 0.5;
    g.beginPath();
    g.rect(-L, -k * 0.38, L * 2, k * 0.76);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { g.moveTo(sx * L + k * 0.6, sy * k * 0.62); g.arc(sx * L, sy * k * 0.62, k * 0.6, 0, TAU); }
    g.fillStyle = color; g.fill();
    g.lineWidth = 3; g.strokeStyle = 'rgba(10,4,20,0.8)'; g.stroke();
    g.fillStyle = mix(color, '#ffffff', 0.7);
    g.fillRect(-L * 0.8, -k * 0.12, L * 1.6, k * 0.24);
  },
  // 길이 방향 = +x
  needle(g, color) {
    g.save();
    g.scale(1.9, 0.75);
    halo(g, color, 0, 0, BODY * 1.05, 0.7);
    g.restore();
    const blade = (len, wid) => {
      g.beginPath();
      g.moveTo(len, 0);
      g.quadraticCurveTo(len * 0.15, wid, -len, 0);
      g.quadraticCurveTo(len * 0.15, -wid, len, 0);
      g.closePath();
    };
    blade(BODY * 1.9, BODY * 0.95);
    g.fillStyle = color; g.fill();
    g.lineWidth = 3; g.strokeStyle = 'rgba(10,4,20,0.8)'; g.stroke();
    blade(BODY * 1.35, BODY * 0.4);
    g.fillStyle = '#ffffff'; g.fill();
  }
};

// 모든 탄 그림을 한 장(아틀라스)에 모은다. 원본이 같으면 drawImage 가 묶여 GPU 비용이 크게 준다.
const COLS = 10;
const CELL = SIZE + 4;
const cells = new Map(); // color → { kind: cell }
let count = 0;
let atlas = null;
let atlasCtx = null;

export const bulletAtlas = () => atlas;

// 아틀라스 안에서의 위치 {x, y} (크기는 SIZE×SIZE). slim 은 광원 없는 판.
export function bulletSprite(kind, color, slim = false) {
  const slot = slim ? kind + '~' : kind;
  let byKind = cells.get(color);
  let cell = byKind?.[slot];
  if (cell) return cell;
  if (!atlas) {
    atlas = makeCanvas(COLS * CELL, COLS * CELL);
    atlasCtx = atlas.getContext('2d');
  }
  if (count >= COLS * COLS) {
    cells.clear();
    byKind = undefined;
    count = 0;
    atlasCtx.clearRect(0, 0, atlas.width, atlas.height);
  }
  if (!byKind) cells.set(color, (byKind = {}));
  cell = { x: (count % COLS) * CELL + 2, y: Math.floor(count / COLS) * CELL + 2 };
  count++;
  const g = atlasCtx;
  g.save();
  g.beginPath();
  g.rect(cell.x, cell.y, SIZE, SIZE);
  g.clip();
  g.translate(cell.x + SIZE / 2, cell.y + SIZE / 2);
  lean = slim;
  (painters[kind] ?? painters.orb)(g, color);
  lean = false;
  g.restore();
  byKind[slot] = cell;
  return cell;
}
