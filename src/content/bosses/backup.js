// 데이터베이스 두 번째 보스: 백업 서버. 지금 체력을 백업해 두고 되돌리려 한다.
// 백업 창과 연동된 저장 장치를 제한 시간 안에 부수면 막는다.
import { VIEW, TAU, clamp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import { setup, hover } from '../enemies.js';
import { ready, asking, moveTo, pose, acting } from '../network.js';
import { amount, pace, aimed, ring, wall, vBeam, hBeam, safeX, safeY, predict, pressure, fierce, huntClear, movingZone } from '../patterns.js';
import { queryLoop } from '../query.js';

const COLOR = '#ffd166';
export const BACKUP_TIME = 8;
let serial = 0;

// 복원: 백업 시점의 체력으로. 피해 상한 계산(d.lastHp)도 함께 맞춘다.
function restore(w, boss, snapshot) {
  if (boss.dead || boss.data.state !== 'fight' || snapshot <= boss.hp) return;
  boss.hp = boss.phaseHp = boss.data.lastHp = snapshot;
  w.emit('sfx', { name: 'restore' });
  w.emit('flash', { color: COLOR, duration: 0.3 });
  w.emit('banner', { title: '복원 완료', subtitle: '백업 장치를 먼저 부숴라', duration: 1.6, style: 'warning' });
}

export const backupdisk = {
  hp: 22, r: 46, score: 1500, sprite: 'backupdisk', color: COLOR,
  dropTable: ['score', 'power'],
  init(e, w, o) {
    setup(e, w, o, { hz: 600, enter: 0.9, stay: 999, bob: 10 });
    Object.assign(e.data, {
      owner: o.owner, snapshot: o.owner.hp, left: BACKUP_TIME, total: BACKUP_TIME,
      satId: `backup-${++serial}`, report: 0
    });
    windowCmd(w, 'satellite', {
      id: e.data.satId, side: o.side, offset: clamp(o.fy ?? 0, -1, 1), kind: 'terminal', title: 'BACKUP',
      text: `복원 지점 ${Math.ceil((o.owner.hp / o.owner.maxHp) * 100)}% (게임 속 연출)`
    });
  },
  update(e, dt, w) {
    if (w.state !== 'playing') return;
    const d = e.data;
    hover(e, dt, w);
    d.left = Math.max(0, d.left - dt);
    d.report -= dt;
    if (d.report <= 0) {
      d.report = 0.15;
      windowCmd(w, 'satelliteState', { id: d.satId, hp: clamp(e.hp / e.maxHp, 0, 1), charge: 1 - d.left / d.total });
    }
    if (d.left > 0) return;
    e.dead = true;
    windowCmd(w, 'closeSatellite', { id: d.satId });
    restore(w, d.owner, d.snapshot);
  },
  onDeath(e, w) {
    windowCmd(w, 'closeSatellite', { id: e.data.satId, shatter: true });
    w.emit('sfx', { name: 'shatter' });
    w.emit('banner', { title: '백업 파기', subtitle: '복원을 막았다', duration: 1.3, style: 'spell' });
  }
};

function backups(every) {
  return function* (w, e) {
    yield 4;
    for (let k = 0; ; k++) {
      const side = k % 2 ? 1 : -1;
      w.spawnEnemy('backupdisk', {
        x: 0, y: 0, z: VIEW.Z_FAR, owner: e, side: side < 0 ? 'left' : 'right', fx: side * 0.75, fy: k % 4 < 2 ? 0.2 : -0.45
      });
      w.emit('sfx', { name: 'warn' });
      w.emit('banner', { title: '백업 생성', subtitle: `${BACKUP_TIME}초 안에 저장 장치를 부숴라`, duration: 1.8, style: 'warning' });
      yield BACKUP_TIME + every;
    }
  };
}

// ── 디스크 원반: 지금 자리를 지나 가로지른다. 던진 궤도는 녹화되어 다시 재생된다. ──
export const DISC_WARN = 1.15;
const DISC_TIME = 1.8;
function disc(w, t, color) {
  movingZone(w, (u) => ({ x: t.x0 + (t.x1 - t.x0) * u, y: t.y0 + (t.y1 - t.y0) * u, r: 60 }),
    { warn: DISC_WARN, active: DISC_TIME, style: 'disc', color });
}

function track(w, side) {
  const { halfW, halfH } = w.bounds;
  const aim = predict(w, 0.9, 1, 'linear');
  const x0 = side * (halfW + 40);
  const y0 = w.rng.range(-halfH * 0.8, halfH * 0.5);
  const x1 = -x0;
  const dx = Math.abs(aim.x - x0) < 80 ? -side * 80 : aim.x - x0;
  return { x0, y0, x1, y1: clamp(y0 + (aim.y - y0) * ((x1 - x0) / dx), -halfH - 120, halfH + 120) };
}

// 녹화 → 재생. 2페이즈부터는 좌우를 뒤집어 복원한다.
function* tapes(w, e) {
  yield 1.5;
  for (;;) {
    yield* ready(w);
    const tape = [];
    w.emit('banner', { title: '● REC', subtitle: '궤도를 기억하라', duration: 1.3, style: 'spell' });
    let side = w.rng.sign();
    for (let i = 0; i < 3 && !asking(w); i++) {
      const t = track(w, side);
      tape.push(t);
      moveTo(e, w, side * 0.6, (t.y0 / w.bounds.halfH) * 0.5);
      yield* acting(e, 'spin', 0.35);
      disc(w, t, COLOR);
      for (let k = 0; k < 2; k++) {
        aimed(w, e, { n: 1, T: 2.0, color: '#ffe29a', r: 12 });
        yield 0.35;
      }
      side = -side;
    }
    e.data.override = null;
    yield 1.6;
    yield* ready(w);
    const flip = e.phase > 0 ? -1 : 1;
    w.emit('banner', { title: '▶ REPLAY', subtitle: flip < 0 ? '좌우가 뒤집혀 재생된다' : '같은 궤도가 다시 온다', duration: 1.5, style: 'warning' });
    w.emit('sfx', { name: 'restore' });
    for (const t of tape) {
      if (asking(w)) break;
      moveTo(e, w, Math.sign(t.x0 * flip) * 0.6, (t.y0 / w.bounds.halfH) * 0.5);
      pose(e, 'spin', 1);
      disc(w, { ...t, x0: t.x0 * flip, x1: t.x1 * flip }, '#ff9f43');
      yield 0.45;
    }
    pose(e, null);
    e.data.override = null;
    yield pace(w, 1.2);
  }
}

// 저장 장치 기둥: 세로 순서를 보여 준 뒤 같은 순서를 가로로 되풀이한다
function* sectors(w) {
  yield 5.0;
  for (;;) {
    while (!huntClear(w, 'strike')) yield 0.25;
    const order = [-1, 0, 1];
    for (let i = order.length - 1; i > 0; i--) {
      const j = w.rng.int(0, i);
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (const draw of [vBeam, hBeam]) {
      for (const k of order) {
        const size = ((draw === vBeam ? w.bounds.halfW : w.bounds.halfH) * 2) / 3;
        draw(w, k * size, { width: size - 40, warn: 1.2, active: 0.2, color: COLOR });
        yield 0.75;
      }
      yield 0.8;
    }
    yield pace(w, 3.0);
  }
}

// 전체 복원: 같은 틈의 벽이 두 번, 둘레 고리와 함께
function* fullRestore(w, e) {
  yield 3.0;
  for (;;) {
    const gapX = safeX(w);
    const gapY = safeY(w);
    for (let i = 0; i < 2; i++) {
      while (!huntClear(w, 'strike')) yield 0.25;
      wall(w, { gapX, gapY, gapR: 125, T: 2.8, color: '#ffe29a' });
      yield 3.4;
    }
    ring(w, e, { cx: w.player.x, cy: w.player.y, R: 110, n: amount(w, 14), gapAt: w.rng.range(0, TAU), gapW: 1.4, T: 2.4, color: COLOR, r: 11 });
    yield pace(w, 2.5);
  }
}

const layers = () => [
  tapes,
  pressure({ cycle: 1.6, color: '#ffe29a' }),
  fierce(['cage', 'snipe', 'cut'], { every: 0.45, delay: 2.5 })
];

const base = createBoss({
  gap: { aim: 1.4, hunt: 1.1 }, // 노리는 탄 간격 (작을수록 자주)
  name: 'BACKUP SERVER',
  title: '지나간 상태를 되돌리는 자',
  sprite: 'boss_backup',
  color: COLOR,
  r: 100,
  score: 55000,
  phases: [
    { name: '증분 백업 「SNAPSHOT」', hint: '저장 장치를 부숴 복원을 막아라', hp: 440, time: 62, scripts: [backups(7), ...layers()] },
    { name: '섹터 미러링 「MIRROR」', hint: '순서를 기억하라', hp: 480, time: 65, scripts: [backups(6), sectors, ...layers()] },
    {
      name: '전체 복원 「RESTORE」', hp: 520, time: 72,
      scripts: [backups(5), (w) => queryLoop(w, 2, { delay: 7, every: 12 }), fullRestore, ...layers()]
    }
  ]
});

export const backup = {
  ...base,
  update(e, dt, w) {
    base.update(e, dt, w);
    if (e.data.state !== 'fight') e.data.pose = null;
  }
};
