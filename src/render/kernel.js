// 최종 보스 KERNEL(시스템 핵). 규약은 enemies.js 와 같다: 원점 중심, R = 화면상 반지름.
// 몸통(자이로 고리 · 장갑판 · 맥동하는 코어 · 눈) 위에 흡수한 구역의 부품이 왼쪽/오른쪽에 붙는다.
//   e.data.absorbed  = ['virus','database']  붙어 있는 구역 (순서대로 왼쪽, 오른쪽)
//   e.data.absorbing = {zone, t} | null      조각이 날아와 붙는 중 (t 0..1)
//   e.data.fusion    = true                  두 색이 섞인다
// 자세(open/slam/spin/dash/charge)는 몸의 부위를 따로 움직여야 해서 여기서 직접 연출한다.
import { TAU, clamp } from '../core/shared.js';
import { mix, rgba, polyPath, pathPoints, FONT_MONO } from './util.js';
import { drawGlow } from './sprites.js';
import { paint, circle } from './spritekit.js';
import { poseState, slamShape } from './pose.js';

const ZONE_COLORS = { virus: '#7dff5a', network: '#48dbfb', hardware: '#ff9f43', database: '#c77dff' };
let zoneColors = ZONE_COLORS;

// 콘텐츠가 알려 주는 구역 색(world.finalColors). 없으면 기본색.
export function setKernelColors(colors) {
  zoneColors = colors ? { ...ZONE_COLORS, ...colors } : ZONE_COLORS;
}

const smooth = (x) => {
  const k = clamp(x, 0, 1);
  return k * k * (3 - 2 * k);
};

function shades(color, flash) {
  const f = (c) => (flash ? mix(c, '#ffffff', flash) : c);
  return {
    c: f(color),
    l: f(mix(color, '#ffffff', 0.6)),
    m: f(mix(color, '#0d0a18', 0.45)),
    d: f(mix(color, '#0d0a18', 0.76))
  };
}

const bez = (p, u) => {
  const v = 1 - u;
  const a = v * v * v;
  const b = 3 * v * v * u;
  const c = 3 * v * u * u;
  const d = u * u * u;
  return [a * p[0] + b * p[2] + c * p[4] + d * p[6], a * p[1] + b * p[3] + c * p[5] + d * p[7]];
};

// p 를 앞에서부터 k 만큼만 긋는다
function strokeBez(g, p, k) {
  g.beginPath();
  g.moveTo(p[0], p[1]);
  const n = 14;
  for (let i = 1; i <= n; i++) {
    const [x, y] = bez(p, (i / n) * k);
    g.lineTo(x, y);
  }
  g.stroke();
}

/* ───────── 구역 부품. 모두 오른쪽(+x)에 붙는 모습으로 그리고, 왼쪽은 좌우로 뒤집는다 ─────────
   links(g, R, a, Z, k)  몸과 잇는 줄 (k = 0..1 자란 정도)
   pieces(R, a)          [{x, y, draw(g, Z)}] 따로 날아와 붙는 조각 */

const PARTS = {
  // 감염 큐브: 덜컥거리며 도는 녹색 주사위와 스멀거리는 덩굴
  virus: {
    links(g, R, a, Z, k) {
      const to = [[1.5, -0.82], [1.78, 0.08], [1.38, 0.9]];
      g.lineCap = 'round';
      to.forEach(([x, y], i) => {
        const w = Math.sin(a * 2.3 + i * 2) * 0.22;
        const p = [R * 0.6, y * R * 0.3, R * 0.95, (y * 0.2 + w) * R, R * 1.15, (y - w) * R, x * R, y * R];
        g.strokeStyle = Z.d;
        g.lineWidth = R * 0.13;
        strokeBez(g, p, k);
        g.strokeStyle = rgba(Z.c, 0.85);
        g.lineWidth = R * 0.04;
        strokeBez(g, p, k);
        const [bx, by] = bez(p, ((a * 0.7 + i * 0.31) % 1) * k);
        circle(g, bx, by, R * 0.055, Z.l);
      });
      g.lineCap = 'butt';
    },
    pieces(R, a) {
      const cube = (x, y, s, seed, spikes) => ({
        x: x * R + Math.sin(a * 1.7 + seed) * R * 0.05,
        y: y * R + Math.cos(a * 2.1 + seed * 2) * R * 0.07,
        draw(g, Z) {
          const q = s * R;
          // 가끔 옆으로 어긋나는 잔상 (감염)
          const jit = Math.max(0, Math.sin(a * 3.1 + seed * 5) - 0.8) * R * 0.7;
          if (jit > 0.5) {
            g.fillStyle = rgba('#ff3ea5', 0.45);
            g.fillRect(-q - jit, -q * 0.3, q * 1.4, q * 0.22);
            g.fillStyle = rgba(Z.c, 0.5);
            g.fillRect(-q * 0.4 + jit, q * 0.2, q * 1.4, q * 0.18);
          }
          g.rotate(Math.sin(a * 0.9 + seed) * 0.35);
          const lw = Math.max(1, R * 0.022);
          if (spikes) {
            g.strokeStyle = Z.c;
            g.lineWidth = lw * 1.4;
            for (let i = 0; i < 6; i++) {
              const th = (i / 6) * TAU + a * 0.6 + seed;
              const len = q * (1.45 + Math.sin(a * 5 + i * 2) * 0.18);
              g.beginPath();
              g.moveTo(Math.cos(th) * q * 0.7, Math.sin(th) * q * 0.7);
              g.lineTo(Math.cos(th) * len, Math.sin(th) * len);
              g.stroke();
              circle(g, Math.cos(th) * len, Math.sin(th) * len, q * 0.11, Z.l);
            }
          }
          const h = q * 0.56;
          pathPoints(g, [0, -q, q * 0.9, -h, 0, -h * 0.2, -q * 0.9, -h]);
          paint(g, Z.c, Z.l, lw);
          pathPoints(g, [-q * 0.9, -h, 0, -h * 0.2, 0, q, -q * 0.9, h * 0.8]);
          paint(g, Z.m, Z.c, lw);
          pathPoints(g, [q * 0.9, -h, 0, -h * 0.2, 0, q, q * 0.9, h * 0.8]);
          paint(g, Z.d, Z.c, lw);
          // 앞면의 바이러스 눈
          circle(g, -q * 0.45, q * 0.14, q * 0.2, '#0d0b17');
          circle(g, -q * 0.45, q * 0.14, q * 0.09 * (0.7 + Math.abs(Math.sin(a * 2 + seed))), '#eaffd8');
        }
      });
      return [cube(1.5, -0.82, 0.3, 0.4, false), cube(1.78, 0.08, 0.4, 2.1, true), cube(1.38, 0.9, 0.27, 4.2, false),
        cube(2.12, -0.5, 0.14, 5.3, false), cube(2.06, 0.7, 0.16, 1.2, false)];
    }
  },

  // 케이블: 물결치는 하늘색 선, 끝의 단자, 흘러가는 패킷, 송신 파문
  network: {
    links(g, R, a, Z, k) {
      g.lineCap = 'round';
      cableEnds(R, a).forEach((c, i) => {
        const w = Math.sin(a * 2 + i * 1.7) * 0.28;
        const p = [R * 0.55, c.sy, R * 1.15, c.sy + w * R, R * 1.25, c.y - w * R, c.x - Math.cos(c.ang) * R * 0.14, c.y - Math.sin(c.ang) * R * 0.14];
        g.strokeStyle = Z.d;
        g.lineWidth = R * 0.12;
        strokeBez(g, p, k);
        g.strokeStyle = Z.c;
        g.lineWidth = R * 0.055;
        strokeBez(g, p, k);
        g.strokeStyle = rgba(Z.l, 0.9);
        g.lineWidth = Math.max(0.8, R * 0.012);
        strokeBez(g, p, k);
        for (let j = 0; j < 2; j++) {
          const u = (a * 0.9 + i * 0.27 + j * 0.5) % 1;
          if (u > k) continue;
          const [x, y] = bez(p, u);
          g.fillStyle = '#ffffff';
          g.fillRect(x - R * 0.045, y - R * 0.045, R * 0.09, R * 0.09);
        }
      });
      g.lineCap = 'butt';
    },
    pieces(R, a) {
      const list = cableEnds(R, a).map((c, i) => ({
        x: c.x,
        y: c.y,
        draw(g, Z) {
          const lw = Math.max(1, R * 0.022);
          g.rotate(c.ang);
          g.beginPath(); g.rect(-R * 0.14, -R * 0.11, R * 0.3, R * 0.22);
          paint(g, Z.m, Z.l, lw);
          g.beginPath(); g.rect(R * 0.16, -R * 0.075, R * 0.11, R * 0.15);
          paint(g, Z.d, Z.c, lw);
          g.fillStyle = '#ffd27a';
          for (let n = 0; n < 3; n++) g.fillRect(R * 0.18, -R * 0.055 + n * R * 0.045, R * 0.07, R * 0.022);
          circle(g, -R * 0.02, 0, R * 0.035, Math.sin(a * 6 + i * 2) > 0 ? '#ffffff' : Z.c);
        }
      }));
      // 접시 안테나와 송신 파문
      list.push({
        x: R * 2.02,
        y: 0,
        draw(g, Z) {
          const lw = Math.max(1, R * 0.028);
          g.lineCap = 'round';
          for (let n = 0; n < 3; n++) {
            const u = (a * 0.8 + n / 3) % 1;
            g.strokeStyle = rgba(Z.l, 0.85 * (1 - u));
            g.lineWidth = lw;
            g.beginPath(); g.arc(0, 0, R * (0.16 + u * 0.55), -0.75, 0.75); g.stroke();
          }
          g.lineCap = 'butt';
          g.beginPath();
          g.ellipse(-R * 0.03, 0, R * 0.12, R * 0.34, 0, Math.PI / 2, Math.PI * 1.5);
          paint(g, Z.m, Z.l, lw);
          circle(g, 0, 0, R * 0.08, Z.c, Z.l, lw);
        }
      });
      return list;
    }
  },

  // 방열판과 팬: 주황 지느러미 더미, 도는 날개, 달아오르는 틈과 열기
  hardware: {
    links(g, R, a, Z, k) {
      // 구리 히트파이프
      g.lineCap = 'round';
      for (const s of [-1, 1]) {
        const p = [R * 0.55, s * R * 0.25, R * 0.95, s * R * 0.25, R * 0.9, s * R * 0.66, R * 1.45, s * R * 0.68];
        g.strokeStyle = Z.d;
        g.lineWidth = R * 0.17;
        strokeBez(g, p, k);
        g.strokeStyle = Z.m;
        g.lineWidth = R * 0.1;
        strokeBez(g, p, k);
        g.strokeStyle = rgba(Z.l, 0.5 + Math.sin(a * 3 + s) * 0.3);
        g.lineWidth = R * 0.025;
        strokeBez(g, p, k);
      }
      g.lineCap = 'butt';
    },
    pieces(R, a) {
      const lw = Math.max(1, R * 0.02);
      const fins = (dir) => ({
        x: R * 1.55,
        y: dir * R * 0.82,
        draw(g, Z) {
          // 열기
          for (let n = 0; n < 4; n++) {
            const u = (a * 0.7 + n * 0.27) % 1;
            g.strokeStyle = rgba(Z.c, 0.45 * Math.sin(u * Math.PI));
            g.lineWidth = lw * 1.5;
            const x = -R * 0.36 + n * R * 0.24;
            const y = dir * (R * 0.34 + u * R * 0.34);
            g.beginPath();
            g.moveTo(x, y);
            g.quadraticCurveTo(x + Math.sin(a * 5 + n) * R * 0.09, y + dir * R * 0.1, x, y + dir * R * 0.2);
            g.stroke();
          }
          g.beginPath(); g.rect(-R * 0.48, -R * 0.1, R * 0.96, R * 0.2);
          paint(g, Z.d, Z.c, lw);
          for (let n = 0; n < 7; n++) {
            const x = -R * 0.45 + n * R * 0.14;
            const h = R * (0.3 - Math.abs(n - 3) * 0.025);
            g.beginPath(); g.rect(x, -h, R * 0.08, h * 2);
            const heat = 0.5 + 0.5 * Math.sin(a * 4 - n * 0.8 + dir);
            paint(g, mix(Z.m, Z.l, heat * 0.6), Z.c, lw * 0.7);
          }
        }
      });
      const fan = {
        x: R * 1.78,
        y: 0,
        draw(g, Z) {
          drawGlow(g, Z.c, 0, 0, R * 0.8, 0.3);
          polyPath(g, 8, R * 0.52, Math.PI / 8);
          paint(g, Z.d, Z.c, lw * 1.6);
          circle(g, 0, 0, R * 0.42, '#160c06', Z.m, lw);
          g.save();
          g.rotate(a * 11);
          for (let n = 0; n < 7; n++) {
            g.rotate(TAU / 7);
            g.beginPath();
            g.moveTo(R * 0.08, 0);
            g.quadraticCurveTo(R * 0.34, -R * 0.2, R * 0.4, R * 0.02);
            g.quadraticCurveTo(R * 0.25, R * 0.09, R * 0.08, R * 0.05);
            g.closePath();
            paint(g, rgba(Z.c, 0.85), null);
          }
          g.restore();
          g.strokeStyle = rgba(Z.l, 0.45);
          g.lineWidth = lw;
          g.beginPath(); g.arc(0, 0, R * 0.31, 0, TAU); g.stroke();
          circle(g, 0, 0, R * 0.12, Z.m, Z.l, lw);
          for (let n = 0; n < 4; n++) {
            const th = (n / 4) * TAU + Math.PI / 4;
            circle(g, Math.cos(th) * R * 0.45, Math.sin(th) * R * 0.45, R * 0.035, Z.l);
          }
        }
      };
      return [fins(-1), fan, fins(1)];
    }
  },

  // 데이터 원통: 떠서 오르내리는 디스크 더미, 도는 표시등, 주고받는 행
  database: {
    links(g, R, a, Z, k) {
      const to = [[1.45, -0.72], [1.82, 0.12], [1.42, 0.9]];
      to.forEach(([x, y], i) => {
        const p = [R * 0.55, y * R * 0.35, R * 0.9, y * R * 0.35, R * 1.0, y * R, x * R, y * R];
        g.strokeStyle = Z.d;
        g.lineWidth = R * 0.08;
        strokeBez(g, p, k);
        g.strokeStyle = rgba(Z.l, 0.85);
        g.lineWidth = R * 0.028;
        g.setLineDash([R * 0.07, R * 0.09]);
        g.lineDashOffset = -a * R * (0.6 + i * 0.15);
        strokeBez(g, p, k);
        g.setLineDash([]);
      });
    },
    pieces(R, a) {
      const drum = (x, y, rx, tiers, seed) => ({
        x: x * R,
        y: y * R + Math.sin(a * 1.6 + seed) * R * 0.09,
        draw(g, Z) {
          const w = rx * R;
          const ry = w * 0.34;
          const th = w * 0.55;
          const top = -(tiers * th) / 2;
          const lw = Math.max(1, R * 0.022);
          drawGlow(g, Z.c, 0, 0, w * 2.2, 0.3);
          for (let n = tiers - 1; n >= 0; n--) {
            // 층이 하나씩 살짝 돌아가듯 좌우로 어긋난다
            const dx = Math.sin(a * 2.2 + n * 2 + seed) * w * 0.1;
            const yy = top + n * th;
            g.beginPath();
            g.moveTo(dx - w, yy);
            g.lineTo(dx - w, yy + th * 0.82);
            g.ellipse(dx, yy + th * 0.82, w, ry, 0, Math.PI, 0, true);
            g.lineTo(dx + w, yy);
            g.closePath();
            paint(g, Z.d, Z.c, lw);
            g.beginPath(); g.ellipse(dx, yy, w, ry, 0, 0, TAU);
            paint(g, Z.m, Z.l, lw);
            for (let m = 0; m < 3; m++) {
              const u = (a * 0.5 + m / 3 + n * 0.17 + seed) % 1;
              const th2 = u * Math.PI;
              circle(g, dx - Math.cos(th2) * w * 0.82, yy + th * 0.5 + Math.sin(th2) * ry * 0.75, R * 0.03, Z.l);
            }
          }
          g.beginPath(); g.ellipse(Math.sin(a * 2.2 + seed) * w * 0.1, top, w * 0.45, ry * 0.45, 0, 0, TAU);
          paint(g, rgba(Z.c, 0.55 + Math.sin(a * 3 + seed) * 0.3), null);
        }
      });
      const row = (x, y, seed) => ({
        x: x * R + Math.sin(a * 1.3 + seed) * R * 0.08,
        y: y * R + Math.cos(a * 1.9 + seed) * R * 0.1,
        draw(g, Z) {
          g.beginPath(); g.rect(-R * 0.17, -R * 0.055, R * 0.34, R * 0.11);
          paint(g, rgba(Z.d, 0.9), Z.c, Math.max(0.8, R * 0.014));
          g.fillStyle = Z.l;
          g.fillRect(-R * 0.13, -R * 0.02, R * 0.07, R * 0.04);
          g.fillRect(-R * 0.03, -R * 0.02, R * 0.15, R * 0.04);
        }
      });
      return [drum(1.45, -0.72, 0.28, 2, 0.3), drum(1.82, 0.12, 0.36, 3, 2.4), drum(1.42, 0.9, 0.25, 2, 4.1),
        row(2.12, -0.66, 1), row(1.98, 1.0, 3)];
    }
  }
};

function cableEnds(R, a) {
  return [[1.45, -1.05, -0.2], [1.68, -0.5, -0.15], [1.68, 0.5, 0.15], [1.45, 1.05, 0.2]].map(([x, y, sy], i) => {
    const wx = x * R + Math.cos(a * 1.5 + i * 2.2) * R * 0.1;
    const wy = y * R + Math.sin(a * 2.1 + i * 1.3) * R * 0.12;
    return { x: wx, y: wy, sy: sy * R * 1.4, ang: Math.atan2(wy * 0.6, wx) };
  });
}

// 한쪽의 부품 전체. join 은 날아와 붙는 진행도(1 = 다 붙음).
function drawSide(g, R, a, zone, Z, join, spread) {
  const part = PARTS[zone];
  if (!part) return;
  g.save();
  g.translate(spread, 0);
  const grown = smooth((join - 0.45) / 0.55);
  if (grown > 0.02) part.links(g, R, a, Z, grown);
  const pieces = part.pieces(R, a);
  const gap = 0.45 / Math.max(1, pieces.length - 1);
  pieces.forEach((p, i) => {
    const k = clamp((join - i * gap) / 0.55, 0, 1);
    if (k <= 0) return;
    const e = k * k * (2.2 - 1.2 * k); // 끝에서 빨려 붙는다
    const away = 1 - e;
    // 멀리 바깥에서 소용돌이치며 들어온다
    const from = (i % 2 ? 1 : -1) * (0.55 + (i % 3) * 0.35);
    const ang = from + away * 2.4 * (i % 2 ? 1 : -1);
    const x = p.x + Math.cos(ang) * R * 3.6 * away;
    const y = p.y + Math.sin(ang) * R * 3.6 * away;
    if (away > 0.01) {
      // 지나온 꼬리
      g.lineCap = 'round';
      for (let n = 1; n <= 4; n++) {
        const back = Math.min(1, away + n * 0.035);
        const th = from + back * 2.4 * (i % 2 ? 1 : -1);
        const tx = p.x + Math.cos(th) * R * 3.6 * back;
        const ty = p.y + Math.sin(th) * R * 3.6 * back;
        circle(g, tx, ty, R * 0.1 * (1 - n / 5), rgba(Z.c, 0.55 * (1 - n / 5) * Math.min(1, away * 3)));
      }
    }
    g.save();
    g.translate(x, y);
    g.rotate(away * 5 * (i % 2 ? 1 : -1));
    const s = 1 - away * 0.35;
    g.scale(s, s);
    p.draw(g, Z);
    g.restore();
    // 붙는 순간의 고리
    if (k > 0.8 && k < 1) {
      const u = (k - 0.8) / 0.2;
      g.strokeStyle = rgba(Z.l, 0.9 * (1 - u));
      g.lineWidth = Math.max(1, R * 0.05 * (1 - u));
      g.beginPath(); g.arc(p.x, p.y, R * (0.15 + u * 0.45), 0, TAU); g.stroke();
    }
  });
  g.restore();
}

// 기울어 도는 고리: 뒤쪽 절반과 앞쪽 절반을 나눠 그려 코어를 감싼다
function gyro(g, R, rx, tilt, flat, front, colorA, colorB, a, speed) {
  const ry = rx * flat;
  g.save();
  g.rotate(tilt);
  const from = front ? 0 : Math.PI;
  const to = from + Math.PI;
  g.beginPath(); g.ellipse(0, 0, rx, Math.abs(ry), 0, from, to);
  g.strokeStyle = front ? '#141a33' : 'rgba(20,26,51,0.6)';
  g.lineWidth = R * 0.07;
  g.stroke();
  g.strokeStyle = rgba(colorA, front ? 0.95 : 0.45);
  g.lineWidth = Math.max(1, R * 0.028);
  g.stroke();
  // 고리를 타고 도는 마디
  for (let i = 0; i < 4; i++) {
    const th = (((a * speed + (i / 4) * TAU) % TAU) + TAU) % TAU;
    if ((th < Math.PI) !== front) continue;
    const x = Math.cos(th) * rx;
    const y = Math.sin(th) * Math.abs(ry);
    drawGlow(g, colorB, x, y, R * 0.24, front ? 0.8 : 0.4);
    circle(g, x, y, R * (front ? 0.065 : 0.045), '#ffffff', colorB, Math.max(1, R * 0.02));
  }
  g.restore();
}

function lightning(g, x1, y1, x2, y2, a, seed, amp) {
  g.beginPath();
  g.moveTo(x1, y1);
  const n = 9;
  for (let i = 1; i < n; i++) {
    const u = i / n;
    const j = (Math.sin(a * 9 + i * 2.7 + seed) + Math.sin(a * 14 + i * 5.1 + seed * 3)) * 0.5 * amp * Math.sin(u * Math.PI);
    g.lineTo(x1 + (x2 - x1) * u - ((y2 - y1) / 300) * j, y1 + (y2 - y1) * u + j);
  }
  g.lineTo(x2, y2);
  g.stroke();
}

export function drawKernel(g, R, a, P, e, look) {
  const data = e.data ?? {};
  const flash = look.flash ?? 0;
  const lw = Math.max(1, R * 0.022);
  const phase = e.phase ?? 0;

  const incoming = data.absorbing?.zone ? data.absorbing : null;
  const zones = [...(data.absorbed ?? [])];
  if (incoming && !zones.includes(incoming.zone)) zones.push(incoming.zone);
  const sides = zones.slice(0, 2).map((id) => ({
    id,
    Z: shades(zoneColors[id] ?? ZONE_COLORS[id] ?? '#ffffff', flash),
    join: incoming?.zone === id ? clamp(incoming.t ?? 0, 0, 1) : 1
  }));
  const fusion = data.fusion ? smooth(poseFade(e, a)) : 0;
  const base = shades('#8fb6ff', flash);
  const colA = sides[0] && sides[0].join >= 1 ? sides[0].Z.c : base.c;
  const colB = sides[1] && sides[1].join >= 1 ? sides[1].Z.c : sides[0] && sides[0].join >= 1 ? sides[0].Z.c : base.c;

  // 자세
  const pose = poseState(e, a);
  const is = (name) => (pose?.name === name ? pose.k : 0);
  const open = is('open');
  const charge = is('charge');
  const spin = pose?.name === 'spin' ? smooth(pose.t) : 0;
  const spinK = is('spin');
  const dash = is('dash');
  const dir = pose?.dir ?? 0;
  const slam = pose?.name === 'slam' ? slamShape(pose.t) : null;

  const beatT = (a * (0.85 + phase * 0.12 + fusion * 0.3)) % 1;
  // 두 번 뛰는 심장 박동
  const beat = Math.exp(-((beatT - 0.1) ** 2) / 0.004) + 0.6 * Math.exp(-((beatT - 0.3) ** 2) / 0.005);
  const breathe = Math.sin(a * 1.4) * 0.03;

  g.save();
  g.translate(0, Math.sin(a * 1.1) * R * 0.05);
  if (slam) {
    g.translate(0, slam.y * R);
    g.scale(slam.sx, slam.sy);
  }
  if (dash) {
    // 속도선
    g.strokeStyle = rgba('#cfe0ff', 0.5 * Math.max(0, dash));
    g.lineWidth = Math.max(1.5, R * 0.05);
    g.beginPath();
    for (let i = -3; i <= 3; i++) {
      const y = i * R * 0.32;
      const x = -dir * R * (2.1 + (i % 2 ? 0.2 : 0));
      g.moveTo(x, y);
      g.lineTo(x - dir * R * (0.7 + (i % 2 ? 0.5 : 0.1)) * Math.max(0, dash), y);
    }
    g.stroke();
    g.rotate(dir * 0.22 * dash);
    g.scale(1 + 0.08 * dash, 1 - 0.06 * dash);
  }

  // 후광
  drawGlow(g, '#3a5cff', 0, 0, R * (2.5 + charge * 0.6), 0.22 + beat * 0.08);
  if (sides.length) {
    drawGlow(g, colA, -R * 0.9, 0, R * 1.5, 0.18 + fusion * 0.14);
    drawGlow(g, colB, R * 0.9, 0, R * 1.5, 0.18 + fusion * 0.14);
  }

  // 1. 뒤의 거대한 회로 만다라
  g.save();
  g.rotate(a * 0.09 + spin * TAU * 0.5);
  g.strokeStyle = rgba('#7f9bff', 0.34);
  g.lineWidth = lw;
  polyPath(g, 12, R * (1.72 + breathe + open * 0.2));
  g.stroke();
  g.strokeStyle = rgba('#7f9bff', 0.2);
  polyPath(g, 6, R * (1.95 + open * 0.25), a * -0.18);
  g.stroke();
  for (let i = 0; i < 12; i++) {
    const th = (i / 12) * TAU;
    const out = R * (1.72 + breathe + open * 0.2);
    const c = Math.cos(th);
    const s = Math.sin(th);
    g.strokeStyle = rgba('#7f9bff', 0.28);
    g.beginPath(); g.moveTo(c * R * 1.2, s * R * 1.2); g.lineTo(c * out, s * out); g.stroke();
    const u = (a * 0.6 + i * 0.29) % 1;
    const r = R * 1.2 + (out - R * 1.2) * u;
    circle(g, c * r, s * r, R * 0.028, i % 2 ? colA : colB);
    circle(g, c * out, s * out, R * 0.05, '#101635', '#a9bcff', lw);
  }
  g.restore();

  // 2. 톱니 고리
  g.save();
  g.rotate(-a * (0.28 + phase * 0.08) - spin * TAU);
  for (let i = 0; i < 16; i++) {
    const from = (i / 16) * TAU + 0.05;
    const to = from + TAU / 16 - 0.1;
    const r = R * (1.2 + open * 0.24 - charge * 0.07 + (i % 2 ? 0.015 : 0));
    g.beginPath();
    g.arc(0, 0, r + R * 0.13, from, to);
    g.arc(0, 0, r, to, from, true);
    g.closePath();
    const lit = ((i - Math.floor(a * 6)) % 16 + 16) % 16;
    paint(g, lit < 3 ? mix('#4d6bd0', '#ffffff', 0.25 * (2 - lit)) : '#232c52', '#9fb4ff', lw * 0.7);
  }
  g.restore();

  // 3. 흡수한 부품 (spin 때는 몸 둘레를 한 바퀴 돈다)
  g.save();
  g.rotate(spin * TAU);
  sides.forEach((s, i) => {
    g.save();
    if (i === 0) g.scale(-1, 1);
    // dash: 뒤로 끌린다
    if (dash) g.translate(-(i === 0 ? -dir : dir) * R * 0.18 * dash, 0);
    const shiver = charge ? Math.sin(a * 41 + i * 2) * R * 0.025 * charge : 0;
    g.translate(0, shiver);
    drawSide(g, R, a + i * 0.7, s.id, s.Z, s.join, R * (open * 0.28 - charge * 0.1 + fusion * Math.sin(a * 3 + i * Math.PI) * 0.04));
    g.restore();
  });
  g.restore();

  // 4. 왕관과 아래 말뚝
  for (const [x, h, w] of [[0, 0.62, 0.17], [-0.38, 0.44, 0.13], [0.38, 0.44, 0.13], [-0.7, 0.28, 0.1], [0.7, 0.28, 0.1]]) {
    const lift = R * (open * 0.22 + beat * 0.025 + Math.sin(a * 2 + x * 5) * 0.02);
    const y = -R * (1.1 - Math.abs(x) * 0.22) - lift;
    pathPoints(g, [x * R - w * R, y, x * R, y - h * R, x * R + w * R, y, x * R, y + w * R * 0.8]);
    paint(g, '#27305c', '#cdd9ff', lw);
    circle(g, x * R, y - h * R * 0.28, w * R * 0.3, x < 0 ? colA : x > 0 ? colB : '#ffffff');
  }
  const drop = R * (open * 0.2 + Math.sin(a * 2.3) * 0.02);
  pathPoints(g, [-R * 0.34, R * 1.08 + drop, R * 0.34, R * 1.08 + drop, R * 0.14, R * 1.36 + drop, 0, R * 1.72 + drop, -R * 0.14, R * 1.36 + drop]);
  paint(g, '#1b2245', '#cdd9ff', lw);
  for (let i = 0; i < 3; i++) {
    const u = (a * 1.2 + i / 3) % 1;
    circle(g, 0, R * 1.14 + drop + u * R * 0.46, R * 0.04 * (1 - u * 0.6), rgba('#dfe8ff', 1 - u));
  }

  // 5. 자이로 고리 (뒤쪽 절반)
  const rings = [
    [R * 1.1, 0.42 + Math.sin(a * 0.37) * 0.16, 0.52 + 0.08 * Math.sin(a * 0.9), colA, 1.7],
    [R * 1.04, Math.PI - 0.42 + Math.sin(a * 0.29) * 0.16, 0.52 + 0.08 * Math.cos(a * 0.7), colB, -2.2]
  ];
  for (const [rx, tilt, flat, color, speed] of rings) {
    gyro(g, R, rx * (1 + open * 0.25), tilt + spin * TAU, flat, false, '#c6d4ff', color, a, speed + spinK * Math.sign(speed) * 2);
  }

  // 6. 장갑판 여덟 장
  const spread = R * (open * 0.36 + beat * 0.025 + breathe * 0.5 - charge * 0.05);
  if (open > 0.02 || charge > 0.02) {
    drawGlow(g, '#ffffff', 0, 0, R * (1 + open * 0.6), 0.55 * Math.max(open, charge * 0.6));
    g.save();
    g.rotate(a * 0.7);
    g.fillStyle = rgba('#dfe8ff', 0.16 * Math.max(open, charge));
    for (let i = 0; i < 8; i++) {
      g.rotate(TAU / 8);
      pathPoints(g, [0, 0, R * 1.9, -R * 0.09, R * 1.9, R * 0.09]);
      g.fill();
    }
    g.restore();
  }
  for (let i = 0; i < 8; i++) {
    g.save();
    g.rotate((i / 8) * TAU + Math.sin(a * 0.5) * 0.08 + spin * TAU);
    g.translate(spread, 0);
    g.rotate(open * 0.22);
    pathPoints(g, [R * 0.6, -R * 0.2, R * 0.93, -R * 0.33, R * 1.0, 0, R * 0.93, R * 0.33, R * 0.6, R * 0.2, R * 0.67, 0]);
    paint(g, flash ? mix('#20284c', '#ffffff', flash) : '#20284c', '#b9c9ff', lw);
    pathPoints(g, [R * 0.73, -R * 0.14, R * 0.89, -R * 0.2, R * 0.93, 0, R * 0.89, R * 0.2, R * 0.73, R * 0.14], false);
    g.strokeStyle = rgba(i % 2 ? colA : colB, 0.55 + beat * 0.45);
    g.lineWidth = lw * 1.2;
    g.stroke();
    g.restore();
  }

  // 7. 코어
  const cr = R * (0.6 + beat * 0.035 + charge * 0.09);
  const grad = g.createRadialGradient(0, 0, cr * 0.1, 0, 0, cr);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.34, mix('#9fc0ff', '#ffffff', charge * 0.7 + beat * 0.3));
  grad.addColorStop(0.72, '#2b3f9e');
  grad.addColorStop(1, '#0b1030');
  g.beginPath(); g.arc(0, 0, cr, 0, TAU);
  paint(g, grad, '#e8f1ff', lw * 1.5);
  g.save();
  g.clip();
  // 코어 속 흐름. 융합하면 두 색의 소용돌이가 코어를 반씩 차지하며 섞인다
  g.lineCap = 'round';
  if (fusion > 0.01 && sides.length > 1) {
    for (let i = 0; i < 6; i++) {
      const color = i % 2 ? colB : colA;
      g.strokeStyle = rgba(color, 0.85 * fusion);
      g.lineWidth = cr * 0.28;
      g.beginPath();
      for (let s = 0; s <= 12; s++) {
        const u = s / 12;
        const th = a * 2.1 + (i / 6) * TAU + u * 2.8;
        const r = cr * (0.12 + u * 0.95);
        if (s) g.lineTo(Math.cos(th) * r, Math.sin(th) * r);
        else g.moveTo(Math.cos(th) * r, Math.sin(th) * r);
      }
      g.stroke();
    }
  } else {
    g.lineWidth = lw;
    for (let i = 0; i < 5; i++) {
      g.strokeStyle = rgba('#dfe8ff', 0.3);
      g.beginPath();
      g.ellipse(0, 0, cr, cr * Math.abs(Math.sin(a * 0.8 + (i * Math.PI) / 5)), i * 0.63, 0, TAU);
      g.stroke();
    }
  }
  g.lineCap = 'butt';
  g.restore();

  // 8. 눈
  const blink = Math.max(0.08, 1 - Math.pow(Math.max(0, Math.sin(a * 0.73)), 60));
  const ew = R * (0.55 + open * 0.07);
  const eh = R * (0.34 + open * 0.1 - charge * 0.14) * blink;
  const lids = () => {
    g.beginPath();
    g.moveTo(-ew, 0);
    g.quadraticCurveTo(0, -eh * 2, ew, 0);
    g.quadraticCurveTo(0, eh * 2, -ew, 0);
    g.closePath();
  };
  lids();
  paint(g, '#070a1c', '#ffffff', lw * 1.6);
  g.save();
  g.clip();
  const ix = look.x * R * 0.13;
  const iy = look.y * R * 0.08;
  const ir = R * 0.25;
  const irisA = phase > 0 || sides.length ? colA : '#6f9bff';
  const irisB = phase > 0 || sides.length ? colB : '#6f9bff';
  for (const [from, color] of [[Math.PI / 2, irisA], [-Math.PI / 2, irisB]]) {
    g.beginPath();
    g.moveTo(ix, iy);
    g.arc(ix, iy, ir, from + Math.sin(a * 2) * 0.5 * fusion, from + Math.PI + Math.sin(a * 2) * 0.5 * fusion);
    g.closePath();
    paint(g, color, null);
  }
  g.strokeStyle = rgba('#070a1c', 0.75);
  g.lineWidth = lw;
  g.beginPath();
  for (let i = 0; i < 18; i++) {
    const th = (i / 18) * TAU + a * 0.9;
    g.moveTo(ix + Math.cos(th) * ir * 0.55, iy + Math.sin(th) * ir * 0.55);
    g.lineTo(ix + Math.cos(th) * ir * 0.95, iy + Math.sin(th) * ir * 0.95);
  }
  g.stroke();
  const pw = ir * (0.2 + 0.2 * charge + 0.12 * Math.sin(a * 1.9));
  g.beginPath(); g.ellipse(ix, iy, pw, ir * 0.8, 0, 0, TAU);
  paint(g, '#030410', '#ffffff', lw * 0.6);
  circle(g, ix - ir * 0.38, iy - ir * 0.4, ir * 0.17, '#ffffff');
  g.restore();
  lids();
  g.strokeStyle = rgba('#ffffff', 0.9);
  g.lineWidth = lw * 1.4;
  g.stroke();
  drawGlow(g, '#bcd0ff', ix, iy, R * 0.6, 0.3 + charge * 0.5);

  // 자이로 고리 (앞쪽 절반)
  for (const [rx, tilt, flat, color, speed] of rings) {
    gyro(g, R, rx * (1 + open * 0.25), tilt + spin * TAU, flat, true, '#c6d4ff', color, a, speed + spinK * Math.sign(speed) * 2);
  }

  // 9. 공전하는 조각 글자
  const words = ['0x00', 'ring0', 'irq', 'panic', 'syscall', 'boot'];
  g.font = `700 ${Math.max(6, R * 0.12)}px ${FONT_MONO}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < words.length; i++) {
    const th = a * 0.5 + (i / words.length) * TAU;
    const depth = Math.sin(th);
    g.fillStyle = rgba('#dfe8ff', 0.25 + Math.max(0, depth) * 0.6);
    g.fillText(words[i], Math.cos(th) * R * 1.55, R * 0.62 + depth * R * 0.5);
  }

  // 10. 융합: 두 쪽 사이를 잇는 번개와 섞이는 파문
  if (fusion > 0.01) {
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 0; i < 4; i++) {
      const y = (i < 2 ? -1 : 1) * R * (0.82 + (i % 2) * 0.24);
      const color = i % 2 ? colB : colA;
      g.strokeStyle = rgba(color, 0.35 * fusion);
      g.lineWidth = R * 0.09;
      lightning(g, -R * 1.5, y * 0.8, R * 1.5, y * 0.8 + (i % 2 ? -1 : 1) * R * 0.14, a, i * 4, R * 0.24);
      g.strokeStyle = rgba(mix(color, '#ffffff', 0.55), 0.9 * fusion);
      g.lineWidth = lw;
      g.stroke();
    }
    for (let i = 0; i < 3; i++) {
      const u = (a * 0.55 + i / 3) % 1;
      g.strokeStyle = rgba(mix(colA, colB, (Math.sin(a * 2 + i * 2) + 1) / 2), 0.55 * (1 - u) * fusion);
      g.lineWidth = Math.max(1, R * 0.07 * (1 - u));
      g.beginPath(); g.arc(0, 0, R * (0.7 + u * 1.7), 0, TAU); g.stroke();
    }
    g.lineCap = 'butt';
  }

  // 자세 덧칠: 모여드는 고리(charge), 회전 잔상(spin)
  if (charge > 0.01) {
    g.lineWidth = Math.max(1, R * 0.035);
    for (let i = 0; i < 4; i++) {
      const u = (a * 1.1 + i / 4) % 1;
      g.strokeStyle = rgba('#ffffff', 0.7 * charge * Math.sin(u * Math.PI));
      g.beginPath(); g.arc(0, 0, R * (2.4 - u * 1.8), 0, TAU); g.stroke();
    }
    for (let i = 0; i < 10; i++) {
      const u = (a * 1.4 + i * 0.37) % 1;
      const th = i * 2.4;
      const r = R * (2.3 - u * 1.7);
      circle(g, Math.cos(th) * r, Math.sin(th) * r, R * 0.045 * u, rgba(i % 2 ? colA : colB, charge));
    }
    drawGlow(g, '#ffffff', 0, 0, R * 0.9, 0.5 * charge);
  }
  if (spinK > 0.01) {
    g.strokeStyle = rgba('#dfe8ff', 0.6 * spinK);
    g.lineWidth = Math.max(1.5, R * 0.05);
    for (let i = 0; i < 4; i++) {
      const from = spin * TAU + (i / 4) * TAU;
      g.beginPath(); g.arc(0, 0, R * 2.05, from - 0.9 * spinK, from); g.stroke();
    }
  }
  g.restore();

  // 내려찍기 충격 고리
  if (pose?.name === 'slam' && pose.t > 0.55 && pose.t < 0.95) {
    const u = (pose.t - 0.55) / 0.4;
    for (const [mul, color] of [[1, colA], [1.35, colB]]) {
      g.strokeStyle = rgba(mix(color, '#ffffff', 0.4), 0.75 * (1 - u));
      g.lineWidth = Math.max(1.5, R * 0.09 * (1 - u));
      g.beginPath();
      g.ellipse(0, R * 1.55, R * (0.9 + u * 1.3) * mul, R * (0.2 + u * 0.3) * mul, 0, 0, TAU);
      g.stroke();
    }
  }
}

// 융합이 켜진 순간부터 서서히 섞인다
const fusedAt = new WeakMap();
function poseFade(e, a) {
  let from = fusedAt.get(e);
  if (from === undefined || a < from) fusedAt.set(e, (from = a));
  return clamp((a - from) / 1.2 + 0.15, 0, 1);
}
