// 엔진의 전역 효과(감속, 탄 시간, 창 분할)를 한곳에서 원복하고 계산한다.

// 모든 종료 경로(보스 처치, 페이즈 전환, 구역 이동, 게임 종료)에서 호출한다.
export function restoreEffects(w) {
  w.timeScale = 1;
  w.bulletTime = 1;
  w.splitPreview = null;
  if (w.split) w.unsplit();
}

export const WORM_SLOW = 0.5;

// 매 프레임: 네트워크 구역에 웜이 있으면 모든 것이 느려진다. 디도스의 과부하(data.lag)도 여기서 반영.
export function updateTempo(w) {
  let scale = 1;
  if (w.zone === 'network' && w.enemies.some((e) => e.type === 'worm' && !e.dead)) scale = WORM_SLOW;
  else if (w.boss?.data.lag) scale = w.boss.data.lag;
  if (scale < 1 && !(w.timeScale < 1)) w.emit('sfx', { name: 'lag' });
  w.timeScale = scale;
}
