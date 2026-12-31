// 스테이지 5 보스 3종(CRANE, BEAT, HI-SCORE)이 함께 쓰는 도구.
import { createScript } from '../script.js';
import { pressure, fierce, pace } from '../patterns.js';

// 모든 보스 공통 층. 고유 공격이 주인공이므로 드문드문(COMMON_SPACING).
export const layers = (color, { aim = 2.2, hunt = 0.7 } = {}) => [
  pressure({ cycle: aim, color }),
  fierce(['cage', 'snipe', 'cut'], { every: hunt, delay: 2.5 })
];

// 공격을 하나씩 차례로 (큰 위협끼리 겹쳐 갇히지 않게)
export const conductor = (attacks, { delay = 1.6, rest = 0.6 } = {}) => function* (w, e) {
  yield delay;
  for (let k = e.phase ?? 0; ; k++) {
    yield* attacks[k % attacks.length](w, e);
    yield pace(w, rest);
  }
};

// main 이 끝날 때까지 side 를 함께 돌린다
export function* together(main, side) {
  const a = createScript(main);
  const b = side && createScript(side);
  yield (dt) => {
    a.update(dt);
    if (!a.done) b?.update(dt);
    return a.done;
  };
}
