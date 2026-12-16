// 적/보스 스프라이트. 모두 원점 중심, R = 화면상 반지름(px). 정면(플레이어 쪽)에서 본 모습.
import { VIEW, TAU, clamp, project } from '../core/shared.js';
import { mix, rgba, polyPath, pathPoints, FONT_MONO } from './util.js';
import { drawGlow } from './sprites.js';
import { poseAmount, drawPosed } from './pose.js';
import { paint, circle, eye } from './spritekit.js';
import { sprites4, MOB_COLORS } from './sprites4.js';
import { sprites5 } from './sprites5.js';
import { sprites6 } from './sprites6.js';
import { sprites7, DB_COLORS } from './sprites7.js';
import { sprites8 } from './sprites8.js';
import { sprites9 } from './sprites9.js';
import { drawKernel } from './kernel.js';

const palCache = new Map();

function palette(color, flash) {
  const key = color + flash;
  let p = palCache.get(key);
  if (p) return p;
  const f = (c) => (flash ? mix(c, '#ffffff', flash) : c);
  p = {
    c: f(color),
    l: f(mix(color, '#ffffff', 0.6)),
    m: f(mix(color, '#0d0a18', 0.45)),
    d: f(mix(color, '#0d0a18', 0.76)),
    k: f('#0d0b17'),
    metal: f(mix(color, '#3a3f58', 0.72)),
    w: '#ffffff'
  };
  if (palCache.size > 200) palCache.clear();
  palCache.set(key, p);
  return p;
}

const sprites = {
  drone(g, R, a, P, e, look) {
    const lw = Math.max(1, R * 0.07);
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side, 1);
      pathPoints(g, [R * 0.5, -R * 0.12, R * 1.15, -R * 0.42, R * 1.28, -R * 0.2, R * 0.6, R * 0.2]);
      paint(g, P.m, P.c, lw);
      // 로터
      g.strokeStyle = rgba(P.l, 0.7);
      g.lineWidth = lw;
      const s = Math.cos(a * 34 + side) * R * 0.42;
      g.beginPath(); g.moveTo(R * 1.2 - s, -R * 0.52); g.lineTo(R * 1.2 + s, -R * 0.52); g.stroke();
      g.beginPath(); g.ellipse(R * 1.2, -R * 0.52, R * 0.42, R * 0.09, 0, 0, TAU);
      g.strokeStyle = rgba(P.c, 0.3); g.stroke();
      g.restore();
    }
    polyPath(g, 6, R * 0.74, Math.PI / 6);
    paint(g, P.d, P.c, lw);
    polyPath(g, 6, R * 0.56, Math.PI / 6);
    paint(g, P.metal, null);
    eye(g, 0, 0, R * 0.36, P, look);
    circle(g, 0, R * 0.58, R * 0.07, Math.sin(a * 6) > 0 ? P.l : P.m);
  },

  charger(g, R, a, P, e) {
    const lw = Math.max(1, R * 0.07);
    const rush = clamp(-(e.vz ?? 0) / 700, 0, 1);
    drawGlow(g, '#ff7a2f', 0, 0, R * (1.5 + rush * 0.7 + Math.sin(a * 30) * 0.08), 0.35 + rush * 0.45);
    g.save();
    g.rotate(a * (2 + rush * 6));
    for (let i = 0; i < 3; i++) {
      g.rotate(TAU / 3);
      pathPoints(g, [-R * 0.26, -R * 0.4, 0, -R * 1.35, R * 0.1, -R * 1.28, R * 0.42, -R * 0.3]);
      paint(g, P.m, P.l, lw);
    }
    polyPath(g, 3, R * 0.82, Math.PI / 2);
    paint(g, P.c, P.k, lw);
    g.restore();
    // 원뿔 기수
    g.save();
    g.rotate(-a * 3);
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, R * 0.5, (i / 6) * TAU, ((i + 1) / 6) * TAU);
      g.closePath();
      paint(g, i % 2 ? P.d : P.metal, null);
    }
    g.restore();
    circle(g, 0, 0, R * (0.18 + rush * 0.08), rush > 0.4 ? '#fff0c0' : P.l);
  },

  turret(g, R, a, P, e, look) {
    const lw = Math.max(1, R * 0.07);
    polyPath(g, 8, R * 1.05, a * 0.5);
    paint(g, P.d, P.c, lw);
    for (let i = 0; i < 4; i++) {
      const ang = -a * 0.9 + (i / 4) * TAU;
      const x = Math.cos(ang) * R * 0.86;
      const y = Math.sin(ang) * R * 0.86;
      circle(g, x, y, R * 0.24, P.metal, P.l, lw * 0.8);
      circle(g, x, y, R * 0.1, P.k);
    }
    circle(g, 0, 0, R * 0.62, P.m, P.l, lw);
    // 플레이어 쪽 포신
    const bx = look.x * R * 0.18;
    const by = look.y * R * 0.18;
    circle(g, bx * 0.5, by * 0.5, R * 0.42, P.metal, P.k, lw);
    circle(g, bx, by, R * 0.3, P.c, P.k, lw);
    circle(g, bx, by, R * 0.18, P.k);
    drawGlow(g, P.c, bx, by, R * 0.55, 0.45 + Math.sin(a * 5) * 0.25);
  },

  splitter(g, R, a, P, e, look) {
    const lw = Math.max(1, R * 0.07);
    const sep = R * (0.42 + Math.sin(a * 2.4) * 0.1);
    g.save();
    g.rotate(Math.sin(a * 0.7) * 0.5);
    g.beginPath();
    const n = 32;
    for (let i = 0; i <= n; i++) {
      const th = (i / n) * TAU;
      const pinch = 1 - 0.26 * Math.pow(Math.abs(Math.sin(th)), 6);
      const wob = 1 + Math.sin(th * 5 + a * 6) * 0.05;
      const x = Math.cos(th) * R * 1.18 * wob;
      const y = Math.sin(th) * R * 0.92 * pinch * wob;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.closePath();
    paint(g, rgba(P.m, 0.85), P.c, lw * 1.4);
    g.setLineDash([R * 0.14, R * 0.12]);
    g.strokeStyle = rgba(P.l, 0.8);
    g.lineWidth = lw * 0.7;
    g.beginPath(); g.moveTo(0, -R * 0.66); g.lineTo(0, R * 0.66); g.stroke();
    g.setLineDash([]);
    for (const side of [-1, 1]) {
      circle(g, side * sep, 0, R * 0.4, P.c, P.d, lw);
      circle(g, side * sep + look.x * R * 0.1, look.y * R * 0.1, R * 0.19, P.k);
      circle(g, side * sep - R * 0.1, -R * 0.12, R * 0.08, P.w);
    }
    g.restore();
  },

  splitlet(g, R, a, P, e, look) {
    const lw = Math.max(1, R * 0.1);
    g.beginPath();
    for (let i = 0; i <= 20; i++) {
      const th = (i / 20) * TAU;
      const r = R * (1 + Math.sin(th * 3 + a * 9) * 0.12);
      if (i) g.lineTo(Math.cos(th) * r, Math.sin(th) * r);
      else g.moveTo(Math.cos(th) * r, Math.sin(th) * r);
    }
    g.closePath();
    paint(g, rgba(P.m, 0.9), P.c, lw);
    eye(g, 0, 0, R * 0.5, P, look);
  },

  sniper(g, R, a, P, e, look) {
    const lw = Math.max(1.6, R * 0.1);
    const tele = e.data?.tele ?? 0;
    // 충전 중에는 조준선이 플레이어 쪽으로 뻗는다
    if (tele > 0) {
      g.strokeStyle = rgba('#ffffff', 0.35 + tele * 0.5);
      g.lineWidth = Math.max(1, lw * 0.6);
      g.setLineDash([R * 0.2, R * 0.16]);
      g.beginPath(); g.moveTo(look.x * R * 0.4, look.y * R * 0.4); g.lineTo(look.x * R * 3.2, look.y * R * 3.2); g.stroke();
      g.setLineDash([]);
    }
    // 위아래로 긴 날개
    for (const side of [-1, 1]) {
      g.save();
      g.scale(1, side);
      pathPoints(g, [0, -R * 1.55, R * 0.4, -R * 0.42, 0, -R * 0.55, -R * 0.4, -R * 0.42]);
      paint(g, P.c, P.l, lw);
      g.restore();
      g.save();
      g.scale(side, 1);
      pathPoints(g, [R * 0.5, -R * 0.16, R * 1.25, 0, R * 0.5, R * 0.16]);
      paint(g, P.c, P.l, lw);
      g.restore();
    }
    polyPath(g, 4, R * 0.82, 0);
    paint(g, P.m, P.l, lw);
    circle(g, 0, 0, R * 0.46, P.k, P.c, lw * 1.5);
    const lx = look.x * R * 0.1;
    const ly = look.y * R * 0.1;
    circle(g, lx, ly, R * 0.24, P.c);
    circle(g, lx, ly, R * 0.09, P.w);
    g.strokeStyle = rgba(P.l, 0.75);
    g.lineWidth = Math.max(1.4, lw * 0.6);
    g.save();
    g.rotate(a * 1.3);
    for (let i = 0; i < 4; i++) {
      g.rotate(Math.PI / 2);
      g.beginPath(); g.arc(0, 0, R * 0.98, -0.28, 0.28); g.stroke();
    }
    g.restore();
    drawGlow(g, P.c, lx, ly, R, 0.3 + 0.3 * Math.max(0, Math.sin(a * 3)));
  },

  mine(g, R, a, P, e) {
    const lw = Math.max(1, R * 0.07);
    g.save();
    g.rotate(a * 0.8);
    for (let i = 0; i < 8; i++) {
      g.rotate(TAU / 8);
      const len = i % 2 ? 1.18 : 1.42;
      pathPoints(g, [R * 0.6, -R * 0.2, R * len, 0, R * 0.6, R * 0.2]);
      paint(g, P.metal, P.c, lw * 0.8);
    }
    circle(g, 0, 0, R * 0.82, P.d, P.c, lw);
    g.strokeStyle = P.m;
    g.lineWidth = lw;
    g.beginPath(); g.moveTo(-R * 0.8, 0); g.lineTo(R * 0.8, 0); g.moveTo(0, -R * 0.8); g.lineTo(0, R * 0.8); g.stroke();
    g.restore();
    // 가까워질수록 점멸이 빨라지고, 점화되면 환하게 켜진다
    const near = e.data?.fuse != null ? 1 : 0;
    const blink = 0.5 + 0.5 * Math.sin(a * (5 + near * 14));
    circle(g, 0, 0, R * 0.3, mix(P.m, '#ff3050', blink), P.k, lw);
    drawGlow(g, '#ff3050', 0, 0, R * (1.1 + near * 0.5), 0.3 + blink * 0.5);
  },

  shield(g, R, a, P, e, look) {
    const lw = Math.max(1, R * 0.06);
    polyPath(g, 6, R * 0.62, -a * 0.6);
    paint(g, P.d, P.c, lw);
    eye(g, 0, 0, R * 0.3, P, look);
    // 앞을 가리는 회전 방패판
    g.save();
    g.rotate(a * 0.9);
    for (let i = 0; i < 3; i++) {
      g.rotate(TAU / 3);
      g.beginPath();
      g.arc(0, 0, R * 1.18, -0.78, 0.78);
      g.arc(0, 0, R * 0.72, 0.62, -0.62, true);
      g.closePath();
      paint(g, rgba(P.metal, 0.92), P.l, lw);
      g.strokeStyle = rgba(P.c, 0.9);
      g.lineWidth = lw;
      g.beginPath(); g.arc(0, 0, R * 0.95, -0.5, 0.5); g.stroke();
      circle(g, R * 0.95, 0, R * 0.08, P.l);
    }
    g.restore();
    g.strokeStyle = rgba(P.l, 0.22 + Math.sin(a * 4) * 0.08);
    g.lineWidth = lw;
    polyPath(g, 6, R * 1.36, a * 0.3);
    g.stroke();
  },

  satellite(g, R, a, P, e, look) {
    const lw = Math.max(1, R * 0.06);
    g.save();
    g.rotate(Math.sin(a * 1.1) * 0.18);
    for (const side of [-1, 1]) {
      g.strokeStyle = P.metal;
      g.lineWidth = lw * 2;
      g.beginPath(); g.moveTo(side * R * 0.4, 0); g.lineTo(side * R * 0.7, 0); g.stroke();
      const x = side > 0 ? R * 0.68 : -R * 1.55;
      g.beginPath(); g.rect(x, -R * 0.4, R * 0.87, R * 0.8);
      paint(g, '#122a52', P.c, lw);
      g.strokeStyle = rgba(P.l, 0.45);
      g.lineWidth = Math.max(0.6, lw * 0.5);
      g.beginPath();
      for (let i = 1; i < 3; i++) {
        g.moveTo(x + (R * 0.87 * i) / 3, -R * 0.4);
        g.lineTo(x + (R * 0.87 * i) / 3, R * 0.4);
      }
      g.moveTo(x, 0); g.lineTo(x + R * 0.87, 0);
      g.stroke();
    }
    g.beginPath(); g.rect(-R * 0.52, -R * 0.6, R * 1.04, R * 1.2);
    paint(g, P.d, P.l, lw);
    g.beginPath(); g.moveTo(0, -R * 0.6); g.lineTo(R * 0.2, -R * 1.05);
    g.strokeStyle = P.metal; g.stroke();
    circle(g, R * 0.2, -R * 1.05, R * 0.11, Math.sin(a * 7) > 0 ? '#ff5470' : P.m);
    eye(g, 0, 0, R * 0.38, P, look);
    g.restore();
  },

  // 문지기: 두 기둥과 아치, 열쇠구멍 눈, 방화벽 블록
  boss_gatekeeper(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.025);
    const phase = e.phase ?? 0;
    // 열기: 살짝 죄었다가 문짝·아치·문장이 활짝 갈라지고 속의 핵이 드러난다
    const k = poseAmount(e, 'open');
    const t = e.data?.pose?.name === 'open' ? e.data.pose.t ?? 0 : 0;
    const brace = t > 0 && t < 0.18 ? Math.sin((t / 0.18) * Math.PI) * R * 0.09 : 0;
    const open = Math.sin(a * 0.9) * R * 0.05 + phase * R * 0.06 + k * R * 0.55 - brace;
    drawGlow(g, P.c, 0, 0, R * 1.7, 0.28);
    // 뒤쪽 회전 방화벽
    g.save();
    g.rotate(a * (0.22 + phase * 0.12) + k * 1.1);
    const n = 14;
    for (let i = 0; i < n; i++) {
      g.rotate(TAU / n);
      g.beginPath(); g.rect(R * (1.17 + k * 0.42), -R * 0.1, R * 0.17, R * 0.2);
      paint(g, i % 2 ? P.m : P.d, P.c, lw * 0.7);
    }
    g.restore();
    if (k > 0.01) {
      // 벌어진 틈으로 쏟아지는 빛과 회전하는 빛살
      drawGlow(g, P.c, 0, 0, R * (0.8 + k * 0.9), 0.75 * k);
      g.save();
      g.rotate(a * 0.8);
      g.fillStyle = rgba(P.l, 0.2 * k);
      for (let i = 0; i < 8; i++) {
        g.rotate(TAU / 8);
        pathPoints(g, [0, 0, R * 1.5 * k, -R * 0.1, R * 1.5 * k, R * 0.1]);
        g.fill();
      }
      g.restore();
    }
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side, 1);
      g.translate(open, 0);
      pathPoints(g, [R * 0.48, -R * 0.92, R * 0.92, -R * 0.72, R * 1.02, R * 0.78, R * 0.82, R * 0.98, R * 0.46, R * 0.9]);
      paint(g, P.d, P.c, lw);
      for (let i = 0; i < 5; i++) {
        const y = -R * 0.6 + i * R * 0.3;
        g.beginPath(); g.rect(R * 0.57, y, R * 0.32, R * 0.17);
        const lit = (Math.floor(a * 4) + i) % 5 === 0;
        paint(g, lit ? P.l : P.m, P.k, lw * 0.6);
      }
      pathPoints(g, [R * 0.48, -R * 0.92, R * 0.66, -R * 1.24, R * 0.86, -R * 0.75]);
      paint(g, P.metal, P.l, lw);
      g.restore();
    }
    // 아치: 두 쪽으로 갈라져 젖혀진다
    for (const side of [-1, 1]) {
      g.save();
      g.translate(side * open * 0.9, -k * R * 0.14);
      g.translate(side * R * 0.7, -R * 0.45);
      g.rotate(side * k * 0.45);
      g.translate(-side * R * 0.7, R * 0.45);
      const from = side < 0 ? Math.PI * 1.13 : Math.PI * 1.5;
      const to = side < 0 ? Math.PI * 1.5 : Math.PI * 1.87;
      g.beginPath();
      g.arc(0, -R * 0.18, R * 0.82, from, to);
      g.arc(0, -R * 0.18, R * 0.58, to, from, true);
      g.closePath();
      paint(g, P.metal, P.l, lw);
      g.restore();
    }
    // 중앙 문장: 좌우로 쪼개진다
    const split = k * R * 0.5;
    if (k > 0.01) {
      circle(g, 0, -R * 0.04, R * 0.42 * k, P.k);
      drawGlow(g, P.l, 0, -R * 0.04, R * 0.75 * k, 0.9 * k);
    }
    for (const side of [-1, 1]) {
      g.save();
      g.translate(side * split, 0);
      if (k > 0.01) {
        g.beginPath(); g.rect(side < 0 ? -R : 0, -R, R, R * 2); g.clip();
      }
      polyPath(g, 8, R * 0.56, Math.PI / 8);
      paint(g, P.m, P.l, lw);
      polyPath(g, 8, R * 0.45, Math.PI / 8 + a * 0.4);
      paint(g, P.k, P.c, lw);
      pathPoints(g, [-R * 0.07, R * 0.28, R * 0.07, R * 0.28, R * 0.12, R * 0.48, -R * 0.12, R * 0.48]);
      paint(g, P.l, P.k, lw * 0.5);
      g.restore();
    }
    eye(g, 0, -R * 0.04, R * 0.3 * (1 + k * 0.4), P, look, phase > 0 ? '#ff5b6e' : P.c);
    // 하단 빗장: 문짝을 따라 둘로 빠진다
    const gapHalf = k * R * 0.4;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.rect(side < 0 ? -R * 0.55 - open : gapHalf, R * 0.62, R * 0.55 + open - gapHalf, R * 0.16);
      paint(g, P.metal, P.c, lw);
    }
    g.save();
    g.beginPath();
    g.rect(-R * 0.5 - open, R * 0.64, R * 0.5 + open - gapHalf, R * 0.12);
    g.rect(gapHalf, R * 0.64, R * 0.5 + open - gapHalf, R * 0.12);
    g.clip();
    g.fillStyle = P.c;
    const slide = (a * R * 0.25) % (R * 0.2);
    for (let x = -R * 1.4; x < R * 1.3; x += R * 0.2) {
      pathPoints(g, [x + slide, R * 0.64, x + slide + R * 0.08, R * 0.64,
        x + slide + R * 0.02, R * 0.76, x + slide - R * 0.06, R * 0.76]);
      g.fill();
    }
    g.restore();
  },

  // 압축기: 위아래 유압 프레스와 그 사이에서 눌리는 코어
  boss_compressor(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.025);
    const phase = e.phase ?? 0;
    const beat = Math.pow(Math.max(0, Math.sin(a * (1.6 + phase * 0.5))), 3);
    const wide = Math.max(poseAmount(e, 'open'), poseAmount(e, 'charge'));
    const hit = poseAmount(e, 'slam');
    const gap = R * ((0.46 - beat * 0.16) * (1 - hit) + 0.08 * hit + wide * 0.22);
    drawGlow(g, P.c, 0, 0, R * 1.6, 0.22 + beat * 0.2);
    // 측면 레일
    for (const side of [-1, 1]) {
      g.beginPath(); g.rect(side * R * 1.12 - R * 0.09, -R * 1.15, R * 0.18, R * 2.3);
      paint(g, P.d, P.c, lw);
      g.fillStyle = P.m;
      for (let i = 0; i < 7; i++) {
        const span = R * 2.1;
        const y = -R * 1.05 + ((((i * 0.31 * R + a * R * 0.5 * side) % span) + span) % span);
        g.fillRect(side * R * 1.12 - R * 0.06, y, R * 0.12, R * 0.08);
      }
    }
    for (const side of [-1, 1]) {
      g.save();
      g.scale(1, side);
      // 피스톤
      const rod = R * 1.34 - gap - R * 0.3;
      for (const x of [-R * 0.55, R * 0.55]) {
        g.beginPath(); g.rect(x - R * 0.11, -R * 1.34, R * 0.22, rod);
        paint(g, P.metal, P.k, lw);
        g.fillStyle = rgba(P.l, 0.35);
        g.fillRect(x - R * 0.07, -R * 1.34, R * 0.04, rod);
      }
      // 프레스 판
      pathPoints(g, [-R * 1.03, -gap - R * 0.38, -R * 0.82, -gap - R * 0.58, R * 0.82, -gap - R * 0.58,
        R * 1.03, -gap - R * 0.38, R * 1.03, -gap - R * 0.12, -R * 1.03, -gap - R * 0.12]);
      paint(g, P.m, P.c, lw);
      for (let i = 0; i < 7; i++) {
        const x = -R * 0.98 + i * R * 0.28;
        pathPoints(g, [x, -gap - R * 0.12, x + R * 0.28, -gap - R * 0.12, x + R * 0.14, -gap + R * 0.06]);
        paint(g, P.metal, P.l, lw * 0.7);
      }
      // 경고 줄무늬
      g.save();
      g.beginPath(); g.rect(-R * 0.8, -gap - R * 0.5, R * 1.6, R * 0.14); g.clip();
      g.fillStyle = P.k;
      g.fillRect(-R * 0.8, -gap - R * 0.5, R * 1.6, R * 0.14);
      g.fillStyle = '#ffc247';
      for (let x = -R; x < R; x += R * 0.22) {
        pathPoints(g, [x, -gap - R * 0.5, x + R * 0.1, -gap - R * 0.5,
          x + R * 0.02, -gap - R * 0.36, x - R * 0.08, -gap - R * 0.36]);
        g.fill();
      }
      g.restore();
      g.restore();
    }
    // 눌리는 코어
    g.save();
    const squash = Math.max(beat, hit * 1.8);
    g.scale(1 + squash * 0.22, 1 - squash * 0.24);
    circle(g, 0, 0, R * 0.46, P.d, P.l, lw);
    g.lineWidth = lw * 1.5;
    for (let i = 0; i < 12; i++) {
      const ang = Math.PI * 0.75 + (i / 11) * Math.PI * 1.5;
      g.strokeStyle = i / 11 <= 0.35 + beat * 0.65 ? (i > 8 ? '#ff5b4a' : P.l) : P.m;
      g.beginPath();
      g.moveTo(Math.cos(ang) * R * 0.34, Math.sin(ang) * R * 0.34);
      g.lineTo(Math.cos(ang) * R * 0.43, Math.sin(ang) * R * 0.43);
      g.stroke();
    }
    eye(g, 0, 0, R * 0.27, P, look, phase > 1 ? '#ff5b4a' : P.c);
    g.restore();
  },

  // 루트: 케이블 뿌리, 겹겹이 도는 고리, 세로 동공의 눈, 공전하는 명령어 조각
  boss_root(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.022);
    const phase = e.phase ?? 0;
    drawGlow(g, P.c, 0, 0, R * 2, 0.3 + Math.sin(a * 2) * 0.06);
    g.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const base = (i / 9) * TAU + a * 0.06;
      const sway = Math.sin(a * 1.4 + i * 2.1) * 0.35;
      const x1 = Math.cos(base) * R * 0.55;
      const y1 = Math.sin(base) * R * 0.55;
      const cx = Math.cos(base + sway) * R * 1.15;
      const cy = Math.sin(base + sway) * R * 1.15;
      const x2 = Math.cos(base - sway * 0.6) * R * 1.5;
      const y2 = Math.sin(base - sway * 0.6) * R * 1.5;
      g.strokeStyle = P.d;
      g.lineWidth = R * 0.12;
      g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(cx, cy, x2, y2); g.stroke();
      g.strokeStyle = P.c;
      g.lineWidth = lw;
      g.stroke();
      // 흐르는 데이터
      const k = (a * 0.8 + i * 0.23) % 1;
      const u = 1 - k;
      circle(g, u * u * x1 + 2 * u * k * cx + k * k * x2, u * u * y1 + 2 * u * k * cy + k * k * y2, R * 0.035, P.l);
      circle(g, x2, y2, R * 0.055, P.metal, P.l, lw * 0.7);
    }
    // 고리
    g.lineCap = 'butt';
    for (const [r, speed, n] of [[0.94, 0.35, 3], [0.76, -0.6, 4]]) {
      g.save();
      g.rotate(a * speed * (1 + phase * 0.35));
      for (let i = 0; i < n; i++) {
        g.beginPath();
        g.arc(0, 0, R * r, (i / n) * TAU + 0.12, ((i + 1) / n) * TAU - 0.12);
        g.strokeStyle = P.metal;
        g.lineWidth = R * 0.11;
        g.stroke();
        g.strokeStyle = P.l;
        g.lineWidth = lw * 0.8;
        g.stroke();
      }
      g.restore();
    }
    polyPath(g, 6, R * 0.66, Math.PI / 6);
    paint(g, P.d, P.c, lw * 1.5);
    // 눈
    const blink = Math.max(0.12, 1 - Math.pow(Math.max(0, Math.sin(a * 0.8)), 40));
    const ew = R * 0.52;
    const eh = R * 0.33 * blink;
    g.beginPath();
    g.moveTo(-ew, 0);
    g.quadraticCurveTo(0, -eh * 2, ew, 0);
    g.quadraticCurveTo(0, eh * 2, -ew, 0);
    paint(g, '#12040a', P.l, lw);
    g.save();
    g.clip();
    const ix = look.x * R * 0.12;
    const iy = look.y * R * 0.1;
    circle(g, ix, iy, R * 0.26, phase > 1 ? '#ffb02e' : P.c);
    g.beginPath(); g.ellipse(ix, iy, R * 0.05, R * 0.22, 0, 0, TAU);
    g.fillStyle = '#12040a'; g.fill();
    circle(g, ix - R * 0.09, iy - R * 0.1, R * 0.05, P.w);
    g.restore();
    // 공전하는 명령어 조각
    const words = ['sudo', 'kill', 'fork', 'rm', 'int3', 'halt'];
    g.font = `700 ${Math.max(7, R * 0.12)}px ${FONT_MONO}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const count = 3 + Math.min(3, phase);
    for (let i = 0; i < count; i++) {
      const th = a * 0.7 + (i / count) * TAU;
      const x = Math.cos(th) * R * 1.35;
      const y = Math.sin(th) * R * 0.85;
      const bw = R * 0.42;
      g.fillStyle = 'rgba(14,3,8,0.85)';
      g.fillRect(x - bw / 2, y - R * 0.1, bw, R * 0.2);
      g.strokeStyle = P.c;
      g.lineWidth = lw * 0.7;
      g.strokeRect(x - bw / 2, y - R * 0.1, bw, R * 0.2);
      g.fillStyle = P.l;
      g.fillText(words[i], x, y);
    }
  }
};

Object.assign(sprites, sprites4, sprites5, sprites6, sprites7, sprites8, sprites9, { boss_kernel: drawKernel });

const look = { x: 0, y: 0, flash: 0 };
const glowState = new WeakMap();

// 창 속 그림이나 방향 표시에 쓰는 정지 아이콘
export function drawIcon(ctx, name, x, y, R, age, color = MOB_COLORS[name] ?? DB_COLORS[name] ?? '#ff6a9a', data = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  (sprites[name] ?? sprites.virus)(ctx, R, age, palette(color, 0), { data }, { x: 0, y: 0.4 });
  ctx.restore();
}

// 몸집이 이미 큰 것(벽을 막는 방화벽, 코앞을 지나는 광섬유)은 키우지 않는다
const MOB_SCALE = { firewall: 1, fiber: 1, backupdisk: 1, egg: 1, cryptfile: 1, bot: 1.15, syringe: 1.15 };

const OWN_POSE = { boss_gatekeeper: ['open'], boss_compressor: ['open', 'slam'] };

// 연사 중에는 hitFlash(0.08s)가 빠르게 켜졌다 꺼진다. 그대로 쓰면 깜빡이므로 천천히 사그라들게 한다.
function flashLevel(e, t) {
  let s = glowState.get(e);
  if (!s) glowState.set(e, (s = { v: 0, t }));
  s.v = (e.hitFlash ?? 0) > 0 ? 1 : Math.max(0, s.v - Math.max(0, t - s.t) * 5);
  s.t = t;
  return Math.round(s.v * 2) / 2;
}

// 등장 신호(퍼지는 고리)와 사격 예고(몸으로 모여드는 고리). e.data.tele = 0~1 (1 에서 발사)
function drawMobCues(ctx, e, R, age, P) {
  if (age < 0.7) {
    const u = age / 0.7;
    ctx.strokeStyle = rgba(P.l, (1 - u) * 0.8);
    ctx.lineWidth = Math.max(1.5, R * 0.1);
    ctx.beginPath();
    ctx.arc(0, 0, R * (1.1 + u * 1.9), 0, TAU);
    ctx.stroke();
  }
  const tele = e.data?.tele ?? 0;
  if (tele > 0) {
    const k = clamp(tele, 0, 1);
    drawGlow(ctx, '#ffffff', 0, 0, R * (0.6 + k * 0.5), 0.25 + k * 0.6);
    ctx.strokeStyle = rgba(P.l, 0.35 + k * 0.6);
    ctx.lineWidth = Math.max(1.5, R * 0.09);
    ctx.beginPath();
    ctx.arc(0, 0, R * (2.1 - k * 1.0), 0, TAU);
    ctx.stroke();
  }
}

export function drawEnemy(ctx, e, view, player, t) {
  // 예고 중인 광섬유는 경로만 보인다 (netfx.js)
  if (e.type === 'fiber' && (e.data?.warn ?? 0) > 0) return;
  const z = e.z ?? 0;
  const p = project(e.x ?? 0, e.y ?? 0, z, view);
  const fake = !!e.data?.fake; // 보스의 가짜 분신: 진짜처럼 보여야 한다
  const twin = e.sprite === 'boss_deadlock' && !!e.data?.owner; // 쌍둥이 보스의 다른 쪽
  // 보스는 존재감 있게, 잡몹은 작고 먼 모습이 탄에 묻히지 않게 조금 키운다(판정은 그대로)
  const R = Math.max(3, (e.r ?? 24) * p.s) * (e.isBoss || twin ? 1.18 : fake ? 1.45 : MOB_SCALE[e.sprite ?? e.type] ?? 1.3);
  const age = e.age ?? t;
  const flash = flashLevel(e, t) * (e.isBoss ? 0.26 : 0.55);
  const P = palette(e.color ?? DB_COLORS[e.sprite] ?? '#ff6a9a', flash * (e.data?.reveal ?? 1));
  const pp = project(player?.x ?? 0, player?.y ?? 0, 0, view);
  const dx = pp.x - p.x;
  const dy = pp.y - p.y;
  const d = Math.hypot(dx, dy) || 1;
  const m = Math.min(1, d / 200) / d;
  look.x = dx * m;
  look.y = dy * m;
  look.flash = flash; // 팔레트를 따로 만드는 스프라이트(KERNEL)용

  let alpha = e.isBoss || fake || twin ? 1 : 1 - clamp((z - 500) / VIEW.Z_FAR, 0, 0.4);
  if (age < 0.35) alpha *= age / 0.35;
  if (z < 0) alpha *= clamp(1 + z / 180, 0.15, 1);
  // 모습을 감추는 보스: 완전히 사라지지 않고 흔적은 남는다
  const veil = e.hidden ? 0.1 : 1;
  alpha *= veil;
  // NULL: 드러난 정도만큼만 (체력 바와 후광도)
  const reveal = (e.sprite ?? e.type) === 'nullobj' ? clamp(e.data?.reveal ?? 1, 0, 1) : 1;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.globalAlpha = alpha;
  ctx.lineJoin = 'round';
  // 배경과 분리되는 어두운 후광
  if (veil > 0.5 && reveal > 0.6) drawGlow(ctx, '#000000', 0, 0, R * 1.7, 0.5);
  const mob = !e.isBoss && !fake && !twin && veil > 0.5 && reveal > 0.6;
  // 몸의 색으로 은은히 빛나는 테두리 후광: 어두운 몸이 배경과 탄 사이에서 묻히지 않게
  if (mob) drawGlow(ctx, P.c, 0, 0, R * 1.45, 0.3);
  const draw = sprites[e.sprite] ?? sprites[e.type] ?? sprites.drone;
  // KERNEL 은 부위마다 자세가 달라 직접 연출한다
  if (e.data?.pose && veil === 1 && draw !== drawKernel) drawPosed(ctx, draw, R, age, P, e, look, t, OWN_POSE[e.sprite]);
  else draw(ctx, R, age, P, e, look);
  if (mob) drawMobCues(ctx, e, R, age, P);
  ctx.restore();
  if (veil < 0.5 || reveal < 0.4) return;

  ctx.save();
  ctx.translate(p.x, p.y);
  if (e.invulnerable && !(twin && !e.data.owner.invulnerable)) {
    ctx.strokeStyle = rgba('#bfe9ff', 0.4 + Math.sin(t * 5) * 0.12);
    ctx.lineWidth = 1.5;
    polyPath(ctx, 6, R * 1.55, t * 0.4);
    ctx.stroke();
    ctx.fillStyle = 'rgba(150,210,255,0.07)';
    ctx.fill();
  }
  const maxHp = e.maxHp ?? 0;
  if (!e.isBoss && !fake && !e.data?.keep && maxHp > 0 && e.hp < maxHp && e.hp > 0) {
    const bw = clamp(R * 1.7, 22, 90);
    const y = R * 1.35 + 4;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(-bw / 2 - 1, y - 1, bw + 2, 6);
    const k = clamp(e.hp / maxHp, 0, 1);
    ctx.fillStyle = k > 0.5 ? '#7dffb0' : k > 0.25 ? '#ffd45e' : '#ff5b6e';
    ctx.fillRect(-bw / 2, y, bw * k, 4);
  }
  ctx.restore();
}
