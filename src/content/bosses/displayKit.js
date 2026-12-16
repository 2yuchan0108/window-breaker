// 스테이지 5 보스 3종(MOSAIC, V-SYNC, GLASS)이 함께 쓰는 도구.
import { clamp, lerp } from '../../core/shared.js';
import { createScript } from '../script.js';
import { pressure, fierce, pace, movingBeam, amount, aimed, zone, beam } from '../patterns.js';
import { cellHazard } from './kernelModules.js';
import { RASTER_WARN, RASTER_SWEEP, RASTER_GAP, scanLine } from '../display.js';
import { windowCmd } from '../boss.js';

export { scanLine, cellHazard, RASTER_WARN, RASTER_SWEEP, RASTER_GAP };

// 모든 보스 공통 층. 고유 공격이 주인공이므로 드문드문(COMMON_SPACING).
export const layers = (color, { aim = 2.2, hunt = 0.7 } = {}) => [
  pressure({ cycle: aim, color }),
  fierce(['cage', 'snipe', 'cut'], { every: hunt, delay: 2.5 })
];

// 주사선의 틈: 페이즈가 오를수록 조금씩 좁아진다(170 → 최소 135). 실험용 환경 변수는 없다.
export const gapFor = (e) => Math.max(135, RASTER_GAP - 10 * (e.phase ?? 0));

// 공격을 하나씩 차례로 (큰 위협끼리 겹쳐 갇히지 않게)
export const conductor = (attacks, { delay = 1.6, rest = 0.6 } = {}) => function* (w, e) {
  yield delay;
  for (let k = e.phase ?? 0; ; k++) {
    yield* attacks[k % attacks.length](w, e);
    yield pace(w, rest);
  }
};

// main 이 끝날 때까지 side 를 함께 돌린다
export function* together(main, side) {
  const a = createScript(main);
  const b = side && createScript(side);
  yield (dt) => {
    a.update(dt);
    if (!a.done) b?.update(dt);
    return a.done;
  };
}

// 화면에 보이는 칸으로 순간 이동한다. 도착 지점은 먼저 윤곽으로 보인다(e.data.ghost, 플레이어 평면 좌표).
export const HOP_WARN = 0.7;
export function* hop(e, w, fx, fy, z = 700, warn = HOP_WARN) {
  const to = { x: fx * w.bounds.halfW, y: fy * w.bounds.halfH };
  e.data.ghost = to;
  yield warn;
  e.data.ghost = null;
  e.data.override = { ...to, z };
  Object.assign(e, to, { z });
  e.data.snap = 0.3;
  w.emit('fx', { kind: 'explosion', x: e.x, y: e.y, z: e.z, color: e.color, size: 70 });
  w.emit('sfx', { name: 'glitch' });
}

// 세로로 움직이는 선(가로로 훑는다). 틈은 y 쪽에 난다. dir=1: 왼쪽에서 오른쪽으로.
export function scanLineV(w, dir, gapY, { color = '#4df3ff', width = 36, warn = RASTER_WARN, active = RASTER_SWEEP, gap = RASTER_GAP } = {}) {
  const { halfW, halfH } = w.bounds;
  const x0 = -dir * (halfW + 30);
  const x1 = dir * (halfW + 30);
  const top = -halfH - 70;
  const bottom = halfH + 70;
  const at = (y1, y2) => (u) => ({ x1: lerp(x0, x1, u), x2: lerp(x0, x1, u), y1, y2 });
  const a = Math.max(top + 1, gapY - gap / 2);
  const b = Math.min(bottom - 1, gapY + gap / 2);
  return [
    movingBeam(w, at(top, a), { width, warn, active, color, style: 'scan' }),
    movingBeam(w, at(b, bottom), { width, warn, active, color, style: 'scan' })
  ];
}

// 전체 격자의 한 칸마다 사각 장판. filled(c, r) 가 참인 칸만. 장판은 한꺼번에 예고된다.
export function cellGrid(w, cols, rows, filled, { warn = 1.4, color }) {
  const { halfW, halfH } = w.bounds;
  const cw = (halfW * 2) / cols;
  const ch = (halfH * 2) / rows;
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      if (!filled(c, r)) continue;
      cellHazard(w, -halfW + cw * (c + 0.5), -halfH + ch * (r + 0.5), cw - 8, ch - 8, { warn, color });
    }
  }
  w.emit('sfx', { name: 'warn' });
  return { cw, ch };
}

// 플레이어 칸. 격자 안의 (열, 행)
export const cellOf = (w, cols, rows, x = w.player.x, y = w.player.y) => ({
  c: clamp(Math.floor(((x + w.bounds.halfW) / (w.bounds.halfW * 2)) * cols), 0, cols - 1),
  r: clamp(Math.floor(((y + w.bounds.halfH) / (w.bounds.halfH * 2)) * rows), 0, rows - 1)
});

// 창 크기를 계단으로 줄인다(해상도가 떨어지는 느낌). 마지막 크기에 머문다.
export function stepDown(w, sizes, step = 0.12) {
  for (const [width, height] of sizes) windowCmd(w, 'resize', { width, height, duration: step });
}

// 조각 창 안에서의 과제: 조각마다 플레이어 자리(없으면 가운데)를 노리는 장판과 조준탄
export function pieceTask(w, e, r, k, color) {
  const p = w.player;
  const here = p.x >= r.x0 - 1 && p.x <= r.x1 + 1 && p.y >= r.y0 - 1 && p.y <= r.y1 + 1;
  const t = here ? { x: p.x, y: p.y } : { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 };
  const rw = r.x1 - r.x0;
  const rh = r.y1 - r.y0;
  if (k % 2 === 0) {
    zone(w, t.x, t.y, clamp(Math.min(rw, rh) * 0.3, 36, 70), { warn: 1.3, color });
  } else if (rw > rh) {
    beam(w, t.x, r.y0, t.x, r.y1, { width: Math.min(90, rw * 0.3), warn: 1.3, color });
  } else {
    beam(w, r.x0, t.y, r.x1, t.y, { width: Math.min(80, rh * 0.3), warn: 1.3, color });
  }
  if (here) aimed(w, e, { n: amount(w, 3), spacing: 80, T: 2.0, kind: 'pixel', color, r: 12 });
}
