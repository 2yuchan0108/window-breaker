// 터미널 최종 보스: 시스템 핵(KERNEL). 깨지 않은 두 구역(w.finalAbsorb)의 능력을 흡수한다.
// 1단계에서는 틀만 있다(기본 공격 1페이즈). 능력 모듈과 융합 페이즈는 docs/TERMINAL.md §8 순서로 붙인다.
import { createBoss } from '../boss.js';
import { calmPose } from '../enemies.js';
import { pressureLoop, huntLoop, heated } from '../patterns.js';

const COLOR = '#e8f1ff';
const source = (e) => () => ({ x: e.x, y: e.y, z: Math.max(e.z, 750) });
const press = (opt) => (w, e) => pressureLoop(w, source(e), opt);
const hunt = (types, { every, delay }) => (w, e) => huntLoop(w, source(e), types, { every: heated(w, every), delay });

export const kernel = calmPose(createBoss({
  name: 'KERNEL',
  title: '시스템의 핵',
  sprite: 'boss_root', // 임시: 전용 그림은 3단계에서
  color: COLOR,
  r: 120,
  score: 100000,
  phases: [
    {
      name: '부팅 「BOOT」', hint: '남은 구역을 먹고 자란다', hp: 900, time: 50,
      scripts: [press({ cycle: 1.0, color: COLOR }), hunt(['cage', 'snipe', 'cut', 'pincer'], { every: 0.6, delay: 2 })]
    }
  ]
}));
