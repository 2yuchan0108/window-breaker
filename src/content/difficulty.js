// 난이도. 엔진은 playerHp, bombs 만 쓰고 나머지 배율은 콘텐츠가 적용한다.
export const DIFFICULTIES = {
  easy: { name: '쉬움', bulletSpeed: 0.8, density: 0.62, enemyHp: 0.75, playerHp: 7, bombs: 4, hunt: 3.1, lockTime: 0.92, heat: 0.4, flock: 7, flockGap: 0.55 },
  normal: { name: '보통', bulletSpeed: 0.95, density: 1, enemyHp: 1, playerHp: 5, bombs: 3, hunt: 1.55, lockTime: 0.92, heat: 0.52, flock: 11, flockGap: 0.43 },
  hard: { name: '어려움', bulletSpeed: 1.15, density: 1.5, enemyHp: 1.15, playerHp: 4, bombs: 2, hunt: 1.0, lockTime: 0.82, heat: 0.78, flock: 14, flockGap: 0.37 }
};
