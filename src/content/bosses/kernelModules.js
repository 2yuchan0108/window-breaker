// KERNEL 이 흡수한 구역의 능력 모듈 4종. 각 모듈은 그 구역 보스·몹의 도구를 다시 쓴다.
//   attacks: 흡수 페이즈의 고유 공격 (w,e) 제너레이터
//   fusion:  융합 페이즈에서 자기 차례에 쓰는 공격
//   ambient: 흡수한 동안 따로 도는 층
//   enter:   페이즈 시작 때 켜는 상태(e.data.heat 등. 페이즈가 끝나면 kernel.js 가 지운다)
//   disrupt: 융합 페이즈에서 '상대의 공격'을 방해한다. { run(제너레이터), stop() }
import { VIEW, TAU, clamp } from '../../core/shared.js';
import { windowCmd } from '../boss.js';
import { spawnIdiot, spawnBomb, BOMB_TIME } from '../overlays.js';
import { BOMB_TARGETS, spawnWorm } from '../virus.js';
import { spawnPackets, ready, moveTo, pose, acting } from '../network.js';
import { queryRound } from '../query.js';
import { amount, pace, aimed, ring, shot, predict, swirl, movingZone, movingBeam, rotatingBeam } from '../patterns.js';

const warnTime = (w, sec) => sec / Math.sqrt(w.diff.bulletSpeed);
const home = (e) => { e.data.override = null; };

// 사각 칸 장판 (퍼지는 감염, 시간 분할)
export function cellHazard(w, x, y, width, height, { warn = 1.3, color }) {
  return w.spawnHazard({ shape: 'rect', x, y, w: width, h: height, warn: warnTime(w, warn), active: 0.25, damage: 1, color });
}

// ── 바이러스: 감염 확산, 자기 복제, Danger 창과 idiot 창 ──
export const INFECT = { cols: 5, rows: 3, step: 0.7 };

// 감염 확산: 한 칸에서 옆 칸으로 번진다. 이미 터진 뒤쪽으로 넘어가야 한다.
function* infect(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '감염 확산', subtitle: '번지는 물결을 거슬러 넘어가라', duration: 1.6, style: 'spell' });
  const { halfW, halfH } = w.bounds;
  const { cols, rows, step } = INFECT;
  const cw = (halfW * 2) / cols;
  const ch = (halfH * 2) / rows;
  const c0 = w.player.x > 0 ? 0 : cols - 1; // 먼 쪽에서 시작
  const r0 = w.rng.int(0, rows - 1);
  const far = Math.max(c0, cols - 1 - c0) + Math.max(r0, rows - 1 - r0);
  moveTo(e, w, ((c0 + 0.5) / cols) * 2 - 1, -0.3, 760);
  yield* acting(e, 'charge', 0.5);
  for (let d = 0; d <= far; d++) {
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (Math.abs(c - c0) + Math.abs(r - r0) !== d) continue;
        cellHazard(w, -halfW + cw * (c + 0.5), -halfH + ch * (r + 0.5), cw - 6, ch - 6, { warn: 1.3, color: '#7dff5a' });
      }
    }
    w.emit('sfx', { name: 'warn' });
    pose(e, 'spin', d / far);
    yield step;
  }
  pose(e, null);
  home(e);
  yield 1.4;
}

// 자기 복제: 똑같은 핵이 셋. 가짜는 깜빡이고, 쏘면 터지며 반격한다.
function* fork(w, e) {
  w.emit('banner', { title: 'fork()', subtitle: '깜빡이는 것은 가짜다', duration: 1.6, style: 'spell' });
  w.emit('sfx', { name: 'glitch' });
  const { halfW, halfH } = w.bounds;
  const slots = [-0.65, 0, 0.65].map((k) => ({ x: k * halfW, y: -halfH * 0.22 + Math.abs(k) * halfH * 0.2 }));
  const real = w.rng.int(0, 2);
  const fakes = [];
  slots.forEach((s, i) => {
    if (i === real) return;
    const f = w.spawnEnemy('decoy', { x: s.x, y: s.y, z: 700, tx: s.x, ty: s.y, sprite: 'boss_kernel', r: e.r, color: e.color });
    f.data.absorbed = e.data.absorbed;
    fakes.push(f);
  });
  Object.assign(e, { x: slots[real].x, y: slots[real].y, z: 700 });
  e.data.override = { x: slots[real].x, y: slots[real].y, z: 700 };
  yield* acting(e, 'charge', 1.2);
  for (let i = 0; i < 3; i++) {
    aimed(w, e, { n: amount(w, 3), spacing: 74, T: 1.9, kind: 'needle', color: '#7dff5a', r: 13 });
    // 가짜의 바늘은 비스듬히 온다: 한 자리에 머물 수 없다
    for (const f of fakes.filter((o) => !o.dead)) {
      const aim = predict(w, 0.8, 1, 'linear');
      shot(w, f, aim.x, aim.y, 2.3, { kind: 'shard', color: '#9bf6a0', r: 12 });
    }
    yield pace(w, 0.8);
  }
  yield 0.8;
  for (const f of fakes) f.dead = true;
  home(e);
}

// Danger 창 + 대상 몹: 그 몹은 피해서 쏘아야 한다.
function summonTarget(w, type) {
  if (type === 'worm') spawnWorm(w, { length: 3, fy: 0.25, dir: w.rng.sign() });
  else for (const side of [-1, 1]) w.spawnEnemy(type, { x: 0, y: 0, z: VIEW.Z_FAR, fx: side * 0.6, fy: w.rng.range(-0.3, 0.4) });
}

function* dangerWindows(w) {
  yield 1.5;
  for (let k = 0; ; k++) {
    if (k % 2) spawnIdiot(w);
    else {
      const type = BOMB_TARGETS[(k / 2) % BOMB_TARGETS.length];
      if (spawnBomb(w, type)) summonTarget(w, type);
    }
    yield BOMB_TIME * 0.55;
  }
}

const virus = {
  id: 'virus', name: '감염', color: '#7dff5a', hint: 'Danger 창의 몹은 쏘지 마라', attacks: [infect, fork], fusion: [infect, fork],
  ambient: [dangerWindows],
  disrupt: (w) => ({
    run: (function* () {
      spawnIdiot(w);
      const type = w.rng.pick(BOMB_TARGETS);
      if (spawnBomb(w, type)) summonTarget(w, type);
    })()
  })
};

// ── 네트워크: 케이블 채찍, 버퍼링과 되감기, 지연 ──
function* cables(w, e) {
  w.emit('banner', { title: '케이블 채찍', subtitle: '두 줄 사이에서 함께 움직여라', duration: 1.5, style: 'spell' });
  for (let i = 0; i < 3; i++) {
    yield* ready(w);
    const { halfW, halfH } = w.bounds;
    const px = clamp(-w.player.x * 0.5, -halfW * 0.4, halfW * 0.4);
    const py = -halfH - 90;
    const dist = Math.hypot(w.player.x - px, w.player.y - py);
    const base = Math.atan2(w.player.y - py, w.player.x - px);
    // 가운데 쪽으로 휜다: 벽에 몰려 갇히지 않는다
    const turn = Math.atan2(halfW * 0.45, dist) * (w.player.x > 0 ? 1 : -1);
    const length = Math.hypot(halfW, halfH) * 2 + 120;
    for (const s of [-1, 1]) {
      rotatingBeam(w, px, py, base + s * 0.3, base + s * 0.3 + turn, { length, width: 22, warn: 1.3, active: 2.0, style: 'cable', color: '#48dbfb' });
    }
    moveTo(e, w, px / halfW, -0.8, 760);
    yield* acting(e, 'charge', 1.2);
    yield* acting(e, 'dash', 2.1);
    yield 0.25;
  }
  home(e);
}

// 버퍼링: 고리가 날아오다 멈추고, 되감겼다가, 빨라져서 돌아온다.
function* buffering(w, e) {
  w.emit('banner', { title: '버퍼링…', subtitle: '멈춘 탄은 다시 온다', duration: 1.5, style: 'warning' });
  e.data.hold = true;
  moveTo(e, w, w.player.x > 0 ? -0.45 : 0.45, -0.35, 720);
  const throwRing = (R, color) => ring(w, e, { cx: w.player.x, cy: w.player.y, R, n: amount(w, 14), gapAt: w.rng.range(0, TAU), gapW: 1.3, T: 2.4, color, r: 12 });
  throwRing(95, '#48dbfb');
  yield* acting(e, 'charge', 0.9);
  w.bulletTime = 0;
  w.emit('sfx', { name: 'buffer' });
  moveTo(e, w, w.player.x > 0 ? 0.45 : -0.45, -0.2, 720);
  yield 0.6;
  throwRing(150, '#a5d8ff');
  spawnPackets(w, { n: 4, fy: clamp(w.player.y / w.bounds.halfH, -0.6, 0.6), dir: w.rng.sign() });
  yield 0.4;
  w.bulletTime = -0.6;
  w.emit('sfx', { name: 'rewind' });
  yield 0.7;
  w.bulletTime = 1.6;
  yield* acting(e, 'dash', 1.1);
  w.bulletTime = 1;
  e.data.hold = false;
  for (let i = 0; i < 3; i++) {
    aimed(w, e, { n: 2, spacing: 56, T: 1.8, color: '#48dbfb', r: 12 });
    yield 0.4;
  }
  home(e);
  yield 0.6;
}

function* lagPulses(w, e) {
  yield 5;
  for (;;) {
    w.emit('banner', { title: '패킷 지연', subtitle: '모든 것이 느려진다', duration: 1.2, style: 'warning' });
    e.data.lag = 0.65;
    yield 2.2;
    e.data.lag = 0;
    yield 7;
  }
}

const network = {
  id: 'network', name: '회선', color: '#48dbfb', hint: '멈추고 되감기는 것에 속지 마라', attacks: [cables, buffering], fusion: [cables, buffering],
  ambient: [lagPulses],
  // 상대의 공격 도중에 탄이 멎었다가 빠르게 다시 온다
  disrupt: (w, e) => ({
    run: (function* () {
      for (;;) {
        ring(w, e, { cx: w.player.x, cy: w.player.y, R: 105, n: amount(w, 12), gapAt: w.rng.range(0, TAU), gapW: 1.4, T: 2.4, color: '#48dbfb', r: 12 });
        yield 1.5;
        e.data.hold = true;
        w.bulletTime = 0;
        w.emit('sfx', { name: 'buffer' });
        yield 0.8;
        w.bulletTime = 1.35;
        e.data.hold = false;
        yield 0.9;
        w.bulletTime = 1;
      }
    })(),
    stop() {
      w.bulletTime = 1;
      e.data.hold = false;
    }
  })
};

// ── 하드웨어: 과열, 방열 팬 날, 점프 내려찍기 ──
const BLADE_SWEEP = 2.8;
function* blades(w, e) {
  yield* ready(w);
  w.emit('banner', { title: '냉각 팬 폭주', subtitle: '날개 사이에서 함께 돌아라', duration: 1.5, style: 'spell' });
  const dir = w.rng.sign();
  const a0 = Math.atan2(w.player.y, w.player.x) + Math.PI / 3;
  for (let i = 0; i < 3; i++) {
    const a = a0 + (i / 3) * TAU;
    rotatingBeam(w, 0, 0, a, a + dir * 2.4, { width: 30, warn: 1.3, active: BLADE_SWEEP, style: 'blade', color: '#ff9f43' });
  }
  moveTo(e, w, 0, -0.1, 780);
  yield* acting(e, 'spin', 1.3);
  for (let i = 0; i < 10; i++) {
    swirl(w, e, { cx: w.player.x, cy: w.player.y, R: 75 + (i % 3) * 55, angle: i * 1.9 * dir, turn: 3 * dir, T: 2.3, color: '#ffc78a', r: 11 });
    pose(e, 'spin', i / 9);
    yield BLADE_SWEEP / 10;
  }
  pose(e, null);
  home(e);
  yield 0.8;
}

function* stomps(w, e) {
  w.emit('banner', { title: 'JMP', subtitle: '찍히는 칸에서 벗어나라', duration: 1.3, style: 'spell' });
  for (let i = 0; i < 4; i++) {
    yield* ready(w);
    const { halfW, halfH } = w.bounds;
    const aim = predict(w, 0.9, 1, i % 2 ? 'linear' : 'curve');
    const x = clamp(Math.round(aim.x / (halfW * 0.62)), -1, 1) * halfW * 0.62;
    const y = (aim.y < 0 ? -1 : 1) * halfH * 0.45;
    movingZone(w, () => ({ x, y, r: Math.min(125, halfH * 0.45) }), { warn: 1.05, active: 0.25, style: 'press', color: '#ff9f43' });
    e.data.override = { x, y: y - halfH * 0.5, z: 760 };
    yield* acting(e, 'charge', 0.75);
    e.data.override = { x, y, z: 420 };
    yield* acting(e, 'slam', 0.4);
    ring(w, { x: e.x, y: e.y, z: 800 }, { cx: x, cy: y, R: 175, n: amount(w, 10), gapAt: w.rng.range(0, TAU), gapW: 1.4, T: 1.7, color: '#ffe1b8', r: 11 });
    yield 0.25;
  }
  home(e);
  yield 0.6;
}

const hardware = {
  id: 'hardware', name: '발열', color: '#ff9f43', hint: '계속 쏘면 과열된다. 끊어 쏴라', attacks: [blades, stomps], fusion: [blades, stomps],
  enter: (w, e) => { e.data.heat = true; },
  // 냉각 팬을 떨어뜨린다: 바람이 밀지만 총은 식는다. 부술지 버틸지.
  disrupt: (w) => ({
    run: (function* () {
      if (w.enemies.some((o) => o.type === 'fan' && !o.dead)) return;
      const side = w.rng.sign();
      w.spawnEnemy('fan', { x: 0, y: 0, z: VIEW.Z_FAR, fx: side * 0.75, fy: -0.25, stay: 6 });
    })()
  })
};

// ── 데이터베이스: 쿼리, 행 삭제, 색인 ──
let level = 1;
function* query(w, e) {
  moveTo(e, w, 0, -0.45, 850);
  pose(e, 'open', 1);
  yield* queryRound(w, (level = level === 2 ? 3 : 2));
  windowCmd(w, 'reset', { duration: 0.6 }); // 팝업 자리를 만드느라 내린 창을 되돌린다
  pose(e, null);
  home(e);
  yield 0.5;
}

const ROW_H = 120;
function* rows(w, e) {
  w.emit('banner', { title: 'DELETE ROW', subtitle: '줄에서 벗어나라', duration: 1.3, style: 'spell' });
  for (let i = 0; i < 4; i++) {
    yield* ready(w);
    const { halfW, halfH } = w.bounds;
    const aim = predict(w, 0.8, 1, i % 2 ? 'linear' : 'now');
    const side = aim.x >= 0 ? 1 : -1;
    const y = clamp(aim.y, -halfH + ROW_H / 2, halfH - ROW_H / 2);
    movingBeam(w, () => ({ x1: -side * 45, y1: y, x2: side * (halfW + 60), y2: y }),
      { width: ROW_H, warn: 1.1, active: 0.25, style: 'press', color: '#c77dff' });
    moveTo(e, w, side * 0.4, clamp(y / halfH, -0.7, 0.4), 760);
    yield* acting(e, 'charge', 0.8);
    moveTo(e, w, side * 0.4, clamp(y / halfH, -0.7, 0.4) + 0.2, 560);
    yield* acting(e, 'slam', 0.35);
  }
  home(e);
  yield 0.6;
}

const database = {
  id: 'database', name: '질의', color: '#c77dff', hint: '문장을 읽고 지워지지 않는 칸으로', attacks: [query, rows, query], fusion: [query],
  // 색인: 지나온 자리를 적어 두었다가 바늘로 되친다. 조준선도 지운다.
  disrupt: (w, e) => ({
    run: (function* () {
      w.emit('banner', { title: 'DROP 조준선', subtitle: '지나온 자리로 돌아가지 마라', duration: 1.3, style: 'warning' });
      w.hudHidden = { vitals: false, reticle: true, score: false, power: false };
      for (;;) {
        const marks = [];
        for (let i = 0; i < 4; i++) {
          const { x, y } = w.player;
          marks.push({ x, y });
          w.emit('fx', { kind: 'spark', x, y, z: 0, color: '#7ee8fa' });
          yield 0.45;
        }
        for (const [i, m] of marks.entries()) {
          shot(w, e, m.x, m.y, 1.8, { kind: 'needle', color: '#7ee8fa', r: 13 });
          if (i % 2) { // 되짚는 바늘 사이에 앞길을 읽는 바늘
            const next = predict(w, 0.8, 1, 'linear');
            shot(w, e, next.x, next.y, 1.8, { kind: 'needle', color: '#ffffff', r: 13 });
          }
          yield 0.12;
        }
        yield 0.6;
      }
    })(),
    stop() { w.hudHidden = null; }
  })
};

export const MODULES = { virus, network, hardware, database };
