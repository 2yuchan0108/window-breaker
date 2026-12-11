// 제너레이터 기반 타임라인. yield 숫자 = 그만큼 대기(초), yield 함수(dt) = 참이 될 때까지 대기.
export function createScript(gen) {
  let wait = 0;
  let cond = null;
  let done = false;
  return {
    get done() { return done; },
    update(dt) {
      if (done) return;
      if (cond) {
        if (!cond(dt)) return;
        cond = null;
        wait = 0;
      } else {
        wait -= dt;
      }
      while (wait <= 1e-9) {
        const r = gen.next();
        if (r.done) { done = true; return; }
        if (typeof r.value === 'function') { cond = r.value; return; }
        if (!(r.value > 0)) return; // yield 0 → 다음 프레임
        wait += r.value;
      }
    }
  };
}
