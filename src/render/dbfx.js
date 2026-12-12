// 데이터베이스 구역의 연출: 쿼리 문장, 좌우 반전 경고, 지워진 화면, 지워진 조준선의 커서 점.
// 광과민 배려: 경고는 서서히 나타나고 깜빡이지 않는다.
import { clamp, lerp, project } from '../core/shared.js';
import { rgba, makeCanvas, pathPoints, FONT_UI, FONT_MONO } from './util.js';

const TOP = 36; // 타이틀 바 아래

// 지워진 영역(화면 중심 기준 좌상단) → 화면 좌표
const holes = (world, W, H) => (world.erased ?? [])
  .filter((e) => e && e.w > 0 && e.h > 0)
  .map((e) => ({ x: Math.round(W / 2 + (e.x ?? 0)), y: Math.round(H / 2 + (e.y ?? 0)), w: Math.round(e.w), h: Math.round(e.h) }));

// 가장자리 띠로 지워진 만큼을 뺀, 글자를 놓을 수 있는 구역
export function safeArea(world, W, H) {
  let left = 0;
  let top = 0;
  let right = W;
  let bottom = H;
  for (const r of holes(world, W, H)) {
    if (r.w >= r.h) {
      if (r.y <= 2) top = Math.max(top, r.y + r.h);
      else if (r.y + r.h >= H - 2) bottom = Math.min(bottom, r.y);
    } else if (r.x <= 2) left = Math.max(left, r.x + r.w);
    else if (r.x + r.w >= W - 2) right = Math.min(right, r.x);
  }
  return { x: left, y: top, w: Math.max(200, right - left), h: Math.max(200, bottom - top) };
}

// 문장에서 눈에 띄어야 하는 낱말의 색
const WORDS = [
  [/^(DELETE|DROP|TRUNCATE|UPDATE|SELECT|FROM|WHERE|TABLE|DATABASE)$/i, '#8fc4ff'],
  [/^(AND|OR|NOT|IN)$/i, '#ffd45e'],
  [/빨강|빨간|적색|RED/i, '#ff6a6a'],
  [/파랑|파란|청색|BLUE/i, '#5fa8ff'],
  [/초록|녹색|GREEN/i, '#5dff9b'],
  [/노랑|노란|YELLOW/i, '#ffe45e'],
  [/보라|PURPLE/i, '#c795ff']
];
const SHAPES = { 빨강: '●', 파랑: '■', 노랑: '▲' };
const wordColor = (word) => WORDS.find(([re]) => re.test(word))?.[1] ?? '#ffffff';

// 낱말 단위로 줄을 나눈다. AND/OR 앞에서 우선 끊는다.
function wrap(ctx, words, maxW) {
  const lines = [[]];
  let width = 0;
  const space = ctx.measureText(' ').width;
  for (const word of words) {
    const w = ctx.measureText(word).width;
    if (width && width + space + w > maxW) {
      lines.push([]);
      width = 0;
    }
    lines[lines.length - 1].push({ word, w });
    width += (width ? space : 0) + w;
  }
  return { lines, space };
}

export function createDbFx() {
  let text = '';
  let total = 1;
  let left = 0;
  let show = 0;
  let confused = 0;
  let confusedMax = 1;
  let flip = 0;
  let pattern = null;

  function reset() {
    text = '';
    show = confused = flip = left = 0;
  }

  function update(dt, world) {
    const q = world.query;
    if (q?.text) {
      const now = Math.max(0, q.left ?? 0);
      // 새 문장이거나 시간이 다시 늘어나면 막대를 처음부터
      if (q.text !== text || now > left + 0.25) total = Math.max(0.1, q.total ?? now);
      text = q.text;
      left = now;
      show = Math.min(1, show + dt * 6);
    } else {
      show = Math.max(0, show - dt * 5);
      left = 0;
      if (show <= 0) text = '';
    }
    const c = Math.max(0, world.player?.confused ?? 0);
    if (c > confused + 0.2) confusedMax = c;
    confused = c;
    flip = lerp(flip, c > 0 ? 1 : 0, Math.min(1, dt * 7));
  }

  // 쿼리의 표: 칸마다 색(과 도형), 행·열 번호. 장판보다 아래에 그린다.
  function drawGrid(ctx, world, view) {
    const cells = world.query?.cells;
    if (!cells?.length || show <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = show;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const c of cells) {
      const q = project(c.x ?? 0, c.y ?? 0, 0, view);
      const w = c.w * q.s;
      const h = c.h * q.s;
      const tint = c.tint ?? '#8fc4ff';
      ctx.fillStyle = rgba(tint, 0.13);
      ctx.fillRect(q.x - w / 2 + 3, q.y - h / 2 + 3, w - 6, h - 6);
      ctx.strokeStyle = rgba(tint, 0.8);
      ctx.lineWidth = 3;
      ctx.strokeRect(q.x - w / 2 + 4.5, q.y - h / 2 + 4.5, w - 9, h - 9);
      // 색 이름은 도형과 함께: 색을 구별하기 어려워도 읽을 수 있게
      const size = clamp(Math.min(w / 7, h / 5), 13, 24);
      // 맨 윗줄은 쿼리 문장 상자에 가리지 않도록 칸 맨 아래에 한 줄로 쓴다
      const top = c.row === 1;
      const y = top ? q.y + h / 2 - size : q.y;
      const name = `${SHAPES[c.color] ?? '◆'} ${c.color ?? ''}`;
      const place = `행 ${c.row} · 열 ${c.col}`;
      const lines = top
        ? [[`${name}  ${place}`, y, tint, 900, size]]
        : [[name, y, tint, 900, size], [place, y + size * 1.15, '#ffffff', 800, Math.round(size * 0.8)]];
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      for (const [label, ly, fill, weight, px] of lines) {
        ctx.font = `${weight} ${px}px ${FONT_UI}`;
        ctx.strokeText(label, q.x, ly);
        ctx.fillStyle = fill;
        ctx.fillText(label, q.x, ly);
      }
    }
    ctx.restore();
  }

  const NAMES = { dupe: '중복', index: '인덱스', nullobj: 'NULL', injector: '인젝션' };

  // 중복 데이터의 짝(함께 없애야 한다)과 몹 이름표
  function drawTags(ctx, world, view) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 12px ${FONT_UI}`;
    const text = (label, x, y, color) => {
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(label, x, y);
      ctx.fillStyle = color;
      ctx.fillText(label, x, y);
    };
    for (const e of world.enemies ?? []) {
      const name = NAMES[e.sprite];
      if (e.dead || !name || (e.sprite === 'nullobj' && !(e.data?.reveal > 0.5))) continue;
      const q = project(e.x, e.y, e.z, view);
      const below = q.y + (e.r ?? 30) * q.s + 12;
      if (e.sprite !== 'dupe') {
        text(name, q.x, below, '#dbe7ff');
        continue;
      }
      const other = e.data?.pair;
      const together = other && !other.dead;
      if (together && !e.data.second) {
        const o = project(other.x, other.y, other.z, view);
        ctx.strokeStyle = rgba('#e0b3ff', 0.75);
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 7]);
        ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(o.x, o.y); ctx.stroke();
        ctx.setLineDash([]);
      }
      const left = e.data?.revive ?? 0;
      text(together ? '중복 ×2' : left > 0 ? `복원까지 ${left.toFixed(1)}초` : '중복', q.x, below, left > 0 ? '#ffd84d' : '#e0b3ff');
    }
  }

  // 인덱스가 색인해 둔 자리
  function drawMarks(ctx, world, view) {
    ctx.save();
    drawTags(ctx, world, view);
    ctx.lineWidth = 2;
    for (const e of world.enemies ?? []) {
      if (e.dead || e.sprite !== 'index') continue;
      ctx.strokeStyle = rgba(e.color ?? '#7ee8fa', 0.5);
      for (const m of e.data?.marks ?? []) {
        const q = project(m.x, m.y, 0, view);
        ctx.strokeRect(q.x - 7, q.y - 7, 14, 14);
        ctx.beginPath();
        ctx.moveTo(q.x - 11, q.y); ctx.lineTo(q.x + 11, q.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 화면 위의 큰 쿼리 문장과 남은 시간
  function drawQuery(ctx, world, area, bossShown) {
    if (!text || show <= 0.01) return;
    const compact = area.w < 720;
    const maxW = Math.min(760, area.w - 24);
    const size = compact ? 22 : 30;
    ctx.save();
    ctx.globalAlpha = show;
    ctx.font = `800 ${size}px ${FONT_MONO}`;
    let fs = size;
    let layout = wrap(ctx, String(text).split(/\s+/).filter(Boolean), maxW - 32);
    while (layout.lines.length > 2 && fs > 16) {
      fs -= 2;
      ctx.font = `800 ${fs}px ${FONT_MONO}`;
      layout = wrap(ctx, String(text).split(/\s+/).filter(Boolean), maxW - 32);
    }
    const { lines, space } = layout;
    const widths = lines.map((l) => l.reduce((s, o) => s + o.w, 0) + space * (l.length - 1));
    const w = clamp(Math.max(...widths) + 40, Math.min(300, maxW), maxW);
    const lh = fs * 1.25;
    const h = 24 + lines.length * lh + 14;
    const cx = area.x + area.w / 2;
    const x = cx - w / 2;
    const y = Math.max(area.y + 8, TOP + (bossShown ? 98 : 54)) - (1 - show) * 10;

    ctx.fillStyle = 'rgba(3,7,24,0.9)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#5b9dff';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `800 11px ${FONT_UI}`;
    ctx.fillStyle = '#ffd45e';
    ctx.fillText('▶ QUERY · 조건에 맞는 칸이 삭제된다', x + 10, y + 12);
    ctx.textAlign = 'right';
    ctx.font = `800 13px ${FONT_MONO}`;
    ctx.fillStyle = left < 1 ? '#ff8a8a' : '#ffffff';
    ctx.fillText(`${left.toFixed(1)}s`, x + w - 10, y + 12);

    ctx.textAlign = 'left';
    ctx.font = `800 ${fs}px ${FONT_MONO}`;
    lines.forEach((line, i) => {
      let at = cx - widths[i] / 2;
      for (const { word, w: ww } of line) {
        ctx.fillStyle = wordColor(word);
        ctx.fillText(word, at, y + 24 + lh * (i + 0.5));
        at += ww + space;
      }
    });
    // 남은 시간 바
    const k = clamp(left / total, 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x + 8, y + h - 11, w - 16, 6);
    ctx.fillStyle = k > 0.35 ? '#5fd0ff' : '#ff6a6a';
    ctx.fillRect(x + 8, y + h - 11, (w - 16) * k, 6);
    ctx.restore();
  }

  // 좌우 반전: 양옆의 보랏빛 띠와 기체 위의 ⇄ 표시
  function drawConfused(ctx, world, view, W, H) {
    if (flip <= 0.01) return;
    const p = world.player;
    ctx.save();
    for (const [x0, x1] of [[0, 90], [W, W - 90]]) {
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, `rgba(190,90,255,${0.34 * flip})`);
      g.addColorStop(1, 'rgba(190,90,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(Math.min(x0, x1), 0, 90, H);
    }
    ctx.globalAlpha = flip;
    const q = project(p.x, p.y, 0, view);
    const x = clamp(q.x, 90, W - 90);
    const y = clamp(q.y - 72, TOP + 30, H - 40);
    const bw = 148;
    ctx.fillStyle = 'rgba(24,6,40,0.88)';
    ctx.fillRect(x - bw / 2, y - 19, bw, 38);
    ctx.strokeStyle = '#d69bff';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - bw / 2, y - 19, bw, 38);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 15px ${FONT_UI}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('⇄ 좌우 반전!', x, y - 4);
    ctx.fillStyle = '#d69bff';
    ctx.fillRect(x - bw / 2 + 8, y + 10, (bw - 16) * clamp(confused / confusedMax, 0, 1), 4);
    // 기체 양옆의 엇갈린 화살표
    ctx.fillStyle = '#d69bff';
    for (const s of [-1, 1]) {
      const ax = q.x + s * 54;
      const ay = q.y + s * 7;
      pathPoints(ctx, [ax - s * 12, ay, ax, ay - 8, ax, ay - 3, ax + s * 12, ay - 3, ax + s * 12, ay + 3, ax, ay + 3, ax, ay + 8]);
      ctx.fill();
    }
    ctx.restore();
  }

  // 지워진 자리의 어두운 NULL 무늬
  function nullPattern(ctx) {
    if (!pattern) {
      const c = makeCanvas(76, 48);
      const g = c.getContext('2d');
      g.fillStyle = '#04030a';
      g.fillRect(0, 0, 76, 48);
      g.font = `700 12px ${FONT_MONO}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = 'rgba(150,140,200,0.3)';
      g.fillText('NULL', 19, 12);
      g.fillText('NULL', 57, 36);
      pattern = ctx.createPattern(c, 'repeat');
    }
    return pattern;
  }

  // inCanvas: 창 효과가 꺼져 있어 창 모양을 도려낼 수 없을 때
  function drawErased(ctx, world, W, H, t, inCanvas) {
    const list = holes(world, W, H);
    if (!list.length) return;
    ctx.save();
    for (const r of list) {
      ctx.clearRect(r.x, r.y, r.w, r.h);
      if (inCanvas) {
        ctx.fillStyle = nullPattern(ctx);
        ctx.fillRect(r.x, r.y, r.w, r.h);
      }
    }
    // 가장자리: 남은 화면 쪽으로 부스러지는 픽셀과 잘린 선
    const inside = (x, y) => list.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
    for (const r of list) {
      const edges = [
        [r.x, r.y, 1, 0, r.w, 0, -1], [r.x, r.y + r.h, 1, 0, r.w, 0, 1],
        [r.x, r.y, 0, 1, r.h, -1, 0], [r.x + r.w, r.y, 0, 1, r.h, 1, 0]
      ];
      for (const [x0, y0, dx, dy, len, nx, ny] of edges) {
        for (let d = 0; d < len; d += 12) {
          const x = x0 + dx * (d + 6);
          const y = y0 + dy * (d + 6);
          const ox = x + nx * 2;
          const oy = y + ny * 2;
          // 화면 밖이나 다른 지워진 영역과 맞닿은 곳은 그리지 않는다
          if (ox <= 0 || ox >= W || oy <= 0 || oy >= H || inside(ox, oy)) continue;
          ctx.fillStyle = 'rgba(200,225,255,0.85)';
          ctx.fillRect(x - (dx ? 6 : 1), y - (dy ? 6 : 1), dx ? 12 : 2, dy ? 12 : 2);
          const n = (d * 7 + r.x + r.y) % 5;
          const drift = (t * 7 + n * 5) % 18;
          ctx.fillStyle = rgba('#7fb4ff', 0.55 * (1 - drift / 18));
          const s = 3 + (n % 3) * 2;
          ctx.fillRect(x + nx * (3 + drift) - s / 2, y + ny * (3 + drift) - s / 2, s, s);
        }
      }
    }
    ctx.restore();
  }

  // 조준선이 지워져도 커서 위치는 알 수 있게
  function drawCursorDot(ctx, x, y) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  return { reset, update, drawGrid, drawMarks, drawQuery, drawConfused, drawErased, drawCursorDot };
}
