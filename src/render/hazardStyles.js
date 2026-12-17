// h.style 별 장판 그림. 몹·보스와 같은 문법(어두운 면 + 빛나는 외곽선, 한 가지 색)으로 그린다.
// 선: 원점에서 +x 로 len, 폭 width(= 판정 폭). 원: 원점 중심 반지름 r(= 판정 반지름). 몸체는 이 안을 넘지 않는다.
// (움직임 잔상만 지나온 쪽으로 옅게 남는다.) ghost = 예고용 얇은 선 그림.
// motion = {side, turn}: side 는 진행 방향(로컬 y 부호), turn 은 회전 방향. 둘 다 0 이면 제자리.
import { TAU, clamp } from '../core/shared.js';
import { mix, rgba, pathPoints, FONT_UI } from './util.js';
import { drawGlow } from './sprites.js';

const INK = '#0d0a18';

// 보스 sprite 의 팔레트와 같은 비율
const tones = (color) => ({
  c: color,
  l: mix(color, '#ffffff', 0.6),
  m: mix(color, INK, 0.45),
  d: mix(color, INK, 0.76),
  w: '#ffffff'
});

function paint(g, fill, stroke, lw = 2) {
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = lw;
    g.stroke();
  }
}

const rect = (g, x, y, w, h) => { g.beginPath(); g.rect(x, y, w, h); };
const dot = (g, x, y, r) => { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); };
const line = (g, x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); };
const each = (len, step, fn) => { for (let x = step / 2, i = 0; x < len; x += step, i++) fn(x, i); };
// 끝이 뾰족한 눈알 코어: 게임의 적들이 공통으로 가진 표식
function core(g, x, y, r, P) {
  dot(g, x, y, r);
  paint(g, P.d, P.l, 1.5);
  dot(g, x, y, r * 0.45);
  paint(g, P.c);
  dot(g, x - r * 0.18, y - r * 0.18, r * 0.16);
  paint(g, P.w);
}

// ── 선 장판 ──
const lines = {
  // 압착판: 어두운 판 + 진행 쪽(제자리면 양쪽) 이빨
  press(g, len, w, P, t, u, motion) {
    const h = w / 2;
    const tooth = Math.min(w * 0.26, 22);
    const sides = motion.side ? [motion.side] : [-1, 1];
    const top = sides.includes(-1) ? -h + tooth : -h * 0.86;
    const bottom = sides.includes(1) ? h - tooth : h * 0.86;
    rect(g, 0, top, len, bottom - top);
    paint(g, P.d, P.c, 2);
    for (const s of sides) {
      const base = s < 0 ? top : bottom;
      each(len, tooth * 1.5, (x) => {
        pathPoints(g, [x - tooth * 0.7, base, x, s * h, x + tooth * 0.7, base]);
        paint(g, P.m, P.l, 1.5);
      });
    }
    line(g, 0, (top + bottom) / 2, len, (top + bottom) / 2);
    paint(g, null, P.m, 3);
    each(len, 120, (x) => core(g, x, (top + bottom) / 2, Math.min(9, (bottom - top) * 0.28), P));
  },

  // 철문: 두 레일 사이의 창살과 가운데 화살 무늬
  gate(g, len, w, P) {
    const h = w / 2;
    rect(g, 0, -h, len, w);
    paint(g, rgba(P.d, 0.82), null);
    each(len, Math.max(16, w * 0.34), (x) => { line(g, x, -h * 0.8, x, h * 0.8); paint(g, null, P.c, 2.5); });
    for (const y of [-h + 4, h - 4]) { line(g, 0, y, len, y); paint(g, null, P.l, 3); }
    rect(g, 0, -w * 0.11, len, w * 0.22);
    paint(g, P.d, P.c, 1.5);
    each(len, 26, (x) => {
      line(g, x - 6, w * 0.08, x + 2, -w * 0.08);
      paint(g, null, P.l, 3);
    });
    each(len, 210, (x) => core(g, x, 0, Math.min(13, w * 0.2), P));
  },

  // 사슬: 맞물린 고리(데드락·랜섬웨어 sprite 의 고리)와 자물쇠
  chain(g, len, w, P) {
    const ry = w * 0.24;
    const step = w * 0.62;
    each(len, step, (x, i) => {
      g.beginPath();
      if (i % 2) g.ellipse(x, 0, step * 0.62, ry * 0.34, 0, 0, TAU);
      else g.ellipse(x, 0, step * 0.55, ry, 0, 0, TAU);
      paint(g, null, i % 2 ? P.c : P.l, 3);
    });
    const x = len * 0.5;
    g.beginPath();
    g.arc(x, -w * 0.08, w * 0.16, Math.PI, 0);
    paint(g, null, P.l, 3);
    rect(g, x - w * 0.24, -w * 0.08, w * 0.48, w * 0.36);
    paint(g, P.d, P.l, 2);
    dot(g, x, w * 0.1, w * 0.06);
    paint(g, P.c);
  },

  // 케이블: 출렁이는 두 가닥과 끝의 단자 (ROOT·DDoS 의 케이블)
  cable(g, len, w, P, t) {
    const amp = w * 0.2;
    const wave = (phase) => {
      g.beginPath();
      for (let x = 0; x <= len; x += 12) {
        const fade = clamp(Math.min(x, len - x) / 60, 0, 1);
        const y = Math.sin(x * 0.045 - t * 14 + phase) * amp * fade;
        if (x) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
    };
    wave(0);
    paint(g, null, P.m, w * 0.3);
    paint(g, null, P.c, w * 0.16);
    wave(Math.PI);
    paint(g, null, P.l, 2);
    each(len, 90, (x) => { dot(g, (x + t * 160) % len, 0, 3); paint(g, P.w); });
    for (const x of [w * 0.2, len - w * 0.2]) {
      rect(g, x - w * 0.2, -w * 0.3, w * 0.4, w * 0.6);
      paint(g, P.d, P.l, 2);
      core(g, x, 0, w * 0.13, P);
    }
  },

  // 재생 막대 (Youtube): 가는 트랙, 재생된 구간, 손잡이, ▶
  bar(g, len, w, P, t, u) {
    const at = clamp(len * u, w * 0.4, len - w * 0.4);
    rect(g, 0, -w * 0.18, len, w * 0.36);
    paint(g, P.d, P.m, 1.5);
    rect(g, 0, -w * 0.18, at, w * 0.36);
    paint(g, P.c);
    dot(g, at, 0, w * 0.4);
    paint(g, P.d, P.l, 2.5);
    pathPoints(g, [at - w * 0.11, -w * 0.18, at + w * 0.2, 0, at - w * 0.11, w * 0.18]);
    paint(g, P.w);
    each(len, 80, (x) => { line(g, x, -w * 0.34, x, -w * 0.22); paint(g, null, P.m, 2); });
  },

  // 주사선(디스플레이): 어두운 띠 + RGB 세 줄 + 흐르는 눈금
  scan(g, len, w, P, t) {
    rect(g, 0, -w * 0.5, len, w);
    paint(g, P.d, P.c, 2);
    [-0.3, 0, 0.3].forEach((k, i) => {
      rect(g, 0, w * k - w * 0.07, len, w * 0.14);
      paint(g, i === 1 ? P.w : P.l);
    });
    each(len, 60, (x) => { rect(g, (x + t * 90) % len - 3, -w * 0.46, 6, w * 0.92); paint(g, rgba(P.l, 0.35)); });
  },

  // 균열(유리): 들쭉날쭉한 금. 판정 폭 안에서 꺾인다
  crack(g, len, w, P, t, u) {
    const h = w * 0.42;
    g.beginPath();
    g.moveTo(0, 0);
    let i = 0;
    for (let x = len / 12; x < len; x += len / 12, i++) g.lineTo(x, (i % 2 ? -1 : 1) * h * (0.5 + 0.5 * Math.sin(i * 2.3)));
    g.lineTo(len, 0);
    paint(g, null, P.l, Math.max(2, w * 0.14));
    g.beginPath();
    g.moveTo(0, 0);
    i = 0;
    for (let x = len / 12; x < len; x += len / 12, i++) g.lineTo(x, (i % 2 ? -1 : 1) * h * (0.5 + 0.5 * Math.sin(i * 2.3)));
    g.lineTo(len, 0);
    paint(g, null, P.w, Math.max(1, w * 0.05));
    void u;
  },

  // 뼈(아케이드): 가운데 대롱 + 양 끝의 두 마디. 뿌리(0)와 끝(len) 모두 마디가 있다. 하늘색은 네모 마디(멈춰), 연두색은 둥근 마디(움직여)
  bone(g, len, w, P) {
    const k = w * 0.5;
    const square = P.c === '#4de1ff';
    const knob = (x, sy) => {
      if (square) rect(g, x - k * 0.4, sy * k * 0.62 - k * 0.4, k * 0.8, k * 0.8);
      else dot(g, x, sy * k * 0.62, k * 0.42);
    };
    rect(g, k * 0.5, -k * 0.34, Math.max(0, len - k), k * 0.68);
    paint(g, rgba(P.c, 0.92), P.w, 2);
    for (const x of [k * 0.5, Math.max(k * 0.5, len - k * 0.5)]) for (const sy of [-1, 1]) { knob(x, sy); paint(g, rgba(P.c, 0.95), P.w, 2); }
    line(g, k * 0.9, 0, Math.max(k, len - k * 0.9), 0);
    paint(g, null, rgba(P.d, 0.7), 3);
  },

  // 티켓(아케이드): 구멍줄이 있는 종이띠와 가운데 별
  ticket(g, len, w, P, t) {
    rect(g, 0, -w * 0.5, len, w);
    paint(g, P.d, P.c, 2);
    each(len, 70, (x) => { line(g, x, -w * 0.46, x, w * 0.46); paint(g, null, rgba(P.l, 0.7), 2); });
    each(len, 140, (x, i) => { dot(g, x + 35, 0, w * 0.13 + (i % 2) * 2); paint(g, P.l); });
    line(g, 0, -w * 0.38, len, -w * 0.38); paint(g, null, P.m, 2);
    line(g, 0, w * 0.38, len, w * 0.38); paint(g, null, P.m, 2);
    void t;
  },

  // 음표(리듬 게임기): 진행 방향(+x)을 가리키는 큰 꺾쇠가 줄지어 있다
  note(g, len, w, P, t) {
    rect(g, 0, -w * 0.5, len, w);
    paint(g, rgba(P.d, 0.9), P.c, 2.5);
    const gap = Math.max(54, w * 0.7);
    for (let x = (t * 160) % gap; x < len; x += gap) {
      pathPoints(g, [x - w * 0.16, -w * 0.3, x + w * 0.14, 0, x - w * 0.16, w * 0.3], false);
      paint(g, null, P.l, Math.max(3, w * 0.08));
    }
    rect(g, 0, -w * 0.5, len, w * 0.12); paint(g, P.c);
    rect(g, 0, w * 0.38, len, w * 0.12); paint(g, P.c);
  },

  // 칼날: 축에서 뻗는 긴 날, 가운데 빛줄기
  blade(g, len, w, P, t, u, motion) {
    const h = w / 2;
    const lead = motion.turn || motion.side || 1;
    pathPoints(g, [0, -h * 0.34, len * 0.86, -h * 0.5, len, 0, len * 0.86, h * 0.5, 0, h * 0.34]);
    paint(g, P.d, P.c, 2);
    line(g, w * 0.3, lead * h * 0.44, len * 0.9, lead * h * 0.4);
    paint(g, null, P.l, 3);
    line(g, w * 0.4, 0, len * 0.84, 0);
    paint(g, null, P.m, 3);
    core(g, 0, 0, h * 0.7, P);
  },

  // 박자선(리듬 게임기): 박자에 맞춰 켜지고 꺼진다. 꺼진 동안은 어두운 띠(건널 수 있다), 켜지기 직전에 가운데서 차오르고, 켜지면 하얗게 번쩍인다
  pulse(g, len, w, P, t, u, motion, hz) {
    const h = w / 2;
    const on = hz?.on !== false;
    const ch = hz?.charge ?? 0;
    rect(g, 0, -h * 0.86, len, h * 1.72);
    paint(g, on ? rgba(P.c, 0.92) : rgba(P.d, 0.55), on ? P.w : rgba(P.m, 0.9), 2);
    if (on) {
      rect(g, 0, -h * 0.3, len, h * 0.6);
      paint(g, P.w);
      each(len, 80, (x) => { line(g, x, -h * 0.86, x, h * 0.86); paint(g, null, rgba(P.d, 0.5), 2); });
    } else {
      if (ch > 0) {
        rect(g, 0, -h * 0.86 * ch, len, h * 1.72 * ch);
        paint(g, rgba(P.c, 0.18 + 0.45 * ch), null);
        line(g, 0, 0, len, 0);
        paint(g, null, rgba(P.l, 0.4 + 0.5 * ch), 2 + 2 * ch);
      }
      g.setLineDash([6, 10]);
      line(g, 0, 0, len, 0);
      paint(g, null, rgba(P.l, 0.35), 1.5);
      g.setLineDash([]);
    }
    each(len, 130, (x) => { dot(g, x, 0, 3.2); paint(g, on ? P.d : rgba(P.l, 0.6)); });
  },

  // 회로 버스: 두 줄 레일과 흐르는 신호
  bus(g, len, w, P, t) {
    const h = w / 2;
    rect(g, 0, -h * 0.72, len, h * 1.44);
    paint(g, rgba(P.d, 0.85), null);
    for (const y of [-h * 0.72, h * 0.72]) { line(g, 0, y, len, y); paint(g, null, P.c, 2.5); }
    g.beginPath();
    let high = false;
    g.moveTo(0, h * 0.34);
    for (let x = (t * 120) % 44; x < len; x += 22) {
      high = !high;
      g.lineTo(x, high ? h * 0.34 : -h * 0.34);
      g.lineTo(x, high ? -h * 0.34 : h * 0.34);
    }
    paint(g, null, P.l, 2);
    each(len, 130, (x) => {
      rect(g, x - h * 0.55, -h * 0.55, h * 1.1, h * 1.1);
      paint(g, P.d, P.l, 1.5);
      for (const s of [-1, 1]) for (const k of [-0.28, 0.28]) { line(g, x + k * h, s * h * 0.55, x + k * h, s * h * 0.88); paint(g, null, P.c, 2); }
      core(g, x, 0, h * 0.24, P);
    });
  }
};

// ── 선 예고: 같은 실루엣의 외곽선 ──
const ghosts = {
  press(g, len, w, motion) {
    const h = w / 2;
    const tooth = Math.min(w * 0.26, 22);
    for (const s of motion.side ? [motion.side] : [-1, 1]) {
      g.moveTo(0, s * (h - tooth));
      each(len, tooth * 1.5, (x) => { g.lineTo(x - tooth * 0.7, s * (h - tooth)); g.lineTo(x, s * h); g.lineTo(x + tooth * 0.7, s * (h - tooth)); });
      g.lineTo(len, s * (h - tooth));
    }
  },
  gate(g, len, w) {
    each(len, Math.max(16, w * 0.34), (x) => { g.moveTo(x, -w * 0.4); g.lineTo(x, w * 0.4); });
  },
  chain(g, len, w) {
    each(len, w * 0.62, (x, i) => {
      g.moveTo(x + w * 0.34, 0);
      g.ellipse(x, 0, w * 0.34, i % 2 ? w * 0.08 : w * 0.24, 0, 0, TAU);
    });
  },
  cable(g, len, w, motion, t) {
    for (let x = 0; x <= len; x += 12) {
      const y = Math.sin(x * 0.045 - t * 14) * w * 0.2 * clamp(Math.min(x, len - x) / 60, 0, 1);
      if (x) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
  },
  bar(g, len, w) {
    g.rect(0, -w * 0.18, len, w * 0.36);
    g.moveTo(w * 0.8, 0);
    g.arc(w * 0.4, 0, w * 0.4, 0, TAU);
  },
  scan(g, len, w) {
    g.rect(0, -w * 0.5, len, w);
    for (const k of [-0.3, 0, 0.3]) { g.moveTo(0, w * k); g.lineTo(len, w * k); }
  },
  crack(g, len, w) {
    const h = w * 0.42;
    g.moveTo(0, 0);
    let i = 0;
    for (let x = len / 12; x < len; x += len / 12, i++) g.lineTo(x, (i % 2 ? -1 : 1) * h * (0.5 + 0.5 * Math.sin(i * 2.3)));
    g.lineTo(len, 0);
  },
  bone(g, len, w) {
    const k = w * 0.5;
    g.rect(k * 0.5, -k * 0.34, Math.max(0, len - k), k * 0.68);
    for (const x of [k * 0.5, Math.max(k * 0.5, len - k * 0.5)]) for (const sy of [-1, 1]) { g.moveTo(x + k * 0.42, sy * k * 0.62); g.arc(x, sy * k * 0.62, k * 0.42, 0, TAU); }
  },
  ticket(g, len, w) {
    g.rect(0, -w * 0.5, len, w);
    each(len, 70, (x) => { g.moveTo(x, -w * 0.46); g.lineTo(x, w * 0.46); });
  },
  note(g, len, w) {
    const gap = Math.max(54, w * 0.7);
    for (let x = gap / 2; x < len; x += gap) { g.moveTo(x - w * 0.16, -w * 0.3); g.lineTo(x + w * 0.14, 0); g.lineTo(x - w * 0.16, w * 0.3); }
  },
  blade(g, len, w) {
    const h = w / 2;
    g.moveTo(0, -h * 0.34); g.lineTo(len * 0.86, -h * 0.5); g.lineTo(len, 0); g.lineTo(len * 0.86, h * 0.5); g.lineTo(0, h * 0.34);
    g.closePath();
  },
  pulse(g, len, w) {
    g.rect(0, -w * 0.43, len, w * 0.86);
    each(len, 130, (x) => { g.moveTo(x + 3.2, 0); g.arc(x, 0, 3.2, 0, TAU); });
  },
  bus(g, len, w) {
    for (const y of [-w * 0.36, w * 0.36]) { g.moveTo(0, y); g.lineTo(len, y); }
    each(len, 130, (x) => g.rect(x - w * 0.27, -w * 0.27, w * 0.54, w * 0.54));
  }
};

// ── 원 장판 ──
// 좋아요: 선 그림 엄지 손 (원점 중심, 크기 r)
function thumb(g, r) {
  g.beginPath();
  g.moveTo(-r * 0.2, r * 0.42);
  g.lineTo(-r * 0.2, -r * 0.06);
  g.lineTo(r * 0.02, -r * 0.5);
  g.quadraticCurveTo(r * 0.14, -r * 0.62, r * 0.24, -r * 0.5);
  g.lineTo(r * 0.16, -r * 0.14);
  g.lineTo(r * 0.5, -r * 0.14);
  g.quadraticCurveTo(r * 0.62, -r * 0.06, r * 0.52, r * 0.04);
  g.quadraticCurveTo(r * 0.62, r * 0.14, r * 0.48, r * 0.2);
  g.quadraticCurveTo(r * 0.56, r * 0.32, r * 0.42, r * 0.34);
  g.quadraticCurveTo(r * 0.44, r * 0.46, r * 0.28, r * 0.44);
  g.closePath();
}

function cuff(g, r) {
  g.beginPath();
  g.rect(-r * 0.48, -r * 0.08, r * 0.22, r * 0.52);
}

function hand(g, r, P) {
  thumb(g, r);
  paint(g, P.d, P.l, 3);
  cuff(g, r);
  paint(g, P.m, P.l, 2.5);
}

const circles = {
  // 떨어져 눌리는 좋아요: 발동 첫 순간 위에서 내려와 찍는다
  like(g, r, P, t, u) {
    const fall = clamp(u / 0.18, 0, 1);
    dot(g, 0, 0, r * 0.94);
    paint(g, rgba(P.d, 0.75), P.c, 2);
    if (fall >= 1) {
      const k = clamp((u - 0.18) / 0.35, 0, 1);
      dot(g, 0, 0, r * (0.5 + 0.46 * k));
      paint(g, null, rgba(P.l, 1 - k), 4);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        line(g, Math.cos(a) * r * (0.62 + 0.2 * k), Math.sin(a) * r * (0.62 + 0.2 * k), Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92);
        paint(g, null, rgba(P.l, 1 - k), 3);
      }
    }
    g.save();
    g.translate(0, -(1 - fall * fall) * r * 1.2);
    const squash = fall >= 1 ? Math.max(0, 1 - (u - 0.18) * 6) * 0.18 : 0;
    g.scale(1 + squash, 1 - squash);
    hand(g, r, P);
    g.restore();
  },

  // 백업 디스크: 회전하는 고리와 눈 코어
  disc(g, r, P, t, u, motion) {
    const spin = t * (motion?.side === -1 ? -7 : 7);
    dot(g, 0, 0, r * 0.94);
    paint(g, rgba(P.d, 0.85), P.c, 3);
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.arc(0, 0, r * 0.72, spin + (i / 3) * TAU, spin + (i / 3) * TAU + 1.3);
      paint(g, null, P.l, Math.max(3, r * 0.09));
    }
    for (let i = 0; i < 8; i++) {
      const a = -spin * 0.5 + (i / 8) * TAU;
      line(g, Math.cos(a) * r * 0.94, Math.sin(a) * r * 0.94, Math.cos(a + 0.18) * r, Math.sin(a + 0.18) * r);
      paint(g, null, P.l, 2.5);
    }
    core(g, 0, 0, r * 0.3, P);
  },

  // 핀볼 공: 은빛 구슬. 굴러가는 줄무늬와 진행 반대쪽 속도선
  pinball(g, r, P, t, u, motion, hz) {
    const roll = hz?.roll ?? t * 3;
    dot(g, 0, 0, r * 0.95);
    paint(g, P.d, P.l, 3);
    g.save();
    g.beginPath(); g.arc(0, 0, r * 0.95, 0, TAU); g.clip();
    for (let i = -1; i <= 1; i++) {
      const a = roll + i * 1.05;
      line(g, Math.cos(a) * r, Math.sin(a) * r, -Math.cos(a) * r, -Math.sin(a) * r);
      paint(g, null, rgba(P.c, 0.75), 3);
    }
    g.restore();
    dot(g, -r * 0.3, -r * 0.32, r * 0.2);
    paint(g, rgba(P.w, 0.9));
    const f = hz?.face;
    if (f && Math.hypot(f.x, f.y) > 0.01) {
      const ang = Math.atan2(f.y, f.x) + Math.PI;
      for (const sd of [-0.45, 0.45]) {
        line(g, Math.cos(ang + sd) * r * 1.05, Math.sin(ang + sd) * r * 1.05, Math.cos(ang + sd * 0.7) * r * 1.9, Math.sin(ang + sd * 0.7) * r * 1.9);
        paint(g, null, rgba(P.l, 0.55), 2);
      }
    }
  },

  // 범퍼: 버섯 모양 원. 공이 닿으면(kick) 번쩍이며 부푼다
  bumper(g, r, P, t, u, motion, hz) {
    const kick = clamp((hz?.kick ?? 0) / 0.3, 0, 1);
    dot(g, 0, 0, r * (0.94 + 0.08 * kick));
    paint(g, P.d, kick > 0 ? P.w : P.c, 3);
    dot(g, 0, 0, r * 0.62);
    paint(g, kick > 0 ? P.c : P.m, P.l, 2);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + t * 0.3;
      dot(g, Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, r * 0.07);
      paint(g, kick > 0.2 ? P.w : P.l);
    }
    core(g, 0, 0, r * 0.3, P);
  },

  // 유령(조이스틱이 걷게 하는 것): 둥근 머리와 물결 치마. 눈동자가 가는 쪽을 본다
  ghost(g, r, P, t, u, motion, hz) {
    const s = r * 0.92;
    g.beginPath();
    g.arc(0, -s * 0.1, s * 0.9, Math.PI, 0);
    g.lineTo(s * 0.9, s * 0.8);
    for (let i = 0; i <= 4; i++) g.lineTo(s * 0.9 - i * (s * 1.8) / 4, s * 0.8 + (i % 2 ? -s * 0.2 : s * 0.05) + Math.sin(t * 9 + i) * s * 0.05);
    g.closePath();
    paint(g, rgba(P.d, 0.95), P.c, 3);
    const f = hz?.face ?? { x: 0, y: 1 };
    const fl = Math.hypot(f.x, f.y) || 1;
    for (const sx of [-1, 1]) {
      dot(g, sx * s * 0.36, -s * 0.2, s * 0.27);
      paint(g, P.w);
      dot(g, sx * s * 0.36 + (f.x / fl) * s * 0.12, -s * 0.2 + (f.y / fl) * s * 0.12, s * 0.12);
      paint(g, INK);
    }
  },

  // 동전: 비틀거리며 도는 동전(폭이 줄었다 늘었다 한다)과 별
  coin(g, r, P, t, u, motion, hz) {
    const roll = hz?.roll ?? t * 3;
    const sq = 0.32 + 0.68 * Math.abs(Math.cos(roll * 0.9));
    g.save();
    g.scale(sq, 1);
    dot(g, 0, 0, r * 0.94);
    paint(g, P.d, P.c, 3);
    dot(g, 0, 0, r * 0.7);
    paint(g, null, P.l, 2);
    const pts = [];
    for (let i = 0; i < 10; i++) { const rr = i % 2 ? r * 0.16 : r * 0.42; pts.push(Math.cos(-Math.PI / 2 + (i / 10) * TAU) * rr, Math.sin(-Math.PI / 2 + (i / 10) * TAU) * rr); }
    pathPoints(g, pts);
    paint(g, P.m, P.l, 1.5);
    g.restore();
  },

  // 경품 캡슐: 윗반쪽이 밝은 둥근 캡슐. 띠 위에서 살짝 흔들린다
  prize(g, r, P, t, u, motion, hz) {
    g.save();
    g.rotate(Math.sin((hz?.roll ?? t) * 2) * 0.18);
    dot(g, 0, 0, r * 0.94);
    paint(g, P.d, P.c, 3);
    g.beginPath(); g.arc(0, 0, r * 0.94, Math.PI, 0); g.closePath();
    paint(g, rgba(P.m, 0.95), null);
    line(g, -r * 0.94, 0, r * 0.94, 0);
    paint(g, null, P.l, 3);
    dot(g, -r * 0.32, -r * 0.4, r * 0.14);
    paint(g, P.w);
    dot(g, 0, 0, r * 0.18);
    paint(g, P.d, P.l, 2);
    g.restore();
  }
};

const circleGhosts = {
  pinball(g, r) { g.moveTo(r * 0.7, 0); g.arc(0, 0, r * 0.7, 0, TAU); g.moveTo(-r * 0.3 + r * 0.14, -r * 0.32); g.arc(-r * 0.3, -r * 0.32, r * 0.14, 0, TAU); },
  bumper(g, r) { g.moveTo(r * 0.62, 0); g.arc(0, 0, r * 0.62, 0, TAU); g.moveTo(r * 0.3, 0); g.arc(0, 0, r * 0.3, 0, TAU); },
  ghost(g, r) { const s = r * 0.92; g.arc(0, -s * 0.1, s * 0.9, Math.PI, 0); g.lineTo(s * 0.9, s * 0.8); g.lineTo(-s * 0.9, s * 0.8); g.closePath(); g.moveTo(-s * 0.36 + s * 0.27, -s * 0.2); g.arc(-s * 0.36, -s * 0.2, s * 0.27, 0, TAU); g.moveTo(s * 0.36 + s * 0.27, -s * 0.2); g.arc(s * 0.36, -s * 0.2, s * 0.27, 0, TAU); },
  coin(g, r) { g.moveTo(r * 0.7, 0); g.arc(0, 0, r * 0.7, 0, TAU); },
  prize(g, r) { g.moveTo(-r * 0.94, 0); g.lineTo(r * 0.94, 0); g.moveTo(r * 0.18, 0); g.arc(0, 0, r * 0.18, 0, TAU); },
  like(g, r) {
    g.moveTo(-r * 0.2, r * 0.42);
    g.lineTo(-r * 0.2, -r * 0.06); g.lineTo(r * 0.02, -r * 0.5); g.lineTo(r * 0.24, -r * 0.5); g.lineTo(r * 0.16, -r * 0.14);
    g.lineTo(r * 0.52, -r * 0.14); g.lineTo(r * 0.52, r * 0.3); g.lineTo(r * 0.28, r * 0.44);
    g.closePath();
    g.rect(-r * 0.48, -r * 0.08, r * 0.22, r * 0.52);
  },
  disc(g, r) {
    for (const k of [0.72, 0.3]) { g.moveTo(r * k, 0); g.arc(0, 0, r * k, 0, TAU); }
  }
};

// ── 사각 장판(칸): 원점은 왼쪽 위, 크기 w×h = 판정 크기 ──
// 슬롯 그림: 0 체리, 1 종, 2 막대, 3 7
function glyph(g, sym, cx, cy, S, P) {
  if (sym === 0) {
    for (const [dx, dy] of [[-0.2, 0.22], [0.2, 0.28]]) { dot(g, cx + dx * S, cy + dy * S, S * 0.17); paint(g, P.d, P.l, 2.5); }
    g.beginPath(); g.moveTo(cx - 0.2 * S, cy + 0.05 * S); g.quadraticCurveTo(cx - 0.05 * S, cy - 0.3 * S, cx + 0.06 * S, cy - 0.34 * S);
    g.moveTo(cx + 0.2 * S, cy + 0.11 * S); g.quadraticCurveTo(cx + 0.18 * S, cy - 0.2 * S, cx + 0.06 * S, cy - 0.34 * S);
    paint(g, null, P.l, 2.5);
  } else if (sym === 1) {
    g.beginPath(); g.arc(cx, cy - 0.04 * S, 0.28 * S, Math.PI, 0); g.lineTo(cx + 0.38 * S, cy + 0.22 * S); g.lineTo(cx - 0.38 * S, cy + 0.22 * S); g.closePath();
    paint(g, P.d, P.l, 2.5);
    dot(g, cx, cy + 0.32 * S, 0.07 * S); paint(g, P.l);
  } else if (sym === 2) {
    rect(g, cx - 0.42 * S, cy - 0.2 * S, 0.84 * S, 0.4 * S); paint(g, P.d, P.l, 2.5);
    g.fillStyle = P.w; g.font = `900 ${Math.round(S * 0.3)}px ${FONT_UI}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('BAR', cx, cy + 0.02 * S);
  } else {
    g.fillStyle = P.w; g.font = `900 ${Math.round(S * 0.95)}px ${FONT_UI}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('7', cx, cy + 0.04 * S);
  }
}

const rects = {
  // 슬롯 칸: 멈춘 릴의 그림이 크게 보이는 어두운 창
  reel(g, w, h, P, t, u, hz) {
    rect(g, 0, 0, w, h); paint(g, rgba(P.d, 0.92), P.c, 3);
    rect(g, 7, 7, w - 14, h - 14); paint(g, null, rgba(P.m, 0.9), 2);
    glyph(g, hz?.sym ?? 0, w / 2, h / 2, Math.min(w, h) * 0.62, P);
    for (const [x, y] of [[12, 12], [w - 12, 12], [12, h - 12], [w - 12, h - 12]]) { dot(g, x, y, 3.5); paint(g, P.l); }
  },
  // 블록: 한 칸. 윤곽과 안쪽 반짝임
  brick(g, w, h, P) {
    rect(g, 0, 0, w, h); paint(g, rgba(P.m, 0.95), P.l, 2.5);
    rect(g, 6, 6, w - 12, h - 12); paint(g, rgba(P.c, 0.55), rgba(P.w, 0.55), 1.5);
    line(g, 10, 10, w * 0.4, 10); paint(g, null, rgba(P.w, 0.8), 3);
  },
  // 컨베이어 띠: 진행 방향 꺾쇠가 흐른다(판정 없음)
  belt(g, w, h, P, t, u, hz) {
    const dir = hz?.dir ?? 1;
    rect(g, 0, 0, w, h); paint(g, rgba(P.d, 0.7), rgba(P.c, 0.6), 2);
    for (const y of [5, h - 5]) { line(g, 0, y, w, y); paint(g, null, rgba(P.m, 0.9), 3); }
    const gap = 70;
    const off = (((t * 90 * dir) % gap) + gap) % gap;
    for (let x = -gap + off; x < w + gap; x += gap) {
      const a = dir > 0 ? 1 : -1;
      pathPoints(g, [x - 8 * a, h * 0.3, x + 6 * a, h * 0.5, x - 8 * a, h * 0.7], false);
      paint(g, null, rgba(P.l, 0.35), 3);
    }
  }
};

const rectGhosts = {
  reel(g, w, h, hz) { g.rect(0, 0, w, h); g.rect(7, 7, w - 14, h - 14); },
  brick(g, w, h) { g.rect(0, 0, w, h); g.rect(6, 6, w - 12, h - 12); },
  belt(g, w, h) { g.rect(0, 0, w, h); }
};

export const isLineStyle = (s) => Object.hasOwn(lines, s);
export const isRectStyle = (s) => Object.hasOwn(rects, s);
export const isCircleStyle = (s) => Object.hasOwn(circles, s);

// 판정 경계: 선분에서 width/2 이내(양 끝은 둥글다)
export function capsulePath(g, len, width) {
  const h = width / 2;
  g.beginPath();
  g.moveTo(0, -h);
  g.lineTo(len, -h);
  g.arc(len, 0, h, -Math.PI / 2, Math.PI / 2);
  g.lineTo(0, h);
  g.arc(0, 0, h, Math.PI / 2, Math.PI * 1.5);
  g.closePath();
}

const outline = (color, k) => rgba(mix(color, '#ffffff', 0.55), 0.5 + k * 0.45);

// 예고 위에 얹는 선 그림
export function ghostLine(g, style, len, width, color, k, motion, t = 0) {
  g.setLineDash([]);
  g.beginPath();
  ghosts[style](g, len, width, motion, t);
  paint(g, null, outline(color, k), 1.6);
}

export function ghostCircle(g, style, r, color, k) {
  g.setLineDash([]);
  g.beginPath();
  circleGhosts[style](g, r);
  paint(g, null, outline(color, k), 1.8);
  // 손이 위에서 내려오기 시작한다 (끝 위치 = 발동 첫 프레임)
  if (style === 'like' && k > 0.5) {
    const v = (k - 0.5) / 0.5;
    g.save();
    g.globalAlpha *= 0.15 + 0.7 * v;
    g.translate(0, -r * 1.2);
    hand(g, r, tones(color));
    g.restore();
  }
}

// 움직임 잔상: 이미 지나온 쪽(판정 밖)에 옅은 선만 남긴다
function trail(g, len, w, color, u, motion) {
  const ramp = clamp(u * 4, 0, 1) * clamp((1 - u) * 5, 0, 1);
  if (ramp <= 0) return;
  for (let i = 1; i <= 3; i++) {
    const fade = rgba(color, (0.34 - i * 0.08) * ramp);
    if (motion.turn) {
      const a = -motion.turn * i * 0.06;
      line(g, 0, 0, Math.cos(a) * len, Math.sin(a) * len);
    } else if (motion.side) {
      const y = -motion.side * (w / 2 + i * 11);
      line(g, 0, y, len, y);
    } else return;
    paint(g, null, fade, 2);
  }
}

export function fireLine(g, style, len, width, color, t, u, alpha, motion, hz) {
  const P = tones(color);
  if (motion) trail(g, len, width, color, u, motion);
  // 꺼져 있는 박자선은 어둡게(건널 수 있다는 것이 보이도록)
  const quiet = style === 'pulse' && hz?.on === false;
  g.globalAlpha *= quiet ? alpha * 0.8 : alpha;
  // 판정 폭: 옅은 바탕과 빛나는 경계선
  capsulePath(g, len, width);
  paint(g, rgba(color, quiet ? 0.04 : 0.3), rgba(color, quiet ? 0.12 : 0.45), quiet ? 4 : 9);
  lines[style](g, len, width, P, t, u, motion ?? { side: 0, turn: 0 }, hz);
  capsulePath(g, len, width);
  paint(g, null, rgba(mix(color, '#ffffff', 0.75), quiet ? 0.3 : 0.95), 2);
}

// 사각 칸: 예고 위의 윤곽(블록은 위에서 떨어져 내려와 자리에 앉는다)
export function ghostRect(g, style, x, y, w, h, color, k, t, hz) {
  g.save();
  g.translate(x, y);
  g.setLineDash([]);
  if (style === 'brick') {
    const fall = (1 - k) * (1 - k) * 420;
    g.translate(0, -fall);
    g.fillStyle = rgba(color, 0.12 + 0.2 * k);
    g.fillRect(0, 0, w, h);
  }
  g.beginPath();
  rectGhosts[style](g, w, h, hz);
  paint(g, null, outline(color, k), 1.8);
  if (style === 'reel') glyph(g, hz?.sym ?? 0, w / 2, h / 2, Math.min(w, h) * 0.62, { ...tones(color), d: rgba(color, 0.15), w: rgba('#ffffff', 0.35 + 0.4 * k) });
  g.restore();
}

export function fireRect(g, style, x, y, w, h, color, t, u, alpha, hz) {
  g.save();
  g.translate(x, y);
  g.globalAlpha *= alpha;
  rect(g, 0, 0, w, h);
  paint(g, rgba(color, 0.22), rgba(color, 0.4), 8);
  rects[style](g, w, h, tones(color), t, u, hz);
  rect(g, 0, 0, w, h);
  paint(g, null, rgba(mix(color, '#ffffff', 0.7), 0.9), 2);
  g.restore();
}

export function fireCircle(g, style, r, color, t, u, alpha, motion, hz) {
  g.globalAlpha *= alpha;
  drawGlow(g, color, 0, 0, r * 1.4, 0.35);
  dot(g, 0, 0, r);
  paint(g, rgba(color, 0.14), rgba(color, 0.3), 7);
  circles[style](g, r, tones(color), t, u, motion, hz);
  dot(g, 0, 0, r);
  paint(g, null, rgba(mix(color, '#ffffff', 0.6), 0.8), 1.4);
}
