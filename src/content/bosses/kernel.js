// 터미널 최종 보스: 시스템 핵(KERNEL). 깨지 않은 두 구역(w.finalAbsorb)의 능력을 흡수한다.
// 페이즈: 부팅(기본 공격) → 흡수 A → 흡수 B → 융합(두 모듈이 서로를 방해). 모듈은 kernelModules.js.
// data: absorbed = 흡수한 구역 2개, absorbing = {zone, t}(등장 중 조각이 붙는 연출), fusion,
//       heat/pull/lag = effects.js 가 읽는 상태, hold = 탄이 멎은 동안 조준 층을 쉰다.
import { TAU, clamp } from '../../core/shared.js';
import { createBoss } from '../boss.js';
import { createScript } from '../script.js';
import { above } from '../enemies.js';
import { ready, moveTo, pose, acting } from '../network.js';
import { amount, pace, ring, predict, pressureLoop, huntLoop, heated, gated, movingZone, rotatingBeam } from '../patterns.js';
import { MODULES, cellHazard } from './kernelModules.js';

const COLOR = '#e8f1ff';
export const KERNEL_MIN_PHASE = 42; // 화력이 높아도 페이즈마다 이 시간은 버틴다

const source = (e) => () => ({ x: e.x, y: e.y, z: Math.max(e.z, 750) });
// 핵은 흰빛이라 탄까지 흰색이면 겹쳤을 때 안 보인다. 탄은 따로 눈에 띄는 색을 쓴다.
const SHOT = '#ffb347';
const layers = () => [
  gated('hold', (w, e) => pressureLoop(w, source(e), { cycle: 0.55, color: SHOT })),
  gated('hold', (w, e) => huntLoop(w, source(e), ['cage', 'snipe', 'cut', 'pincer'], { every: heated(w, 0.41), delay: 2 }))
];

// ── 기본 공격: 핵의 모습에서 나온다 ──
// HALT: 핵이 내리찍고, 그 자리에서 네 갈래 버스가 돌며 퍼진다.
function* halt(w, e) {
  w.emit('banner', { title: 'HALT', subtitle: '핵이 떨어진다', duration: 1.3, style: 'spell' });
  for (let i = 0; i < 2; i++) {
    yield* ready(w);
    const { halfW, halfH } = w.bounds;
    const aim = predict(w, 0.9, 1, i % 2 ? 'linear' : 'now');
    const x = clamp(aim.x, -halfW * 0.7, halfW * 0.7);
    const y = clamp(aim.y, -halfH * 0.6, halfH * 0.6);
    const r = Math.min(120, halfH * 0.4);
    movingZone(w, () => ({ x, y, r }), { warn: 1.2, active: 0.25, style: 'press', color: COLOR });
    e.data.override = { x, y: y - halfH * 0.55, z: 800 };
    yield* acting(e, 'charge', 0.8);
    e.data.override = above(x, y, 380);
    yield* acting(e, 'slam', 0.45);
    // 지금 선 방향은 두 갈래의 한가운데. 도는 쪽으로 따라 돈다.
    const a0 = Math.atan2(w.player.y - y, w.player.x - x) + Math.PI / 4;
    const turn = i % 2 ? -1.0 : 1.0;
    for (let k = 0; k < 4; k++) {
      const a = a0 + (k / 4) * TAU;
      rotatingBeam(w, x, y, a, a + turn, { width: 30, warn: 1.0, active: 1.6, style: 'bus', color: COLOR });
    }
    e.data.override = { x, y: y - halfH * 0.2, z: 620 };
    yield* acting(e, 'spin', 2.6);
  }
  e.data.override = null;
}

// 시간 분할: 핵이 네 구획을 차례로 돌며 지운다. 방금 지난 구획으로. 도중에 인터럽트가 걸려 거꾸로 돈다.
const QUADS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
export const SLICE = 0.75;
function* scheduler(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '시간 분할', subtitle: '방금 지난 구획으로 넘어가라', duration: 1.5, style: 'spell' });
  const { halfW, halfH } = w.bounds;
  const start = QUADS.findIndex(([sx, sy]) => sx === (w.player.x < 0 ? -1 : 1) && sy === (w.player.y < 0 ? -1 : 1));
  const dir = w.rng.sign();
  const order = [0, 1, 2, 1, 0, -1].map((k) => ((start + k * dir) % 4 + 4) % 4);
  for (let i = 0; i < order.length; i++) {
    if (i === 3) {
      w.emit('banner', { title: '인터럽트', subtitle: '거꾸로 돈다', duration: 1.0, style: 'warning' });
      w.emit('sfx', { name: 'glitch' });
    }
    const [sx, sy] = QUADS[order[i]];
    cellHazard(w, (sx * halfW) / 2, (sy * halfH) / 2, halfW - 8, halfH - 8, { warn: 1.45, color: COLOR });
    w.emit('sfx', { name: 'warn' });
    moveTo(e, w, sx * 0.5, sy * 0.45, 760);
    yield* acting(e, 'dash', SLICE);
  }
  // 한가운데에 버티는 것을 막는다
  yield* ready(w);
  movingZone(w, () => ({ x: 0, y: 0, r: Math.min(150, halfH * 0.5) }), { warn: 1.1, active: 0.25, style: 'press', color: COLOR });
  e.data.override = above(0, 0, 500);
  yield* acting(e, 'slam', 1.2);
  e.data.override = null;
}

// 가비지 컬렉션: 핵이 빨아들이며 팔을 돌리고, 마지막에 뱉어 낸다.
export const GC_PULL = 140;
const GC_SWEEP = 3.2;
function* collect(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '가비지 컬렉션', subtitle: '빨려 들지 않게 버티며 함께 돌아라', duration: 1.6, style: 'warning' });
  w.emit('sfx', { name: 'warn' });
  moveTo(e, w, 0, -0.05, 800);
  const dir = w.rng.sign();
  const a0 = Math.atan2(w.player.y, w.player.x) + Math.PI / 3;
  for (let i = 0; i < 3; i++) {
    const a = a0 + (i / 3) * TAU;
    rotatingBeam(w, 0, 0, a, a + dir * 2.1, { width: 26, warn: 1.3, active: GC_SWEEP, style: 'blade', color: COLOR });
  }
  let t = 0;
  let zones = 0;
  yield (dt) => {
    t += dt;
    const p = w.player;
    const d = Math.hypot(p.x, p.y) || 1;
    const k = d > 40 ? GC_PULL / d : 0;
    e.data.pull = t > 0.5 ? { x: -p.x * k, y: -p.y * k } : null;
    pose(e, 'open', Math.min(1, t / 1.3));
    if (zones < 2 && t > 1.2 + zones * 1.5) {
      zones++;
      movingZone(w, () => ({ x: 0, y: 0, r: 105 }), { warn: 1.1, active: 0.25, style: 'press', color: COLOR });
    }
    return t >= 1.3 + GC_SWEEP;
  };
  e.data.pull = null;
  const gap = w.rng.range(0, TAU);
  for (let i = 0; i < 2; i++) {
    ring(w, e, { cx: w.player.x, cy: w.player.y, R: 80 + i * 55, n: amount(w, 11 + i * 4), gapAt: gap + i * 0.7, gapW: 1.4, T: 2.0 + i * 0.3, kind: 'shard', color: SHOT, r: 11 });
    yield* acting(e, 'slam', 0.4);
  }
  e.data.override = null;
}

export const BASE_ATTACKS = [halt, scheduler, collect];

// 공격은 하나씩 차례로 (큰 위협끼리 겹쳐 갇히지 않게)
const conductor = (attacks, delay = 1.6) => function* (w, e) {
  yield delay;
  for (let k = 0; ; k++) {
    yield* attacks[k % attacks.length](w, e);
    yield pace(w, 0.5);
  }
};

// main 이 끝날 때까지 side 를 함께 돌린다
function* together(main, side) {
  const a = createScript(main);
  const b = side && createScript(side);
  yield (dt) => {
    a.update(dt);
    if (!a.done) b?.update(dt);
    return a.done;
  };
}

// 융합: 한쪽의 공격 도중에 다른 쪽이 그것을 방해한다. 번갈아.
const fused = (pair) => function* (w, e) {
  yield 2.0;
  for (let k = 0; ; k++) {
    const main = pair[k % 2];
    const other = pair[1 - (k % 2)];
    const attack = main.fusion[(k >> 1) % main.fusion.length];
    const d = other.disrupt(w, e);
    e.data.disrupting = d; // 페이즈가 중간에 끝나면 kernel 이 stop 을 부른다
    yield* together(attack(w, e), d.run);
    d.stop?.();
    e.data.disrupting = null;
    yield pace(w, 0.6);
  }
};

function absorbPhase(mod, hp) {
  return {
    name: `흡수 「${mod.name}」`, hint: mod.hint, hp, time: 80,
    // 모듈 공격 사이사이에 기본 공격을 하나씩
    scripts: [conductor([mod.attacks[0], mod.attacks[1], halt, ...mod.attacks.slice(2), mod.attacks[0], mod.attacks[1], scheduler]), ...(mod.ambient ?? []), ...layers()],
    enter: (w, e) => mod.enter?.(w, e)
  };
}

function make(ids) {
  const pair = ids.map((id) => MODULES[id]);
  const [A, B] = pair;
  return createBoss({
    name: 'KERNEL',
    title: '시스템의 핵',
    sprite: 'boss_kernel',
    color: COLOR,
    r: 120,
    score: 100000,
    minPhase: KERNEL_MIN_PHASE,
    gap: { aim: 0.75, hunt: 0.8 },
    phases: [
      { name: '부팅 「BOOT」', hint: '남은 구역을 먹고 자랐다', hp: 1100, time: 75, scripts: [conductor(BASE_ATTACKS), ...layers()] },
      absorbPhase(A, 1200),
      absorbPhase(B, 1200),
      {
        name: `융합 「${A.name} × ${B.name}」`, hint: '두 능력이 서로를 돕는다', hp: 1500, time: 95,
        scripts: [fused(pair), ...[A, B].flatMap((m) => m.ambient ?? []), ...layers()],
        enter(w, e) {
          e.data.fusion = true;
          for (const m of pair) m.enter?.(w, e);
          w.emit('window', { action: 'shake', power: 18, duration: 1.0 });
        }
      }
    ]
  });
}

function settle(w, e) {
  const d = e.data;
  d.disrupting?.stop?.();
  Object.assign(d, { disrupting: null, heat: false, pull: null, lag: 0, hold: false, pose: null, override: null });
}

const template = make(['virus', 'network']);
const instances = new WeakMap(); // 흡수한 구역에 따라 페이즈가 달라, 보스마다 따로 조립한다

export const kernel = {
  ...template,
  init(e, w, o) {
    const ids = w.finalAbsorb?.length === 2 ? [...w.finalAbsorb] : ['virus', 'network'];
    const base = make(ids);
    instances.set(e, base);
    base.init(e, w, o);
    // absorbed 는 다 붙은 구역만. 등장하면서 하나씩 늘어난다(날아오는 중인 것은 absorbing)
    Object.assign(e.data, { ids, absorbed: [], absorbing: null, fusion: false });
  },
  update(e, dt, w) {
    instances.get(e).update(e, dt, w);
    if (w.state !== 'playing') return;
    const d = e.data;
    if (d.state === 'intro') {
      // 등장하면서 금이 간 두 포탈을 차례로 빨아들인다
      const u = Math.min(1, d.pt / 2.8) * 2;
      const i = Math.min(1, Math.floor(u));
      d.absorbed = d.ids.slice(0, i);
      d.absorbing = { zone: d.ids[i], t: clamp(u - i, 0, 1) };
      for (const p of w.portals) {
        const k = d.ids.indexOf(p.id);
        if (k >= 0) p.absorbed = clamp(u - k, 0, 1);
      }
      return;
    }
    if (d.absorbing) {
      d.absorbing = null;
      d.absorbed = [...d.ids];
      w.portals.length = 0;
      w.tint = null;
    }
    if (d.state !== 'fight') settle(w, e);
  },
  onDamage: (e, amount, w) => instances.get(e).onDamage(e, amount, w),
  onDeath(e, w) {
    settle(w, e);
    instances.get(e).onDeath(e, w);
  }
};
