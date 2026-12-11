// 네트워크 첫 보스: 멀티태스크. 점선으로 예고한 뒤 게임 창을 잘라 나눈다.
// 분할 중에는 내 조각 안에서 피할 수 있는 공격만 쓰고, 조각마다 다른 공격이 동시에 온다.
import { VIEW, clamp } from '../../core/shared.js';
import { createBoss, windowCmd, calmWindow } from '../boss.js';
import { spawnPackets } from '../network.js';
import { pace, aimed, zone, beam, shot, pressure, halo, fierce, ZONERS, gated } from '../patterns.js';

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

// ── 조각별 공격 ── target 은 조각 안의 점(플레이어가 있으면 플레이어)
const PIECE_ATTACKS = [
  // 원형 장판: 조각 짧은 변의 3할
  (w, e, r, t) => zone(w, t.x, t.y, clamp(Math.min(r.x1 - r.x0, r.y1 - r.y0) * 0.3, 36, 66), { warn: 1.25, color: COLOR }),
  // 띠 레이저: 조각 폭의 1/3 만 덮는다
  (w, e, r, t) => {
    if (r.x1 - r.x0 > r.y1 - r.y0) {
      beam(w, t.x, r.y0, t.x, r.y1, { width: Math.min(96, (r.x1 - r.x0) * 0.34), warn: 1.3, color: '#ff6b6b' });
    } else {
      beam(w, r.x0, t.y, r.x1, t.y, { width: Math.min(80, (r.y1 - r.y0) * 0.3), warn: 1.3, color: '#ff6b6b' });
    }
  },
  // 조준 연발
  (w, e, r, t) => {
    for (const k of [-2, -1, 0, 1, 2]) shot(w, e, t.x + k * 52, t.y, 1.9, { color: '#48dbfb', r: 12 });
  }
];

const middle = (r) => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
const within = (p, r) => p.x >= r.x0 - 1 && p.x <= r.x1 + 1 && p.y >= r.y0 - 1 && p.y <= r.y1 + 1;

function splitCycle({ axes, ticks, rest, beat }) {
  return function* (w, e) {
    yield 1.5;
    for (let k = 0; ; k++) {
      e.data.splitting = true;
      const dirs = axes[k % axes.length];
      const cut = chooseCut(w, dirs);
      // 잘려 나갈 패킷들이 미리 들어온다
      spawnPackets(w, { n: 3, fy: cut.y === null ? -0.4 : cut.y / w.bounds.halfH, dir: w.rng.sign() });
      yield 0.6;
      const preview = (w.splitPreview = { ...cut, t: 0, warn: SPLIT_WARN });
      w.emit('banner', { title: '창 분할 예고', subtitle: '점선에서 벗어나라', duration: 1.6, style: 'warning' });
      w.emit('sfx', { name: 'warn' });
      yield (dt) => (preview.t += dt) >= SPLIT_WARN;
      w.splitPreview = null;
      cutEnemies(w, cut);
      w.splitWindow({ ...cut, gap: SPLIT_GAP });
      w.emit('sfx', { name: 'split' });
      w.emit('shake', { power: 10, duration: 0.4 });
      yield 0.5;
      for (let i = 0; i < ticks; i++) {
        pieces(w, cut).forEach((r, j) => {
          const target = within(w.player, r) ? { x: w.player.x, y: w.player.y } : middle(r);
          PIECE_ATTACKS[(i + j + k) % PIECE_ATTACKS.length](w, e, r, target);
        });
        yield pace(w, beat);
      }
      yield 1.0;
      w.unsplit();
      e.data.splitting = false;
      w.emit('sfx', { name: 'split' });
      aimed(w, e, { n: 3, spacing: 90, T: 2.0, color: COLOR, r: 12 });
      yield rest;
    }
  };
}

// 압박/추적 층은 창이 온전할 때만
const whole = (script) => gated('splitting', script);
const layers = (every, cycle) => [
  whole(pressure({ cycle, color: '#ffd59a' })),
  whole(fierce(['cage', 'snipe', 'cut', 'pincer'], { every, delay: 2 })),
  whole(fierce(ZONERS, { every: 0.9, delay: 3 })),
  whole(halo({ every: 1.8, color: '#ffd59a' })),
  // 분할 중에도 보스의 조준은 끊기지 않는다(얇게)
  pressure({ cycle: 1.2, color: '#ffe8bd' })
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
      name: '화면 분할 「SPLIT」', hint: '점선이 생기면 비켜라', hp: 750, time: 45,
      scripts: [splitCycle({ axes: [['x'], ['y']], ticks: 6, rest: 6, beat: 1.0 }), ...layers(0.4, 1.0)],
      enter(w) { calmWindow(w); }
    },
    {
      name: '작업 전환 「SWITCH」', hp: 800, time: 45,
      scripts: [splitCycle({ axes: [['y'], ['x'], ['x']], ticks: 7, rest: 5, beat: 0.95 }), ...layers(0.38, 0.95)]
    },
    {
      name: '4분할 「QUAD CORE」', hint: '네 조각 중 한 곳에 갇힌다', hp: 900, time: 55,
      scripts: [splitCycle({ axes: [['x', 'y']], ticks: 6, rest: 6, beat: 1.05 }), ...layers(0.38, 1.0)],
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
