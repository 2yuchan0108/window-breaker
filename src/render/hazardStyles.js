// h.style 별 장판 그림.
// 선: 원점에서 +x 로 len, 폭 width(= 판정 폭). 원: 원점 중심 반지름 r(= 판정 반지름). 그림은 이 안을 넘지 않는다.
// ghost = 예고용 윤곽선만. 발동은 불투명한 몸체.
import { TAU, clamp } from '../core/shared.js';
import { mix, rgba, pathPoints } from './util.js';
import { drawGlow } from './sprites.js';

const DARK = '#0b0914';

function tones(color) {
  return {
    c: color,
    l: mix(color, '#ffffff', 0.6),
    m: mix(color, DARK, 0.4),
    d: mix(color, DARK, 0.75),
    metal: mix(color, '#8d93ad', 0.7),
    metalD: mix(color, '#2c3047', 0.75)
  };
}

// 현재 경로를 그린다. 예고 때는 윤곽만.
function ink(g, ghost, fill, stroke, lw = 1.5) {
  if (!ghost && fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke || ghost) {
    g.strokeStyle = ghost ? ghost : stroke;
    g.lineWidth = ghost ? 1.2 : lw;
    g.stroke();
  }
}

function box(g, x, y, w, h) {
  g.beginPath();
  g.rect(x, y, w, h);
}

function dot(g, x, y, r) {
  g.beginPath();
  g.arc(x, y, Math.max(0, r), 0, TAU);
}

// 긴 선을 일정 간격으로 나눌 때, 조각 수를 제한한다
const step = (len, ideal) => Math.max(ideal, len / 60, 6);

const lines = {
  // 이빨 달린 압착판
  press(g, len, w, P, t, u, ghost) {
    const h = w / 2;
    const s = step(len, clamp(w * 0.34, 14, 44));
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(0, side * h * 0.58);
      for (let x = 0; x < len; x += s) {
        g.lineTo(Math.min(len, x + s / 2), side * h);
        g.lineTo(Math.min(len, x + s), side * h * 0.58);
      }
      g.closePath();
      ink(g, ghost, P.metal, DARK, 1.5);
    }
    box(g, 0, -h * 0.6, len, h * 1.2);
    ink(g, ghost, P.metalD, P.c, 2);
    if (ghost) return;
    // 경고 줄무늬
    const sw = step(len, clamp(w * 0.4, 16, 48));
    g.fillStyle = P.c;
    g.beginPath();
    for (let x = 0; x + sw * 0.9 < len; x += sw) {
      g.moveTo(x + sw * 0.4, -h * 0.26); g.lineTo(x + sw * 0.9, -h * 0.26);
      g.lineTo(x + sw * 0.5, h * 0.26); g.lineTo(x, h * 0.26);
      g.closePath();
    }
    g.fill();
    // 리벳
    g.fillStyle = P.l;
    for (let x = s / 2; x < len; x += s * 2) {
      g.fillRect(x - 2, -h * 0.46, 4, 4);
      g.fillRect(x - 2, h * 0.46 - 4, 4, 4);
    }
  },

  // 사슬: 눕힌 고리와 세운 고리가 번갈아
  chain(g, len, w, P, t, u, ghost) {
    const h = w / 2;
    const link = step(len, w * 0.95);
    const th = Math.max(2.5, w * 0.17);
    if (!ghost) {
      g.fillStyle = rgba(P.d, 0.8);
      g.fillRect(0, -h, len, w);
    }
    const n = Math.ceil(len / (link * 0.72));
    for (let i = 0; i < n; i += 2) {
      const x = i * link * 0.72;
      g.beginPath();
      g.ellipse(x + link * 0.5, 0, link * 0.5 - th / 2, Math.max(1, h - th / 2), 0, 0, TAU);
      if (ghost) ink(g, ghost);
      else {
        ink(g, false, null, DARK, th + 2);
        ink(g, false, null, P.metal, th);
        ink(g, false, null, P.l, Math.max(1, th * 0.25));
      }
    }
    for (let i = 1; i < n; i += 2) {
      const x = i * link * 0.72;
      g.beginPath();
      if (g.roundRect) g.roundRect(x, -th * 0.8, link, th * 1.6, th * 0.8);
      else g.rect(x, -th * 0.8, link, th * 1.6);
      ink(g, ghost, P.c, DARK, 1.5);
    }
  },

  // 케이블 채찍: 마디진 피복, 안쪽에서 흐르는 심선, 끝의 단자
  cable(g, len, w, P, t, u, ghost) {
    const h = w / 2;
    const plug = Math.min(len * 0.3, w * 1.1);
    box(g, 0, -h * 0.82, len - plug, h * 1.64);
    ink(g, ghost, P.d, P.c, 2);
    const s = step(len, clamp(w * 0.55, 12, 40));
    if (!ghost) {
      g.fillStyle = P.m;
      for (let x = s * 0.5; x < len - plug; x += s) g.fillRect(x, -h * 0.82, s * 0.28, h * 1.64);
    }
    // 물결치는 심선
    g.beginPath();
    for (let x = 0; x <= len - plug; x += s / 2) {
      const y = Math.sin(x / s * 1.6 - t * 9) * h * 0.4;
      if (x) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    ink(g, ghost, null, P.l, Math.max(2, w * 0.1));
    // 단자
    box(g, len - plug, -h, plug * 0.66, w);
    ink(g, ghost, P.metal, DARK, 2);
    box(g, len - plug * 0.34, -h * 0.6, plug * 0.34, h * 1.2);
    ink(g, ghost, '#ffc247', DARK, 1.5);
  },

  // 철문: 위아래 강철 레일 사이의 창살, 가운데 경고 띠
  gate(g, len, w, P, t, u, ghost) {
    const h = w / 2;
    box(g, 0, -h, len, w);
    ink(g, ghost, '#151a2b', P.c, 2);
    const step = Math.max(18, w * 0.5);
    for (let x = step / 2; x < len - 4; x += step) {
      box(g, x - 3, -h * 0.86, 6, h * 1.72);
      ink(g, ghost, P.metal);
    }
    for (const y of [-h, h - w * 0.16]) {
      box(g, 0, y, len, w * 0.16);
      ink(g, ghost, P.d, P.l, 1.5);
    }
    if (!ghost) {
      // 경고 띠 (노랑·검정 빗금)
      const band = w * 0.22;
      g.fillStyle = '#ffc247';
      g.fillRect(0, -band / 2, len, band);
      g.fillStyle = DARK;
      for (let x = -band; x < len; x += band * 2) {
        pathPoints(g, [Math.max(0, x), -band / 2, Math.min(len, x + band), -band / 2, Math.min(len, x + band * 2), band / 2, Math.max(0, x + band), band / 2]);
        g.fill();
      }
    }
  },

  // 영상 재생 막대: 트랙, 재생된 구간, 손잡이
  bar(g, len, w, P, t, u, ghost) {
    const h = w / 2;
    const head = clamp(len * (0.15 + u * 0.7), Math.min(h, len / 2), Math.max(len / 2, len - h));
    box(g, 0, -h, len, w);
    ink(g, ghost, '#2a2a33', P.c, 1.5);
    if (!ghost) {
      g.fillStyle = '#6a6a78';
      g.fillRect(0, -h * 0.64, Math.min(len, head + len * 0.14), h * 1.28);
      g.fillStyle = P.c;
      g.fillRect(0, -h * 0.64, head, h * 1.28);
      g.fillStyle = rgba('#ffffff', 0.35);
      g.fillRect(0, -h * 0.64, head, h * 0.26);
      // 챕터 구분
      g.fillStyle = DARK;
      for (let i = 1; i < 6; i++) g.fillRect((len * i) / 6, -h * 0.64, 3, h * 1.28);
    }
    dot(g, head, 0, h * 0.96);
    ink(g, ghost, '#ffffff', P.c, 2);
    g.beginPath();
    g.moveTo(head - h * 0.25, -h * 0.4); g.lineTo(head + h * 0.45, 0); g.lineTo(head - h * 0.25, h * 0.4);
    g.closePath();
    ink(g, ghost, P.c);
  },

  // 칼날: 양날, 가운데 홈
  blade(g, len, w, P, t, u, ghost) {
    const h = w / 2;
    const tip = Math.min(len * 0.4, w * 1.6);
    const hilt = Math.min(len * 0.2, w * 0.5);
    pathPoints(g, [hilt, -h, len - tip, -h, len, 0, len - tip, h, hilt, h]);
    ink(g, ghost, P.metal, P.l, 2);
    if (!ghost) {
      pathPoints(g, [hilt, 0, len - tip, 0, len, 0, len - tip, h, hilt, h]);
      ink(g, false, P.m);
    }
    pathPoints(g, [hilt, -h * 0.16, len - tip, -h * 0.16, len - tip * 0.6, 0, len - tip, h * 0.16, hilt, h * 0.16]);
    ink(g, ghost, P.d, P.c, 1);
    box(g, 0, -h, hilt, w);
    ink(g, ghost, P.d, P.c, 2);
    if (ghost) return;
    // 날을 따라 천천히 흐르는 광택
    const x = hilt + ((t * 0.5) % 1) * Math.max(0, len - tip - hilt - w);
    pathPoints(g, [x, -h * 0.9, x + w * 0.6, -h * 0.9, x + w * 0.25, -h * 0.2, x - w * 0.35, -h * 0.2]);
    ink(g, false, rgba('#ffffff', 0.5));
  },

  // 회로 버스: 나란한 배선, 납땜점, 흐르는 패킷
  bus(g, len, w, P, t, u, ghost) {
    const h = w / 2;
    box(g, 0, -h, len, w);
    ink(g, ghost, '#0c2a20', P.c, 2);
    const ys = [-0.6, -0.2, 0.2, 0.6];
    g.beginPath();
    for (const y of ys) {
      g.moveTo(0, y * h);
      g.lineTo(len, y * h);
    }
    ink(g, ghost, null, P.m, Math.max(2, w * 0.09));
    const s = step(len, clamp(w * 1.4, 40, 110));
    const ph = Math.max(3, w * 0.13);
    for (let i = 0; i < ys.length; i++) {
      for (let x = (t * (140 + i * 45) + i * 37) % s; x < len - ph * 3; x += s) {
        box(g, x, ys[i] * h - ph / 2, ph * 3, ph);
        ink(g, ghost, P.l);
      }
    }
    for (let x = s / 2, i = 0; x < len; x += s, i++) {
      dot(g, x, ys[i % 4] * h, Math.max(2.5, w * 0.11));
      ink(g, ghost, '#ffc247', DARK, 1);
    }
  }
};

function thumb(g, r) {
  const s = r * 0.62;
  g.beginPath();
  g.moveTo(-s * 0.35, -s * 0.05);
  g.lineTo(s * 0.02, -s * 0.55);
  g.quadraticCurveTo(s * 0.05, -s * 1.05, s * 0.32, -s);
  g.quadraticCurveTo(s * 0.6, -s * 0.85, s * 0.4, -s * 0.22);
  g.lineTo(s * 0.88, -s * 0.22);
  g.quadraticCurveTo(s * 1.14, -s * 0.05, s * 0.94, s * 0.14);
  g.quadraticCurveTo(s * 1.08, s * 0.34, s * 0.86, s * 0.46);
  g.quadraticCurveTo(s * 0.94, s * 0.68, s * 0.7, s * 0.74);
  g.quadraticCurveTo(s * 0.7, s * 0.95, s * 0.4, s * 0.93);
  g.lineTo(-s * 0.35, s * 0.8);
  g.closePath();
}

const circles = {
  // 좋아요 손
  like(g, r, P, t, u, ghost) {
    dot(g, 0, 0, r);
    ink(g, ghost, P.m, null);
    dot(g, 0, 0, r * 0.86);
    ink(g, ghost, null, P.l, Math.max(1.5, r * 0.04));
    thumb(g, r);
    ink(g, ghost, '#ffffff', DARK, Math.max(1.5, r * 0.05));
    box(g, -r * 0.6, -r * 0.05, r * 0.28, r * 0.58);
    ink(g, ghost, P.l, DARK, Math.max(1.5, r * 0.05));
  },

  // 저장 디스크 원반: 톱니 테두리 홈, 회전하는 반사면, 가운데 라벨
  disc(g, r, P, t, u, ghost) {
    g.save();
    g.rotate(t * 7);
    dot(g, 0, 0, r);
    ink(g, ghost, P.metalD, P.l, 2);
    if (!ghost) {
      g.fillStyle = rgba(P.l, 0.3);
      for (const a of [0, Math.PI]) {
        g.beginPath();
        g.moveTo(0, 0);
        g.arc(0, 0, r * 0.95, a, a + 0.7);
        g.closePath();
        g.fill();
      }
    }
    for (const k of [0.8, 0.62]) {
      dot(g, 0, 0, r * k);
      ink(g, ghost, null, rgba(P.c, 0.7), 1.5);
    }
    // 테두리 홈
    for (let i = 0; i < 6; i++) {
      g.rotate(TAU / 6);
      pathPoints(g, [r * 0.99, -r * 0.08, r * 0.82, 0, r * 0.99, r * 0.08]);
      ink(g, ghost, DARK, P.c, 1);
    }
    // 플로피 모양 라벨
    const s = r * 0.62;
    pathPoints(g, [-s / 2, -s / 2, s * 0.3, -s / 2, s / 2, -s * 0.3, s / 2, s / 2, -s / 2, s / 2]);
    ink(g, ghost, P.c, DARK, 2);
    box(g, -s * 0.28, -s / 2, s * 0.5, s * 0.32);
    ink(g, ghost, P.metal, DARK, 1);
    box(g, -s * 0.34, s * 0.04, s * 0.68, s * 0.46);
    ink(g, ghost, '#f2f4ff', DARK, 1);
    g.restore();
  }
};

export const isLineStyle = (s) => Object.hasOwn(lines, s);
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

// 예고 위에 얹는 흐린 윤곽
export function ghostLine(g, style, len, width, color, t, k) {
  g.setLineDash([]);
  lines[style](g, len, width, tones(color), t, 0, rgba(mix(color, '#ffffff', 0.45), 0.25 + k * 0.35));
}

export function ghostCircle(g, style, r, color, k) {
  g.setLineDash([]);
  // 예고 때는 회전하지 않는다
  circles[style](g, r, tones(color), 0, 0, rgba(mix(color, '#ffffff', 0.45), 0.25 + k * 0.35));
}

export function fireLine(g, style, len, width, color, t, u, alpha) {
  g.globalAlpha *= alpha;
  capsulePath(g, len, width);
  g.fillStyle = rgba(color, 0.3);
  g.fill();
  lines[style](g, len, width, tones(color), t, u, false);
  capsulePath(g, len, width);
  g.strokeStyle = rgba('#ffffff', 0.85);
  g.lineWidth = 1.5;
  g.stroke();
}

export function fireCircle(g, style, r, color, t, u, alpha) {
  g.globalAlpha *= alpha;
  drawGlow(g, color, 0, 0, r * 1.4, 0.45);
  circles[style](g, r, tones(color), t, u, false);
  dot(g, 0, 0, r);
  g.strokeStyle = rgba('#ffffff', 0.85);
  g.lineWidth = 2.5;
  g.stroke();
}
