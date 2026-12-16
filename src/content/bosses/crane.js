// 스테이지 6 첫 보스: CRANE(크레인 게임기). 레일 위에서 집게가 실제로 좌우로 달리고, 내려와서 집는다.
// 3 페이즈: 집기 → 고장 → 보너스. 뒤로 갈수록 앞 페이즈의 공격이 하나씩 합쳐진다.
//   data: claw = 집게가 내려간 정도 0..1, open = 집게가 벌어진 정도(스프라이트), lift = 창을 집어 올리는 중
import { clamp } from '../../core/shared.js';
import { createBoss, windowCmd, calmWindow } from '../boss.js';
import { ready, moveTo, acting } from '../network.js';
import { amount, aimed, predict, movingBeam, movingZone, rotatingBeam } from '../patterns.js';
import { layers, conductor, cellGrid } from './displayKit.js';

const COLOR = '#ff7a45';
const SHOT = '#ffd0b8';
export const CRANE_MIN = [32, 36, 42];
const warn = (w, s) => s / Math.sqrt(w.diff.bulletSpeed);
const WARN = [1.25, 1.12, 1.02]; // 페이즈가 오를수록 예고가 짧다(그래도 0.9초 이상)
const wr = (e) => WARN[Math.min(e.phase ?? 0, 2)];

// 집게가 x 위로 달려가 멈춘다(플레이어의 지금 자리가 아니라 곧 있을 자리)
function* seek(w, e, x) {
  moveTo(e, w, clamp(x / w.bounds.halfW, -0.85, 0.85), -0.55, 760);
  yield* acting(e, 'dash', 0.55);
}

// 집기: 케이블이 내려오고(세로 띠) 끝에서 집게가 오므려진다(원). 한 번에 한 칸씩 옮겨 서야 한다.
function* grab(w, e, count = 3, double = true) {
  yield* ready(w);
  w.emit('banner', { title: '집기', subtitle: '케이블 아래를 벗어나라', duration: 1.3, style: 'spell' });
  let last = w.player.x;
  for (let i = 0; i < count; i++) {
    const at = predict(w, 1.1, 1, i % 2 ? 'linear' : 'now');
    // 앞 번에서 한 칸 이상 옮겨 선다
    const x = clamp(Math.abs(at.x - last) < 90 ? at.x + (at.x > 0 ? -1 : 1) * 140 : at.x, -w.bounds.halfW * 0.8, w.bounds.halfW * 0.8);
    last = x;
    yield* seek(w, e, x);
    const y = clamp(at.y, -w.bounds.halfH * 0.5, w.bounds.halfH * 0.7);
    const top = -w.bounds.halfH - 60;
    const cable = (cx, cy) => {
      movingBeam(w, () => ({ x1: cx, y1: top, x2: cx, y2: cy }), { width: 64, warn: wr(e), active: 0.5, color: COLOR, style: 'chain' });
      movingZone(w, () => ({ x: cx, y: cy, r: 84 }), { warn: wr(e), active: 0.5, color: COLOR, style: 'disc' });
    };
    cable(x, y);
    // 2페이즈부터 둘째 케이블이 반대편에 내려온다(사이의 틈으로)
    if (double && ((e.phase ?? 0) >= 1 || i >= 1)) cable(clamp(-x * 0.9 + (x > 0 ? -60 : 60), -w.bounds.halfW * 0.8, w.bounds.halfW * 0.8), clamp(-y * 0.5, -w.bounds.halfH * 0.5, w.bounds.halfH * 0.7));
    e.data.claw = 0;
    yield* acting(e, 'slam', wr(e), (u) => { e.data.claw = u; });
    e.data.claw = 1;
    yield 0.55;
    e.data.claw = 0;
    // 집게가 오므려지며 조각이 튄다
    aimed(w, { x, y, z: 760 }, { n: amount(w, 3, 2), spacing: 90, T: 2.0, kind: 'coin', color: SHOT, r: 11 });
    yield 0.35;
  }
  yield 0.6;
}

// 흔들기: 집게가 잡은 경품이 진자처럼 휘두른다. 사슬 끝 반경 밖(아래쪽)은 닿지 않는다
function* swing(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '진자', subtitle: '사슬이 닿지 않는 곳으로', duration: 1.3, style: 'spell' });
  const px = clamp(w.player.x * 0.5 + w.rng.range(-120, 120), -w.bounds.halfW * 0.6, w.bounds.halfW * 0.6);
  yield* seek(w, e, px);
  const sweep = w.rng.sign() * 0.95;
  const L = Math.min(w.bounds.halfH * 1.55, 500);
  rotatingBeam(w, px, -w.bounds.halfH, Math.PI / 2 - sweep, Math.PI / 2 + sweep, { length: L, width: 56, warn: wr(e) + 0.25, active: 1.8, color: COLOR, style: 'chain' });
  // 3페이즈: 반대편 레일에서 둘째 사슬이 엇갈려 휘두른다
  if ((e.phase ?? 0) >= 1) rotatingBeam(w, -px, -w.bounds.halfH, Math.PI / 2 + sweep, Math.PI / 2 - sweep, { length: L * 0.9, width: 52, warn: wr(e) + 0.25, active: 1.8, color: COLOR, style: 'chain' });
  yield* acting(e, 'charge', warn(w, wr(e) + 0.25));
  yield* acting(e, 'open', 1.8);
  yield 0.8;
}

// 경품: 캡슐이 포물선으로 떨어진다(조준 부채꼴 둘)
function* prizes(w, e) {
  yield* ready(w);
  for (let i = 0; i < 2; i++) {
    moveTo(e, w, w.rng.range(-0.6, 0.6), -0.5, 740);
    yield* acting(e, 'open', 0.6);
    const at = predict(w, 0.9, 1, i ? 'linear' : 'now');
    aimed(w, e, { n: amount(w, 5, 3), spacing: 74, T: 2.1, at, kind: 'coin', color: SHOT, r: 12 });
    yield 0.7;
  }
  yield 1.0;
}

// 컨베이어: 가로 띠가 위아래로 지나간다. 틈이 서로 엇갈리는 둘
function* conveyor(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '컨베이어', subtitle: '틈은 엇갈린다', duration: 1.3, style: 'spell' });
  const { halfW, halfH } = w.bounds;
  const lim = halfW - 150;
  let gap = clamp(w.player.x + w.rng.range(-110, 110), -lim, lim);
  const passes = (e.phase ?? 0) >= 2 ? 3 : 2;
  for (let i = 0; i < passes; i++) {
    const dir = i % 2 ? -1 : 1;
    const y0 = -dir * (halfH + 30);
    const y1 = dir * (halfH + 30);
    const a = (x1, x2) => (u) => ({ x1, x2, y1: y0 + (y1 - y0) * u, y2: y0 + (y1 - y0) * u });
    movingBeam(w, a(-halfW - 70, gap - 78), { width: 54, warn: wr(e) + 0.1, active: 1.9, color: COLOR, style: 'bar' });
    movingBeam(w, a(gap + 78, halfW + 70), { width: 54, warn: wr(e) + 0.1, active: 1.9, color: COLOR, style: 'bar' });
    yield* acting(e, i ? 'dash' : 'charge', wr(e) + 0.1);
    gap = clamp(gap + w.rng.sign() * w.rng.range(190, 280), -lim, lim);
    yield 1.3;
  }
  yield 1.0;
}

// 바닥 타일: 체커 무늬가 번갈아 불이 들어온다(발판이 번갈아 사라진다)
function* tiles(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '바닥 타일', subtitle: '켜지지 않은 칸으로', duration: 1.3, style: 'spell' });
  moveTo(e, w, 0, -0.55, 780);
  const pick = w.rng.pick([0, 1]);
  const flips = (e.phase ?? 0) >= 2 ? 3 : 2;
  for (let i = 0; i < flips; i++) {
    cellGrid(w, 6, 4, (c, r) => (c + r + pick + i) % 2 === 0, { warn: wr(e) + 0.1, color: COLOR });
    yield* acting(e, i % 2 ? 'slam' : 'charge', wr(e) + 0.1);
    yield 0.6;
  }
  yield 0.6;
}

// 창 집어 올리기: 집게가 게임 창을 들어 올렸다 떨어뜨린다. 창 위치만 바뀐다(판정은 그대로)
function* liftWindow(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '창을 집었다', subtitle: '곧 떨어진다', duration: 1.6, style: 'warning' });
  const d = e.data;
  moveTo(e, w, 0, -0.5, 780);
  d.lift = 1;
  windowCmd(w, 'move', { dx: 0, dy: -110, duration: 0.55 });
  yield* acting(e, 'open', 0.9);
  aimed(w, e, { n: amount(w, 4, 3), spacing: 90, T: 2.0, kind: 'coin', color: SHOT, r: 12 });
  yield 0.8;
  // 놓는다
  d.lift = 0;
  windowCmd(w, 'move', { dx: 0, dy: 0, duration: 0.22 });
  yield 0.25;
  windowCmd(w, 'shake', { power: 18, duration: 0.5 });
  w.emit('shake', { power: 8, duration: 0.4 });
  w.emit('sfx', { name: 'shatter' });
  yield* acting(e, 'slam', 0.7);
  windowCmd(w, 'reset', { duration: 0.4 });
  yield 0.8;
}

const grabMore = (w, e) => grab(w, e, 4);
export { grab, swing, prizes, conveyor, tiles, liftWindow };

const base = createBoss({
  gap: { aim: 0.9, hunt: 0.7 },
  name: 'CRANE',
  title: '집게 크레인',
  sprite: 'boss_crane',
  color: COLOR,
  r: 118,
  score: 120000,
  minPhase: CRANE_MIN[0],
  phases: [
    {
      name: '집기 「GRAB」', hint: '케이블 아래는 위험하다', hp: 760, time: 80, minPhase: CRANE_MIN[0],
      scripts: [conductor([grab, prizes, swing]), ...layers(SHOT, { aim: 2.2, hunt: 0.7 })]
    },
    {
      name: '고장 「JAM」', hint: '컨베이어와 타일', hp: 880, time: 92, minPhase: CRANE_MIN[1],
      scripts: [conductor([conveyor, grab, tiles, swing, prizes]), ...layers(SHOT, { aim: 2.1, hunt: 0.66 })]
    },
    {
      name: '보너스 「BONUS」', hint: '집게가 창을 집어 올린다', hp: 1000, time: 104, minPhase: CRANE_MIN[2],
      scripts: [conductor([liftWindow, tiles, conveyor, grabMore, swing, prizes], { rest: 0.4 }), ...layers(SHOT, { aim: 2.0, hunt: 0.62 })]
    }
  ]
});

export const crane = {
  ...base,
  update(e, dt, w) {
    base.update(e, dt, w);
    if (e.data.state !== 'fight') Object.assign(e.data, { claw: 0, lift: 0, pose: null });
  },
  onDeath(e, w) {
    base.onDeath(e, w);
    windowCmd(w, 'shake', { power: 18, duration: 1.2 });
    calmWindow(w, 1.2);
    w.emit('sfx', { name: 'shatter' });
  }
};
