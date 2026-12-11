// 지워진 영역을 뺀 나머지를 창 모양(조각 배치)으로 만든다. 창 분열과 같은 형식이라 창 코드가 그대로 처리한다.
// erased: [{x,y,w,h}] (화면 중심 기준 좌상단), 반환: splitLayout 과 같은 {logicalW,logicalH,stageW,stageH,scale,pieces}
export function erasedLayout(erased, width, height) {
  let rects = [{ x: 0, y: 0, w: width, h: height }];
  for (const e of erased) {
    const hole = { x: Math.round(width / 2 + e.x), y: Math.round(height / 2 + e.y), w: Math.round(e.w), h: Math.round(e.h) };
    const next = [];
    for (const r of rects) {
      const x0 = Math.max(r.x, hole.x);
      const y0 = Math.max(r.y, hole.y);
      const x1 = Math.min(r.x + r.w, hole.x + hole.w);
      const y1 = Math.min(r.y + r.h, hole.y + hole.h);
      if (x0 >= x1 || y0 >= y1) {
        next.push(r);
        continue;
      }
      if (y0 > r.y) next.push({ x: r.x, y: r.y, w: r.w, h: y0 - r.y });
      if (y1 < r.y + r.h) next.push({ x: r.x, y: y1, w: r.w, h: r.y + r.h - y1 });
      if (x0 > r.x) next.push({ x: r.x, y: y0, w: x0 - r.x, h: y1 - y0 });
      if (x1 < r.x + r.w) next.push({ x: x1, y: y0, w: r.x + r.w - x1, h: y1 - y0 });
    }
    rects = next;
  }
  return {
    logicalW: width, logicalH: height, stageW: width, stageH: height, scale: 1,
    pieces: rects.map((r) => ({ src: { ...r }, dst: { ...r } }))
  };
}
