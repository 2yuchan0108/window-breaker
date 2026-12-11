// 구역 2 「네트워크」 스프라이트. 규약은 enemies.js 와 같다: 원점 중심, R = 화면상 반지름.
import { TAU, clamp } from '../core/shared.js';
import { rgba, polyPath, pathPoints, FONT_MONO } from './util.js';
import { drawGlow } from './sprites.js';
import { paint, circle, eye } from './spritekit.js';

const lineW = (R, k = 0.07) => Math.max(1, R * k);
const hurtOf = (e) => (e.maxHp > 0 ? 1 - clamp(e.hp / e.maxHp, 0, 1) : 0);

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

// 작은 창 하나 (멀티태스크의 몸)
function pane(g, x, y, w, h, P, lw, accent) {
  box(g, x - w / 2, y - h / 2, w, h, P.d, P.c, lw);
  box(g, x - w / 2, y - h / 2, w, h * 0.17, accent, null);
  for (let i = 0; i < 3; i++) circle(g, x + w / 2 - (i + 0.8) * h * 0.13, y - h / 2 + h * 0.085, h * 0.04, P.k);
}

export const sprites5 = {
  // 광고를 쏟아내는 편지 괴물
  spam(g, R, a, P, e, look) {
    const lw = lineW(R);
    drawGlow(g, P.c, 0, 0, R * 1.6, 0.25);
    // 입에서 흘러나오는 전단
    for (let i = 0; i < 4; i++) {
      const u = (a * 0.7 + i / 4) % 1;
      g.save();
      g.translate((i % 2 ? 1 : -1) * u * R * 1.3, R * (0.35 + u * 0.8));
      g.rotate((i % 2 ? 1 : -1) * u * 1.4);
      g.globalAlpha *= 1 - u * 0.7;
      box(g, -R * 0.22, -R * 0.14, R * 0.44, R * 0.28, '#fff3c4', '#b0701a', lw * 0.6);
      text(g, 'AD', 0, 0, R * 0.18, '#a0300f');
      g.restore();
    }
    g.save();
    g.rotate(Math.sin(a * 5) * 0.08);
    box(g, -R * 1.05, -R * 0.72, R * 2.1, R * 1.44, P.m, P.l, lw);
    pathPoints(g, [-R * 1.05, -R * 0.72, 0, R * 0.1, R * 1.05, -R * 0.72]);
    paint(g, P.d, P.l, lw);
    for (const side of [-1, 1]) eye(g, side * R * 0.42, -R * 0.24, R * 0.22, P, look, '#ffef5a');
    g.beginPath();
    g.moveTo(-R * 0.55, R * 0.24);
    g.quadraticCurveTo(0, R * (0.82 + Math.sin(a * 9) * 0.07), R * 0.55, R * 0.24);
    g.closePath();
    paint(g, P.k, P.l, lw);
    g.fillStyle = '#ffffff';
    for (let i = -2; i <= 2; i++) {
      pathPoints(g, [i * R * 0.18 - R * 0.07, R * 0.25, i * R * 0.18, R * 0.4, i * R * 0.18 + R * 0.07, R * 0.25]);
      g.fill();
    }
    g.restore();
    circle(g, R * 0.95, -R * 0.75, R * 0.26, '#ff4d5e', '#ffffff', lw);
    text(g, '!', R * 0.95, -R * 0.73, R * 0.36, '#ffffff');
  },

  // 벽의 구멍을 막고 선 방화벽 블록. 맞을수록 갈라진다.
  firewall(g, R, a, P, e, look) {
    const lw = lineW(R, 0.05);
    const hurt = hurtOf(e);
    drawGlow(g, '#ff7a2f', 0, 0, R * 1.5, 0.35);
    // 윗면의 불꽃
    for (let i = -3; i <= 3; i++) {
      const hgt = R * (0.34 + Math.sin(a * 6 + i * 2.2) * 0.1);
      pathPoints(g, [i * R * 0.27 - R * 0.16, -R * 0.88, i * R * 0.27 + Math.sin(a * 4 + i) * R * 0.07, -R * 0.88 - hgt,
        i * R * 0.27 + R * 0.16, -R * 0.88]);
      paint(g, i % 2 ? '#ffb02e' : '#ff6a2f', null);
    }
    box(g, -R, -R * 0.9, R * 2, R * 1.8, '#3a120c', '#ffb02e', lw * 1.6);
    // 벽돌
    const rows = 5;
    const bh = (R * 1.7) / rows;
    for (let r = 0; r < rows; r++) {
      const shift = r % 2 ? R * 0.33 : 0;
      for (let x = -R * 0.94 - shift; x < R * 0.94; x += R * 0.66) {
        const x0 = Math.max(-R * 0.94, x);
        const x1 = Math.min(R * 0.94, x + R * 0.6);
        if (x1 - x0 < R * 0.08) continue;
        box(g, x0, -R * 0.84 + r * bh, x1 - x0, bh - R * 0.06, P.m, P.k, lw * 0.6);
      }
    }
    box(g, -R * 0.62, -R * 0.34, R * 1.24, R * 0.52, P.k, '#ffb02e', lw);
    for (const side of [-1, 1]) eye(g, side * R * 0.28, -R * 0.08, R * 0.18, P, look, hurt > 0.6 ? '#ffffff' : '#ffb02e');
    text(g, 'DENY', 0, R * 0.52, R * 0.3, '#fff1c8');
    if (hurt > 0.2) {
      g.strokeStyle = '#fff6d0';
      g.lineWidth = lw * 1.3;
      g.beginPath();
      g.moveTo(-R * 0.2, -R * 0.9); g.lineTo(R * 0.05, -R * 0.55); g.lineTo(-R * 0.18, -R * 0.38);
      if (hurt > 0.45) { g.moveTo(R, R * 0.1); g.lineTo(R * 0.55, R * 0.3); g.lineTo(R * 0.72, R * 0.6); g.lineTo(R * 0.4, R * 0.9); }
      if (hurt > 0.7) { g.moveTo(-R, R * 0.3); g.lineTo(-R * 0.5, R * 0.42); g.lineTo(-R * 0.6, R * 0.9); }
      g.stroke();
    }
  },

  // 꼬리표를 달고 날아오는 데이터 상자
  packet(g, R, a, P, e, look) {
    const lw = lineW(R);
    drawGlow(g, P.c, 0, 0, R * 1.5, 0.3);
    for (let i = 1; i <= 3; i++) {
      g.fillStyle = rgba(P.c, 0.5 - i * 0.12);
      g.fillRect(-R * 0.5 + Math.sin(a * 6 + i) * R * 0.08, -R * (0.85 + i * 0.26), R, R * 0.12);
    }
    pathPoints(g, [-R * 0.8, -R * 0.45, -R * 0.5, -R * 0.8, R * 0.8 + R * 0.2, -R * 0.8, R * 0.8, -R * 0.45]);
    paint(g, P.m, P.l, lw);
    pathPoints(g, [R * 0.8, -R * 0.45, R, -R * 0.8, R, R * 0.45, R * 0.8, R * 0.8]);
    paint(g, P.d, P.c, lw);
    box(g, -R * 0.8, -R * 0.45, R * 1.6, R * 1.25, P.d, P.l, lw);
    box(g, -R * 0.8, -R * 0.45, R * 1.6, R * 0.28, P.c, null);
    text(g, 'SYN', 0, -R * 0.3, R * 0.24, P.k);
    eye(g, 0, R * 0.28, R * 0.34, P, look);
  },

  // 광섬유: 빛을 뿜는 커넥터 머리. 지나온 케이블은 netfx.js 가 그린다.
  fiber(g, R, a, P, e) {
    const lw = lineW(R);
    const vx = e.velX ?? 0;
    const vy = e.velY ?? 0;
    // 진행 방향 (+x 가 머리)
    const heading = Math.hypot(vx, vy) > 5 ? Math.atan2(vy, vx) : e.data?.dir === 'down' ? Math.PI / 2 : -Math.PI / 2;
    drawGlow(g, P.c, 0, 0, R * 2.1, 0.55);
    g.save();
    g.rotate(heading);
    // 꼬리 케이블 가닥
    g.lineCap = 'round';
    for (const [off, color] of [[-0.34, '#ff6bd6'], [0, '#ffffff'], [0.34, '#7dffb0']]) {
      g.strokeStyle = color;
      g.lineWidth = lw * 1.4;
      g.beginPath();
      g.moveTo(-R * 0.6, R * off * 0.5);
      g.quadraticCurveTo(-R * 1.1, R * off, -R * 1.6, R * off * 1.5 + Math.sin(a * 9 + off * 5) * R * 0.14);
      g.stroke();
    }
    // 피복과 커넥터
    box(g, -R * 0.72, -R * 0.44, R * 0.8, R * 0.88, P.d, P.c, lw);
    g.fillStyle = P.c;
    for (let i = 0; i < 3; i++) g.fillRect(-R * 0.62 + i * R * 0.22, -R * 0.44, R * 0.08, R * 0.88);
    box(g, R * 0.08, -R * 0.56, R * 0.44, R * 1.12, P.metal, P.l, lw);
    pathPoints(g, [R * 0.52, -R * 0.3, R * 0.98, -R * 0.2, R * 0.98, R * 0.2, R * 0.52, R * 0.3]);
    paint(g, P.l, P.c, lw);
    g.restore();
    const tipX = Math.cos(heading) * R;
    const tipY = Math.sin(heading) * R;
    drawGlow(g, '#ffffff', tipX, tipY, R * (0.8 + Math.sin(a * 8) * 0.1), 0.9);
    circle(g, tipX, tipY, R * 0.2, '#ffffff');
  },

  // 트위터 군집의 새: 정면에서 본 작고 성난 새 (직접 그린 모양)
  bird(g, R, a, P, e, look) {
    const lw = lineW(R, 0.09);
    const charge = e.data?.state === 'charge';
    // 돌격 직전의 새는 머리 위에 느낌표
    const left = (e.data?.at ?? Infinity) - (e.data?.t ?? 0);
    const ready = !charge && left < 0.6;
    const flap = Math.sin(a * (charge ? 20 : 9) + (e.x ?? 0) * 0.05);
    if (charge) drawGlow(g, '#ff3b4e', 0, 0, R * 2.4, 0.85);
    // 날개: 돌격할 때는 뒤로 젖힌다
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side, 1);
      g.translate(R * 0.55, 0);
      g.rotate(charge ? -0.75 + flap * 0.16 : flap * 0.65);
      pathPoints(g, [0, -R * 0.24, R * 0.62, -R * 0.52, R * 1.14, -R * 0.3, R * 0.8, -R * 0.1,
        R * 0.98, R * 0.1, R * 0.62, R * 0.12, R * 0.7, R * 0.32, 0, R * 0.24]);
      paint(g, charge ? '#8a1830' : P.m, charge ? '#ff8a94' : P.l, lw);
      g.restore();
    }
    // 머리 깃
    for (const dx of [-0.22, 0, 0.22]) {
      pathPoints(g, [R * (dx - 0.12), -R * 0.6, R * dx * 1.9, -R * (1.02 - Math.abs(dx)), R * (dx + 0.12), -R * 0.6]);
      paint(g, charge ? '#ff5b6e' : P.c, null);
    }
    circle(g, 0, 0, R * 0.74, charge ? '#d6293f' : P.c, charge ? '#ffd0d4' : P.k, lw);
    g.beginPath();
    g.ellipse(0, R * 0.3, R * 0.46, R * 0.38, 0, 0, TAU);
    paint(g, charge ? '#ff9aa4' : P.l, null);
    for (const side of [-1, 1]) {
      circle(g, side * R * 0.27, -R * 0.14, R * 0.22, '#ffffff', P.k, lw * 0.6);
      circle(g, side * R * 0.27 + look.x * R * 0.08, -R * 0.12 + look.y * R * 0.08, R * 0.11, charge ? '#a0001a' : P.k);
      // 성난 눈썹
      g.strokeStyle = P.k;
      g.lineWidth = lw * 1.4;
      g.beginPath(); g.moveTo(side * R * 0.52, -R * 0.46); g.lineTo(side * R * 0.08, -R * 0.28); g.stroke();
    }
    const bite = charge ? R * 0.12 : 0;
    pathPoints(g, [-R * 0.2, R * 0.08, R * 0.2, R * 0.08, 0, R * 0.32]);
    paint(g, '#ffb02e', P.k, lw * 0.6);
    pathPoints(g, [-R * 0.13, R * 0.24 + bite, R * 0.13, R * 0.24 + bite, 0, R * 0.44 + bite]);
    paint(g, '#e07a10', P.k, lw * 0.6);
    if (ready) text(g, '!', 0, -R * 1.32, R * 0.9, '#ffd45e', 900);
  },

  // 감염된 봇
  bot(g, R, a, P, e, look) {
    const lw = lineW(R);
    drawGlow(g, P.c, 0, 0, R * 1.5, 0.25);
    g.strokeStyle = P.metal;
    g.lineWidth = lw * 1.4;
    g.beginPath(); g.moveTo(0, -R * 0.62); g.lineTo(0, -R * 1.1); g.stroke();
    circle(g, 0, -R * 1.14, R * 0.14, Math.sin(a * 4) > 0 ? '#ff5470' : P.m, P.l, lw * 0.7);
    for (const side of [-1, 1]) {
      box(g, side * R * 0.9 - R * 0.16, -R * 0.28, R * 0.32, R * 0.56, P.metal, P.c, lw);
      // 신호
      g.strokeStyle = rgba(P.l, 0.55);
      g.lineWidth = lw * 0.8;
      const r = R * (0.28 + ((a * 0.8) % 1) * 0.4);
      g.beginPath(); g.arc(side * R * 1.05, 0, r, side < 0 ? Math.PI * 0.7 : -Math.PI * 0.3, side < 0 ? Math.PI * 1.3 : Math.PI * 0.3); g.stroke();
    }
    pathPoints(g, [-R * 0.76, -R * 0.45, -R * 0.55, -R * 0.65, R * 0.55, -R * 0.65, R * 0.76, -R * 0.45,
      R * 0.76, R * 0.55, R * 0.5, R * 0.8, -R * 0.5, R * 0.8, -R * 0.76, R * 0.55]);
    paint(g, P.m, P.l, lw);
    box(g, -R * 0.56, -R * 0.38, R * 1.12, R * 0.6, P.k, P.c, lw * 0.8);
    for (const side of [-1, 1]) {
      box(g, side * R * 0.26 - R * 0.14 + look.x * R * 0.07, -R * 0.2 + look.y * R * 0.07, R * 0.28, R * 0.24, P.c, null);
    }
    for (let i = -2; i <= 2; i++) box(g, i * R * 0.18 - R * 0.06, R * 0.42, R * 0.12, R * 0.18, P.k, null);
  },

  // 멀티태스크: 겹쳐 떠 있는 창들, 창마다 다른 눈, 가위 팔
  boss_multitask(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.025);
    const phase = e.phase ?? 0;
    drawGlow(g, P.c, 0, 0, R * 1.9, 0.28);
    // 가위 팔
    for (const side of [-1, 1]) {
      const swing = Math.sin(a * 1.8 + side) * 0.18;
      g.save();
      g.translate(side * R * 0.75, R * 0.1);
      g.scale(side, 1);
      g.rotate(swing);
      g.strokeStyle = P.metal;
      g.lineWidth = R * 0.11;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(R * 0.45, -R * 0.2, R * 0.66, R * 0.2); g.stroke();
      const open = 0.25 + Math.abs(Math.sin(a * 3)) * 0.3;
      for (const s of [-1, 1]) {
        g.save();
        g.translate(R * 0.66, R * 0.2);
        g.rotate(0.5 + s * open);
        pathPoints(g, [0, -R * 0.07, R * 0.6, 0, 0, R * 0.07]);
        paint(g, '#dfe8ff', P.k, lw * 0.7);
        g.restore();
      }
      g.restore();
    }
    // 뒤의 창들
    for (const [x, y, i] of [[-0.62, -0.55, 0], [0.62, -0.55, 1], [-0.6, 0.6, 2], [0.6, 0.6, 3]]) {
      const bob = Math.sin(a * 1.4 + i * 1.7) * R * 0.05;
      pane(g, x * R * (1 + phase * 0.05), y * R + bob, R * 0.82, R * 0.62, P, lw, i % 2 ? '#ffb347' : P.m);
      eye(g, x * R * (1 + phase * 0.05), y * R + bob + R * 0.06, R * 0.16, P, look, ['#7df9ff', '#ffb347', '#8dff4a', '#ff6b9d'][i]);
    }
    // 가운데 창
    pane(g, 0, 0, R * 1.24, R * 1.02, P, lw * 1.5, P.c);
    eye(g, 0, R * 0.08, R * 0.34, P, look, phase > 1 ? '#ff4d5e' : '#ffffff');
    // 몸을 가르는 점선
    g.setLineDash([R * 0.1, R * 0.07]);
    g.lineDashOffset = -a * R * 0.2;
    g.strokeStyle = '#ffd45e';
    g.lineWidth = lw * 1.3;
    g.beginPath();
    g.moveTo(0, -R * 1.15); g.lineTo(0, -R * 0.52);
    g.moveTo(0, R * 0.52); g.lineTo(0, R * 1.15);
    if (phase > 0) { g.moveTo(-R * 1.2, 0); g.lineTo(-R * 0.65, 0); g.moveTo(R * 0.65, 0); g.lineTo(R * 1.2, 0); }
    g.stroke();
    g.setLineDash([]);
  },

  // 영상 플랫폼 패러디: 안테나 달린 얼굴 달린 방송 기계 (실제 로고와 다르게)
  boss_youtube(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.025);
    const phase = e.phase ?? 0;
    drawGlow(g, P.c, 0, 0, R * 1.8, 0.28);
    // 안테나
    g.strokeStyle = P.metal;
    g.lineWidth = lw * 2;
    for (const side of [-1, 1]) {
      const tip = side * R * 0.7 + Math.sin(a * 2 + side) * R * 0.05;
      g.beginPath(); g.moveTo(side * R * 0.15, -R * 0.72); g.lineTo(tip, -R * 1.22); g.stroke();
      circle(g, tip, -R * 1.22, R * 0.09, '#ffd45e', P.k, lw);
    }
    // 엄지 손
    for (const side of [-1, 1]) {
      g.save();
      g.translate(side * R * 1.3, R * 0.15 + Math.sin(a * 2.4 + side) * R * 0.09);
      g.scale(side, 1);
      box(g, -R * 0.2, -R * 0.05, R * 0.38, R * 0.34, P.m, P.l, lw);
      pathPoints(g, [-R * 0.16, -R * 0.04, -R * 0.1, -R * 0.38, R * 0.06, -R * 0.38, R * 0.04, -R * 0.04]);
      paint(g, P.m, P.l, lw);
      g.restore();
    }
    // 화면 몸체
    pathPoints(g, [-R * 0.92, -R * 0.74, R * 0.92, -R * 0.74, R * 1.08, -R * 0.56, R * 1.08, R * 0.6,
      R * 0.92, R * 0.8, -R * 0.92, R * 0.8, -R * 1.08, R * 0.6, -R * 1.08, -R * 0.56]);
    paint(g, P.d, P.c, lw * 1.6);
    box(g, -R * 0.9, -R * 0.58, R * 1.8, R * 1.12, '#120a22', P.l, lw);
    // 주사선
    g.fillStyle = rgba(P.c, 0.14);
    for (let i = 0; i < 7; i++) g.fillRect(-R * 0.88, -R * 0.56 + ((i * R * 0.16 + a * R * 0.1) % (R * 1.08)), R * 1.76, R * 0.025);
    // 한쪽은 눈, 한쪽은 재생 기호 윙크
    eye(g, -R * 0.38, -R * 0.14, R * 0.23, P, look, phase > 1 ? '#ff4d5e' : '#7df9ff');
    pathPoints(g, [R * 0.24, -R * 0.36, R * 0.6, -R * 0.14, R * 0.24, R * 0.08]);
    paint(g, '#ffd45e', P.k, lw);
    g.strokeStyle = P.l;
    g.lineWidth = lw * 2;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(-R * 0.45, R * 0.3); g.quadraticCurveTo(0, R * (0.52 + Math.sin(a * 5) * 0.06), R * 0.45, R * 0.3); g.stroke();
    // 재생 막대
    box(g, -R * 0.88, R * 0.62, R * 1.76, R * 0.09, P.k, null);
    const run = (a * 0.12) % 1;
    box(g, -R * 0.88, R * 0.62, R * 1.76 * run, R * 0.09, '#ff9ad5', null);
    circle(g, -R * 0.88 + R * 1.76 * run, R * 0.665, R * 0.075, '#ffffff');
    text(g, '구독?', 0, R * 1.02, R * 0.19, '#ffe9f6');
  },

  // 디도스: 여러 머리를 흔드는 서버 더미
  boss_ddos(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.025);
    const phase = e.phase ?? 0;
    drawGlow(g, P.c, 0, 0, R * 2, 0.28);
    // 목과 머리
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 1 : -1;
      const level = Math.floor(i / 2);
      const hx = side * R * (1.18 + level * 0.06 + Math.sin(a * 1.7 + i) * 0.08);
      const hy = R * (-0.78 + level * 0.68) + Math.cos(a * 2.1 + i * 2) * R * 0.09;
      g.strokeStyle = P.metal;
      g.lineWidth = R * 0.09;
      g.beginPath();
      g.moveTo(side * R * 0.45, R * (-0.4 + level * 0.4));
      g.quadraticCurveTo(side * R * 0.95, hy - R * 0.3, hx, hy);
      g.stroke();
      circle(g, hx, hy, R * 0.22, P.m, P.l, lw);
      eye(g, hx, hy, R * 0.13, P, look, '#ff5470');
    }
    // 서버 랙
    box(g, -R * 0.66, -R * 1.02, R * 1.32, R * 2.04, P.d, P.c, lw * 1.6);
    for (let i = 0; i < 6; i++) {
      const y = -R * 0.92 + i * R * 0.31;
      box(g, -R * 0.56, y, R * 1.12, R * 0.24, P.m, P.k, lw * 0.8);
      for (let j = 0; j < 4; j++) {
        const lit = (Math.floor(a * 2.5) + i * 3 + j * 5) % 7 < 3;
        circle(g, -R * 0.42 + j * R * 0.13, y + R * 0.12, R * 0.035, lit ? (phase > 1 ? '#ff5470' : '#8dff4a') : P.k);
      }
      g.fillStyle = P.k;
      for (let j = 0; j < 5; j++) g.fillRect(R * 0.12 + j * R * 0.08, y + R * 0.06, R * 0.035, R * 0.12);
    }
    // 중앙의 요청 폭주 장치
    polyPath(g, 8, R * 0.38, a * (0.5 + phase * 0.3));
    paint(g, P.k, '#ffb347', lw * 1.4);
    eye(g, 0, 0, R * 0.24, P, look, phase > 1 ? '#ff5470' : '#ffb347');
    text(g, 'x9999', 0, R * 1.18, R * 0.17, '#ffe0b0');
  }
};
