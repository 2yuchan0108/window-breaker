// 창 분열: 원래 크기(logical)로 그린 화면을 조각내어, 조각마다 제목 줄과 테두리를 가진
// 별개의 창처럼 stage(커진 게임 창)에 놓는다. 배치는 core/splitLayout.js 가 정하고
// main.js 가 world.splitView 로 알려 준다. world.split = {x, y} 는 logical 화면의 분할선.
import { TAU, clamp } from '../core/shared.js';
import { FONT_UI, makeCanvas } from './util.js';
import { drawGlow } from './sprites.js';

const BAR = 20;       // 조각 창의 제목 줄 (창 모양 밖은 잘리므로 조각 안에 그린다)
const REACH = 46;     // 엔진의 분할 판정 폭: 선에서 gap/2 + 18

const has = (v) => typeof v === 'number' && Number.isFinite(v);

// 가장 넓은 조각 (보스 바나 배너를 분할선에 잘리지 않게 놓는 자리, logical 좌표)
export function largestPiece(split, W, H) {
  const pick = (line, size) => {
    if (!has(line)) return [0, size];
    const at = clamp(size / 2 + line, 0, size);
    return at >= size - at ? [0, at] : [at, size - at];
  };
  const [x, w] = pick(split?.x, W);
  const [y, h] = pick(split?.y, H);
  return { x, y, w, h };
}

export function createSplitFx() {
  let buffer = null;
  let last = null; // 마지막 분열 배치: 커진 창이 원래대로 돌아오는 동안 쓴다

  function reset() {
    last = null;
  }

  // 이번 프레임을 조각내어 그려야 하면 배치를 돌려준다. W, H = 실제 캔버스(창) 크기
  function layoutFor(world, W, H) {
    const view = world.splitView;
    if (view?.pieces?.length) {
      last = view;
      return view;
    }
    if (last && last.stageW > last.logicalW + 2 && W >= last.stageW - 2) {
      const { logicalW: w, logicalH: h, stageW, stageH } = last;
      return {
        logicalW: w, logicalH: h, stageW, stageH, scale: 1, restoring: true,
        pieces: [{ src: { x: 0, y: 0, w, h }, dst: { x: (stageW - w) / 2, y: (stageH - h) / 2, w, h } }]
      };
    }
    last = null;
    return null;
  }

  // logical 크기의 따로 그릴 화면
  function target(layout, dpr) {
    buffer ??= makeCanvas(1, 1);
    const w = Math.max(1, Math.round(layout.logicalW * dpr));
    const h = Math.max(1, Math.round(layout.logicalH * dpr));
    if (buffer.width !== w || buffer.height !== h) {
      buffer.width = w;
      buffer.height = h;
    }
    return { canvas: buffer, ctx: buffer.getContext('2d', { alpha: false }) };
  }

  function buttons(ctx, right, y) {
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = '#cfe8ff';
    ctx.beginPath();
    ctx.moveTo(right - 52, y + 3); ctx.lineTo(right - 44, y + 3);
    ctx.rect(right - 33, y - 4, 8, 8);
    ctx.moveTo(right - 14, y - 4); ctx.lineTo(right - 6, y + 4);
    ctx.moveTo(right - 6, y - 4); ctx.lineTo(right - 14, y + 4);
    ctx.stroke();
  }

  // W, H = 실제 캔버스 크기. active = 플레이어가 있는 logical 좌표
  function compose(ctx, layout, dpr, W, H, active) {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);
    ctx.translate((W - layout.stageW) / 2, (H - layout.stageH) / 2);
    layout.pieces.forEach(({ src, dst }, i) => {
      if (src.w < 1 || src.h < 1) return;
      ctx.drawImage(buffer, src.x * dpr, src.y * dpr, src.w * dpr, src.h * dpr, dst.x, dst.y, dst.w, dst.h);
      if (layout.restoring) return;
      const mine = active.x >= src.x && active.x < src.x + src.w && active.y >= src.y && active.y < src.y + src.h;
      const bar = Math.min(BAR, dst.h / 4);
      // 제목 줄
      ctx.fillStyle = mine ? 'rgba(22,62,112,0.94)' : 'rgba(24,26,50,0.92)';
      ctx.fillRect(dst.x, dst.y, dst.w, bar);
      ctx.fillStyle = mine ? '#6ff4ff' : '#8b87c0';
      ctx.fillRect(dst.x + 8, dst.y + bar / 2 - 4, 8, 8);
      ctx.fillStyle = '#0a1024';
      ctx.fillRect(dst.x + 9.5, dst.y + bar / 2 - 1, 5, 3.5);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `700 11px ${FONT_UI}`;
      ctx.fillStyle = mine ? '#ffffff' : '#c3c1e0';
      const room = dst.w - 84;
      if (room > 30) ctx.fillText(`WINDOW BREAKER (${i + 1})${mine ? ' · 나' : ''}`, dst.x + 22, dst.y + bar / 2 + 0.5, room);
      if (dst.w > 100) buttons(ctx, dst.x + dst.w, dst.y + bar / 2);
      // 테두리: 내가 있는 창은 활성 창처럼 밝게
      ctx.strokeStyle = mine ? '#6ff4ff' : '#6f6aa8';
      ctx.lineWidth = 2;
      ctx.strokeRect(dst.x + 1, dst.y + 1, dst.w - 2, dst.h - 2);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillRect(dst.x, dst.y + bar, dst.w, 1);
    });
    ctx.restore();
  }

  // 점선 예고 (logical 화면에 그린다: 이미 갈라져 있으면 함께 잘린다)
  function preview(ctx, world, view, W, H, t) {
    const pv = world.splitPreview;
    if (!pv || (!has(pv.x) && !has(pv.y))) return;
    const warn = pv.warn > 0 ? pv.warn : 2;
    const k = clamp((pv.t ?? 0) / warn, 0, 1);
    const p = world.player;
    const px = view.cx + (p.x - view.camX);
    const py = view.cy + (p.y - view.camY);
    let caught = false;

    for (const [line, vertical] of [[pv.x, true], [pv.y, false]]) {
      if (!has(line)) continue;
      const at = (vertical ? W : H) / 2 + line;
      const inside = Math.abs((vertical ? px : py) - at) < REACH;
      caught ||= inside;
      const color = inside ? '#ff5b6e' : '#ffd45e';
      // 잘리는 범위
      ctx.fillStyle = inside ? 'rgba(255,60,90,0.2)' : `rgba(255,200,80,${0.07 + k * 0.1})`;
      if (vertical) ctx.fillRect(at - REACH, 0, REACH * 2, H);
      else ctx.fillRect(0, at - REACH, W, REACH * 2);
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

  return { reset, layoutFor, target, compose, preview };
}
