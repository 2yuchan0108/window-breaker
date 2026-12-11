// 창 분열: 게임 창을 커다란 stage 로 키우고 조각 자리에만 창 모양(setShape)을 남긴다.
// layout = {stageW, stageH, pieces:[{x,y,w,h}]} (stage 좌표, 논리 px). stage 는 창 콘텐츠 중앙에 놓인다.
'use strict';

const { pixelStep } = require('./windowMotion.cjs');

const clamp = (v, a, b) => (v < a ? a : v > b ? Math.max(a, b) : v);

/** 분열 전 창(before)의 중심을 지키되 작업 영역 안에 놓는 stage 창의 bounds (DIP) */
function stageBounds(layout, before, wa, zoom, scale = 1) {
  const step = pixelStep(scale);
  const snap = (v) => Math.round(v / step) * step;
  const width = Math.min(wa.width, snap(layout.stageW * zoom));
  const height = Math.min(wa.height, snap(layout.stageH * zoom));
  const place = (center, size, start, room) => {
    const local = clamp(center - size / 2 - start, 0, room);
    const snapped = snap(local);
    return Math.round(start + (snapped > room ? snapped - step : snapped));
  };
  return {
    x: place(before.x + before.width / 2, width, wa.x, wa.width - width),
    y: place(before.y + before.height / 2, height, wa.y, wa.height - height),
    width,
    height
  };
}

/** 창 크기(DIP)에 맞춘 조각 사각형들 */
function pieceRects(width, height, zoom, layout) {
  const ox = (width - layout.stageW * zoom) / 2;
  const oy = (height - layout.stageH * zoom) / 2;
  const rects = [];
  for (const p of layout.pieces) {
    const left = clamp(Math.floor(ox + p.x * zoom), 0, width);
    const top = clamp(Math.floor(oy + p.y * zoom), 0, height);
    const right = clamp(Math.ceil(ox + (p.x + p.w) * zoom), 0, width);
    const bottom = clamp(Math.ceil(oy + (p.y + p.h) * zoom), 0, height);
    if (right > left && bottom > top) rects.push({ x: left, y: top, width: right - left, height: bottom - top });
  }
  return rects;
}

/** 창에서 조각을 뺀 나머지(바탕화면이 보이는 곳)를 사각형들로 */
function holeRects(width, height, pieces) {
  const edges = (from, size, max) =>
    [...new Set([0, max, ...pieces.flatMap((r) => [r[from], r[from] + r[size]])])]
      .filter((v) => v >= 0 && v <= max)
      .sort((a, b) => a - b);
  const xs = edges('x', 'width', width);
  const ys = edges('y', 'height', height);
  const holes = [];
  for (let j = 0; j + 1 < ys.length; j++) {
    let run = null; // 같은 줄에서 이어지는 빈 칸은 합친다
    for (let i = 0; i + 1 < xs.length; i++) {
      const covered = pieces.some((r) =>
        xs[i] >= r.x && xs[i + 1] <= r.x + r.width && ys[j] >= r.y && ys[j + 1] <= r.y + r.height);
      if (covered) run = null;
      else if (run) run.width = xs[i + 1] - run.x;
      else holes.push((run = { x: xs[i], y: ys[j], width: xs[i + 1] - xs[i], height: ys[j + 1] - ys[j] }));
    }
  }
  return holes;
}

module.exports = { stageBounds, pieceRects, holeRects };
