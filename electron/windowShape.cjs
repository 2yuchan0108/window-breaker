// 창 분열: 게임 창을 커다란 stage 로 키운다. 조각 밖은 화면 쪽에서 투명하게 비운다.
// layout = {stageW, stageH, …} (논리 px)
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

module.exports = { stageBounds };
