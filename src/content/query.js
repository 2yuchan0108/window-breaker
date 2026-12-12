// 데이터베이스 구역의 기믹 「쿼리」: 전장이 표로 나뉘고, 문장의 조건에 맞는 칸이 삭제된다.
// world.query = { text, left, cols, rows, cells:[{x,y,w,h,row,col,color,tint}] } (x,y 는 칸 중심, row/col 은 1부터).
// 표는 렌더러가 cells 로 그리고, 삭제될 칸은 읽을 시간이 지난 뒤에야 rect 장판으로 예고한다.

export const QUERY_COLORS = { 빨강: '#ff5d73', 파랑: '#4ea8ff', 노랑: '#ffd84d' };
export const QUERY_WARN = 0.3;   // 삭제 칸 예고. 길면 문장을 안 읽고 빨간 칸만 피하면 되므로 아주 짧게
const ACTIVE = 0.25;
const NAMES = Object.keys(QUERY_COLORS);
// 장판이 뜨기 전에 문장을 읽는 시간
const readTime = (w, level) => (w.diff.density < 0.9 ? 3.2 : w.diff.density > 1.1 ? 2.2 : 2.6) + (level > 2 ? 0.5 : 0);

const matches = (cell, t) => {
  const hit = t.key === '색' ? cell.color === t.value : (t.key === '행' ? cell.row : cell.col) === t.value;
  return t.not ? !hit : hit;
};
const termText = (t) => `${t.not ? 'NOT ' : ''}${t.key} = ${t.value}`;
const isDeleted = (cell, { terms, join }) =>
  (join === 'OR' ? terms.some((t) => matches(cell, t)) : terms.every((t) => matches(cell, t)));

function makeCells(w, cols, rows) {
  const { halfW, halfH } = w.bounds;
  const cw = (halfW * 2) / cols;
  const ch = (halfH * 2) / rows;
  // 색마다 같은 수가 되게 섞는다
  const colors = Array.from({ length: cols * rows }, (_, i) => NAMES[i % NAMES.length]);
  for (let i = colors.length - 1; i > 0; i--) {
    const j = w.rng.int(0, i);
    [colors[i], colors[j]] = [colors[j], colors[i]];
  }
  return colors.map((color, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return {
      x: -halfW + cw * (col + 0.5), y: -halfH + ch * (row + 0.5), w: cw, h: ch,
      row: row + 1, col: col + 1, color, tint: QUERY_COLORS[color]
    };
  });
}

function makeTerm(w, cols, rows, key, not) {
  const value = key === '색' ? w.rng.pick(NAMES) : w.rng.int(1, key === '행' ? rows : cols);
  return { key, value, not };
}

// level 1: 조건 하나 / 2: AND·OR·NOT / 3: NOT 이 섞인 두 조건
function makeCondition(w, level, cols, rows) {
  const keys = ['색', '행', '열'];
  const a = w.rng.pick(keys);
  const b = w.rng.pick(keys.filter((k) => k !== a));
  if (level <= 1) return { terms: [makeTerm(w, cols, rows, a, false)], join: 'AND' };
  if (level === 2) {
    if (w.rng() < 0.3) return { terms: [makeTerm(w, cols, rows, a, true)], join: 'AND' };
    return { terms: [makeTerm(w, cols, rows, a, false), makeTerm(w, cols, rows, b, false)], join: w.rng() < 0.7 ? 'OR' : 'AND' };
  }
  const first = w.rng() < 0.5;
  return {
    terms: [makeTerm(w, cols, rows, a, first), makeTerm(w, cols, rows, b, !first || w.rng() < 0.3)],
    join: w.rng() < 0.5 ? 'AND' : 'OR'
  };
}

// 항상 안전한 칸이 남고, 되도록 지금 선 칸이 지워져 움직여야 하는 문제를 고른다.
export function makeQuery(w, level) {
  const cols = 3;
  const rows = level <= 1 ? 2 : 3;
  const p = w.player;
  let fallback = null;
  for (let i = 0; i < 200; i++) {
    const cells = makeCells(w, cols, rows);
    const cond = makeCondition(w, level, cols, rows);
    const deleted = cells.filter((c) => isDeleted(c, cond));
    if (!deleted.length || deleted.length === cells.length) continue;
    const q = { cols, rows, cells, deleted, text: `DELETE WHERE ${cond.terms.map(termText).join(` ${cond.join} `)}` };
    fallback = q;
    const under = deleted.some((c) => Math.abs(p.x - c.x) <= c.w / 2 && Math.abs(p.y - c.y) <= c.h / 2);
    if (under) return q;
  }
  return fallback;
}

// 조건 팝업은 게임 창 '바깥' 위쪽에 뜬다. 화면 위 여백이 좁으므로 게임 창을 내려 자리를 만든다.
export const POPUP_H = 100;
export const makeRoom = (w) => w.emit('window', { action: 'move', dx: 0, dy: 60, duration: 0.25 });

// 쿼리 한 번. 남은 장판이 모두 사라진 뒤에 시작한다(그동안과 쿼리 중에는 다른 장판이 생기지 않는다).
export function* queryRound(w, level) {
  w.queryPending = true;
  yield () => !w.query && w.hazards.every((h) => h.dead);
  const q = makeQuery(w, level);
  const read = readTime(w, level);
  const total = read + QUERY_WARN;
  const view = { text: q.text, left: total, total, cols: q.cols, rows: q.rows, cells: q.cells };
  w.query = view;
  w.queryPending = false;
  // 읽는 동안에는 탄막을 멈추고 화면의 탄도 치운다. 조건에만 집중할 수 있게.
  w.clearBullets();
  w.quiet = true;
  // 조건 팝업 창. 게임 창 바깥, 바로 위에 뜬다.
  makeRoom(w);
  const popup = {
    id: 'query', kind: 'query', x: 0, y: -(w.bounds.halfH + 36) - POPUP_H / 2 - 2, w: 480, h: POPUP_H, t: 0,
    state: 'read', text: q.text, left: total, total
  };
  w.overlays.push(popup);
  const finish = () => {
    w.quiet = false;
    w.overlays = w.overlays.filter((o) => o !== popup);
  };
  w.emit('sfx', { name: 'query' });
  let t = 0;
  let warned = false;
  let fired = false;
  yield (dt) => {
    if (w.query !== view) return true; // 원복됐으면 끝
    t += dt;
    view.left = popup.left = Math.max(0, total - t);
    if (!warned && t >= read) {
      warned = true;
      for (const c of q.deleted) {
        w.spawnHazard({ shape: 'rect', x: c.x, y: c.y, w: c.w, h: c.h, warn: QUERY_WARN, active: ACTIVE, damage: 1, color: '#ff3366' });
      }
    }
    if (!fired && t >= total) {
      fired = true;
      w.emit('sfx', { name: 'delete' });
      w.emit('shake', { power: 8, duration: 0.25 });
      finish(); // 삭제되는 순간부터 탄막이 다시 시작된다
    }
    return t >= total + ACTIVE;
  };
  finish();
  if (w.query === view) w.query = null;
}

export function* queryLoop(w, level, { delay = 3, every = 6 } = {}) {
  yield delay;
  for (;;) {
    yield* queryRound(w, level);
    yield every;
  }
}
