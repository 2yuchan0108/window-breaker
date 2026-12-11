// 창 분할: 가운데 띠를 도려낸 창 모양(BrowserWindow.setShape 에 넘길 사각형들)을 만든다.
'use strict';

// 한 축에서 도려낼 구간 [a, b]. line = 창 중심 기준 논리 px (null 이면 나누지 않음)
function hole(size, zoom, line, gap) {
  if (line === null) return null;
  const center = size / 2 + line * zoom;
  const half = (gap * zoom) / 2;
  const a = Math.min(size, Math.max(0, Math.round(center - half)));
  const b = Math.min(size, Math.max(0, Math.round(center + half)));
  return b > a ? [a, b] : null;
}

// 한 축에서 남는 구간들
const spans = (size, cut) =>
  (cut ? [[0, cut[0]], [cut[1], size]] : [[0, size]]).filter(([from, to]) => to > from);

const holes = (width, height, zoom, split) =>
  split && split.gap > 0
    ? [hole(width, zoom, split.x, split.gap), hole(height, zoom, split.y, split.gap)]
    : [null, null];

/** 창 크기(DIP)에 맞는 조각 사각형 목록. 분할이 없으면 [] (= 원래의 네모난 창) */
function shapeRects(width, height, zoom, split) {
  const [cx, cy] = holes(width, height, zoom, split);
  if (!cx && !cy) return [];
  const rects = [];
  for (const [top, bottom] of spans(height, cy)) {
    for (const [left, right] of spans(width, cx)) {
      rects.push({ x: left, y: top, width: right - left, height: bottom - top });
    }
  }
  return rects;
}

/** 도려낸 띠(구멍) 사각형 목록. 창 좌상단 기준 DIP */
function shapeBands(width, height, zoom, split) {
  const [cx, cy] = holes(width, height, zoom, split);
  const bands = [];
  if (cx) bands.push({ x: cx[0], y: 0, width: cx[1] - cx[0], height });
  if (cy) bands.push({ x: 0, y: cy[0], width, height: cy[1] - cy[0] });
  return bands;
}

module.exports = { shapeRects, shapeBands };
