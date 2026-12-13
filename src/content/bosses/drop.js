// 데이터베이스 최종 보스: DROP TABLE. 전장의 칸, HUD, 창의 일부를 지운다.
// 지운 것은 지운 뒤로 일정 피해를 주면 되돌아온다. 마지막은 DROP DATABASE.
import { VIEW, TAU, clamp } from '../../core/shared.js';
import { createBoss } from '../boss.js';
import { pace, shot, vBeam, hBeam, predict, pressure, fierce, huntClear, movingBeam } from '../patterns.js';
import { ready, asking, moveTo, acting } from '../network.js';
import { queryLoop, makeRoom } from '../query.js';

const COLOR = '#ff4757';
export const DROP_RESTORE = 0.09;  // 되돌리는 데 필요한 피해(최대 체력 비율)
export const DROP_PENALTY = 3;     // DROP DATABASE 를 시간 안에 못 막으면
const HUD_NAMES = { score: '점수', power: '화력', vitals: '체력', reticle: '조준선' };
const DEPTH = VIEW.MARGIN - 6;     // 도려내는 깊이: 이동 가능 영역에는 닿지 않는다

// 창 가장자리의 조각들. 좌표는 창 중심 기준 좌상단.
function notch(w, i) {
  const W = (w.bounds.halfW + VIEW.MARGIN) * 2;
  const H = (w.bounds.halfH + VIEW.MARGIN) * 2;
  const side = (right, from, size) => ({ x: right ? W / 2 - DEPTH : -W / 2, y: -H / 2 + H * from, w: DEPTH, h: H * size });
  const edge = (bottom, from, size) => ({ x: -W / 2 + W * from, y: bottom ? H / 2 - DEPTH : -H / 2, w: W * size, h: DEPTH });
  const all = [
    side(false, 0.16, 0.24), side(true, 0.52, 0.24), edge(true, 0.12, 0.24), edge(false, 0.62, 0.2),
    side(false, 0.62, 0.26), side(true, 0.14, 0.26), edge(true, 0.6, 0.28), edge(false, 0.14, 0.2),
    edge(true, 0.38, 0.2), side(false, 0.42, 0.18), side(true, 0.78, 0.2), edge(false, 0.38, 0.2)
  ];
  return all[i % all.length];
}

// data.drops 를 world 에 반영한다
function apply(w, e) {
  const hud = e.data.drops.filter((o) => o.hud);
  w.hudHidden = hud.length
    ? { vitals: false, reticle: false, score: false, power: false, ...Object.fromEntries(hud.map((o) => [o.hud, true])) }
    : null;
  w.erased = [
    ...e.data.drops.filter((o) => o.notch !== undefined).map((o) => notch(w, o.notch)),
    // 가운데 4칸은 창을 도려내지 않는다: 보스와 날아오는 탄이 안 보이게 되기 때문 (붉은 구멍으로만 표시)
    ...(e.data.holes ?? []).filter((i) => !CENTER.includes(i)).map((i) => cellRect(w, i))
  ];
}

function erase(w, e, what) {
  const d = e.data;
  if (what !== 'window' && d.drops.some((o) => o.hud === what)) return;
  const item = what === 'window' ? { notch: d.notches++, name: '창' } : { hud: what, name: HUD_NAMES[what] };
  item.at = e.hp - e.maxHp * DROP_RESTORE;
  d.drops.push(item);
  apply(w, e);
  w.emit('sfx', { name: 'delete' });
  w.emit('shake', { power: 8, duration: 0.3 });
  w.emit('banner', { title: `DROP TABLE ${item.name}`, subtitle: '피해를 주면 되돌아온다', duration: 1.5, style: 'warning' });
}

function dropper(order, { delay = 2.5, every = 6 } = {}) {
  return function* (w, e) {
    yield delay;
    for (let i = 0; ; i++) {
      erase(w, e, order[i % order.length]);
      yield every;
    }
  };
}

// TRUNCATE: 한쪽부터 줄을 차례로 지운다. 지나간 자리로 넘어가야 한다.
function* truncate(w) {
  yield 3.5;
  for (let k = 0; ; k++) {
    while (!huntClear(w, 'strike')) yield 0.25;
    const vertical = k % 3 !== 2;
    const half = vertical ? w.bounds.halfW : w.bounds.halfH;
    const count = vertical ? 5 : 4;
    const size = (half * 2) / count;
    const dir = w.rng.sign();
    for (let i = 0; i < count; i++) {
      const at = dir * (-half + size * (i + 0.5));
      (vertical ? vBeam : hBeam)(w, at, { width: size - 14, warn: 1.2, active: 0.2, color: COLOR });
      yield 0.42;
    }
    yield pace(w, 4.0);
  }
}

// 행 삭제: 내 줄의 절반을 압착판이 내려찍는다. 반대쪽 절반이나 다른 줄로.
export const ROW_WARN = 1.15;
const ROW_H = 120;
function* rows(w, e) {
  yield 1.5;
  for (;;) {
    yield* ready(w);
    for (let i = 0; i < 3 && !asking(w); i++) {
      const { halfW, halfH } = w.bounds;
      const aim = predict(w, 0.8, 1, i % 2 ? 'linear' : 'now');
      const side = aim.x >= 0 ? 1 : -1;
      const y = clamp(aim.y, -halfH + ROW_H / 2, halfH - ROW_H / 2);
      movingBeam(w, () => ({ x1: -side * 45, y1: y, x2: side * (halfW + 60), y2: y }),
        { width: ROW_H, warn: ROW_WARN, active: 0.25, style: 'press', color: COLOR });
      moveTo(e, w, side * 0.4, clamp(y / halfH, -0.7, 0.4), 760);
      yield* acting(e, 'charge', ROW_WARN * 0.75);
      moveTo(e, w, side * 0.4, clamp(y / halfH, -0.7, 0.4) + 0.2, 560);
      yield* acting(e, 'slam', 0.35);
    }
    e.data.override = null;
    yield pace(w, 3.2);
  }
}

// 칸 뜯어 던지기: 표의 칸(테두리)이 통째로 날아온다. 칸 안이나 터진 변 바깥으로.
export const TORN = { w: 190, h: 140 };
function torn(w, from, cx, cy) {
  const hw = TORN.w / 2;
  const hh = TORN.h / 2;
  const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  const open = w.rng.int(0, 3);
  for (let side = 0; side < 4; side++) {
    if (side === open) continue;
    const [ax, ay] = corners[side];
    const [bx, by] = corners[(side + 1) % 4];
    const n = side % 2 ? 3 : 4;
    for (let i = 0; i < n; i++) {
      const dx = ax + ((bx - ax) * i) / n;
      const dy = ay + ((by - ay) * i) / n;
      shot(w, { x: from.x + dx * 0.4, y: from.y + dy * 0.4, z: from.z }, cx + dx, cy + dy, 2.1, { kind: 'shard', color: '#ff9aa2', r: 12 });
    }
  }
}

function* cells(w, e) {
  yield 1.5;
  for (;;) {
    for (let i = 0; i < 3; i++) {
      while (!huntClear(w, 'snipe')) yield 0.25;
      const side = i % 2 ? 1 : -1;
      moveTo(e, w, side * 0.55, -0.35 + i * 0.12, 720);
      yield* acting(e, 'open', 0.45);
      const aim = predict(w, 0.8, 1, i % 2 ? 'linear' : 'now');
      torn(w, e, aim.x, aim.y);
      yield* acting(e, 'dash', 0.3);
      yield pace(w, 0.55);
    }
    e.data.override = null;
    yield pace(w, 2.8);
  }
}

// CASCADE: 전장을 16칸(4x4)으로 나눠, 한 칸에서 시작한 삭제가 옆 칸으로 번진다.
export const GRID = 4;
export const MAX_HOLES = 6;      // 동시에 비어 있는 칸. 넘으면 가장 먼저 지워진 칸부터 돌아온다
export const CELL_WARN = 1.4;
export const CENTER = [5, 6, 9, 10];

// 칸의 화면 좌표(창 중심 기준 좌상단). 창 모양도 이 사각형대로 도려낸다.
export function cellRect(w, i) {
  const W = (w.bounds.halfW + VIEW.MARGIN) * 2;
  const H = (w.bounds.halfH + VIEW.MARGIN) * 2;
  return { x: -W / 2 + (i % GRID) * (W / GRID), y: -H / 2 + Math.floor(i / GRID) * (H / GRID), w: W / GRID, h: H / GRID };
}

const neighbors = (i) => {
  const c = i % GRID;
  const r = Math.floor(i / GRID);
  return [[c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]]
    .filter(([x, y]) => x >= 0 && x < GRID && y >= 0 && y < GRID)
    .map(([x, y]) => y * GRID + x);
};

// 남은 칸이 모두 이어져 있어야 갇히지 않는다
export function connected(holes) {
  const open = [];
  for (let i = 0; i < GRID * GRID; i++) if (!holes.includes(i)) open.push(i);
  const seen = new Set([open[0]]);
  const queue = [open[0]];
  while (queue.length) {
    for (const n of neighbors(queue.shift())) {
      if (!holes.includes(n) && !seen.has(n)) { seen.add(n); queue.push(n); }
    }
  }
  return seen.size === open.length;
}

// 화면에서 내가 있는 칸
function playerCell(w) {
  const x = w.player.x * (1 - VIEW.CAM_FOLLOW) + w.bounds.halfW + VIEW.MARGIN;
  const y = w.player.y * (1 - VIEW.CAM_FOLLOW) + w.bounds.halfH + VIEW.MARGIN;
  const c = clamp(Math.floor(x / ((w.bounds.halfW + VIEW.MARGIN) * 2 / GRID)), 0, GRID - 1);
  const r = clamp(Math.floor(y / ((w.bounds.halfH + VIEW.MARGIN) * 2 / GRID)), 0, GRID - 1);
  return r * GRID + c;
}

// 다음에 지울 칸: 마지막으로 지운 칸의 이웃 중 내게 가까운 쪽 (처음은 내 칸)
function nextCell(w, holes) {
  const me = playerCell(w);
  const distance = (i) => Math.abs((i % GRID) - (me % GRID)) + Math.abs(Math.floor(i / GRID) - Math.floor(me / GRID));
  const pools = holes.length ? [neighbors(holes[holes.length - 1]), holes.flatMap(neighbors)] : [[me]];
  for (const pool of pools) {
    const ok = pool.filter((i) => !holes.includes(i) && connected([...holes, i]));
    if (ok.length) return ok.sort((a, b) => distance(a) - distance(b))[0];
  }
  return null;
}

function* cascade(w, e) {
  yield 2.0;
  const floors = [];
  for (;;) {
    const holes = e.data.holes;
    if (holes.length >= MAX_HOLES) {
      holes.shift();
      floors.shift().dead = true;
      apply(w, e);
      w.emit('sfx', { name: 'restore' });
    }
    const i = nextCell(w, holes);
    if (i !== null) {
      const rect = cellRect(w, i);
      const k = 1 / (1 - VIEW.CAM_FOLLOW);
      // 지워진 칸은 바닥이 없는 자리: 페이즈가 끝날 때까지 남는 장판으로 판정한다
      floors.push(w.spawnHazard({
        shape: 'rect', x: (rect.x + rect.w / 2) * k, y: (rect.y + rect.h / 2) * k, w: rect.w * k, h: rect.h * k,
        warn: CELL_WARN, active: 9999, damage: 1, color: '#ff3366', floor: true
      }));
      w.emit('sfx', { name: 'warn' });
      yield CELL_WARN;
      holes.push(i);
      apply(w, e);
      w.emit('sfx', { name: 'delete' });
      w.emit('shake', { power: 7, duration: 0.25 });
    }
    yield 1.1;
  }
}

const layers = () => [
  pressure({ cycle: 2.4, color: '#ff9aa2' }),
  fierce(['cage', 'snipe', 'cut'], { every: 1.1, delay: 2.5 })
];

function begin(w, e) {
  Object.assign(e.data, { drops: [], notches: 0, holes: [] });
  makeRoom(w); // 창을 도려낸 뒤에는 움직이지 않으므로 페이즈 시작에 미리 내려 둔다
  apply(w, e);
}

const base = createBoss({
  gap: { aim: 0.65, hunt: 0.5 }, // 노리는 탄 간격 (작을수록 자주)
  name: 'DROP TABLE',
  title: '모든 기록을 지우는 명령',
  sprite: 'boss_drop',
  color: COLOR,
  r: 105,
  score: 80000,
  minPhase: 34, // 마지막 보스: 다른 보스보다 오래 버틴다
  phases: [
    {
      name: '권한 탈취 「DROP TABLE hud」', hint: '지워진 것은 때리면 돌아온다', hp: 540, time: 62,
      scripts: [dropper(['score', 'power', 'vitals', 'reticle']), rows, truncate, ...layers()], enter: begin
    },
    {
      name: '연쇄 삭제 「CASCADE」', hint: '붉은 칸에서 벗어나라', hp: 580, time: 65,
      scripts: [dropper(['power', 'vitals'], { every: 6 }), cascade, cells, ...layers()],
      enter: begin
    },
    {
      name: '최후 「DROP DATABASE」', hint: '창이 다 지워지기 전에 끝내라', hp: 620, time: 75,
      scripts: [
        dropper(['window', 'window', 'score', 'window', 'power', 'window', 'vitals', 'window', 'reticle'], { delay: 2, every: 3.5 }),
        (w) => queryLoop(w, 3, { delay: 9, every: 13 }), cells, truncate, ...layers()
      ],
      enter: begin
    }
  ]
});

export const drop = {
  ...base,
  update(e, dt, w) {
    const d = e.data;
    // DROP DATABASE 를 시간 안에 못 막으면 크게 잃는다(그 뒤 보스는 함께 사라진다)
    if (w.state === 'playing' && d.state === 'fight' && e.phase === e.phaseCount - 1 && e.hp > 0 && e.timeLeft <= dt) {
      w.damagePlayer(DROP_PENALTY, 'drop', { force: true });
      w.emit('flash', { color: COLOR, duration: 0.6 });
      if (w.state !== 'playing') return;
    }
    base.update(e, dt, w);
    if (d.state !== 'fight') d.pose = null;
    if (d.state !== 'fight' || !d.drops?.length || e.hp > d.drops[0].at) return;
    const back = d.drops.shift();
    apply(w, e);
    w.emit('sfx', { name: 'restore' });
    w.emit('banner', { title: `${back.name} 복구`, subtitle: '', duration: 0.9, style: 'spell' });
  }
};
