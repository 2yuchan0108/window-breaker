// 구역 4 「데이터베이스」 스프라이트. 규약은 enemies.js 와 같다: 원점 중심, R = 화면상 반지름.
import { TAU, clamp } from '../core/shared.js';
import { rgba, polyPath, pathPoints, FONT_MONO } from './util.js';
import { drawGlow } from './sprites.js';
import { paint, circle, eye, padlock } from './spritekit.js';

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

// 원반(데이터베이스 기호) 하나
function drum(g, x, y, rx, h, fill, top, stroke, lw) {
  const ry = rx * 0.3;
  g.beginPath();
  g.moveTo(x - rx, y);
  g.lineTo(x - rx, y + h);
  g.ellipse(x, y + h, rx, ry, 0, Math.PI, 0, true);
  g.lineTo(x + rx, y);
  g.closePath();
  paint(g, fill, stroke, lw);
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  paint(g, top, stroke, lw);
}

export const sprites7 = {
  // 중복 데이터: 똑같이 생긴 레코드 카드. 짝은 같은 번호를 단다
  dupe(g, R, a, P, e, look) {
    const lw = lineW(R);
    g.save();
    g.rotate(Math.sin(a * 2.2) * 0.08);
    box(g, -R * 0.62, -R * 1.02, R * 1.5, R * 1.7, P.d, P.metal, lw * 0.8); // 겹쳐 보이는 사본
    box(g, -R * 0.88, -R * 0.78, R * 1.5, R * 1.7, P.m, P.l, lw * 1.2);
    box(g, -R * 0.88, -R * 0.78, R * 1.5, R * 0.34, P.c, null);
    text(g, 'COPY', -R * 0.13, -R * 0.6, R * 0.27, P.k);
    eye(g, -R * 0.13, R * 0.02, R * 0.32, P, look);
    g.strokeStyle = rgba(P.l, 0.75);
    g.lineWidth = lw * 0.8;
    g.beginPath();
    for (const y of [0.52, 0.72]) { g.moveTo(-R * 0.68, R * y); g.lineTo(R * 0.42, R * y); }
    g.stroke();
    g.restore();
    // 짝을 알려 주는 사슬 고리
    for (const x of [-1, 1]) {
      g.beginPath();
      g.ellipse(x * R * 0.18, R * 1.18, R * 0.26, R * 0.14, 0, 0, TAU);
      g.strokeStyle = '#ffe066';
      g.lineWidth = lw;
      g.stroke();
    }
  },

  // 인덱스: 색인 꼬리표가 달린 카드 서랍. 기억한 자리(data.marks)가 늘수록 고리가 찬다
  index(g, R, a, P, e, look) {
    const lw = lineW(R);
    const charge = clamp((e.data?.marks?.length ?? 0) / 5, 0, 1);
    drawGlow(g, P.c, 0, 0, R * 1.7, 0.2 + charge * 0.45);
    for (let i = 0; i < 4; i++) {
      box(g, R * 0.8, -R * 0.86 + i * R * 0.44, R * 0.34, R * 0.34, i % 2 ? P.c : P.l, P.k, lw * 0.6);
      text(g, 'ABCD'[i], R * 0.97, -R * 0.69 + i * R * 0.44, R * 0.24, P.k);
    }
    box(g, -R * 0.9, -R * 0.94, R * 1.72, R * 1.9, P.d, P.c, lw * 1.2);
    for (const y of [-0.74, 0.46]) {
      box(g, -R * 0.72, R * y, R * 1.36, R * 0.32, P.metal, P.l, lw * 0.6);
      box(g, -R * 0.22, R * y + R * 0.1, R * 0.36, R * 0.1, P.k, null);
    }
    eye(g, -R * 0.04, 0, R * 0.34, P, look, charge > 0.7 ? '#ff6a6a' : P.c);
    if (charge > 0) {
      g.strokeStyle = '#ffe066';
      g.lineWidth = lw * 1.4;
      g.beginPath(); g.arc(-R * 0.04, 0, R * 0.46, -Math.PI / 2, -Math.PI / 2 + TAU * charge); g.stroke();
    }
  },

  // NULL: data.reveal(0~1)만큼만 보인다. 감춰져 있을 때는 아주 옅은 점선만
  nullobj(g, R, a, P, e, look) {
    const lw = lineW(R);
    const reveal = clamp(e.data?.reveal ?? 1, 0, 1);
    const base = g.globalAlpha;
    g.globalAlpha = base * (0.18 + reveal * 0.82); // 처음 보는 사람도 "뭔가 있다"는 알아챌 만큼
    g.setLineDash([R * 0.22, R * 0.16]);
    g.lineDashOffset = -a * R * 0.4;
    circle(g, 0, 0, R, rgba(P.d, 0.2 + reveal * 0.55), P.l, lw * 1.3);
    g.setLineDash([]);
    if (reveal > 0.05) {
      g.strokeStyle = P.c;
      g.lineWidth = lw * 1.6;
      g.beginPath(); g.moveTo(-R * 0.78, R * 0.78); g.lineTo(R * 0.78, -R * 0.78); g.stroke();
      eye(g, 0, -R * 0.1, R * 0.34, P, look);
      text(g, 'NULL', 0, R * 0.5, R * 0.36, '#ffffff', 900);
    }
    g.globalAlpha = base;
  },

  // SQL 인젝션: 따옴표 눈썹을 단 주사기 발사대
  injector(g, R, a, P, e, look) {
    const lw = lineW(R);
    drawGlow(g, P.c, 0, 0, R * 1.7, 0.28);
    polyPath(g, 6, R, Math.PI / 6);
    paint(g, P.d, P.c, lw * 1.3);
    for (const x of [-1, 1]) {
      box(g, x * R * 1.02 - R * 0.14, -R * 0.38, R * 0.28, R * 0.76, P.metal, P.l, lw * 0.7);
      g.strokeStyle = '#e8f6ff';
      g.lineWidth = lw * 0.7;
      g.beginPath(); g.moveTo(x * R * 1.02, R * 0.38); g.lineTo(x * R * 1.02, R * 0.82); g.stroke();
    }
    text(g, "' OR 1=1", 0, -R * 0.54, R * 0.23, P.l);
    eye(g, 0, R * 0.04, R * 0.38, P, look);
    text(g, '--;', 0, R * 0.62, R * 0.3, P.c);
  },

  // 주사기: 바늘이 기체를 향한다. 쏘아 떨어뜨릴 수 있게 크고 밝게
  syringe(g, R, a, P, e, look) {
    const lw = lineW(R, 0.09);
    const angle = Math.hypot(look.x, look.y) > 0.05 ? Math.atan2(look.y, look.x) : Math.PI * 0.75;
    drawGlow(g, '#c8ff5a', 0, 0, R * 1.8, 0.45);
    g.save();
    g.rotate(angle);
    g.strokeStyle = '#ffffff';
    g.lineWidth = lw;
    g.beginPath(); g.moveTo(R * 0.6, 0); g.lineTo(R * 1.45, 0); g.stroke();
    box(g, -R * 0.62, -R * 0.38, R * 1.22, R * 0.76, 'rgba(220,245,255,0.35)', '#ffffff', lw);
    box(g, -R * 0.2, -R * 0.3, R * 0.74, R * 0.6, '#a8ff3a', null);
    box(g, -R * 1.1, -R * 0.09, R * 0.5, R * 0.18, P.metal, P.l, lw * 0.6);
    box(g, -R * 1.24, -R * 0.4, R * 0.16, R * 0.8, P.l, P.k, lw * 0.6);
    box(g, -R * 0.74, -R * 0.52, R * 0.14, R * 1.04, P.l, P.k, lw * 0.6);
    g.restore();
  },

  // 데드락(쌍둥이): 서로를 잠근 서버. 쌍둥이(B)는 data.owner 를 갖는다.
  // 본체의 data.side(마지막으로 맞은 쪽)·streak·locked 로 잠금 상태를 보여 준다.
  boss_deadlock(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.03);
    const side = (e.x ?? 0) > 0 ? 1 : -1;
    const owner = e.data?.owner;
    const state = owner?.data ?? e.data ?? {};
    const mine = state.side === (owner ? 'B' : 'A');
    const healing = mine && !!state.locked; // 잠긴 쪽: 때리면 회복한다
    const limit = ((owner ?? e).maxHp ?? 0) * 0.12;
    const gauge = mine && limit > 0 ? clamp((state.streak ?? 0) / limit, 0, 1) : 0;
    drawGlow(g, healing ? '#6dff9a' : P.c, 0, 0, R * 1.9, 0.3 + (healing ? 0.2 : 0));
    // 상대를 향해 뻗은 사슬
    g.strokeStyle = P.l;
    g.lineWidth = lw * 1.6;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.ellipse(-side * R * (0.95 + i * 0.23), R * 0.12 + Math.sin(a * 2 + i) * R * 0.05,
        R * (i % 2 ? 0.07 : 0.15), R * (i % 2 ? 0.15 : 0.09), 0, 0, TAU);
      g.stroke();
    }
    pathPoints(g, [-R * 0.78, -R, R * 0.78, -R, R * 0.96, -R * 0.74, R * 0.96, R * 0.82, R * 0.78, R, -R * 0.78, R, -R * 0.96, R * 0.82, -R * 0.96, -R * 0.74]);
    paint(g, P.d, P.c, lw * 1.6);
    for (const y of [-0.82, 0.58]) {
      box(g, -R * 0.72, R * y, R * 1.44, R * 0.24, P.metal, P.l, lw * 0.7);
      for (let i = 0; i < 5; i++) circle(g, -R * 0.55 + i * R * 0.17, R * y + R * 0.12, R * 0.04, i < 2 + (e.phase ?? 0) ? '#ffd45e' : P.k);
    }
    eye(g, 0, -R * 0.2, R * 0.36, P, look, healing ? '#6dff9a' : P.c);
    padlock(g, 0, R * 0.36, R * 0.38, '#ffd45e', P.k);
    if (healing) {
      for (let i = 0; i < 3; i++) {
        const k = (a * 0.7 + i / 3) % 1;
        g.globalAlpha *= 1 - k * 0.7;
        text(g, '+', (i - 1) * R * 0.55, R * 0.6 - k * R * 1.6, R * 0.3, '#8dffb0', 900);
        g.globalAlpha /= 1 - k * 0.7;
      }
      circle(g, 0, 0, R * 1.2, 'rgba(120,255,160,0.08)', '#8dffb0', lw * 1.4);
      box(g, -R * 0.62, -R * 1.42, R * 1.24, R * 0.3, '#06180c', '#8dffb0', lw);
      text(g, 'LOCKED', 0, -R * 1.27, R * 0.22, '#d8ffe4', 900);
    } else if (gauge > 0) {
      // 잠금까지 남은 여유
      box(g, -R * 0.7, -R * 1.28, R * 1.4, R * 0.12, 'rgba(0,0,0,0.7)', P.l, lw * 0.5);
      box(g, -R * 0.7, -R * 1.28, R * 1.4 * gauge, R * 0.12, gauge > 0.7 ? '#ff6a6a' : '#ffd45e', null);
    }
  },

  // 백업 서버: 쌓인 원반과 되감기 시계. data.restoring 이면 시곗바늘이 거꾸로 빨리 돈다
  boss_backup(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.025);
    const restoring = !!e.data?.restoring;
    drawGlow(g, restoring ? '#6dffd0' : P.c, 0, 0, R * 1.9, 0.3);
    for (let i = 2; i >= 0; i--) drum(g, 0, -R * 0.82 + i * R * 0.6, R * 0.92, R * 0.46, P.d, P.metal, P.c, lw);
    for (let i = 0; i < 3; i++) {
      for (let k = 0; k < 3; k++) circle(g, R * (0.42 + k * 0.16), -R * 0.5 + i * R * 0.6, R * 0.04, k <= i ? '#7dffc8' : P.k);
    }
    circle(g, 0, 0, R * 0.5, P.k, P.l, lw * 1.4);
    g.strokeStyle = restoring ? '#6dffd0' : P.l;
    g.lineWidth = lw * 1.5;
    g.lineCap = 'round';
    g.beginPath(); g.arc(0, 0, R * 0.62, -Math.PI * 0.3, Math.PI * 1.45); g.stroke();
    const tip = -Math.PI * 0.3;
    pathPoints(g, [Math.cos(tip) * R * 0.72, Math.sin(tip) * R * 0.72, Math.cos(tip) * R * 0.52, Math.sin(tip) * R * 0.52,
      Math.cos(tip - 0.3) * R * 0.62, Math.sin(tip - 0.3) * R * 0.62]);
    paint(g, g.strokeStyle, null);
    eye(g, 0, 0, R * 0.3, P, look, restoring ? '#6dffd0' : P.c);
    const hand = -a * (restoring ? 5 : 0.6);
    g.strokeStyle = '#ffffff';
    g.lineWidth = lw;
    g.beginPath(); g.moveTo(Math.cos(hand) * R * 0.33, Math.sin(hand) * R * 0.33); g.lineTo(Math.cos(hand) * R * 0.48, Math.sin(hand) * R * 0.48); g.stroke();
  },

  // 백업과 연동된 저장 장치: 부술 대상이라 금색 테두리
  backupdisk(g, R, a, P, e) {
    const lw = lineW(R);
    const total = e.data?.total ?? 0;
    const left = total > 0 ? clamp((e.data.left ?? total) / total, 0, 1) : 0;
    drawGlow(g, '#ffd45e', 0, 0, R * 1.8, 0.35);
    drum(g, 0, -R * 0.56, R * 0.88, R * 1.12, P.d, P.m, '#ffd45e', lw * 1.3);
    box(g, -R * 0.62, -R * 0.12, R * 1.24, R * 0.48, P.k, P.l, lw * 0.6);
    text(g, 'BACKUP', 0, R * 0.12, R * 0.3, '#ffe9a0');
    g.save();
    g.setLineDash([R * 0.3, R * 0.22]);
    g.lineDashOffset = -a * R;
    g.strokeStyle = '#ffd45e';
    g.lineWidth = lw * 0.8;
    g.beginPath(); g.arc(0, 0, R * 1.26, 0, TAU); g.stroke();
    g.restore();
    // 복원까지 남은 시간
    if (total > 0) {
      g.strokeStyle = left > 0.3 ? '#ffffff' : '#ff6a6a';
      g.lineWidth = lw * 2;
      g.beginPath(); g.arc(0, 0, R * 1.46, -Math.PI / 2, -Math.PI / 2 + TAU * left); g.stroke();
      text(g, `${Math.ceil(e.data.left ?? 0)}s`, 0, -R * 1.78, R * 0.46, '#ffffff', 900);
    }
  },

  // DROP TABLE: 칸이 하나씩 빠져 나가는 거대한 표
  boss_drop(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.022);
    const phase = e.phase ?? 0;
    const hot = phase > 1 ? '#ff4d5e' : P.c;
    drawGlow(g, hot, 0, 0, R * 2, 0.3 + Math.sin(a * 1.6) * 0.06);
    const n = 4;
    const cell = (R * 2.1) / n;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const gone = (i * 7 + j * 5) % 16 < phase * 3 && (i === 0 || i === n - 1 || j === n - 1);
        const edge = i === 0 || i === n - 1 || j === 0 || j === n - 1;
        const drift = gone ? Math.sin(a * 1.2 + i + j * 2) * cell * 0.12 + cell * 0.2 : 0;
        const x = -R * 1.05 + i * cell + (gone ? drift * Math.sign(i - 1.5) : 0);
        const y = -R * 1.05 + j * cell + drift;
        if (gone) g.setLineDash([R * 0.06, R * 0.05]);
        box(g, x + lw, y + lw, cell - lw * 2, cell - lw * 2, gone ? 'rgba(10,6,20,0.35)' : j === 0 ? P.m : P.d, edge ? P.c : P.metal, lw);
        g.setLineDash([]);
        if (j === 0 && !gone) text(g, ['id', 'key', 'row', 'val'][i], x + cell / 2, y + cell / 2, R * 0.14, P.l);
      }
    }
    circle(g, 0, R * 0.05, R * 0.6, P.k, hot, lw * 2);
    eye(g, 0, R * 0.05, R * 0.46, P, look, hot);
    box(g, -R * 0.86, R * 1.12, R * 1.72, R * 0.3, '#14040a', hot, lw);
    text(g, phase > 2 ? 'DROP DATABASE' : 'DROP TABLE', 0, R * 1.28, R * (phase > 2 ? 0.18 : 0.22), '#ffffff', 900);
  }
};

export const DB_COLORS = {
  dupe: '#5bc8ff', index: '#ffb347', nullobj: '#b9b4d8', injector: '#a8ff3a', syringe: '#c8ff5a',
  boss_deadlock: '#ff6a9a', boss_backup: '#4de0c0', backupdisk: '#ffd45e', boss_drop: '#ff5a4a'
};
