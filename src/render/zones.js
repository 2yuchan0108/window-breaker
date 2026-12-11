// 스테이지 4 배경: 초록 터미널 코드 통로('terminal')와 오류 난 큐브가 떠다니는 구역('virus')
import { VIEW, TAU, clamp, project, createRng } from '../core/shared.js';
import { rgba, mix, makeCanvas, FONT_MONO } from './util.js';
import { drawGlow } from './sprites.js';

const DEPTH = VIEW.Z_FAR * 1.5;

// 게임 속 가상의 터미널 출력
const CODE = [
  '$ mount /dev/wb0 /mnt/core', '[ok] sector table loaded', 'for node in sectors:', '  probe(node.addr)',
  '0x7FA0  4D 5A 90 00 03', '$ ps -e | grep virus', 'WARN pid 666 respawned', 'int main(void) {',
  '  while (alive) tick();', '}', '$ cd /sector/virus', 'trace 10.0.0.7 .... 12ms', 'chmod 000 /gate/2',
  'ACCESS DENIED: gate_3', 'heap: 0x1F00 -> 0x2A00', 'export WB_MODE=hunt', '>> packet 4096 bytes',
  'if (!clean) quarantine();', '$ ./breaker --window', 'sync ........... done', 'segfault at 0x000000',
  'rm -rf /tmp/shards', '01101111 01101011', 'daemon[42]: listening'
];

const PAGE_W = 256;
const PAGE_H = 320;

function codePage(rng) {
  const c = makeCanvas(PAGE_W, PAGE_H);
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(8,60,30,0.2)';
  g.fillRect(0, 0, PAGE_W, PAGE_H);
  g.fillStyle = 'rgba(70,255,140,0.35)';
  g.fillRect(0, 0, PAGE_W, 3);
  g.fillRect(0, PAGE_H - 2, PAGE_W, 2);
  g.font = `700 15px ${FONT_MONO}`;
  g.textBaseline = 'top';
  for (let y = 12; y < PAGE_H - 18; y += 20) {
    if (rng() < 0.14) continue;
    const text = rng.pick(CODE);
    g.fillStyle = /DENIED|WARN|segfault/.test(text) ? '#c9ff7a' : text.startsWith('$') ? '#b8ffd6' : '#3fe07c';
    g.globalAlpha = rng.range(0.55, 1);
    g.fillText(text, text.startsWith('  ') ? 24 : 10, y, PAGE_W - 20);
  }
  return c;
}

function codeRow(text) {
  const c = makeCanvas(320, 28);
  const g = c.getContext('2d');
  g.font = `700 20px ${FONT_MONO}`;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillStyle = '#42e884';
  g.fillText(text, 160, 14, 312);
  return c;
}

// 먼 배경에 천천히 내려오는 글자 기둥
function rainStrip(rng) {
  const c = makeCanvas(18, 360);
  const g = c.getContext('2d');
  g.font = `700 14px ${FONT_MONO}`;
  g.textAlign = 'center';
  for (let i = 0; i < 20; i++) {
    g.fillStyle = `rgba(90,255,150,${((i + 1) / 20) ** 2 * 0.9})`;
    g.fillText(rng.pick(['0', '1', 'A', 'F', '$', '>', '{', '}', '#', '/', '7', 'x']), 9, 16 + i * 17);
  }
  return c;
}

export function createTerminalLayer() {
  const rng = createRng(1337);
  let art = null;
  const rain = Array.from({ length: 26 }, (_, i) => ({
    u: (i + rng.range(0.1, 0.9)) / 26, speed: rng.range(18, 48), off: rng.range(0, 1), strip: i % 5, h: rng.range(0.7, 1.2)
  }));

  function build() {
    art = {
      pages: Array.from({ length: 5 }, () => codePage(rng)),
      rows: CODE.slice(0, 12).map(codeRow),
      rain: Array.from({ length: 5 }, () => rainStrip(rng))
    };
  }

  // 옆벽(x 고정)에 코드 화면을 원근에 맞춰 붙인다: 깊이를 잘게 나눠 각각 아핀 변환
  function wall(ctx, view, page, x, y0, y1, zNear, zFar, side) {
    const SLICES = 5;
    for (let i = 0; i < SLICES; i++) {
      // 왼쪽 벽은 글자가 가까운 곳 → 먼 곳, 오른쪽 벽은 그 반대로 읽힌다
      const za = side < 0 ? zNear + ((zFar - zNear) * i) / SLICES : zFar - ((zFar - zNear) * i) / SLICES;
      const zb = side < 0 ? zNear + ((zFar - zNear) * (i + 1)) / SLICES : zFar - ((zFar - zNear) * (i + 1)) / SLICES;
      const p00 = project(x, y0, za, view);
      const p10 = project(x, y0, zb, view);
      const p01 = project(x, y1, za, view);
      const p11 = project(x, y1, zb, view);
      const sw = PAGE_W / SLICES;
      ctx.save();
      ctx.transform(
        (p10.x - p00.x) / sw, (p10.y - p00.y) / sw,
        (p01.x - p00.x + p11.x - p10.x) / 2 / PAGE_H, (p01.y - p00.y + p11.y - p10.y) / 2 / PAGE_H,
        p00.x, p00.y
      );
      ctx.drawImage(page, i * sw, 0, sw, PAGE_H, 0, 0, sw + 0.6, PAGE_H);
      ctx.restore();
    }
  }

  function draw(ctx, view, w, h, scroll, time, alpha) {
    if (!art) build();
    const HW = Math.max(w * 0.7, 480);
    const HH = Math.max(h * 0.68, 390);

    // 먼 글자 비
    for (const r of rain) {
      const sh = 220 * r.h;
      const y = ((r.off * (h + sh) + time * r.speed) % (h + sh)) - sh;
      ctx.globalAlpha = alpha * 0.17;
      ctx.drawImage(art.rain[r.strip], r.u * w - view.camX * 0.06, y, 11, sh);
    }

    // 바닥/천장 격자
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1;
    const gap = 160;
    const off = gap - (scroll % gap);
    for (let i = 14; i >= 0; i--) {
      const z = off + i * gap - 140;
      const fade = clamp(1 - z / DEPTH, 0, 1);
      const a = project(-HW, HH, z, view);
      const b = project(HW, HH, z, view);
      const c = project(-HW, -HH, z, view);
      const d = project(HW, -HH, z, view);
      ctx.strokeStyle = rgba('#2bff84', 0.03 + fade * 0.16);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(43,255,132,0.1)';
    ctx.beginPath();
    for (let i = -5; i <= 5; i++) {
      for (const y of [HH, -HH]) {
        const a = project((i / 5) * HW, y, -100, view);
        const b = project((i / 5) * HW, y, DEPTH, view);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
    }
    ctx.stroke();

    // 바닥을 타고 다가오는 명령어 줄
    const ROW_GAP = 240;
    const base = Math.floor(scroll / ROW_GAP);
    const rowOff = ROW_GAP - (scroll % ROW_GAP);
    for (let i = 8; i >= 0; i--) {
      const z = rowOff + i * ROW_GAP - 160;
      const n = base + i;
      const x = (((n * 5) % 7) - 3) / 3 * HW * 0.62;
      const p = project(x, HH - 8, z, view);
      const rw = 300 * p.s;
      ctx.globalAlpha = alpha * clamp(1 - z / DEPTH, 0, 1) * 0.5;
      ctx.drawImage(art.rows[n % art.rows.length], p.x - rw / 2, p.y - 18 * p.s, rw, 26 * p.s);
    }

    // 양옆 코드 벽
    const LEN = 330;
    const STEP = 420;
    const count = Math.ceil(DEPTH / STEP);
    const span = count * STEP;
    for (const side of [-1, 1]) {
      const slots = [];
      for (let i = 0; i < count; i++) {
        const raw = i * STEP + (side > 0 ? 190 : 0) - scroll * 0.8;
        const z = ((raw % span) + span) % span - 120;
        const gen = Math.floor(raw / span);
        slots.push({ z, page: (((i * 2 + gen * 3 + (side > 0 ? 1 : 0)) % 5) + 5) % 5, i });
      }
      slots.sort((a, b) => b.z - a.z);
      for (const s of slots) {
        const fade = clamp(1 - s.z / DEPTH, 0, 1);
        const lift = ((s.i % 3) - 1) * HH * 0.1;
        ctx.globalAlpha = alpha * (0.08 + fade * 0.5);
        wall(ctx, view, art.pages[s.page], side * HW * (1 + (s.i % 2) * 0.07), -HH * 0.66 + lift, HH * 0.68 + lift,
          s.z, s.z + LEN, side);
      }
    }

    // 소실점의 프롬프트
    const v = project(0, 0, DEPTH, view);
    ctx.globalAlpha = alpha * 0.5;
    ctx.font = `700 12px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8dffbb';
    ctx.fillText(`wb@terminal:~$ ${Math.floor(time * 1.2) % 2 ? '_' : ' '}`, v.x, v.y - 20);
    ctx.globalAlpha = 1;
  }

  return { draw };
}

const CUBE = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
const FACES = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [4, 5, 1, 0], [3, 2, 6, 7]];
const TAGS = ['ERR', '0xDEAD', 'NULL', '???', 'BAD', '404', 'CRC!', 'NaN'];

export function createVirusLayer() {
  const rng = createRng(666);
  const cubes = Array.from({ length: 24 }, (_, i) => {
    const ang = (i / 24) * TAU * 3 + rng.range(-0.3, 0.3);
    const rad = rng.range(360, 900);
    return {
      x: Math.cos(ang) * rad * 1.15, y: Math.sin(ang) * rad * 0.82, z: (i / 24) * DEPTH,
      size: rng.range(34, 105), rx: rng.range(0, TAU), ry: rng.range(0, TAU),
      sx: rng.range(-0.22, 0.22), sy: rng.range(-0.28, 0.28),
      color: rng.pick(['#ff3ea5', '#9d5cff', '#7dff5e', '#ff3ea5', '#35d7ff']),
      tag: rng.pick(TAGS), phase: rng.range(0, 10), broken: i % 3
    };
  });
  const bits = Array.from({ length: 46 }, () => ({
    x: rng.range(-1100, 1100), y: rng.range(-800, 800), z: rng.range(0, DEPTH), w: rng.range(12, 90), h: rng.range(3, 12),
    color: rng.pick(['#ff3ea5', '#7dff5e', '#9d5cff'])
  }));
  const pts = Array.from({ length: 8 }, () => ({ x: 0, y: 0, z: 0 }));
  const order = [];

  function cube(ctx, view, c, z, time, alpha) {
    // 오류: 가끔(수 초에 한 번) 한 조각이 어긋난 채 잠깐 머문다
    const beat = Math.floor((time + c.phase) / 1.7);
    const jolt = c.broken && ((beat * 7 + c.broken * 3) % 5 === 0) ? c.size * 0.22 : 0;
    const rx = c.rx + time * c.sx;
    const ry = c.ry + time * c.sy;
    const cx = Math.cos(rx);
    const sx = Math.sin(rx);
    const cy = Math.cos(ry);
    const sy = Math.sin(ry);
    for (let i = 0; i < 8; i++) {
      const [x, y, zz] = CUBE[i];
      const X = x * cy + zz * sy;
      const Z = -x * sy + zz * cy;
      const Y = y * cx - Z * sx;
      const Z2 = y * sx + Z * cx;
      const p = project(c.x + X * c.size, c.y + Y * c.size + Math.sin(time * 0.5 + c.phase) * 18, z + Z2 * c.size, view);
      pts[i].x = p.x;
      pts[i].y = p.y;
      pts[i].z = Z2;
    }
    const fade = clamp(1 - z / DEPTH, 0, 1) * clamp((z + 140) / 260, 0, 1) * alpha;
    if (fade < 0.02) return;
    ctx.lineJoin = 'round';
    for (let f = 0; f < 6; f++) {
      const [a, b, d, e] = FACES[f];
      const cross = (pts[b].x - pts[a].x) * (pts[d].y - pts[a].y) - (pts[b].y - pts[a].y) * (pts[d].x - pts[a].x);
      if (cross <= 0) continue;
      ctx.beginPath();
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
      ctx.lineTo(pts[d].x, pts[d].y);
      ctx.lineTo(pts[e].x, pts[e].y);
      ctx.closePath();
      ctx.globalAlpha = fade * 0.78;
      ctx.fillStyle = mix('#0e0520', c.color, 0.1 + (f % 3) * 0.08);
      ctx.fill();
      ctx.globalAlpha = fade * 0.62;
      ctx.strokeStyle = c.color;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // 텍스처를 잃은 면: 체크무늬
      if (f % 3 === c.broken) {
        const at = (u, v) => {
          const x1 = pts[a].x + (pts[b].x - pts[a].x) * u;
          const y1 = pts[a].y + (pts[b].y - pts[a].y) * u;
          const x2 = pts[e].x + (pts[d].x - pts[e].x) * u;
          const y2 = pts[e].y + (pts[d].y - pts[e].y) * u;
          return [x1 + (x2 - x1) * v, y1 + (y2 - y1) * v];
        };
        ctx.globalAlpha = fade * 0.34;
        ctx.fillStyle = c.color;
        for (let i = 0; i < 4; i++) {
          for (let j = 0; j < 4; j++) {
            if ((i + j) % 2) continue;
            ctx.beginPath();
            ctx.moveTo(...at(i / 4, j / 4));
            ctx.lineTo(...at((i + 1) / 4, j / 4));
            ctx.lineTo(...at((i + 1) / 4, (j + 1) / 4));
            ctx.lineTo(...at(i / 4, (j + 1) / 4));
            ctx.fill();
          }
        }
      }
    }
    const m = project(c.x, c.y + Math.sin(time * 0.5 + c.phase) * 18, z, view);
    const R = c.size * m.s;
    if (jolt) {
      // 잘려 나가 옆으로 밀린 잔상
      ctx.globalAlpha = fade * 0.5;
      ctx.strokeStyle = '#35d7ff';
      ctx.lineWidth = 1;
      ctx.strokeRect(m.x - R + jolt * m.s, m.y - R * 0.35, R * 2, R * 0.4);
      ctx.strokeStyle = '#ff3ea5';
      ctx.strokeRect(m.x - R - jolt * m.s, m.y + R * 0.2, R * 2, R * 0.25);
    }
    if (R > 18 && z < 1200) {
      ctx.globalAlpha = fade * 0.75;
      ctx.font = `700 ${Math.round(clamp(R * 0.34, 8, 26))}px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd3ee';
      ctx.fillText(c.tag, m.x, m.y);
    }
  }

  function draw(ctx, view, w, h, scroll, time, alpha) {
    // 감염된 핵: 소실점의 맥동
    const v = project(0, 0, DEPTH, view);
    ctx.globalAlpha = alpha;
    drawGlow(ctx, '#7a1c8f', v.x, v.y, Math.min(w, h) * (0.34 + Math.sin(time * 0.9) * 0.02), 0.5);

    // 일그러진 고리 통로
    const gap = 280;
    const off = gap - (scroll * 0.5 % gap);
    const base = Math.floor((scroll * 0.5) / gap);
    const radius = Math.hypot(w, h) * 0.58;
    ctx.lineWidth = 1;
    for (let i = 7; i >= 0; i--) {
      const z = off + i * gap - 120;
      const p = project(0, 0, z, view);
      ctx.strokeStyle = rgba((base + i) % 3 ? '#8d4dff' : '#ff3ea5', 0.03 + clamp(1 - z / DEPTH, 0, 1) * 0.15);
      ctx.beginPath();
      for (let k = 0; k <= 16; k++) {
        const th = (k % 16) / 16 * TAU;
        const dent = 1 + (((k % 16) * 5 + (base + i) * 3) % 7 - 3) * 0.035;
        const x = p.x + Math.cos(th) * radius * dent * p.s;
        const y = p.y + Math.sin(th) * radius * dent * p.s * 0.82;
        if (k) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }

    // 깨진 데이터 조각
    for (const b of bits) {
      const z = (((b.z - scroll * 0.7) % DEPTH) + DEPTH) % DEPTH;
      const p = project(b.x, b.y, z, view);
      ctx.globalAlpha = alpha * clamp(1 - z / DEPTH, 0, 1) * 0.4;
      ctx.fillStyle = b.color;
      ctx.fillRect(p.x, p.y, b.w * p.s, Math.max(1, b.h * p.s));
    }

    order.length = 0;
    for (const c of cubes) {
      order.push({ c, z: (((c.z - scroll * 0.35) % DEPTH) + DEPTH) % DEPTH - 80 });
    }
    order.sort((a, b) => b.z - a.z);
    for (const o of order) cube(ctx, view, o.c, o.z, time, alpha);
    ctx.globalAlpha = 1;
  }

  return { draw };
}
