// 7세그먼트 숫자의 모양(HI-SCORE 의 공격이자 그림). DOM 없이 도는 순수 함수.
//   a 위, b 오른쪽 위, c 오른쪽 아래, d 아래, e 왼쪽 아래, f 왼쪽 위, g 가운데
export const SEGMENTS = {
  0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc',
  5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg'
};

// 획 이름 → 두 끝점(숫자 상자의 왼쪽 위가 (x0,y0), 크기 W×H). inset: 획 사이를 띄우는 길이
export function strokeOf(name, x0, y0, W, H, inset = 0) {
  const x1 = x0 + W;
  const y1 = y0 + H;
  const ym = y0 + H / 2;
  switch (name) {
    case 'a': return { x1: x0 + inset, y1: y0, x2: x1 - inset, y2: y0 };
    case 'g': return { x1: x0 + inset, y1: ym, x2: x1 - inset, y2: ym };
    case 'd': return { x1: x0 + inset, y1: y1, x2: x1 - inset, y2: y1 };
    case 'b': return { x1: x1, y1: y0 + inset, x2: x1, y2: ym - inset };
    case 'c': return { x1: x1, y1: ym + inset, x2: x1, y2: y1 - inset };
    case 'f': return { x1: x0, y1: y0 + inset, x2: x0, y2: ym - inset };
    case 'e': return { x1: x0, y1: ym + inset, x2: x0, y2: y1 - inset };
    default: throw new Error(`알 수 없는 획: ${name}`);
  }
}

// 숫자 하나가 켜는 획들(중심 cx,cy 기준)
export function digitStrokes(digit, cx, cy, W, H, inset = 0) {
  return [...SEGMENTS[digit]].map((name) => ({ name, ...strokeOf(name, cx - W / 2, cy - H / 2, W, H, inset) }));
}
