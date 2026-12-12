// 데이터베이스 두 번째 보스: 백업 서버. 지금 체력을 백업해 두고 되돌리려 한다.
// 백업 창과 연동된 저장 장치를 제한 시간 안에 부수면 막는다.
import { VIEW, TAU, clamp } from '../../core/shared.js';
import { createBoss, windowCmd } from '../boss.js';
import { setup, hover } from '../enemies.js';
import { amount, pace, aimed, ring, wall, zone, vBeam, hBeam, safeX, safeY, predict, pressure, fierce, huntClear } from '../patterns.js';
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

// 증분 백업: 쏜 자리를 기억했다가 잠시 뒤 같은 자리를 다시 친다.
function* incremental(w, e) {
  yield 1.5;
  for (;;) {
    const marks = [];
    for (let i = 0; i < 3; i++) {
      marks.push(predict(w, 0.9, 1, i % 2 ? 'linear' : 'now'));
      aimed(w, e, { n: amount(w, 3), spacing: 62, T: 2.0, color: COLOR, r: 12 });
      yield 0.55;
    }
    yield 0.9;
    while (!huntClear(w, 'strike')) yield 0.25;
    for (const m of marks) zone(w, m.x, m.y, 66, { warn: 1.25, color: '#ff9f43' });
    yield pace(w, 1.4);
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
  incremental,
  pressure({ cycle: 1.3, color: '#ffe29a' }),
  fierce(['cage', 'snipe', 'cut'], { every: 0.65, delay: 2.5 })
];

export const backup = createBoss({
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
