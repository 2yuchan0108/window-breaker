// 데이터베이스 최종 보스: DROP TABLE. 전장의 칸, HUD, 창의 일부를 지운다.
// 지운 것은 지운 뒤로 일정 피해를 주면 되돌아온다. 마지막은 DROP DATABASE.
import { VIEW, TAU } from '../../core/shared.js';
import { createBoss } from '../boss.js';
import { amount, pace, aimed, ring, spokes, vBeam, hBeam, zone, predict, pressure, fierce, huntClear } from '../patterns.js';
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
  w.erased = e.data.drops.filter((o) => o.notch !== undefined).map((o) => notch(w, o.notch));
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

// 행 단위 삭제탄: 한 줄이 가운데부터 차례로 밀려온다
function* rows(w, e) {
  yield 1.5;
  for (let k = 0; ; k++) {
    const y = w.player.y;
    for (let i = -3; i <= 3; i++) {
      aimed(w, { x: e.x + i * 40, y: e.y, z: e.z }, { n: 1, T: 2.1 + Math.abs(i) * 0.08, color: '#ff9aa2', r: 11 });
    }
    if (k % 2) {
      yield 0.4;
      ring(w, e, { cx: w.player.x, cy: y, R: 120, n: amount(w, 13), gapAt: w.rng.range(0, TAU), gapW: 1.4, T: 2.4, color: COLOR, r: 11 });
    }
    yield pace(w, 1.5);
  }
}

// CASCADE: 한 곳이 지워지면 앞길로 번진다
function* cascade(w) {
  yield 5.0;
  for (;;) {
    while (!huntClear(w, 'cage')) yield 0.25;
    for (let i = 0; i < 4; i++) {
      const aim = predict(w, 0.9, 1, i % 2 ? 'now' : 'curve');
      zone(w, aim.x, aim.y, 70, { warn: 1.2, color: '#ff6b81' });
      yield 0.45;
    }
    yield pace(w, 2.2);
  }
}

function* purge(w, e) {
  yield 2.0;
  let rot = 0;
  for (;;) {
    for (let i = 0; i < 4; i++) {
      spokes(w, e, { cx: w.player.x, cy: w.player.y, arms: 3, radii: [70, 180], rot, T: 2.5, color: COLOR, r: 11 });
      rot += 0.32;
      yield 0.25;
    }
    yield pace(w, 2.2);
  }
}

const layers = () => [
  pressure({ cycle: 1.2, color: '#ff9aa2' }),
  fierce(['cage', 'snipe', 'cut'], { every: 0.55, delay: 2.5 })
];

function begin(w, e) {
  Object.assign(e.data, { drops: [], notches: 0 });
  makeRoom(w); // 창을 도려낸 뒤에는 움직이지 않으므로 페이즈 시작에 미리 내려 둔다
  apply(w, e);
}

const base = createBoss({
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
      name: '연쇄 삭제 「CASCADE」', hint: '문장을 읽어라', hp: 580, time: 65,
      scripts: [
        dropper(['window', 'window', 'power', 'window', 'vitals'], { every: 4.5 }),
        (w) => queryLoop(w, 3, { delay: 4, every: 11 }), rows, cascade, ...layers()
      ],
      enter: begin
    },
    {
      name: '최후 「DROP DATABASE」', hint: '창이 다 지워지기 전에 끝내라', hp: 620, time: 75,
      scripts: [
        dropper(['window', 'window', 'score', 'window', 'power', 'window', 'vitals', 'window', 'reticle'], { delay: 2, every: 3.5 }),
        (w) => queryLoop(w, 3, { delay: 9, every: 13 }), purge, truncate, ...layers()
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
    if (d.state !== 'fight' || !d.drops?.length || e.hp > d.drops[0].at) return;
    const back = d.drops.shift();
    apply(w, e);
    w.emit('sfx', { name: 'restore' });
    w.emit('banner', { title: `${back.name} 복구`, subtitle: '', duration: 0.9, style: 'spell' });
  }
};
