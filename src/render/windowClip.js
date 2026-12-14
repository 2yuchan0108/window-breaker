// 창 분열·지우기: 창 모양을 OS 에서 잘라내지(setShape) 않고, 조각 밖을 투명하게만 만든다.
// 잘라낸 자리는 게임 창이 마우스 이동을 못 받아서, 잠근 커서를 가운데로 되돌리는 동작이 멈춘다.
// 그러면 커서가 창 밖으로 나가 뒤의 앱을 눌러 일시정지됐다.

/**
 * layout = {stageW, stageH, pieces:[{dst:{x,y,w,h}}]} (stage 좌표). stage 는 화면 가운데에 놓인다.
 * 반환: CSS clip-path 값. 자를 것이 없으면 ''.
 */
export function clipPathFor(layout, viewW, viewH) {
  if (!layout?.pieces?.length) return '';
  const ox = (viewW - layout.stageW) / 2;
  const oy = (viewH - layout.stageH) / 2;
  const boxes = layout.pieces.map(({ dst }) => {
    // 조각의 테두리가 잘리지 않게 바깥쪽 정수로
    const x = Math.floor(ox + dst.x);
    const y = Math.floor(oy + dst.y);
    const right = Math.ceil(ox + dst.x + dst.w);
    const bottom = Math.ceil(oy + dst.y + dst.h);
    return `M${x} ${y}H${right}V${bottom}H${x}Z`;
  });
  return `path("${boxes.join('')}")`;
}
