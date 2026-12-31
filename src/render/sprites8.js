// 스테이지 5 「아케이드」 스프라이트. 규약은 enemies.js 와 같다: 원점 중심, R = 화면상 반지름.
// 어두운 면 + 빛나는 외곽선, 한 가지 색(밝기만 다르게). 오락실 부품이 주제.
import { TAU, clamp } from '../core/shared.js';
import { rgba, pathPoints, FONT_MONO } from './util.js';
import { drawGlow } from './sprites.js';
import { paint, circle, eye } from './spritekit.js';
import { poseAmount } from './pose.js';
import { SEGMENTS } from '../content/bosses/segments.js';

const lineW = (R, k = 0.07) => Math.max(1, R * k);
const smooth = (u) => { const k = clamp(u, 0, 1); return k * k * (3 - 2 * k); };

function box(g, x, y, w, h, fill, stroke, lw, r = 0) {
  g.beginPath();
  if (r) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
  paint(g, fill, stroke, lw);
}

function text(g, str, x, y, size, color, weight = 800) {
  g.font = `${weight} ${Math.max(6, size)}px ${FONT_MONO}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(str, x, y);
}

// 월드 좌표 차이를 화면 픽셀로(몹 1.3배, 보스 1.18배)
const mobScale = (e, R) => R / ((e.r || 30) * 1.3);
const bossScale = (e, R) => R / ((e.r || 100) * 1.18);

// 슬롯 그림(색은 팔레트 한 가지 + 흰색)
function symbol(g, kind, x, y, s, P) {
  const lw = Math.max(1, s * 0.09);
  g.save();
  g.translate(x, y);
  if (kind === 0) { // 체리
    g.strokeStyle = P.l; g.lineWidth = lw;
    g.beginPath(); g.moveTo(-s * 0.25, s * 0.15); g.quadraticCurveTo(-s * 0.1, -s * 0.5, s * 0.25, -s * 0.45); g.moveTo(s * 0.25, s * 0.2); g.quadraticCurveTo(s * 0.3, -s * 0.2, s * 0.25, -s * 0.45); g.stroke();
    circle(g, -s * 0.25, s * 0.25, s * 0.22, P.c, P.w, lw);
    circle(g, s * 0.25, s * 0.28, s * 0.22, P.c, P.w, lw);
  } else if (kind === 1) { // 종
    pathPoints(g, [-s * 0.4, s * 0.3, -s * 0.28, -s * 0.15, 0, -s * 0.4, s * 0.28, -s * 0.15, s * 0.4, s * 0.3]);
    paint(g, P.c, P.w, lw);
    circle(g, 0, s * 0.42, s * 0.1, P.w);
  } else if (kind === 2) { // 막대
    box(g, -s * 0.46, -s * 0.2, s * 0.92, s * 0.4, P.d, P.w, lw);
    text(g, 'BAR', 0, 0, s * 0.3, P.l);
  } else { // 7
    text(g, '7', 0, 0, s * 0.95, P.w, 900);
  }
  g.restore();
}

// 7세그먼트 숫자 하나. 꺼진 획은 어렴풋이, 켜진 획은 하얗게
function digitSprite(g, ch, cx, cy, w, h, P, hot) {
  const on = SEGMENTS[ch] ?? '';
  const t = Math.max(1, w * 0.17);
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  const bar = (x1, y1, x2, y2, lit) => {
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2);
    g.strokeStyle = lit ? (hot ? P.w : P.l) : rgba(P.c, 0.13);
    g.lineWidth = t; g.lineCap = 'round'; g.stroke();
  };
  const i = t * 0.7;
  const ym = y0 + h / 2;
  const x1 = x0 + w;
  const y1 = y0 + h;
  bar(x0 + i, y0, x1 - i, y0, on.includes('a'));
  bar(x1, y0 + i, x1, ym - i, on.includes('b'));
  bar(x1, ym + i, x1, y1 - i, on.includes('c'));
  bar(x0 + i, y1, x1 - i, y1, on.includes('d'));
  bar(x0, ym + i, x0, y1 - i, on.includes('e'));
  bar(x0, y0 + i, x0, ym - i, on.includes('f'));
  bar(x0 + i, ym, x1 - i, ym, on.includes('g'));
}

export const sprites8 = {
  // 토큰: 던져 올린 동전. 던지면 뒤집히고(앞면 = 눈, 뒷면 = 별), 가장자리에 톱니 홈이 있다
  token(g, R, a, P, e, look) {
    const lw = lineW(R);
    const flip = e.data?.flip ?? 0;
    const turn = flip > 0 ? (1 - flip / 0.5) * TAU * 2 : 0; // 던지면 두 바퀴
    const sx = flip > 0 ? Math.max(0.12, Math.abs(Math.cos(turn))) : 1;
    const back = flip > 0 ? Math.cos(turn) < 0 : (e.data?.face ?? 0) === 1 && false;
    const lift = flip > 0 ? Math.sin((1 - flip / 0.5) * Math.PI) * R * 0.35 : 0;
    g.save();
    g.translate(0, -lift);
    g.scale(sx, 1);
    drawGlow(g, P.c, 0, 0, R * 1.5, 0.3);
    circle(g, 0, 0, R * 0.92, P.d, P.c, lw * 1.5);
    g.strokeStyle = rgba(P.l, 0.6);
    g.lineWidth = lw * 1.2;
    g.setLineDash([R * 0.12, R * 0.1]);
    g.beginPath(); g.arc(0, 0, R * 0.78, 0, TAU); g.stroke();
    g.setLineDash([]);
    if (back) {
      // 별
      const pts = [];
      for (let i = 0; i < 10; i++) { const r = i % 2 ? R * 0.2 : R * 0.5; pts.push(Math.cos(-Math.PI / 2 + (i / 10) * TAU) * r, Math.sin(-Math.PI / 2 + (i / 10) * TAU) * r); }
      pathPoints(g, pts);
      paint(g, P.m, P.l, lw);
    } else {
      eye(g, 0, 0, R * 0.42, P, look);
    }
    g.restore();
    // 굴러가는 방향의 속도선은 없다: 가장자리 톱니만 천천히 돈다
    g.strokeStyle = rgba(P.l, 0.5);
    g.lineWidth = lw;
    for (let i = 0; i < 12; i++) {
      const an = a * 0.6 + (i / 12) * TAU;
      g.beginPath();
      g.moveTo(Math.cos(an) * R * 0.92 * sx, Math.sin(an) * R * 0.92);
      g.lineTo(Math.cos(an) * R * 1.0 * sx, Math.sin(an) * R * 1.0);
      g.stroke();
    }
  },

  // 조이스틱: 받침대와 막대, 기울어지는 공. 지금 기울인 방향이 8방향 눈금에서 켜진다
  stick(g, R, a, P, e, look) {
    const lw = lineW(R);
    const dir = e.data?.dir ?? 0;
    const tilt = e.data?.tilt ?? 0;
    const an = dir * (Math.PI / 4);
    // 받침
    box(g, -R * 0.95, R * 0.35, R * 1.9, R * 0.62, P.d, P.c, lw * 1.3, R * 0.14);
    circle(g, -R * 0.55, R * 0.66, R * 0.13, P.m, P.l, lw);
    circle(g, -R * 0.2, R * 0.66, R * 0.13, P.m, P.l, lw);
    box(g, R * 0.25, R * 0.6, R * 0.55, R * 0.12, P.m, P.l, lw * 0.8, R * 0.05);
    // 8방향 눈금
    for (let i = 0; i < 8; i++) {
      const t = i * (Math.PI / 4);
      const on = i === ((dir % 8) + 8) % 8 && tilt > 0.05;
      circle(g, Math.cos(t) * R * 0.78, -R * 0.15 + Math.sin(t) * R * 0.78 * 0.55, R * (on ? 0.1 : 0.05), on ? P.w : rgba(P.l, 0.5));
    }
    const bx = Math.cos(an) * R * 0.5 * (0.15 + 0.85 * tilt);
    const by = -R * 0.15 + Math.sin(an) * R * 0.3 * (0.15 + 0.85 * tilt) - R * 0.1;
    g.strokeStyle = P.l; g.lineWidth = lw * 2.4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, R * 0.38); g.lineTo(bx, by); g.stroke();
    drawGlow(g, P.c, bx, by, R * (0.7 + tilt * 0.6), 0.25 + tilt * 0.5);
    circle(g, bx, by, R * 0.46, P.d, P.c, lw * 1.5);
    eye(g, bx, by, R * 0.3, P, look);
  },

  // 핀볼: 범퍼(버섯 모양 원)와 플리퍼, 오른쪽의 용수철. 용수철이 당겨졌다 놓이면 공이 나간다
  pinball(g, R, a, P, e, look) {
    const lw = lineW(R);
    const pull = e.data?.pull ?? 0;
    const kick = e.data?.kick ?? 0;
    drawGlow(g, P.c, 0, 0, R * (1.4 + kick * 2), 0.25 + pull * 0.35);
    // 플리퍼
    for (const s of [-1, 1]) {
      g.save();
      g.translate(s * R * 0.45, R * 0.82);
      g.rotate(s * (0.5 - kick * 1.4));
      g.beginPath(); g.roundRect(s < 0 ? 0 : -R * 0.62, -R * 0.1, R * 0.62, R * 0.2, R * 0.1);
      paint(g, P.m, P.l, lw);
      g.restore();
    }
    // 용수철과 막대
    const px = R * 1.05;
    const top = R * 0.1 + pull * R * 0.3;
    g.strokeStyle = P.l; g.lineWidth = lw; g.beginPath();
    for (let i = 0; i <= 7; i++) { const y = R * 0.55 + (i / 7) * (R * 0.5 - pull * R * 0.2); g.lineTo(px + (i % 2 ? R * 0.1 : -R * 0.1), y); }
    g.stroke();
    box(g, px - R * 0.07, top - R * 0.5, R * 0.14, R * 0.7, P.m, P.l, lw);
    circle(g, px, top - R * 0.55, R * 0.12, P.w);
    // 범퍼
    circle(g, 0, 0, R * 0.82, P.d, P.c, lw * 1.6);
    for (let i = 0; i < 8; i++) {
      const an = (i / 8) * TAU + a * 0.4;
      circle(g, Math.cos(an) * R * 0.64, Math.sin(an) * R * 0.64, R * 0.07, (i + Math.floor(a * 3)) % 2 ? P.w : P.m);
    }
    circle(g, 0, 0, R * 0.5, P.m, P.l, lw);
    eye(g, 0, 0, R * 0.34, P, look);
  },

  // 슬롯머신: 릴 셋. 도는 동안은 그림이 흐르고, 멈추면 그 그림이 공격이다. 오른쪽 레버가 당겨진다
  slot(g, R, a, P, e, look) {
    const lw = lineW(R);
    const d = e.data ?? {};
    const W = R * 0.92;
    const H = R * 1.02;
    drawGlow(g, P.c, 0, 0, R * 1.5, 0.25 + (d.spin ? 0.25 : 0));
    // 레버
    const lever = d.spin ? 1 : 0;
    g.strokeStyle = P.l; g.lineWidth = lw * 1.6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(W, 0); g.lineTo(W + R * 0.18, -R * 0.45 + lever * R * 0.8); g.stroke();
    circle(g, W + R * 0.18, -R * 0.45 + lever * R * 0.8, R * 0.12, P.c, P.w, lw * 0.6);
    // 몸통
    box(g, -W, -H, W * 2, H * 2, P.d, P.c, lw * 1.4, R * 0.14);
    // 표시등
    for (let i = 0; i < 5; i++) circle(g, (i - 2) * R * 0.3, -H + R * 0.13, R * 0.06, (i + Math.floor(a * (d.spin ? 8 : 2))) % 2 ? P.w : P.m);
    eye(g, 0, -H * 0.62, R * 0.2, P, look);
    // 릴 창
    const ww = W * 1.62;
    const rw = ww / 3;
    box(g, -ww / 2, -H * 0.38, ww, H * 0.86, P.k, P.l, lw);
    g.save();
    g.beginPath(); g.rect(-ww / 2, -H * 0.38, ww, H * 0.86); g.clip();
    for (let i = 0; i < 3; i++) {
      const cx = -ww / 2 + rw * (i + 0.5);
      const stopped = d.reels?.[i];
      if (stopped !== null && stopped !== undefined) {
        symbol(g, stopped, cx, H * 0.05, rw * 0.9, P);
      } else if (d.spin) {
        const t = a * 9 + i * 1.7;
        for (let k = -1; k <= 1; k++) symbol(g, (Math.floor(t) + k + i * 2 + 40) % 4, cx, H * 0.05 + ((t % 1) - k) * rw * 0.8 * -1, rw * 0.8, P);
        g.fillStyle = rgba(P.k, 0.25); g.fillRect(cx - rw / 2, -H * 0.38, rw, H * 0.86);
      } else {
        symbol(g, (i * 3 + 1) % 4, cx, H * 0.05, rw * 0.8, P);
      }
      if (i) { g.strokeStyle = rgba(P.l, 0.5); g.lineWidth = lw * 0.7; g.beginPath(); g.moveTo(cx - rw / 2, -H * 0.38); g.lineTo(cx - rw / 2, H * 0.48); g.stroke(); }
    }
    g.restore();
    // 당첨선
    g.strokeStyle = rgba(P.w, 0.35 + 0.4 * (d.tele ?? 0)); g.lineWidth = lw * 0.8;
    g.beginPath(); g.moveTo(-ww / 2, H * 0.05); g.lineTo(ww / 2, H * 0.05); g.stroke();
    // 동전 투입구
    box(g, -R * 0.2, H * 0.62, R * 0.4, R * 0.1, P.k, P.l, lw * 0.8, R * 0.04);
  },

  // 티켓 배출기: 상자와 투입구, 길게 뽑혀 나오는 종이띠. 띠에는 구멍줄이 있다
  ticket(g, R, a, P, e, look) {
    const lw = lineW(R);
    const print = e.data?.print ?? 0;
    const W = R * 0.95;
    const H = R * 0.68;
    drawGlow(g, P.c, 0, 0, R * 1.4, 0.25 + print * 0.3);
    // 종이띠: 아래로 늘어지고 끝이 말린다
    const len = R * (0.35 + print * 0.9);
    g.save();
    g.beginPath();
    g.moveTo(-R * 0.3, H * 0.6);
    g.lineTo(R * 0.3, H * 0.6);
    g.lineTo(R * 0.3, H * 0.6 + len);
    for (let i = 0; i <= 6; i++) g.lineTo(R * 0.3 - (i / 6) * R * 0.6, H * 0.6 + len + (i % 2 ? R * 0.06 : 0));
    g.closePath();
    paint(g, P.d, P.l, lw);
    g.strokeStyle = rgba(P.c, 0.8); g.lineWidth = lw * 0.8; g.setLineDash([R * 0.08, R * 0.07]);
    for (let y = H * 0.6 + R * 0.2; y < H * 0.6 + len; y += R * 0.22) { g.beginPath(); g.moveTo(-R * 0.3, y); g.lineTo(R * 0.3, y); g.stroke(); }
    g.setLineDash([]);
    g.restore();
    box(g, -W, -H, W * 2, H * 1.7, P.d, P.c, lw * 1.4, R * 0.12);
    box(g, -R * 0.42, H * 0.46, R * 0.84, R * 0.12, P.k, P.l, lw, R * 0.04);
    // 표시창: "TICKET" 줄이 흐른다
    box(g, -W * 0.8, -H * 0.82, W * 1.6, H * 0.46, P.k, P.m, lw * 0.8, R * 0.05);
    g.save();
    g.beginPath(); g.rect(-W * 0.8, -H * 0.82, W * 1.6, H * 0.46); g.clip();
    text(g, 'TICKET  ★  TICKET', -((a * R * 0.6) % (R * 1.6)) + R * 0.5, -H * 0.59, R * 0.3, P.l);
    g.restore();
    eye(g, 0, -H * 0.02, R * 0.26, P, look);
  }
};

// ── 보스 ──

Object.assign(sprites8, {
  // CRANE: 유리 진열장 크레인. 위 레일에서 집게가 내려오고 벌어진다. 바닥에는 경품 더미
  boss_crane(g, R, a, P, e, look) {
    const lw = Math.max(1.5, R * 0.03);
    const phase = e.phase ?? 0;
    const down = clamp((e.data?.claw ?? 0) + poseAmount(e, 'slam') * 0.5, 0, 1);
    const open = Math.max(poseAmount(e, 'open'), down > 0.5 ? 0.6 : 0, poseAmount(e, 'charge') * 0.4);
    const W = R * 0.95;
    const H = R * 1.08;
    drawGlow(g, P.c, 0, 0, R * 2.0, 0.22 + open * 0.15);
    // 진열장
    box(g, -W, -H, W * 2, H * 2, rgba(P.d, 0.95), P.c, lw * 1.6, R * 0.1);
    box(g, -W * 0.86, -H * 0.8, W * 1.72, H * 1.38, rgba(P.k, 0.9), P.l, lw);
    // 유리의 빛 반사
    g.save();
    g.beginPath(); g.rect(-W * 0.86, -H * 0.8, W * 1.72, H * 1.38); g.clip();
    g.fillStyle = rgba(P.l, 0.1);
    const sw = ((a * 0.12) % 1.6) - 0.3;
    g.beginPath(); g.moveTo(-W + sw * W * 2, -H); g.lineTo(-W + sw * W * 2 + R * 0.25, -H); g.lineTo(-W + sw * W * 2 - R * 0.2, H); g.lineTo(-W + sw * W * 2 - R * 0.45, H); g.fill();
    // 경품 더미
    for (let i = 0; i < 9; i++) {
      const px = -W * 0.7 + (i / 8) * W * 1.4;
      const py = H * 0.4 + ((i * 7) % 3) * R * 0.05;
      circle(g, px, py, R * (0.17 + ((i * 5) % 3) * 0.03), i % 2 ? P.m : rgba(P.c, 0.55), P.l, lw * 0.7);
    }
    // 레일
    g.fillStyle = P.m; g.fillRect(-W * 0.86, -H * 0.74, W * 1.72, R * 0.07);
    // 케이블과 집게
    const lift = e.data?.lift ? 1 : 0;
    const cy = -H * 0.66 + down * H * 1.05;
    g.strokeStyle = P.l; g.lineWidth = lw * 1.4;
    g.beginPath(); g.moveTo(0, -H * 0.74); g.lineTo(0, cy); g.stroke();
    box(g, -R * 0.22, cy - R * 0.08, R * 0.44, R * 0.16, P.m, P.l, lw);
    const sp = R * (0.16 + open * 0.26);
    for (const s of [-1, 0, 1]) {
      g.save();
      g.translate(s * R * 0.14, cy + R * 0.06);
      g.rotate(s * (0.2 + open * 0.65));
      g.beginPath();
      g.moveTo(0, 0); g.lineTo(s * sp * 0.6, R * 0.4 * (s ? 1 : 0.8)); g.lineTo(s * sp * 0.2, R * 0.55 * (s ? 1 : 0.8));
      g.strokeStyle = P.c; g.lineWidth = lw * 1.8; g.lineCap = 'round'; g.stroke();
      g.restore();
    }
    g.restore();
    // 고장 난 불꽃(2페이즈부터)
    if (phase >= 1) {
      g.strokeStyle = rgba(P.w, 0.6 + 0.4 * Math.sin(a * 30)); g.lineWidth = lw;
      g.beginPath(); g.moveTo(W * 0.5, -H * 0.2); g.lineTo(W * 0.62, -H * 0.1); g.lineTo(W * 0.52, -H * 0.04); g.lineTo(W * 0.66, H * 0.08); g.stroke();
    }
    // 마키(위 간판): 눈과 불빛
    box(g, -W * 0.9, -H * 0.98, W * 1.8, R * 0.2, P.d, P.l, lw, R * 0.04);
    for (let i = 0; i < 9; i++) circle(g, -W * 0.8 + (i / 8) * W * 1.6, -H * 0.98 + R * 0.1, R * 0.045, (i + Math.floor(a * (phase >= 2 ? 10 : 3))) % 2 ? P.w : P.m);
    eye(g, 0, H * 0.78, R * 0.22, P, look, down > 0.6 ? '#ffffff' : P.c);
    // 창을 집어 올리는 중: 위로 뻗는 케이블
    if (lift) { g.strokeStyle = rgba(P.l, 0.8); g.lineWidth = lw * 2; g.beginPath(); g.moveTo(0, -H); g.lineTo(0, -H - R * 0.8); g.stroke(); }
  },

  // BEAT: 리듬 게임기. 위 화면에 다섯 레인과 떨어지는 음표, 양옆 스피커, 아래 발판
  boss_beat(g, R, a, P, e, look) {
    const lw = Math.max(1.5, R * 0.03);
    const d = e.data ?? {};
    const phase = e.phase ?? 0;
    const pulse = clamp(1 - (d.beat ?? 9) / 0.4, 0, 1);
    const W = R * 1.0;
    const H = R * 1.0;
    drawGlow(g, P.c, 0, 0, R * 2.0, 0.2 + pulse * 0.35);
    // 스피커
    for (const s of [-1, 1]) {
      g.save();
      g.translate(s * (W + R * 0.28), R * 0.1);
      box(g, -R * 0.26, -R * 0.65, R * 0.52, R * 1.3, P.d, P.c, lw * 1.2, R * 0.08);
      circle(g, 0, -R * 0.25, R * (0.17 + pulse * 0.06), P.m, P.l, lw);
      circle(g, 0, R * 0.25, R * (0.22 + pulse * 0.08), P.m, P.l, lw);
      g.restore();
    }
    // 몸통과 화면
    box(g, -W, -H, W * 2, H * 1.5, P.d, P.c, lw * 1.6, R * 0.1);
    const sx = -W * 0.86;
    const sw = W * 1.72;
    box(g, sx, -H * 0.88, sw, H * 1.08, P.k, P.l, lw);
    const lw5 = sw / 5;
    g.save();
    g.beginPath(); g.rect(sx, -H * 0.88, sw, H * 1.08); g.clip();
    for (let i = 1; i < 5; i++) { g.strokeStyle = rgba(P.c, 0.35); g.lineWidth = lw * 0.7; g.beginPath(); g.moveTo(sx + lw5 * i, -H * 0.88); g.lineTo(sx + lw5 * i, H * 0.2); g.stroke(); }
    // 떨어지는 음표
    const speed = 1 + phase * 0.35;
    for (let i = 0; i < 7; i++) {
      const lane = (i * 3 + Math.floor(a * 0.5 * speed)) % 5;
      const y = -H * 0.88 + ((((a * 0.9 * speed + i * 0.31) % 1) + 1) % 1) * H * 1.08;
      box(g, sx + lw5 * lane + lw5 * 0.12, y, lw5 * 0.76, R * 0.12, rgba(P.c, 0.85), P.w, lw * 0.6, R * 0.03);
    }
    // 켜진 레인
    for (const lane of d.lane ?? []) { g.fillStyle = rgba(P.l, 0.2 + pulse * 0.25); g.fillRect(sx + lw5 * lane, -H * 0.88, lw5, H * 1.08); }
    // 판정선
    g.fillStyle = rgba(P.w, 0.6 + pulse * 0.4); g.fillRect(sx, H * 0.1, sw, R * 0.04);
    g.restore();
    eye(g, 0, -H * 1.0, R * 0.2, P, look, pulse > 0.3 ? '#ffffff' : P.c);
    // 발판: 화살표 네 칸이 박자에 맞춰 켜진다
    const step = Math.floor(a * 2.2 * speed) % 4;
    for (let i = 0; i < 4; i++) {
      const px = -W * 0.9 + i * W * 0.47;
      box(g, px, H * 0.62, W * 0.4, H * 0.34, i === step ? rgba(P.c, 0.7) : P.d, P.l, lw, R * 0.04);
      const ang = [Math.PI, -Math.PI / 2, Math.PI / 2, 0][i];
      g.save(); g.translate(px + W * 0.2, H * 0.79); g.rotate(ang);
      pathPoints(g, [-R * 0.1, -R * 0.08, R * 0.04, -R * 0.08, R * 0.04, -R * 0.16, R * 0.17, 0, R * 0.04, R * 0.16, R * 0.04, R * 0.08, -R * 0.1, R * 0.08]);
      paint(g, i === step ? P.w : rgba(P.l, 0.4));
      g.restore();
    }
  },
  // HI-SCORE: 대형 전광판 오락기. 위 간판, 7세그먼트 화면, 아래 조작판(조이스틱 + 4색 버튼 + 눈)
  boss_hiscore(g, R, a, P, e, look) {
    const lw = Math.max(1.5, R * 0.03);
    const d = e.data ?? {};
    const phase = e.phase ?? 0;
    const W = R * 1.0;
    const H = R * 1.08;
    const charge = poseAmount(e, 'charge');
    drawGlow(g, P.c, 0, 0, R * 2.1, 0.22 + charge * 0.16);
    // 몸통
    box(g, -W, -H, W * 2, H * 2, rgba(P.d, 0.97), P.c, lw * 1.6, R * 0.1);
    // 간판: 이름과 페이즈 램프
    box(g, -W * 0.92, -H * 0.96, W * 1.84, R * 0.26, P.k, P.l, lw, R * 0.05);
    text(g, 'HI-SCORE', 0, -H * 0.96 + R * 0.13, R * 0.17, P.w);
    for (let i = 0; i < 4; i++) {
      const lit = i <= phase;
      circle(g, -W * 0.8 + i * R * 0.1, -H * 0.96 + R * 0.13, R * 0.035, lit ? (Math.sin(a * 8 + i) > -0.3 ? P.w : P.c) : P.m);
    }
    // 화면
    const sx = -W * 0.86;
    const sy = -H * 0.64;
    const sw = W * 1.72;
    const sh = H * 0.86;
    box(g, sx, sy, sw, sh, P.k, P.l, lw);
    const stick = d.stick;
    if (stick) {
      // 기울어진 쪽을 가리키는 큰 화살표가 흐른다
      const dir = stick.side === 'right' ? 1 : -1;
      const hot = stick.state === 'pull';
      for (let i = 0; i < 3; i++) {
        const u = ((a * (hot ? 1.8 : 0.9) + i / 3) % 1 + 1) % 1;
        const x = dir * (u - 0.5) * sw * 0.7;
        pathPoints(g, [x - dir * sh * 0.2, -sh * 0.28 + sy + sh / 2, x + dir * sh * 0.14, sy + sh / 2, x - dir * sh * 0.2, sh * 0.28 + sy + sh / 2], false);
        g.strokeStyle = rgba(P.w, Math.sin(u * Math.PI) * (hot ? 1 : 0.6)); g.lineWidth = lw * 2.4; g.lineCap = 'round'; g.stroke();
      }
    } else {
      // 숫자 여섯 칸: 공격 중에는 보여 줄 숫자, 평소에는 천천히 올라가는 점수
      const shown = d.show;
      const idle = String(Math.floor(a * 37) % 1000000).padStart(6, '0');
      const dw = sw / 6.6;
      for (let i = 0; i < 6; i++) {
        const own = shown && i >= 6 - shown.length;
        const ch = shown ? (own ? shown[i - (6 - shown.length)] : '-') : idle[i];
        digitSprite(g, ch, sx + sw * 0.5 + (i - 2.5) * dw * 1.1, sy + sh * 0.5, dw * 0.72, sh * 0.62, P, own);
      }
    }
    // 조작판
    const py = H * 0.3;
    box(g, -W * 0.92, py, W * 1.84, H * 0.7, rgba(P.m, 0.9), P.l, lw, R * 0.06);
    // 조이스틱: 기울면 공이 그쪽으로 쏠린다
    const tilt = stick ? (stick.side === 'right' ? 1 : -1) * (stick.state === 'pull' ? 0.95 : Math.min(0.95, stick.t / 1.5)) : Math.sin(a * 1.3) * 0.12;
    const bx = -W * 0.58;
    const by = py + H * 0.46;
    circle(g, bx, by, R * 0.17, P.k, P.l, lw);
    g.strokeStyle = P.l; g.lineWidth = lw * 2.2; g.lineCap = 'round';
    g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + tilt * R * 0.26, by - R * 0.3 + Math.abs(tilt) * R * 0.05); g.stroke();
    circle(g, bx + tilt * R * 0.26, by - R * 0.32 + Math.abs(tilt) * R * 0.05, R * 0.1, '#ff3d5a', P.w, lw * 0.8);
    // 4색 버튼(왼위 오른위 / 왼아래 오른아래): 눌린 버튼은 밝아지고 고리가 번진다
    const cols = ['#ff5a6e', '#4dc3ff', '#7dff6a', '#ffd23f'];
    for (let k = 0; k < 4; k++) {
      const x = W * 0.3 + (k % 2) * R * 0.34;
      const y = py + H * 0.22 + Math.floor(k / 2) * R * 0.34;
      const on = d.btn?.k === k;
      circle(g, x, y, R * 0.13, rgba(cols[k], on ? 1 : 0.32), on ? P.w : P.l, lw);
      if (on) { g.strokeStyle = rgba(cols[k], 0.6 * (1 - d.btn.t / 1.2)); g.lineWidth = lw; g.beginPath(); g.arc(x, y, R * (0.18 + d.btn.t * 0.2), 0, TAU); g.stroke(); }
    }
    eye(g, -W * 0.1, py + H * 0.34, R * 0.2, P, look, charge > 0.5 ? '#ffffff' : P.c);
    // 동전 투입구
    box(g, -R * 0.14, H * 0.9, R * 0.28, R * 0.08, P.k, P.w, lw * 0.7, R * 0.02);
  }
});
