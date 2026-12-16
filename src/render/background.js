// 원근 배경: 하늘 그라데이션, 별, 터널/격자. 스테이지마다 색과 구조가 다르다.
import { VIEW, TAU, clamp, project, createRng } from '../core/shared.js';
import { mix, rgba, polyPath, FONT_MONO } from './util.js';
import { drawGlow } from './sprites.js';
import { createTerminalLayer, createVirusLayer } from './zones.js';
import { createNetworkLayer } from './network.js';
import { createPcbLayer } from './pcb.js';
import { createDbLayer } from './dbzone.js';
import { createDisplayLayer } from './displaybg.js';
import { createArcadeLayer } from './arcadebg.js';

export const THEMES = [
  { name: '부팅 섹터', top: '#030b1c', mid: '#06203a', line: '#2fd6e6', accent: '#4b8bff', star: '#bfefff', core: '#1c7fb8' },
  { name: '메모리 협곡', top: '#12071f', mid: '#2a0f33', line: '#ffa44a', accent: '#a86bff', star: '#ffe3c2', core: '#a8541f' },
  { name: '커널 코어', top: '#150308', mid: '#330915', line: '#ff4668', accent: '#ff9a3d', star: '#ffd0d8', core: '#a3163a' },
  { name: '터미널', top: '#010703', mid: '#04200f', line: '#2bff84', accent: '#b6ff5e', star: '#8dffbb', core: '#0f7a3c' },
  { name: '바이러스 구역', top: '#0a0314', mid: '#1d0830', line: '#ff3ea5', accent: '#7dff5e', star: '#e8c8ff', core: '#571a86' },
  { name: '네트워크 구역', top: '#02040f', mid: '#081a3c', line: '#4cc9f0', accent: '#ffb347', star: '#cfe8ff', core: '#1b4f9c' },
  { name: '하드웨어 구역', top: '#020b09', mid: '#07241d', line: '#e0963c', accent: '#7fe8ff', star: '#ffe0b0', core: '#12604a' },
  { name: '데이터베이스 구역', top: '#030614', mid: '#0b1640', line: '#5b9dff', accent: '#ffd166', star: '#cfdcff', core: '#2a47a8' },
  { name: '디스플레이', top: '#06030f', mid: '#16093a', line: '#4df3ff', accent: '#ff4fd8', star: '#e8e0ff', core: '#4a1d96' },
  { name: '아케이드', top: '#0a0414', mid: '#240a3c', line: '#ffd23f', accent: '#ff5a6e', star: '#fff1c8', core: '#7a1d6e' }
];

const TERMINAL = 3;
const VIRUS = 4;
const NETWORK = 5;
const HARDWARE = 6;
const DATABASE = 7;
const DISPLAY = 8;
const ARCADE = 9;
const ZONES = { terminal: TERMINAL, virus: VIRUS, network: NETWORK, hardware: HARDWARE, database: DATABASE, display: DISPLAY, arcade: ARCADE };

// world.zone 이 있으면 구역 배경, 없으면 스테이지 배경
export const themeIndex = (stageIndex, zone) => ZONES[zone] ?? clamp(stageIndex | 0, 0, TERMINAL);

const STAR_COUNT = 230;
const DEPTH = VIEW.Z_FAR * 1.5;

export function createBackground() {
  const rng = createRng(77);
  const stars = Array.from({ length: STAR_COUNT }, () => ({
    x: rng.range(-1700, 1700), y: rng.range(-1300, 1300), z: rng.range(0, DEPTH), b: rng.range(0.35, 1)
  }));
  const blocks = Array.from({ length: 34 }, (_, i) => ({
    side: i % 2 ? 1 : -1, z: (i / 34) * DEPTH, h: rng.range(0.25, 1), w: rng.range(60, 170), off: rng.range(0, 110),
    label: '0x' + rng.int(4096, 65535).toString(16).toUpperCase()
  }));
  let scroll = 0;
  let time = 0;
  let stage = 0;
  let from = THEMES[0];
  let to = THEMES[0];
  let blend = 1;
  let pal = THEMES[0];
  let fromStage = 0;
  const terminal = createTerminalLayer();
  const virus = createVirusLayer();
  const network = createNetworkLayer();
  const pcb = createPcbLayer();
  const database = createDbLayer();
  const display = createDisplayLayer();
  const arcade = createArcadeLayer();

  function setStage(i, zone) {
    const s = themeIndex(i, zone);
    if (s === stage) return;
    fromStage = stage;
    from = pal;
    to = THEMES[s];
    stage = s;
    blend = 0;
  }

  function update(dt, speed) {
    time += dt;
    scroll += dt * 380 * speed;
    if (blend < 1) {
      blend = Math.min(1, blend + dt / 2);
      pal = {};
      for (const k of Object.keys(to)) pal[k] = k === 'name' ? to[k] : mix(from[k], to[k], blend);
      if (blend >= 1) pal = to;
    }
    tint += clamp(tintGoal - tint, -dt * 0.8, dt * 0.8);
    for (const s of stars) {
      s.z -= dt * 520 * speed;
      if (s.z < 0) s.z += DEPTH;
    }
  }

  function drawSky(ctx, view, w, h) {
    const vx = view.cx - view.camX * 0.25;
    const vy = view.cy - view.camY * 0.25;
    const g = ctx.createRadialGradient(vx, vy, 10, vx, vy, Math.hypot(w, h) * 0.62);
    g.addColorStop(0, pal.mid);
    g.addColorStop(1, pal.top);
    ctx.fillStyle = g;
    ctx.fillRect(-30, -30, w + 60, h + 60);
    const pulse = stage === 2 ? 1 + Math.sin(time * 1.8) * 0.12 : 1;
    drawGlow(ctx, pal.core, vx, vy, Math.min(w, h) * 0.33 * pulse, 0.75);
  }

  function drawStars(ctx, view, w, h, strength = 1) {
    ctx.strokeStyle = pal.star;
    ctx.lineCap = 'round';
    for (const s of stars) {
      const p = project(s.x, s.y, s.z, view);
      if (p.x < 0 || p.x > w || p.y < 0 || p.y > h) continue;
      const q = project(s.x, s.y, s.z + 28, view);
      ctx.globalAlpha = strength * s.b * clamp(1 - s.z / DEPTH, 0.08, 0.8);
      ctx.lineWidth = Math.max(0.6, p.s * 2);
      ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function line(ctx, view, x1, y1, z1, x2, y2, z2) {
    const a = project(x1, y1, z1, view);
    const b = project(x2, y2, z2, view);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }

  // 1, 2 스테이지: 사각 격자 통로
  function drawBoxTunnel(ctx, view, HW, HH, walls) {
    const gap = 200;
    const off = gap - (scroll % gap);
    ctx.lineWidth = 1;
    for (let i = 11; i >= 0; i--) {
      const z = off + i * gap - 120;
      const fade = clamp(1 - z / DEPTH, 0, 1);
      ctx.strokeStyle = rgba(pal.line, 0.04 + fade * 0.2);
      ctx.beginPath();
      line(ctx, view, -HW, HH, z, HW, HH, z);
      line(ctx, view, -HW, -HH, z, HW, -HH, z);
      if (walls) {
        line(ctx, view, -HW, -HH, z, -HW, HH, z);
        line(ctx, view, HW, -HH, z, HW, HH, z);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = rgba(pal.line, 0.11);
    ctx.beginPath();
    for (let i = -4; i <= 4; i++) {
      const x = (i / 4) * HW;
      line(ctx, view, x, HH, -100, x, HH, DEPTH);
      line(ctx, view, x, -HH, -100, x, -HH, DEPTH);
    }
    if (walls) {
      for (let i = -2; i <= 2; i++) {
        const y = (i / 3) * HH;
        line(ctx, view, -HW, y, -100, -HW, y, DEPTH);
        line(ctx, view, HW, y, -100, HW, y, DEPTH);
      }
    }
    ctx.stroke();
    // 바닥/천장을 타고 흐르는 데이터 펄스
    ctx.strokeStyle = rgba(pal.accent, 0.55);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const x = (((i * 3) % 9) - 4) / 4 * HW;
      const y = i % 2 ? HH : -HH;
      const z = DEPTH - ((scroll * 2.2 + i * 410) % DEPTH);
      line(ctx, view, x, y, z, x, y, z + 110);
    }
    ctx.stroke();
  }

  // 2 스테이지: 양옆의 메모리 블록 절벽
  function drawCanyon(ctx, view, HW, HH) {
    ctx.lineWidth = 1;
    const sorted = blocks
      .map((b) => ({ b, z: ((b.z - scroll) % DEPTH + DEPTH) % DEPTH }))
      .sort((a, c) => c.z - a.z);
    for (const { b, z } of sorted) {
      const fade = clamp(1 - z / DEPTH, 0, 1);
      const xi = b.side * (HW - b.w - b.off * 0.4);
      const xo = b.side * (HW + 60);
      const top = HH - b.h * HH * 1.5;
      const a = project(xi, top, z, view);
      const c = project(xi, HH, z, view);
      const d = project(xo, top, z, view);
      const e = project(xi, top, z + 120, view);
      const f = project(xi, HH, z + 120, view);
      ctx.fillStyle = rgba(mix(pal.top, pal.accent, 0.14 * fade), 0.82);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(e.x, e.y); ctx.lineTo(f.x, f.y); ctx.lineTo(c.x, c.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = rgba(mix(pal.top, pal.line, 0.16 * fade), 0.82);
      ctx.fillRect(Math.min(a.x, d.x), a.y, Math.abs(d.x - a.x), Math.max(0, c.y - a.y));
      ctx.strokeStyle = rgba(pal.line, 0.08 + fade * 0.28);
      ctx.beginPath();
      ctx.moveTo(d.x, d.y); ctx.lineTo(a.x, a.y); ctx.lineTo(c.x, c.y);
      ctx.moveTo(a.x, a.y); ctx.lineTo(e.x, e.y);
      ctx.stroke();
      if (z < 650 && c.y - a.y > 30) {
        ctx.fillStyle = rgba(pal.line, 0.28 * fade);
        ctx.font = `${Math.round(18 * a.s)}px ${FONT_MONO}`;
        ctx.textAlign = b.side > 0 ? 'left' : 'right';
        ctx.fillText(b.label, a.x + b.side * 6, a.y + 22 * a.s);
      }
    }
  }

  // 3 스테이지: 회전하는 육각 코어 통로
  function drawCoreTunnel(ctx, view, radius) {
    const gap = 210;
    const off = gap - (scroll % gap);
    const base = Math.floor(scroll / gap);
    ctx.lineJoin = 'round';
    for (let i = 10; i >= 0; i--) {
      const z = off + i * gap - 100;
      const fade = clamp(1 - z / DEPTH, 0, 1);
      const p = project(0, 0, z, view);
      const rot = (base + i) * 0.13 + time * 0.08;
      ctx.lineWidth = 1 + fade * 1.6;
      ctx.strokeStyle = rgba((base + i) % 4 ? pal.line : pal.accent, 0.05 + fade * 0.28);
      polyPath(ctx, 6, radius * p.s, rot, p.x, p.y);
      ctx.stroke();
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(pal.line, 0.12);
    ctx.beginPath();
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU + time * 0.08;
      const x = Math.cos(a) * radius * 0.96;
      const y = Math.sin(a) * radius * 0.96;
      line(ctx, view, x, y, -60, x, y, DEPTH);
    }
    ctx.stroke();
  }

  // 구역 색이 터미널로 번진다(world.tint = {color, amount}). 서서히 들어오고 빠진다.
  let tintColor = null;
  let tintGoal = 0;
  let tint = 0;

  function setTint(next, instant = false) {
    if (next?.color) tintColor = next.color;
    tintGoal = next?.color ? clamp(next.amount ?? 1, 0, 1) : 0;
    if (instant) tint = tintGoal;
  }

  // 가장자리에서 뻗어 들어오는 감염 줄기의 모양(고정)
  const veins = Array.from({ length: 18 }, (_, i) => ({
    a: (i / 18) * TAU + rng.range(-0.15, 0.15), len: rng.range(0.35, 0.95), phase: rng.range(0, TAU),
    bends: Array.from({ length: 6 }, () => rng.range(-1, 1))
  }));

  function drawTint(ctx, view, w, h) {
    if (tint < 0.005 || !tintColor) return;
    const cx = view.cx;
    const cy = view.cy;
    const R = Math.hypot(w, h) * 0.55;
    const wave = (inner, outer) => {
      const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, R);
      g.addColorStop(0, rgba(tintColor, inner));
      g.addColorStop(1, rgba(tintColor, outer));
      ctx.fillStyle = g;
      ctx.fillRect(-30, -30, w + 60, h + 60);
    };
    ctx.save();
    // 색조 자체를 바꾼 뒤(초록 코드가 구역 색이 된다), 가장자리에 빛을 얹는다
    ctx.globalCompositeOperation = 'color';
    wave(0.45 * tint, 0.95 * tint);
    ctx.globalCompositeOperation = 'source-over';
    wave(0, (0.2 + Math.sin(time * 1.6) * 0.04) * tint);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const v of veins) {
      const reach = v.len * tint * (0.88 + 0.12 * Math.sin(time * 0.9 + v.phase));
      // 화면 가장자리에서 시작해 안으로
      const edge = (a) => Math.min(w * 0.52 / Math.max(1e-3, Math.abs(Math.cos(a))), h * 0.52 / Math.max(1e-3, Math.abs(Math.sin(a))));
      const pts = [[cx + Math.cos(v.a) * edge(v.a), cy + Math.sin(v.a) * edge(v.a)]];
      for (let i = 0; i < v.bends.length; i++) {
        const u = (i + 1) / v.bends.length;
        const a = v.a + v.bends[i] * 0.13 + Math.sin(time * 0.7 + v.phase + i) * 0.025;
        const r = edge(a) * (1 - reach * u * 0.55);
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      for (let i = 1; i < pts.length; i++) {
        ctx.strokeStyle = rgba(tintColor, 0.4 * tint * (1 - (i - 1) / pts.length));
        ctx.lineWidth = Math.max(0.8, (pts.length - i) * 1.1);
        ctx.beginPath(); ctx.moveTo(...pts[i - 1]); ctx.lineTo(...pts[i]); ctx.stroke();
      }
      // 줄기를 타고 안으로 흐르는 조각
      const u = (time * 0.35 + v.phase) % 1;
      const k = u * (pts.length - 1);
      const i = Math.floor(k);
      const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * (k - i);
      const y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * (k - i);
      ctx.fillStyle = rgba(mix(tintColor, '#ffffff', 0.4), 0.8 * tint * (1 - u));
      ctx.fillRect(x - 3, y - 3, 6, 6);
    }
    ctx.restore();
  }

  function draw(ctx, view, w, h) {
    drawSky(ctx, view, w, h);
    const HW = Math.max(w * 0.68, 460);
    const HH = Math.max(h * 0.68, 380);
    const layer = (i, alpha) => {
      if (alpha <= 0.01) return;
      ctx.globalAlpha = alpha;
      if (i === TERMINAL) terminal.draw(ctx, view, w, h, scroll, time, alpha);
      else if (i === VIRUS) virus.draw(ctx, view, w, h, scroll, time, alpha);
      else if (i === NETWORK) network.draw(ctx, view, w, h, scroll, time, alpha);
      else if (i === HARDWARE) pcb.draw(ctx, view, w, h, scroll, time, alpha);
      else if (i === DATABASE) {
        database.draw(ctx, view, w, h, scroll, time, alpha);
        // 몹·탄·표 라벨이 앞으로 나오도록 배경을 눌러 준다
        ctx.save();
        ctx.globalAlpha = 0.42 * alpha;
        ctx.fillStyle = '#030718';
        ctx.fillRect(-w, -h, w * 3, h * 3);
        ctx.restore();
      }
      else if (i === DISPLAY) display.draw(ctx, view, w, h, scroll, time, alpha);
      else if (i === ARCADE) arcade.draw(ctx, view, w, h, scroll, time, alpha);
      else if (i === 0) drawBoxTunnel(ctx, view, HW, HH, true);
      else if (i === 1) { drawBoxTunnel(ctx, view, HW, HH, false); drawCanyon(ctx, view, HW, HH); }
      else drawCoreTunnel(ctx, view, Math.hypot(HW, HH) * 0.86);
      ctx.globalAlpha = 1;
    };
    if (blend < 1) layer(fromStage, 1 - blend);
    layer(stage, blend);
    drawTint(ctx, view, w, h);
    // 터미널/바이러스 구역에서는 별을 옅게
    drawStars(ctx, view, w, h, stage >= TERMINAL ? 0.4 : 1);
  }

  return { setStage, setTint, update, draw, get palette() { return pal; } };
}
