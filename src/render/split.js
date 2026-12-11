// 창 분할 화면: 그려 놓은 게임 화면을 조각별로 gap/2 씩 밀어내고, 분할 전에는 점선으로 예고한다.
// split = {x, y, gap}: 선의 위치는 창 중심 기준 화면 좌표, 선이 없는 축은 null.
// main.js 의 unsplitPoint 가 이 이동의 반대 방향이므로 조준점은 실제 커서 위치에 보인다.
import { TAU, clamp } from '../core/shared.js';
import { makeCanvas, FONT_UI } from './util.js';
import { drawGlow } from './sprites.js';

const REACH = 18; // 엔진의 분할 판정 여유 (world.js SPLIT_PAD)

const has = (v) => typeof v === 'number' && Number.isFinite(v);

export const activeSplit = (split) => (split && (has(split.x) || has(split.y)) ? split : null);

// 한 축의 조각들: [원본 시작, 원본 끝, 밀리는 양]
function spans(line, size, gap) {
  if (!has(line)) return [[0, size, 0]];
  const at = clamp(size / 2 + line, 0, size);
  return [[0, at, -gap / 2], [at, size, gap / 2]];
}

// 갈라지기 전 좌표 (x, y) 가 화면에서 밀려난 양
export function pieceShift(split, x, y, W, H) {
  const s = activeSplit(split);
  if (!s) return { dx: 0, dy: 0 };
  const half = (s.gap ?? 56) / 2;
  return {
    dx: has(s.x) ? (x < W / 2 + s.x ? -half : half) : 0,
    dy: has(s.y) ? (y < H / 2 + s.y ? -half : half) : 0
  };
}

// 가장 넓은 조각 (보스 바나 배너를 띠에 잘리지 않게 놓는 자리)
export function largestPiece(split, W, H) {
  const s = activeSplit(split);
  if (!s) return { x: 0, y: 0, w: W, h: H };
  const gap = s.gap ?? 56;
  const pick = (line, size) => {
    if (!has(line)) return [0, size];
    const at = size / 2 + line;
    const before = at - gap / 2;
    const after = size - at - gap / 2;
    return before >= after ? [0, before] : [at + gap / 2, after];
  };
  const [x, w] = pick(s.x, W);
  const [y, h] = pick(s.y, H);
  return { x, y, w, h };
}

export function createSplitView() {
  let buffer = null;
  let key = '';
  let age = 0;

  function reset() {
    key = '';
    age = 0;
  }

  // 지금 캔버스에 그려진 것을 조각내어 다시 그린다
  function apply(ctx, canvas, split, dpr, W, H, dt) {
    const s = activeSplit(split);
    if (!s) {
      key = '';
      return;
    }
    const now = `${s.x},${s.y}`;
    if (now !== key) {
      key = now;
      age = 0;
    }
    age += dt;
    const gap = s.gap ?? 56;
    buffer ??= makeCanvas(1, 1);
    if (buffer.width !== canvas.width || buffer.height !== canvas.height) {
      buffer.width = canvas.width;
      buffer.height = canvas.height;
    }
    const g = buffer.getContext('2d');
    g.drawImage(canvas, 0, 0);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#01020a';
    ctx.fillRect(0, 0, W, H);
    for (const [x0, x1, dx] of spans(s.x, W, gap)) {
      for (const [y0, y1, dy] of spans(s.y, H, gap)) {
        if (x1 - x0 < 1 || y1 - y0 < 1) continue;
        ctx.drawImage(buffer, x0 * dpr, y0 * dpr, (x1 - x0) * dpr, (y1 - y0) * dpr, x0 + dx, y0 + dy, x1 - x0, y1 - y0);
      }
    }
    // 띠: 어둡게 비우고, 잘린 모서리에 창 테두리
    ctx.fillStyle = '#01020a';
    if (has(s.x)) ctx.fillRect(W / 2 + s.x - gap / 2, 0, gap, H);
    if (has(s.y)) ctx.fillRect(0, H / 2 + s.y - gap / 2, W, gap);
    // 갓 잘린 순간에는 모서리가 밝았다가 가라앉는다
    const fresh = Math.max(0, 1 - age / 0.6);
    ctx.strokeStyle = `rgba(150,225,255,${0.55 + fresh * 0.4})`;
    ctx.lineWidth = 1.5 + fresh * 2;
    ctx.beginPath();
    // 조각마다 띠와 맞닿은 변을 그린다 (dx < 0 이면 오른쪽 변이 안쪽)
    for (const [x0, x1, dx] of spans(s.x, W, gap)) {
      for (const [y0, y1, dy] of spans(s.y, H, gap)) {
        if (dx) {
          const x = (dx < 0 ? x1 : x0) + dx;
          ctx.moveTo(x, y0 + dy); ctx.lineTo(x, y1 + dy);
        }
        if (dy) {
          const y = (dy < 0 ? y1 : y0) + dy;
          ctx.moveTo(x0 + dx, y); ctx.lineTo(x1 + dx, y);
        }
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  // 점선 예고 (게임 화면 좌표에 그린다: 이미 갈라져 있으면 함께 잘린다)
  function preview(ctx, world, view, W, H, t) {
    const pv = world.splitPreview;
    if (!pv || (!has(pv.x) && !has(pv.y))) return;
    const warn = pv.warn > 0 ? pv.warn : 2;
    const k = clamp((pv.t ?? 0) / warn, 0, 1);
    const p = world.player;
    const px = view.cx + (p.x - view.camX);
    const py = view.cy + (p.y - view.camY);
    const gap = pv.gap ?? 56;
    const reach = gap / 2 + REACH;
    let caught = false;

    for (const [line, vertical] of [[pv.x, true], [pv.y, false]]) {
      if (!has(line)) continue;
      const at = (vertical ? W : H) / 2 + line;
      const inside = Math.abs((vertical ? px : py) - at) < reach;
      caught ||= inside;
      const color = inside ? '#ff5b6e' : '#ffd45e';
      // 잘리는 범위
      ctx.fillStyle = inside ? 'rgba(255,60,90,0.2)' : `rgba(255,200,80,${0.07 + k * 0.1})`;
      if (vertical) ctx.fillRect(at - reach, 0, reach * 2, H);
      else ctx.fillRect(0, at - reach, W, reach * 2);
      // 점선
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5 + k * 1.5;
      ctx.setLineDash([16, 11]);
      ctx.lineDashOffset = -t * 30;
      ctx.beginPath();
      if (vertical) { ctx.moveTo(at, 0); ctx.lineTo(at, H); }
      else { ctx.moveTo(0, at); ctx.lineTo(W, at); }
      ctx.stroke();
      ctx.setLineDash([]);
      // 선을 따라 내려오는 가위: 닿는 순간이 분할
      const sx = vertical ? at : k * W;
      const sy = vertical ? k * H : at;
      drawGlow(ctx, color, sx, sy, 26, 0.7);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(vertical ? Math.PI / 2 : 0);
      const open = 0.25 + Math.abs(Math.sin(t * 7)) * 0.25;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.rotate(side * open);
        ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(15, 0); ctx.stroke();
        ctx.beginPath(); ctx.arc(-9, 0, 5, 0, TAU); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
    if (caught) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 14px ${FONT_UI}`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText('선에서 벗어나!', px, py - 50);
      ctx.fillStyle = '#ffd0d6';
      ctx.fillText('선에서 벗어나!', px, py - 50);
    }
  }

  return { reset, apply, preview };
}
