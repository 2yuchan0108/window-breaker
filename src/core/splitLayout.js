// 창 분열의 화면 배치. 게임은 원래 크기(logical)의 한 화면으로 계산·렌더하고,
// 그것을 점선대로 잘라 조각마다 따로 떨어진 "창"으로 stage(커진 게임 창) 위에 놓는다.
const SPREAD_X = 300; // 좌우 조각이 벌어지는 거리
const SPREAD_Y = 130; // 위아래
const STAGGER = 36;   // 좌우로만 나뉠 때 서로 어긋나 보이게

const ease = (k) => 1 - (1 - k) * (1 - k) * (1 - k);

// split = {x|null, y|null} (게임 화면 중심 기준), progress 0(붙어 있음)~1(다 벌어짐)
export function splitLayout(split, logicalW, logicalH, stageW, stageH, progress = 1) {
  const k = ease(Math.max(0, Math.min(1, progress)));
  const cols = split.x === null || split.x === undefined ? [[0, logicalW]]
    : [[0, logicalW / 2 + split.x], [logicalW / 2 + split.x, logicalW / 2 - split.x]];
  const rows = split.y === null || split.y === undefined ? [[0, logicalH]]
    : [[0, logicalH / 2 + split.y], [logicalH / 2 + split.y, logicalH / 2 - split.y]];
  const spreadX = cols.length > 1 ? Math.max(40, Math.min(SPREAD_X, stageW * 0.28)) : 0;
  const spreadY = rows.length > 1 ? Math.max(30, Math.min(SPREAD_Y, stageH * 0.18)) : 0;
  const stagger = cols.length > 1 && rows.length === 1 ? STAGGER : 0;
  const scale = Math.min(1, (stageW - spreadX) / logicalW, (stageH - spreadY - stagger * 2) / logicalH);
  // 벌어지기 시작할 때는 원래 크기에서 부드럽게 줄어든다
  const s = 1 + (Math.min(scale, 1) - 1) * k;

  const pieces = [];
  cols.forEach(([sx, sw], i) => {
    rows.forEach(([sy, sh], j) => {
      const side = cols.length > 1 ? (i ? 1 : -1) : 0;
      const level = rows.length > 1 ? (j ? 1 : -1) : 0;
      pieces.push({
        src: { x: sx, y: sy, w: sw, h: sh },
        dst: {
          x: stageW / 2 + (sx - logicalW / 2) * s + side * (spreadX / 2) * k,
          y: stageH / 2 + (sy - logicalH / 2) * s + (level * (spreadY / 2) + side * stagger) * k,
          w: sw * s,
          h: sh * s
        }
      });
    });
  });
  return { logicalW, logicalH, stageW, stageH, scale: s, pieces };
}

// stage 좌표 → 원래 화면 좌표. 조각 사이를 가리키면 가장 가까운 조각의 가장자리로.
export function stageToLogical(layout, x, y) {
  let best = null;
  let bestDistance = Infinity;
  for (const { src, dst } of layout.pieces) {
    const cx = Math.max(dst.x, Math.min(dst.x + dst.w, x));
    const cy = Math.max(dst.y, Math.min(dst.y + dst.h, y));
    const distance = Math.hypot(x - cx, y - cy);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { x: src.x + (cx - dst.x) / layout.scale, y: src.y + (cy - dst.y) / layout.scale };
    }
  }
  return best;
}
