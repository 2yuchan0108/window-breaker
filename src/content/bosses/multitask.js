// 네트워크 첫 보스: 멀티태스크. 게임 창을 점선대로 잘라 여러 개의 창으로 분열시킨다.
// 조각(창)마다 다른 "작업"이 동시에 돌아가고, 분열 중에도 내 조각 안에서 피할 수 있어야 한다.
import { VIEW, clamp } from '../../core/shared.js';
import { createBoss, windowCmd, calmWindow } from '../boss.js';
import { spawnPackets, spawnFiber, flock } from '../network.js';
import { pace, amount, aimed, ring, zone, beam, shot, pressure, hunter, fierce, ZONERS, gated } from '../patterns.js';

export const SPLIT_GAP = 56;
export const SPLIT_WARN = 2;
const PAD = 18; // 엔진의 조각 안쪽 여백
const COLOR = '#feca57';

// z=0 의 화면 좌표 = 월드 좌표 * SCREEN (카메라가 플레이어를 따라가는 만큼)
const SCREEN = 1 - VIEW.CAM_FOLLOW;

// 분할선: 이동 범위 안쪽에 두어 조각마다 피할 공간이 남게 한다.
function chooseCut(w, axes) {
  const pick = (half) => Math.round(w.rng.range(-0.22, 0.22) * half);
  return { x: axes.includes('x') ? pick(w.bounds.halfW) : null, y: axes.includes('y') ? pick(w.bounds.halfH) : null };
}

// 조각들의 이동 가능 영역(월드 좌표)
export function pieces(w, cut) {
  const spans = (line, half) => (line === null ? [[-half, half]] : [
    [-half, (line - SPLIT_GAP / 2 - PAD) / SCREEN],
    [(line + SPLIT_GAP / 2 + PAD) / SCREEN, half]
  ]);
  return spans(cut.x, w.bounds.halfW).flatMap(([x0, x1]) =>
    spans(cut.y, w.bounds.halfH).map(([y0, y1]) => ({ x0, x1, y0, y1 })));
}

// 선에 겹친 적은 잘려 죽는다(보스 본체 제외).
function cutEnemies(w, cut) {
  const p = w.player;
  for (const e of [...w.enemies]) {
    if (e.dead || e.isBoss) continue;
    const s = VIEW.FOCAL / (VIEW.FOCAL + Math.max(e.z, 0));
    const reach = SPLIT_GAP / 2 + e.r * s;
    const sx = (e.x - p.x * VIEW.CAM_FOLLOW) * s;
    const sy = (e.y - p.y * VIEW.CAM_FOLLOW) * s;
    if ((cut.x !== null && Math.abs(sx - cut.x) < reach) || (cut.y !== null && Math.abs(sy - cut.y) < reach)) w.killEnemy(e);
  }
}

// ── 조각마다 돌아가는 작업 ── t 는 조각 안의 점(플레이어가 있으면 플레이어)
const TASKS = [
  // 디스크 정리: 원형 장판. 조각 짧은 변의 3할
  (w, e, r, t) => zone(w, t.x, t.y, clamp(Math.min(r.x1 - r.x0, r.y1 - r.y0) * 0.3, 36, 72), { warn: 1.2, color: COLOR }),
  // 바이러스 검사: 조각을 훑는 띠 레이저(긴 변 방향으로 비켜난다)
  (w, e, r, t) => {
    if (r.x1 - r.x0 > r.y1 - r.y0) {
      beam(w, t.x, r.y0, t.x, r.y1, { width: Math.min(100, (r.x1 - r.x0) * 0.34), warn: 1.25, color: '#ff6b6b' });
    } else {
      beam(w, r.x0, t.y, r.x1, t.y, { width: Math.min(84, (r.y1 - r.y0) * 0.34), warn: 1.25, color: '#ff6b6b' });
    }
  },
  // 다운로드: 파일이 줄지어 떨어진다
  (w, e, r, t) => {
    for (const k of [-2, -1, 0, 1, 2]) shot(w, e, t.x + k * 50, t.y, 1.8, { color: '#48dbfb', r: 12 });
  },
  // 업데이트: 둘레에서 조여 오는 고리(틈 하나)
  (w, e, r, t) => ring(w, e, { cx: t.x, cy: t.y, R: 74, n: amount(w, 8), gapAt: w.rng.range(0, 6.28), gapW: 1.7, T: 2.0, color: '#c8a2ff', r: 11 })
];

const middle = (r) => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
const within = (p, r) => p.x >= r.x0 - 1 && p.x <= r.x1 + 1 && p.y >= r.y0 - 1 && p.y <= r.y1 + 1;

// 점선 예고 → 분열 → 조각마다 작업 → 합치기
function* splitOnce(w, e, axes, { ticks, beat, k }) {
  e.data.splitting = true;
  const cut = chooseCut(w, axes);
  // 잘려 나갈 패킷들이 미리 들어온다
  spawnPackets(w, { n: 3, fy: cut.y === null ? -0.4 : cut.y / w.bounds.halfH, dir: w.rng.sign() });
  yield 0.4;
  const preview = (w.splitPreview = { ...cut, t: 0, warn: SPLIT_WARN });
  w.emit('banner', { title: '창 분열 예고', subtitle: '점선에서 벗어나라', duration: 1.6, style: 'warning' });
  w.emit('sfx', { name: 'warn' });
  yield (dt) => (preview.t += dt) >= SPLIT_WARN;
  w.splitPreview = null;
  cutEnemies(w, cut);
  w.splitWindow({ ...cut, gap: SPLIT_GAP });
  w.emit('sfx', { name: 'split' });
  w.emit('shake', { power: 12, duration: 0.4 });
  yield 0.5;
  for (let i = 0; i < ticks; i++) {
    const all = pieces(w, cut);
    all.forEach((r, j) => {
      const mine = within(w.player, r);
      const target = mine ? { x: w.player.x, y: w.player.y } : middle(r);
      TASKS[(i + j + k) % TASKS.length](w, e, r, target);
      // 내 창에는 중간에 광섬유가 한 번 지나간다
      if (mine && i === 2) spawnFiber(w, { dir: (k + i) % 2 ? 'up' : 'down', rect: r });
    });
    yield pace(w, beat);
  }
  yield 0.9;
  w.unsplit();
  e.data.splitting = false;
  w.emit('sfx', { name: 'split' });
}

// 한 묶음: axes 의 순서대로 연달아 분열한 뒤 잠깐 쉰다.
function multitasking({ chain, ticks, beat, rest, swarm = false }) {
  return function* (w, e) {
    yield 1.0;
    for (let k = 0; ; k++) {
      for (const [i, axes] of chain.entries()) {
        yield* splitOnce(w, e, axes, { ticks, beat, k: k + i });
        yield 0.5;
      }
      aimed(w, e, { n: 5, spacing: 80, T: 2.0, color: COLOR, r: 12 });
      // 4분할 단계: 창이 합쳐진 틈에 알림(새 떼)이 몰려온다
      if (swarm && k % 2 === 1) yield* flock(w, { share: 0.7 });
      else yield rest;
    }
  };
}

const layers = () => [
  // 분열 중에도 압박은 이어진다(조각 안에서 피할 수 있는 조준 계열만)
  pressure({ cycle: 1.3, color: '#ffe8bd' }),
  fierce(['cage', 'snipe'], { every: 0.9, delay: 2 }),
  // 창이 온전할 때는 퇴로 차단과 장판이 더해진다
  gated('splitting', hunter(['cut', 'pincer'], { every: 0.7, delay: 1 })),
  gated('splitting', fierce(ZONERS, { every: 1.0, delay: 2 }))
];

const base = createBoss({
  name: 'MULTITASK',
  title: '한 번에 모든 것을 하는 자',
  sprite: 'boss_multitask',
  color: COLOR,
  r: 100,
  score: 40000,
  phases: [
    {
      name: '세로·가로 분할 「SPLIT」', hint: '점선이 생기면 비켜라', hp: 680, time: 45,
      scripts: [multitasking({ chain: [['x'], ['y']], ticks: 5, beat: 1.05, rest: 2.5 }), ...layers()],
      enter(w) { calmWindow(w); }
    },
    {
      name: '연속 분할 「ALT+TAB」', hint: '창이 연달아 갈라진다', hp: 750, time: 48,
      scripts: [multitasking({ chain: [['y'], ['x'], ['x', 'y']], ticks: 4, beat: 0.95, rest: 2.5 }), ...layers()]
    },
    {
      name: '4분할 「QUAD CORE」', hint: '네 창 중 한 곳에 갇힌다', hp: 800, time: 55,
      scripts: [multitasking({ chain: [['x', 'y'], ['x', 'y']], ticks: 5, beat: 0.95, rest: 2.5, swarm: true }), ...layers()],
      enter(w) { windowCmd(w, 'shake', { power: 14, duration: 0.8 }); }
    }
  ]
});

export const multitask = {
  ...base,
  update(e, dt, w) {
    base.update(e, dt, w);
    if (e.data.state !== 'fight') e.data.splitting = false;
  }
};
