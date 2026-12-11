// 중간 저장 알림. 저장/불러오기와 점수·파워·폭탄 복원은 main.js 가 한다.
export function saveCheckpoint(w, data) {
  w.emit('checkpoint', data);
  w.emit('banner', { title: '중간 저장', subtitle: data.label, duration: 1.8, style: 'spell' });
}
