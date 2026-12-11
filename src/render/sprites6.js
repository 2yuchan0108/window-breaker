// 구역 3 「하드웨어」 스프라이트. 규약은 enemies.js 와 같다: 원점 중심, R = 화면상 반지름.
import { TAU, clamp } from '../core/shared.js';
import { rgba, polyPath, pathPoints, FONT_MONO } from './util.js';
import { drawGlow } from './sprites.js';
import { paint, circle, eye } from './spritekit.js';

const lineW = (R, k = 0.07) => Math.max(1, R * k);

function box(g, x, y, w, h, fill, stroke, lw) {
  g.beginPath();
  g.rect(x, y, w, h);
  paint(g, fill, stroke, lw);
}

function text(g, str, x, y, size, color, weight = 800) {
  g.font = `${weight} ${Math.max(6, size)}px ${FONT_MONO}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(str, x, y);
}

// 칩 둘레의 다리
function pins(g, half, n, len, color, width) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const p = -half * 0.8 + (i / (n - 1)) * half * 1.6;
    g.moveTo(p, -half); g.lineTo(p, -half - len);
    g.moveTo(p, half); g.lineTo(p, half + len);
    g.moveTo(-half, p); g.lineTo(-half - len, p);
    g.moveTo(half, p); g.lineTo(half + len, p);
  }
  g.stroke();
}

// 돌아가는 날개
function rotor(g, R, angle, blades, fill, stroke, lw) {
  g.save();
  g.rotate(angle);
  for (let i = 0; i < blades; i++) {
    g.rotate(TAU / blades);
    g.beginPath();
    g.moveTo(R * 0.16, -R * 0.08);
    g.quadraticCurveTo(R * 0.55, -R * 0.55, R * 0.96, -R * 0.2);
    g.quadraticCurveTo(R * 0.9, R * 0.12, R * 0.2, R * 0.14);
    g.closePath();
    paint(g, fill, stroke, lw);
  }
  g.restore();
}

export const sprites6 = {
  // 쿨링 팬: 바람이 불면 빠르게 돈다
  fan(g, R, a, P, e, look) {
    const lw = lineW(R, 0.05);
    const blowing = !!e.data?.blowing;
    if (blowing) drawGlow(g, P.c, 0, 0, R * 1.9, 0.4);
    pathPoints(g, [-R * 0.82, -R, R * 0.82, -R, R, -R * 0.82, R, R * 0.82, R * 0.82, R, -R * 0.82, R, -R, R * 0.82, -R, -R * 0.82]);
    paint(g, P.d, P.c, lw * 1.4);
    for (const x of [-1, 1]) for (const y of [-1, 1]) circle(g, x * R * 0.8, y * R * 0.8, R * 0.09, P.k, P.l, lw * 0.7);
    circle(g, 0, 0, R * 0.88, P.k, P.metal, lw * 1.4);
    rotor(g, R * 0.84, a * (blowing ? 16 : 4), 7, rgba(P.c, 0.75), P.l, lw * 0.6);
    circle(g, 0, 0, R * 0.3, P.m, P.l, lw);
    eye(g, 0, 0, R * 0.2, P, look);
  },

  // 배터리: 충전이 차오르면 터진다
  battery(g, R, a, P, e) {
    const lw = lineW(R);
    const charge = clamp(e.data?.charge ?? 0, 0, 1);
    drawGlow(g, charge > 0.75 ? '#ff7a3d' : P.c, 0, 0, R * 1.7, 0.25 + charge * 0.45);
    g.save();
    g.rotate(Math.sin(a * 2) * 0.1 + (charge > 0.75 ? Math.sin(a * 26) * 0.06 : 0));
    box(g, -R * 0.24, -R * 1.14, R * 0.48, R * 0.24, P.metal, P.l, lw * 0.8);
    box(g, -R * 0.66, -R * 0.94, R * 1.32, R * 1.94, P.d, P.l, lw * 1.2);
    const cells = 5;
    for (let i = 0; i < cells; i++) {
      const lit = charge * cells > i;
      box(g, -R * 0.52, R * 0.66 - i * R * 0.34, R * 1.04, R * 0.27,
        lit ? (charge > 0.75 ? '#ff8a3d' : '#ffe066') : P.m, null);
    }
    pathPoints(g, [R * 0.14, -R * 0.62, -R * 0.34, R * 0.1, -R * 0.02, R * 0.06, -R * 0.16, R * 0.66, R * 0.36, -R * 0.1, R * 0.04, -R * 0.06]);
    paint(g, '#ffffff', P.k, lw);
    g.restore();
    if (charge > 0.6) {
      // 새어 나오는 전기
      g.strokeStyle = '#fff6a8';
      g.lineWidth = lw * 0.8;
      for (let i = 0; i < 3; i++) {
        const th = Math.floor(a * 5) * 1.7 + (i / 3) * TAU;
        g.beginPath();
        g.moveTo(Math.cos(th) * R * 0.8, Math.sin(th) * R * 0.9);
        g.lineTo(Math.cos(th + 0.25) * R * 1.15, Math.sin(th + 0.25) * R * 1.15);
        g.lineTo(Math.cos(th - 0.05) * R * 1.35, Math.sin(th - 0.05) * R * 1.35);
        g.stroke();
      }
    }
  },

  // USB 플러그: 헛돌진 뒤 뒤집어 다시 온다
  usb(g, R, a, P, e) {
    const lw = lineW(R);
    const d = e.data ?? {};
    const real = d.state === 'plug';
    const turning = d.state === 'flip' ? clamp((d.st ?? 0) / 0.6, 0, 1) : 1;
    // flipped 가 바뀐 직후에는 반 바퀴를 돌아간다
    const angle = (d.flipped ? Math.PI : 0) - (1 - turning) * Math.PI;
    if (real) drawGlow(g, '#ff5b6e', 0, 0, R * 2, 0.75);
    g.save();
    g.rotate(angle);
    // 케이블과 손잡이
    g.strokeStyle = P.metal;
    g.lineWidth = R * 0.24;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, R * 0.8);
    g.quadraticCurveTo(Math.sin(a * 6) * R * 0.5, R * 1.25, Math.sin(a * 4) * R * 0.3, R * 1.6);
    g.stroke();
    box(g, -R * 0.74, -R * 0.1, R * 1.48, R * 0.95, P.d, real ? '#ff8a94' : P.l, lw * 1.2);
    // 금속 단자: 위쪽이 비어 있고 아래쪽에 접점 판
    box(g, -R * 0.62, -R * 0.96, R * 1.24, R * 0.86, '#d9e0ea', '#6a7486', lw);
    box(g, -R * 0.46, -R * 0.8, R * 0.3, R * 0.24, P.k, null);
    box(g, R * 0.16, -R * 0.8, R * 0.3, R * 0.24, P.k, null);
    box(g, -R * 0.52, -R * 0.4, R * 1.04, R * 0.2, '#2f6fd6', null);
    for (const side of [-1, 1]) {
      circle(g, side * R * 0.3, R * 0.28, R * 0.17, '#ffffff', P.k, lw * 0.6);
      circle(g, side * R * 0.3, R * 0.28, R * 0.08, real ? '#c0182e' : P.k);
    }
    g.restore();
    if (d.state === 'flip') {
      g.strokeStyle = '#ffd45e';
      g.lineWidth = lw * 1.4;
      g.beginPath(); g.arc(0, 0, R * 1.35, -0.4, Math.PI * 1.1); g.stroke();
      text(g, '?', 0, -R * 1.65, R * 0.8, '#ffd45e', 900);
    } else if (real) {
      text(g, '!', 0, -R * 1.6, R * 0.8, '#ff8a94', 900);
    }
  },

  // CPU: 거대한 칩 패키지와 열 분산판
  boss_cpu(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.025);
    const phase = e.phase ?? 0;
    drawGlow(g, P.c, 0, 0, R * 1.9, 0.28);
    pins(g, R * 0.96, 11, R * 0.24, '#d9a441', lw * 1.4);
    box(g, -R * 0.96, -R * 0.96, R * 1.92, R * 1.92, '#123a30', P.c, lw * 1.4);
    // 기판의 배선
    g.strokeStyle = rgba('#e0963c', 0.7);
    g.lineWidth = lw;
    g.beginPath();
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      g.moveTo(x * R * 0.86, y * R * 0.5); g.lineTo(x * R * 0.7, y * R * 0.5); g.lineTo(x * R * 0.52, y * R * 0.34);
      g.moveTo(x * R * 0.5, y * R * 0.86); g.lineTo(x * R * 0.34, y * R * 0.7); g.lineTo(x * R * 0.34, y * R * 0.54);
      circle(g, x * R * 0.84, y * R * 0.84, R * 0.05, '#ffd48a');
      g.moveTo(x * R * 0.86, y * R * 0.5);
    }
    g.stroke();
    pathPoints(g, [-R * 0.52, -R * 0.64, R * 0.52, -R * 0.64, R * 0.64, -R * 0.52, R * 0.64, R * 0.52,
      R * 0.52, R * 0.64, -R * 0.52, R * 0.64, -R * 0.64, R * 0.52, -R * 0.64, -R * 0.52]);
    paint(g, P.metal, P.l, lw * 1.4);
    const heat = 0.4 + Math.sin(a * (2 + phase * 1.5)) * 0.2 + phase * 0.15;
    drawGlow(g, '#ff5b2f', 0, 0, R * 0.8, heat);
    eye(g, 0, -R * 0.05, R * 0.32, P, look, phase > 1 ? '#ff4d3d' : '#ffd45e');
    text(g, 'CPU', 0, R * 0.46, R * 0.17, P.k);
    // 클럭 파형
    g.strokeStyle = '#7fe8ff';
    g.lineWidth = lw;
    g.beginPath();
    const shift = (a * R * (0.3 + phase * 0.3)) % (R * 0.28);
    for (let x = -R * 0.9 - shift; x < R * 0.9; x += R * 0.28) {
      g.moveTo(x, R * 1.34); g.lineTo(x, R * 1.2); g.lineTo(x + R * 0.14, R * 1.2); g.lineTo(x + R * 0.14, R * 1.34); g.lineTo(x + R * 0.28, R * 1.34);
    }
    g.stroke();
  },

  // CPU 의 코어: 작은 칩에 담당 이름
  cpucore(g, R, a, P, e, look) {
    const lw = lineW(R, 0.06);
    drawGlow(g, P.c, 0, 0, R * 1.6, 0.35);
    pins(g, R * 0.78, 5, R * 0.22, '#d9a441', lw);
    box(g, -R * 0.78, -R * 0.78, R * 1.56, R * 1.56, P.d, P.c, lw * 1.6);
    box(g, -R * 0.56, -R * 0.56, R * 1.12, R * 1.12, P.m, P.l, lw * 0.8);
    eye(g, 0, -R * 0.18, R * 0.28, P, look);
    text(g, String(e.data?.name ?? 'CORE'), 0, R * 0.32, R * 0.3, '#ffffff');
    g.strokeStyle = P.l;
    g.lineWidth = lw;
    g.beginPath(); g.arc(0, 0, R * 1.2, a * 2, a * 2 + 1.2); g.stroke();
  },

  // GPU: 팬 두 개 달린 긴 카드와 떠도는 폴리곤
  boss_gpu(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.025);
    const phase = e.phase ?? 0;
    drawGlow(g, P.c, 0, 0, R * 1.9, 0.28);
    // 와이어프레임 도형
    g.lineWidth = lw;
    for (let i = 0; i < 3; i++) {
      const th = a * 0.6 + (i / 3) * TAU;
      g.strokeStyle = rgba(['#7fe8ff', '#ff5fd2', '#d8ff5e'][i], 0.85);
      polyPath(g, 3 + i, R * 0.24, a * 1.4 + i, Math.cos(th) * R * 1.5, Math.sin(th) * R * 0.95);
      g.stroke();
      g.beginPath();
      for (let k = 0; k < 3 + i; k++) {
        const v = a * 1.4 + i + (k / (3 + i)) * TAU;
        g.moveTo(Math.cos(th) * R * 1.5, Math.sin(th) * R * 0.95);
        g.lineTo(Math.cos(th) * R * 1.5 + Math.cos(v) * R * 0.24, Math.sin(th) * R * 0.95 + Math.sin(v) * R * 0.24);
      }
      g.stroke();
    }
    // 접점
    g.fillStyle = '#e8b84a';
    for (let i = 0; i < 14; i++) g.fillRect(-R * 0.78 + i * R * 0.1, R * 0.62, R * 0.06, R * 0.17);
    box(g, -R * 1.2, -R * 0.68, R * 2.4, R * 1.32, P.d, P.c, lw * 1.6);
    box(g, -R * 1.3, -R * 0.78, R * 0.14, R * 1.62, P.metal, P.l, lw);
    for (const side of [-1, 1]) {
      const cx = side * R * 0.58;
      circle(g, cx, 0, R * 0.52, P.k, P.metal, lw * 1.4);
      g.save();
      g.translate(cx, 0);
      rotor(g, R * 0.48, a * (5 + phase * 4) * side, 6, rgba(P.c, 0.8), P.l, lw * 0.6);
      g.restore();
      eye(g, cx, 0, R * 0.19, P, look, phase > 1 ? '#ff4d5e' : '#7fe8ff');
    }
    text(g, 'GPU', 0, -R * 0.52, R * 0.17, P.l);
    // 온도 막대
    for (let i = 0; i < 5; i++) {
      box(g, -R * 0.045, R * 0.34 - i * R * 0.12, R * 0.09, R * 0.09, i <= 1 + phase + Math.sin(a * 3) ? '#ff6a3d' : P.m, null);
    }
  },

  // 전원 버튼: 눈이 달린 거대한 버튼
  boss_power(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.025);
    const phase = e.phase ?? 0;
    drawGlow(g, P.c, 0, 0, R * 1.9, 0.28 + Math.sin(a * 1.6) * 0.08);
    circle(g, 0, 0, R * 1.12, P.d, P.metal, lw * 2);
    // 도는 눈금
    g.strokeStyle = rgba(P.l, 0.7);
    g.lineWidth = lw;
    g.beginPath();
    for (let i = 0; i < 24; i++) {
      const th = a * 0.25 + (i / 24) * TAU;
      g.moveTo(Math.cos(th) * R * 0.98, Math.sin(th) * R * 0.98);
      g.lineTo(Math.cos(th) * R * 1.08, Math.sin(th) * R * 1.08);
    }
    g.stroke();
    circle(g, 0, 0, R * 0.9, P.m, P.l, lw);
    // 전원 기호: 위가 트인 고리와 세로 막대
    g.lineCap = 'round';
    for (const [color, width] of [[P.k, R * 0.24], [phase > 1 ? '#ff5b6e' : '#eafff2', R * 0.15]]) {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath(); g.arc(0, R * 0.04, R * 0.62, -Math.PI / 2 + 0.55, Math.PI * 1.5 - 0.55); g.stroke();
      g.beginPath(); g.moveTo(0, -R * 0.78); g.lineTo(0, -R * 0.22); g.stroke();
    }
    eye(g, 0, R * 0.16, R * 0.28, P, look, phase > 1 ? '#ff5b6e' : P.c);
    // 대기등
    circle(g, 0, R * 1.3, R * 0.09, '#ff9a3d');
    drawGlow(g, '#ff9a3d', 0, R * 1.3, R * 0.4, 0.6);
  }
};
