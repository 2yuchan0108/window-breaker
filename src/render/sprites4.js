// 스테이지 4 적/보스 스프라이트. 규약은 enemies.js 와 같다: 원점 중심, R = 화면상 반지름.
import { TAU, clamp } from '../core/shared.js';
import { mix, rgba, polyPath, pathPoints, FONT_MONO } from './util.js';
import { drawGlow } from './sprites.js';
import { paint, circle, eye, padlock } from './spritekit.js';

const lineW = (R, k = 0.07) => Math.max(1, R * k);

// 웜 몸통 마디 하나
function segment(g, x, y, r, P, a, i) {
  const lw = lineW(r, 0.08);
  for (const side of [-1, 1]) {
    const kick = Math.sin(a * 7 + i * 1.4) * r * 0.16 * side;
    g.strokeStyle = P.l;
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(x + side * r * 0.8, y + r * 0.2);
    g.quadraticCurveTo(x + side * r * 1.2, y + r * 0.2, x + side * r * 1.18, y + r * 0.6 + kick);
    g.stroke();
  }
  circle(g, x, y, r, P.m, P.c, lw * 1.4);
  circle(g, x, y - r * 0.12, r * 0.7, P.d);
  g.strokeStyle = rgba(P.l, 0.8);
  g.lineWidth = lw;
  g.beginPath();
  g.arc(x, y, r * 0.7, Math.PI * 1.15, Math.PI * 1.55);
  g.stroke();
  circle(g, x, y + r * 0.34, r * 0.17 * (1 + Math.sin(a * 4 - i) * 0.2), P.c);
}

// 집게턱
function jaws(g, R, a, P, y, lw) {
  const bite = 0.12 + Math.abs(Math.sin(a * 4)) * 0.14;
  for (const side of [-1, 1]) {
    g.save();
    g.translate(side * R * 0.28, y);
    g.scale(side, 1);
    g.rotate(-bite);
    pathPoints(g, [0, 0, R * 0.34, R * 0.1, R * 0.26, R * 0.4, -R * 0.08, R * 0.55, R * 0.1, R * 0.26]);
    paint(g, P.l, P.k, lw * 0.7);
    g.restore();
  }
}

// 문서 모양 (귀퉁이 접힘)
function sheet(g, w, h, fill, stroke, lw) {
  const fold = w * 0.3;
  pathPoints(g, [-w / 2, -h / 2, w / 2 - fold, -h / 2, w / 2, -h / 2 + fold, w / 2, h / 2, -w / 2, h / 2]);
  paint(g, fill, stroke, lw);
  pathPoints(g, [w / 2 - fold, -h / 2, w / 2 - fold, -h / 2 + fold, w / 2, -h / 2 + fold]);
  paint(g, stroke, null);
}

// 느리게 바뀌는 어긋남 (글리치)
const jag = (a, i, rate = 1.4) => {
  const n = Math.floor(a * rate + i * 0.37) * 31 + i * 17;
  return ((n * 7919) % 100) / 50 - 1;
};

export const sprites4 = {
  // 돌기가 돋은 구형 바이러스
  virus(g, R, a, P, e, look) {
    const lw = lineW(R);
    drawGlow(g, P.c, 0, 0, R * 1.6, 0.25);
    g.save();
    g.rotate(a * 0.7);
    for (let i = 0; i < 10; i++) {
      g.rotate(TAU / 10);
      const len = R * (1.2 + Math.sin(a * 4 + i * 1.9) * 0.09);
      g.strokeStyle = P.m;
      g.lineWidth = lw * 2;
      g.beginPath(); g.moveTo(R * 0.6, 0); g.lineTo(len, 0); g.stroke();
      circle(g, len, 0, R * 0.15, P.c, P.l, lw * 0.7);
    }
    circle(g, 0, 0, R * 0.74, P.d, P.c, lw * 1.4);
    for (let i = 0; i < 6; i++) {
      const th = (i / 6) * TAU + 0.5;
      circle(g, Math.cos(th) * R * 0.52, Math.sin(th) * R * 0.52, R * 0.09, P.m);
    }
    g.restore();
    eye(g, 0, -R * 0.06, R * 0.36, P, look, '#ffef5a');
    // 톱니 입
    pathPoints(g, [-R * 0.32, R * 0.4, -R * 0.16, R * 0.32, 0, R * 0.44, R * 0.16, R * 0.32, R * 0.32, R * 0.4], false);
    g.strokeStyle = P.l;
    g.lineWidth = lw;
    g.stroke();
  },

  // 마디 하나가 곧 적 하나. 줄지어 오면 긴 벌레로 보인다.
  worm(g, R, a, P, e, look) {
    const lw = lineW(R);
    const i = e.data?.index ?? e.data?.i ?? 0;
    const head = e.data?.head ?? i === 0;
    segment(g, 0, Math.sin(a * 5 + i) * R * 0.05, R * 0.88, P, a, i);
    if (!head) return;
    for (const side of [-1, 1]) {
      g.strokeStyle = P.l;
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(side * R * 0.3, -R * 0.7);
      g.quadraticCurveTo(side * R * 0.5, -R * 1.3, side * R * 0.85, -R * 1.2 + Math.sin(a * 5 + side) * R * 0.1);
      g.stroke();
      eye(g, side * R * 0.33, -R * 0.2, R * 0.24, P, look, '#ffef5a');
    }
    jaws(g, R, a, P, R * 0.3, lw);
  },

  // 아이템처럼 꾸민 상자. 터지기 직전에는 갈라져 목마의 눈이 드러난다.
  trojan(g, R, a, P, e) {
    const lw = lineW(R);
    const d = e.data ?? {};
    const open = clamp(Number(d.open ?? (d.revealed || d.armed || d.triggered ? 1 : 0)) || 0, 0, 1);
    if (open <= 0) {
      // 위장: 아이템과 비슷한 빛나는 캡슐. 자세히 보면 틈으로 붉은 눈이 깜빡인다.
      drawGlow(g, '#5dff9b', 0, 0, R * 1.7, 0.45);
      g.save();
      g.rotate(Math.sin(a * 2) * 0.18);
      polyPath(g, 6, R * 0.9, Math.PI / 6);
      paint(g, '#123824', '#8dffbb', lw * 1.3);
      polyPath(g, 6, R * 0.62, Math.PI / 6);
      paint(g, '#1d5a38', null);
      g.fillStyle = '#eafff2';
      g.font = `900 ${Math.max(7, R * 0.8)}px ${FONT_MONO}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('P', 0, -R * 0.04);
      // 수상한 틈
      g.fillStyle = P.k;
      g.fillRect(-R * 0.45, R * 0.38, R * 0.9, R * 0.14);
      if (Math.sin(a * 2.2) > 0.1) {
        circle(g, -R * 0.16, R * 0.45, R * 0.055, '#ff4d5e');
        circle(g, R * 0.16, R * 0.45, R * 0.055, '#ff4d5e');
      }
      g.restore();
      return;
    }
    drawGlow(g, '#ff6a3d', 0, 0, R * 1.9, 0.35 + open * 0.35);
    // 갈라진 껍데기
    for (const side of [-1, 1]) {
      g.save();
      g.translate(side * R * 0.55 * open, R * 0.1 * open);
      g.rotate(side * 0.35 * open);
      pathPoints(g, side < 0
        ? [0, -R * 0.9, -R * 0.78, -R * 0.45, -R * 0.78, R * 0.45, 0, R * 0.9, -R * 0.2, R * 0.2]
        : [0, -R * 0.9, R * 0.78, -R * 0.45, R * 0.78, R * 0.45, 0, R * 0.9, -R * 0.2, R * 0.2]);
      paint(g, '#1d5a38', '#8dffbb', lw);
      g.restore();
    }
    // 목마 머리
    pathPoints(g, [-R * 0.46, R * 0.72, -R * 0.3, -R * 0.3, -R * 0.18, -R * 1.02, R * 0.06, -R * 0.62,
      R * 0.72, -R * 0.2, R * 0.66, R * 0.18, R * 0.2, R * 0.08, R * 0.34, R * 0.72]);
    paint(g, P.m, P.l, lw);
    for (let i = 0; i < 4; i++) {
      pathPoints(g, [-R * 0.32 - i * R * 0.03, -R * 0.5 + i * R * 0.26, -R * 0.74, -R * 0.38 + i * R * 0.27, -R * 0.36 - i * R * 0.03, -R * 0.3 + i * R * 0.26]);
      paint(g, P.c, P.k, lw * 0.6);
    }
    circle(g, R * 0.14, -R * 0.28, R * 0.13, '#ff4d5e', P.k, lw);
    drawGlow(g, '#ff4d5e', R * 0.14, -R * 0.28, R * 0.45, 0.8);
  },

  // 암호화된 파일: 금빛 문서와 자물쇠
  cryptfile(g, R, a, P) {
    const lw = lineW(R);
    drawGlow(g, '#ffd45e', 0, 0, R * 1.7, 0.4);
    g.save();
    g.rotate(Math.sin(a * 1.6) * 0.14);
    sheet(g, R * 1.5, R * 1.9, P.d, P.c, lw * 1.2);
    g.fillStyle = rgba(P.l, 0.55);
    g.font = `700 ${Math.max(6, R * 0.24)}px ${FONT_MONO}`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const rows = ['#A9$f', 'x%0K!', '7&qZ#'];
    for (let i = 0; i < 3; i++) {
      g.fillText(rows[(i + Math.floor(a * 2)) % 3], -R * 0.58, -R * 0.62 + i * R * 0.25);
    }
    padlock(g, 0, R * 0.42, R * 0.7, '#ffd45e', P.k);
    g.restore();
    // 둘레를 도는 암호 조각
    for (let i = 0; i < 4; i++) {
      const th = a * 1.8 + (i / 4) * TAU;
      g.fillStyle = '#ffe9b0';
      g.fillRect(Math.cos(th) * R * 1.22 - R * 0.07, Math.sin(th) * R * 1.22 - R * 0.07, R * 0.14, R * 0.14);
    }
  },

  // 웜 퀸의 알: 속에서 유충이 꿈틀대고, 맞을수록 금이 간다
  egg(g, R, a, P, e) {
    const lw = lineW(R);
    const beat = 1 + Math.sin(a * 3.4) * 0.04;
    const hurt = e.maxHp > 0 ? 1 - clamp(e.hp / e.maxHp, 0, 1) : 0;
    drawGlow(g, P.c, 0, 0, R * 1.6, 0.35);
    // 점액 받침
    for (let i = -2; i <= 2; i++) circle(g, i * R * 0.35, R * 0.92, R * 0.22 - Math.abs(i) * R * 0.025, P.m);
    g.save();
    g.scale(beat, 2 - beat);
    g.beginPath();
    g.moveTo(0, -R * 1.1);
    g.bezierCurveTo(R * 0.65, -R * 1.1, R * 0.95, -R * 0.1, R * 0.9, R * 0.35);
    g.bezierCurveTo(R * 0.82, R * 1.15, -R * 0.82, R * 1.15, -R * 0.9, R * 0.35);
    g.bezierCurveTo(-R * 0.95, -R * 0.1, -R * 0.65, -R * 1.1, 0, -R * 1.1);
    paint(g, rgba(P.m, 0.82), P.l, lw);
    g.lineCap = 'round';
    g.strokeStyle = rgba(P.l, 0.85);
    g.lineWidth = R * 0.22;
    g.beginPath();
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      const th = u * 4.4 + a * 1.5;
      const r = R * (0.52 - u * 0.28);
      if (i) g.lineTo(Math.cos(th) * r, R * 0.12 + Math.sin(th) * r);
      else g.moveTo(Math.cos(th) * r, R * 0.12 + Math.sin(th) * r);
    }
    g.stroke();
    circle(g, Math.cos(a * 1.5) * R * 0.52, R * 0.12 + Math.sin(a * 1.5) * R * 0.52, R * 0.08, P.k);
    circle(g, -R * 0.35, -R * 0.55, R * 0.16, rgba('#ffffff', 0.45));
    if (hurt > 0.2) {
      g.strokeStyle = '#fff6c8';
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(-R * 0.1, -R * 1.05); g.lineTo(R * 0.12, -R * 0.7); g.lineTo(-R * 0.12, -R * 0.45); g.lineTo(R * 0.18, -R * 0.15);
      if (hurt > 0.55) { g.moveTo(-R * 0.82, R * 0.1); g.lineTo(-R * 0.45, R * 0.28); g.lineTo(-R * 0.55, R * 0.62); }
      g.stroke();
    }
    g.restore();
  },

  // 랜섬웨어: 사슬을 두른 거대한 자물쇠 금고
  boss_ransomware(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.025);
    const phase = e.phase ?? 0;
    drawGlow(g, P.c, 0, 0, R * 1.9, 0.3);
    // 궤도를 도는 인질 파일
    for (let i = 0; i < 5; i++) {
      const th = a * 0.45 + (i / 5) * TAU;
      g.save();
      g.translate(Math.cos(th) * R * 1.42, Math.sin(th) * R * 1.05);
      g.rotate(Math.sin(a + i) * 0.25);
      sheet(g, R * 0.28, R * 0.36, P.d, P.c, lw * 0.8);
      padlock(g, 0, R * 0.06, R * 0.13, '#ffd45e', P.k);
      g.restore();
    }
    // 고리(shackle)
    g.lineCap = 'round';
    g.strokeStyle = P.k;
    g.lineWidth = R * 0.27;
    g.beginPath();
    g.moveTo(-R * 0.52, -R * 0.3);
    g.lineTo(-R * 0.52, -R * 0.68);
    g.arc(0, -R * 0.68, R * 0.52, Math.PI, 0);
    g.lineTo(R * 0.52, -R * 0.3);
    g.stroke();
    g.strokeStyle = P.metal;
    g.lineWidth = R * 0.2;
    g.stroke();
    g.strokeStyle = rgba(P.l, 0.7);
    g.lineWidth = lw;
    g.stroke();
    // 몸체
    pathPoints(g, [-R * 0.9, -R * 0.38, R * 0.9, -R * 0.38, R * 1.02, -R * 0.22, R * 1.02, R * 0.86,
      R * 0.86, R * 1.02, -R * 0.86, R * 1.02, -R * 1.02, R * 0.86, -R * 1.02, -R * 0.22]);
    paint(g, P.d, P.c, lw * 1.4);
    g.beginPath();
    g.rect(-R * 0.84, -R * 0.2, R * 1.68, R * 1.04);
    paint(g, P.m, P.l, lw * 0.7);
    for (const x of [-0.72, 0.72]) {
      for (const y of [-0.08, 0.72]) circle(g, x * R, y * R, R * 0.055, P.metal, P.l, lw * 0.6);
    }
    // 눈
    for (const side of [-1, 1]) eye(g, side * R * 0.44, R * 0.04, R * 0.17, P, look, phase > 0 ? '#ff4d5e' : '#ffd45e');
    // 열쇠구멍 입: 이빨
    const gape = 1 + Math.sin(a * 2.2) * 0.06 + phase * 0.05;
    g.beginPath();
    g.arc(0, R * 0.34, R * 0.24 * gape, Math.PI * 0.72, Math.PI * 0.28);
    g.lineTo(R * 0.3 * gape, R * 0.82);
    g.lineTo(-R * 0.3 * gape, R * 0.82);
    g.closePath();
    paint(g, P.k, '#ffd45e', lw * 1.4);
    g.fillStyle = '#f4f0ff';
    for (let i = -2; i <= 2; i++) {
      pathPoints(g, [i * R * 0.1 - R * 0.045, R * 0.81, i * R * 0.1, R * 0.64, i * R * 0.1 + R * 0.045, R * 0.81]);
      g.fill();
    }
    drawGlow(g, '#ffd45e', 0, R * 0.42, R * 0.4, 0.5 + Math.sin(a * 3) * 0.15);
    // 사슬
    g.strokeStyle = P.metal;
    g.lineWidth = lw * 1.6;
    for (const dir of [-1, 1]) {
      for (let i = 0; i <= 9; i++) {
        const u = i / 9;
        const x = dir * R * (1.0 + u * 0.38);
        const y = R * (-0.05 + u * 0.85) + Math.sin(a * 2 + i) * R * 0.025;
        g.beginPath();
        g.ellipse(x, y, R * 0.045, R * 0.08, (i % 2) * 1.2 - dir * 0.4, 0, TAU);
        g.stroke();
      }
      padlock(g, dir * R * 1.4, R * 0.94, R * 0.2, P.c, P.k);
    }
  },

  // 웜 퀸: 왕관을 쓴 머리와 뒤로 굽이치는 긴 몸통
  boss_worm(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.025);
    const phase = e.phase ?? 0;
    drawGlow(g, P.c, 0, 0, R * 1.9, 0.28);
    // 몸통: 먼 마디부터. 옆으로 크게 휘며 머리 뒤로 말려 올라간다.
    const speed = 1.1 + phase * 0.25;
    for (let i = 13; i >= 1; i--) {
      const u = i / 13;
      const x = Math.sin(a * speed - i * 0.52) * R * (0.4 + u * 1.15);
      const y = -R * 0.32 - Math.sin(u * 2.3) * R * 0.95 + Math.cos(a * speed - i * 0.52) * R * 0.16;
      segment(g, x, y, R * (0.5 - u * 0.31), P, a, i);
    }
    // 머리
    for (const side of [-1, 1]) {
      g.strokeStyle = P.metal;
      g.lineWidth = lw * 2.4;
      g.beginPath();
      g.moveTo(side * R * 0.55, -R * 0.42);
      g.quadraticCurveTo(side * R * 1.15, -R * 0.9, side * R * 1.32, -R * 0.5 + Math.sin(a * 3 + side) * R * 0.1);
      g.stroke();
      circle(g, side * R * 1.32, -R * 0.5 + Math.sin(a * 3 + side) * R * 0.1, R * 0.08, P.l);
    }
    polyPath(g, 8, R * 0.82, Math.PI / 8);
    paint(g, P.m, P.c, lw * 1.6);
    polyPath(g, 8, R * 0.66, Math.PI / 8);
    paint(g, P.d, null);
    // 왕관
    pathPoints(g, [-R * 0.46, -R * 0.62, -R * 0.52, -R * 1.12, -R * 0.24, -R * 0.84, 0, -R * 1.26,
      R * 0.24, -R * 0.84, R * 0.52, -R * 1.12, R * 0.46, -R * 0.62]);
    paint(g, '#ffd45e', '#8a6200', lw);
    for (const [x, y] of [[-0.52, -1.12], [0, -1.26], [0.52, -1.12]]) circle(g, x * R, y * R, R * 0.07, '#fff3c0');
    // 겹눈
    for (const side of [-1, 1]) {
      eye(g, side * R * 0.34, -R * 0.2, R * 0.23, P, look, phase > 0 ? '#ff4d5e' : '#d8ff5e');
      circle(g, side * R * 0.62, R * 0.04, R * 0.09, P.c, P.k, lw * 0.6);
      circle(g, side * R * 0.12, -R * 0.52, R * 0.06, P.l);
    }
    // 둥근 입과 이빨
    circle(g, 0, R * 0.36, R * 0.27, P.k, P.l, lw);
    g.fillStyle = '#f6f0ff';
    for (let i = 0; i < 9; i++) {
      const th = (i / 9) * TAU + a * 0.5;
      const o = R * 0.26;
      const n = R * (0.13 + Math.sin(a * 4) * 0.02);
      pathPoints(g, [Math.cos(th - 0.2) * o, R * 0.36 + Math.sin(th - 0.2) * o, Math.cos(th) * n,
        R * 0.36 + Math.sin(th) * n, Math.cos(th + 0.2) * o, R * 0.36 + Math.sin(th + 0.2) * o]);
      g.fill();
    }
    jaws(g, R, a, P, R * 0.5, lw);
  },

  // 제로데이: 0 모양의 공허를 품은 깨진 결정. 조각이 천천히 어긋난다.
  boss_zeroday(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.025);
    const phase = e.phase ?? 0;
    drawGlow(g, P.c, 0, 0, R * 2, 0.3);
    // 색이 어긋난 잔상
    for (const [dx, color] of [[-1, '#35d7ff'], [1, '#ff3ea5']]) {
      g.strokeStyle = rgba(color, 0.55);
      g.lineWidth = lw;
      polyPath(g, 6, R * 0.98, Math.PI / 2, dx * R * (0.08 + Math.abs(jag(a, 3)) * 0.06), 0);
      g.stroke();
    }
    // 궤도 조각
    for (let i = 0; i < 8; i++) {
      const th = a * (0.35 + phase * 0.12) + (i / 8) * TAU;
      const r = R * (1.28 + jag(a, i) * 0.12);
      g.save();
      g.translate(Math.cos(th) * r, Math.sin(th) * r);
      g.rotate(th + i);
      pathPoints(g, [-R * 0.14, -R * 0.07, R * 0.18, -R * 0.02, -R * 0.04, R * 0.15]);
      paint(g, i % 2 ? P.m : P.d, i % 3 ? P.c : '#35d7ff', lw * 0.8);
      g.restore();
    }
    // 몸체를 가로 띠로 잘라 어긋나게
    const bands = 5;
    for (let b = 0; b < bands; b++) {
      const top = -R + (b * 2 * R) / bands;
      const shift = b === 2 ? 0 : jag(a, b + 5) * R * (0.07 + phase * 0.025);
      g.save();
      g.beginPath();
      g.rect(-R * 1.4, top, R * 2.8, (2 * R) / bands + 0.5);
      g.clip();
      g.translate(shift, 0);
      polyPath(g, 6, R * 0.94, Math.PI / 2);
      paint(g, b % 2 ? P.d : mix(P.d, '#000000', 0.25), P.c, lw * 1.4);
      polyPath(g, 6, R * 0.72, Math.PI / 2);
      g.strokeStyle = rgba(P.l, 0.45);
      g.lineWidth = lw * 0.7;
      g.stroke();
      g.restore();
    }
    // 0 모양 공허
    g.beginPath();
    g.ellipse(0, 0, R * 0.42, R * 0.6, 0, 0, TAU);
    paint(g, '#05020a', P.l, lw * 2.4);
    g.beginPath();
    g.ellipse(0, 0, R * 0.3, R * 0.47, 0, 0, TAU);
    g.strokeStyle = rgba(P.c, 0.6);
    g.lineWidth = lw;
    g.stroke();
    eye(g, look.x * R * 0.05, look.y * R * 0.05, R * 0.21, P, look, phase > 1 ? '#ffb02e' : '#ff3ea5');
    g.strokeStyle = P.l;
    g.lineWidth = lw * 2;
    g.beginPath();
    g.moveTo(R * 0.46, -R * 0.66);
    g.lineTo(-R * 0.46, R * 0.66);
    g.stroke();
    g.font = `800 ${Math.max(7, R * 0.15)}px ${FONT_MONO}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = P.l;
    g.fillText('0-DAY', jag(a, 1) * R * 0.03, R * 1.14);
  }
};

// 창형 객체 속 그림 등에서 색을 모를 때 쓰는 기본색
export const MOB_COLORS = { virus: '#7dff5a', worm: '#ff6bb5', trojan: '#d89a4a' };
