// 스테이지 5 「디스플레이」 스프라이트. 규약은 enemies.js 와 같다: 원점 중심, R = 화면상 반지름.
// 어두운 면 + 빛나는 외곽선, 한 가지 색.
import { TAU, clamp } from '../core/shared.js';
import { rgba, pathPoints, FONT_MONO } from './util.js';
import { drawGlow } from './sprites.js';
import { paint, circle, eye } from './spritekit.js';
import { poseAmount } from './pose.js';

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

// 몹은 화면에서 1.3배로 그려진다(enemies.js MOB_SCALE). 월드 좌표 차이를 화면 픽셀로 바꾸는 비율.
const worldScale = (e, R) => R / ((e.r || 30) * 1.3);

export const sprites8 = {
  // 데드 픽셀: 2x2 칸. 켜진 칸 하나가 돌아가며 깜빡이고, 나머지는 꺼져 있다
  pixel(g, R, a, P, e, look) {
    const lw = lineW(R);
    const c = R * 0.7;
    const gap = R * 0.12;
    const lit = Math.floor(a * 2.6) % 4;
    const cells = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    const snap = e.data?.snap ?? 0;
    cells.forEach(([sx, sy], i) => {
      const x = sx * (c / 2 + gap / 2) - c / 2;
      const y = sy * (c / 2 + gap / 2) - c / 2;
      if (i === lit) {
        box(g, x, y, c, c, P.c, P.l, lw);
        eye(g, x + c / 2, y + c / 2, c * 0.3, { ...P, c: P.d }, look, P.d);
      } else {
        box(g, x, y, c, c, P.d, rgba(P.c, i % 2 ? 0.9 : 0.55), lw);
        if (i === (lit + 2) % 4) { // 꺼진 칸에 X
          g.strokeStyle = rgba(P.l, 0.7);
          g.lineWidth = lw;
          g.beginPath();
          g.moveTo(x + c * 0.25, y + c * 0.25); g.lineTo(x + c * 0.75, y + c * 0.75);
          g.moveTo(x + c * 0.75, y + c * 0.25); g.lineTo(x + c * 0.25, y + c * 0.75);
          g.stroke();
        }
      }
    });
    if (snap > 0) { // 도착 직후 퍼지는 네모
      const u = 1 - snap / 0.3;
      g.strokeStyle = rgba(P.l, 1 - u);
      g.lineWidth = lw * 1.4;
      g.strokeRect(-R * (0.9 + u * 0.9), -R * (0.9 + u * 0.9), R * (1.8 + u * 1.8), R * (1.8 + u * 1.8));
    }
    // 옮겨 갈 칸: 윤곽이 깜빡이며 먼저 뜬다
    const gh = e.data?.ghost;
    if (gh) {
      const s = worldScale(e, R);
      const dx = (gh.x - e.x) * s;
      const dy = (gh.y - e.y) * s;
      const half = c + gap / 2;
      g.save();
      g.setLineDash([R * 0.2, R * 0.14]);
      g.lineDashOffset = -a * R * 2;
      g.strokeStyle = rgba(P.l, 0.55 + 0.4 * Math.sin(a * 22));
      g.lineWidth = lw * 1.3;
      g.strokeRect(dx - half, dy - half, half * 2, half * 2);
      g.fillStyle = rgba(P.c, 0.12);
      g.fillRect(dx - half, dy - half, half * 2, half * 2);
      g.setLineDash([]);
      g.strokeStyle = rgba(P.c, 0.25);
      g.lineWidth = lw * 0.8;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(dx, dy); g.stroke();
      g.restore();
    }
  },

  // 커서: 흰 화살표. 끌어 그리는 동안 끝이 켜지고, 클릭하면 고리가 퍼진다
  cursor(g, R, a, P, e, look) {
    const lw = lineW(R, 0.08);
    const u = R * 0.085;
    const tip = [-R * 0.42, -R * 0.85];
    const pts = [[0, 0], [0, 17], [4.2, 13], [7.4, 20.5], [10.4, 19.2], [7.2, 11.8], [12.6, 11.8]];
    const flat = pts.flatMap(([x, y]) => [tip[0] + x * u, tip[1] + y * u]);
    const drag = !!e.data?.drag;
    drawGlow(g, P.c, tip[0], tip[1], R * (drag ? 0.9 : 0.5), drag ? 0.6 : 0.25);
    pathPoints(g, flat);
    paint(g, P.d, P.c, lw * 1.2);
    // 안쪽 면
    const inner = pts.map(([x, y]) => [tip[0] + (x * 0.74 + 1.2) * u, tip[1] + (y * 0.8 + 3.2) * u]).flat();
    pathPoints(g, inner);
    paint(g, rgba(P.m, 0.8), null);
    eye(g, tip[0] + 3.6 * u, tip[1] + 11 * u, R * 0.26, P, look);
    // 선택 상자를 그리는 중: 모서리 점 두 개와 점선
    if (drag) {
      g.strokeStyle = rgba(P.l, 0.8);
      g.lineWidth = lw;
      g.setLineDash([R * 0.18, R * 0.14]);
      g.lineDashOffset = -a * R * 3;
      g.strokeRect(tip[0] - R * 0.2, tip[1] - R * 0.2, R * 0.4, R * 0.4);
      g.setLineDash([]);
    }
    const click = e.data?.click ?? 0;
    if (click > 0) {
      const k = 1 - click / 0.3;
      g.strokeStyle = rgba(P.l, 1 - k);
      g.lineWidth = lw * 1.6;
      g.beginPath(); g.arc(tip[0], tip[1], R * (0.3 + k * 1.1), 0, TAU); g.stroke();
    }
  },

  // 주사선: 가로로 긴 띠. 안의 선이 훑고, 훑을 방향을 가리키는 화살표가 양 끝에 있다
  raster(g, R, a, P, e, look) {
    const lw = lineW(R);
    const dir = e.data?.dir ?? 1;
    const charging = !!e.data?.scan;
    const W = R * 1.2;
    const H = R * 0.62;
    drawGlow(g, P.c, 0, 0, R * (charging ? 1.9 : 1.4), charging ? 0.5 : 0.25);
    box(g, -W, -H, W * 2, H * 2, P.d, P.c, lw * 1.3);
    // 안쪽 RGB 줄: 위에서 아래로 훑고 다시 올라간다
    g.save();
    g.beginPath(); g.rect(-W + lw, -H + lw, W * 2 - lw * 2, H * 2 - lw * 2); g.clip();
    for (let i = 0; i < 3; i++) {
      const y = -H + ((((a * (charging ? 1.6 : 0.7) + i / 3) % 1) + 1) % 1) * H * 2;
      g.fillStyle = rgba(P.l, 0.2 + (charging ? 0.35 : 0.12));
      g.fillRect(-W, y - H * 0.09, W * 2, H * 0.18);
    }
    g.restore();
    // 양 끝의 진행 방향 화살표
    for (const side of [-1, 1]) {
      const x = side * (W + R * 0.2);
      const o = (Math.floor(a * 4) % 2) * R * 0.08 * dir;
      pathPoints(g, [x - R * 0.2, -dir * R * 0.2 + o, x, dir * R * 0.12 + o, x + R * 0.2, -dir * R * 0.2 + o]);
      paint(g, null, P.l, lw * 1.2);
    }
    eye(g, 0, 0, H * 0.7, P, look);
  },

  // 번인: 자국이 남은 모니터. 화면 속 눈이 떠 있다
  burnin(g, R, a, P, e, look) {
    const lw = lineW(R);
    const W = R * 0.95;
    const H = R * 0.7;
    // 받침
    pathPoints(g, [-R * 0.18, H * 0.72, R * 0.18, H * 0.72, R * 0.4, H * 1.12, -R * 0.4, H * 1.12]);
    paint(g, P.d, P.c, lw);
    // 화면
    g.beginPath(); g.roundRect(-W, -H, W * 2, H * 1.7, R * 0.12);
    paint(g, P.d, P.c, lw * 1.4);
    g.save();
    g.beginPath(); g.roundRect(-W + lw, -H + lw, W * 2 - lw * 2, H * 1.7 - lw * 2, R * 0.1); g.clip();
    // 번인: 화면에 박힌 흐린 자국(고정된 눈 모양 두 겹)
    g.strokeStyle = rgba(P.c, 0.28);
    g.lineWidth = lw * 2;
    g.beginPath(); g.ellipse(0, -H * 0.1, W * 0.62, H * 0.5, 0, 0, TAU); g.stroke();
    g.strokeStyle = rgba(P.c, 0.16);
    g.beginPath(); g.ellipse(R * 0.1, H * 0.02, W * 0.7, H * 0.55, 0, 0, TAU); g.stroke();
    const y = -H + ((a * 0.5) % 1) * H * 1.7; // 흐르는 주사선
    g.fillStyle = rgba(P.l, 0.16);
    g.fillRect(-W, y, W * 2, H * 0.14);
    g.restore();
    eye(g, 0, -H * 0.1, R * 0.4, P, look);
  },

  // 잔상: 번인이 남긴 점선 윤곽. 쏘기까지 남은 시간이 고리로 찬다
  afterimage(g, R, a, P, e) {
    const lw = lineW(R);
    const d = e.data ?? {};
    const k = clamp((d.t ?? 0) / (d.life || 1), 0, 1);
    const W = R * 0.95;
    const H = R * 0.7;
    const flick = 0.6 + 0.25 * Math.sin(a * 18) + (d.tele ?? 0) * 0.4;
    g.save();
    g.globalAlpha *= clamp(flick, 0.3, 1);
    g.setLineDash([R * 0.2, R * 0.14]);
    g.lineDashOffset = -a * R * 1.5;
    g.beginPath(); g.roundRect(-W, -H, W * 2, H * 1.7, R * 0.12);
    paint(g, rgba(P.c, 0.14), P.l, lw * 1.3);
    g.setLineDash([]);
    g.strokeStyle = rgba(P.c, 0.55);
    g.beginPath(); g.ellipse(0, -H * 0.1, W * 0.5, H * 0.38, 0, 0, TAU); g.stroke();
    circle(g, 0, -H * 0.1, R * 0.16, P.l);
    g.restore();
    // 남은 시간
    g.strokeStyle = rgba(P.l, 0.9);
    g.lineWidth = lw * 1.6;
    g.beginPath(); g.arc(0, 0, R * 1.18, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k)); g.stroke();
    text(g, '!', 0, H * 0.95, R * 0.38, rgba(P.l, d.tele ?? 0));
  }
};

// 보스: 월드 좌표 차이를 화면 픽셀로(보스는 1.18배로 그려진다)
const bossScale = (e, R) => R / ((e.r || 100) * 1.18);

function ghostBox(g, e, R, P, half) {
  const gh = e.data?.ghost;
  if (!gh) return;
  const s = bossScale(e, R);
  const dx = (gh.x - e.x) * s;
  const dy = (gh.y - e.y) * s;
  g.save();
  g.setLineDash([R * 0.14, R * 0.1]);
  g.strokeStyle = rgba(P.l, 0.6 + 0.35 * Math.sin(Date.now() / 45));
  g.lineWidth = Math.max(1.5, R * 0.03);
  g.strokeRect(dx - half, dy - half, half * 2, half * 2);
  g.fillStyle = rgba(P.c, 0.1);
  g.fillRect(dx - half, dy - half, half * 2, half * 2);
  g.restore();
}

Object.assign(sprites8, {
  // MOSAIC: 4x4 타일. 단계가 오를수록 타일이 떨어져 나가고, 켜진 타일이 화면을 훑는 그림처럼 움직인다
  boss_mosaic(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.025);
    const phase = e.phase ?? 0;
    const open = Math.max(poseAmount(e, 'open'), poseAmount(e, 'charge') * 0.5);
    const hit = poseAmount(e, 'slam');
    const n = 4;
    const t = (R * 1.7) / n;
    const gap = R * (0.05 + open * 0.14);
    drawGlow(g, P.c, 0, 0, R * 1.8, 0.25 + open * 0.2);
    const missing = new Set([[5, 10, 3][phase % 3] ?? 5, [10, 6][phase % 2] ?? 10].slice(0, phase));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const k = j * n + i;
        const bob = Math.sin(a * 2 + i * 0.9 + j * 1.3) * R * 0.02;
        const x = (i - (n - 1) / 2) * (t + gap) - t / 2;
        const y = (j - (n - 1) / 2) * (t + gap) - t / 2 + bob + hit * R * 0.03 * (j - 1.5);
        if (missing.has(k)) {
          g.save(); g.setLineDash([R * 0.08, R * 0.08]);
          g.strokeStyle = rgba(P.c, 0.35); g.lineWidth = lw; g.strokeRect(x, y, t, t); g.restore();
          continue;
        }
        const lit = (i + j + Math.floor(a * 3)) % 5 === 0;
        box(g, x, y, t, t, lit ? rgba(P.c, 0.85) : (i + j) % 2 ? P.d : P.m, lit ? P.l : P.c, lw);
        if (!lit) {
          g.fillStyle = rgba(P.l, 0.12);
          g.fillRect(x + t * 0.12, y + t * 0.12, t * 0.3, t * 0.3);
        }
      }
    }
    eye(g, 0, 0, R * 0.34, P, look, phase > 1 ? '#ffffff' : P.c);
    const snap = e.data?.snap ?? 0;
    if (snap > 0) {
      const u = 1 - snap / 0.3;
      g.strokeStyle = rgba(P.l, 1 - u); g.lineWidth = lw * 2;
      g.strokeRect(-R * (0.9 + u), -R * (0.9 + u), R * (1.8 + 2 * u), R * (1.8 + 2 * u));
    }
    ghostBox(g, e, R, P, R * 0.9);
  },

  // V-SYNC: 가로로 긴 화면이 지그재그 선을 따라 위아래로 찢어져 어긋난다
  boss_vsync(g, R, a, P, e, look) {
    const lw = Math.max(1.2, R * 0.025);
    const W = R * 1.35;
    const H = R * 0.8;
    const tear = clamp((e.data?.tear ?? 0) + 0.12 + (e.phase ?? 0) * 0.04 + poseAmount(e, 'open') * 0.4, 0, 1.2);
    const shift = R * 0.28 * tear;
    const lift = R * 0.05 * tear;
    const zig = (x) => Math.sin(x / R * 9) * R * 0.07 + (Math.round(x / (R * 0.3)) % 2) * R * 0.04;
    drawGlow(g, P.c, 0, 0, R * 1.8, 0.25);
    for (const side of [-1, 1]) { // -1 위, 1 아래
      g.save();
      g.translate(side * -shift, side * lift);
      g.beginPath();
      if (side < 0) g.moveTo(-W, -H);
      else g.moveTo(-W, H);
      g.lineTo(side < 0 ? W : W, side < 0 ? -H : H);
      for (let x = W; x >= -W; x -= R * 0.1) g.lineTo(x, zig(x));
      g.closePath();
      g.save();
      g.clip();
      g.fillStyle = P.d; g.fillRect(-W - 2, -H - 2, W * 2 + 4, H * 2 + 4);
      // RGB 주사 줄
      for (let i = 0; i < 6; i++) {
        const y = -H + ((((a * 0.5 + i / 6) % 1) + 1) % 1) * H * 2;
        g.fillStyle = rgba(P.l, 0.13); g.fillRect(-W, y, W * 2, H * 0.09);
      }
      g.translate(side * shift, -side * lift);
      eye(g, 0, 0, R * 0.38, P, look, poseAmount(e, 'charge') > 0.3 ? '#ffffff' : P.c);
      g.restore();
      g.strokeStyle = P.c; g.lineWidth = lw * 1.4; g.stroke();
      g.restore();
    }
    // 찢어진 단면의 빛
    g.strokeStyle = rgba(P.w, 0.5 + 0.3 * Math.sin(a * 14)); g.lineWidth = lw;
    g.beginPath();
    for (let x = -W; x <= W; x += R * 0.1) g.lineTo(x - shift * 0.0, zig(x));
    g.stroke();
    ghostBox(g, e, R, P, R * 0.6);
  },

  // GLASS: 십자 창틀의 유리창. 단계마다 금이 늘고, 마지막에는 조각이 어긋난다
  boss_glass(g, R, a, P, e, look) {
    const lw = Math.max(1.5, R * 0.03);
    const phase = e.phase ?? 0;
    const charge = poseAmount(e, 'charge');
    const hit = poseAmount(e, 'slam');
    const W = R * 1.25;
    const H = R * 1.0;
    drawGlow(g, P.c, 0, 0, R * 2.0, 0.25 + charge * 0.3 + hit * 0.3);
    const panes = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    panes.forEach(([sx, sy], i) => {
      const drift = phase >= 4 ? R * 0.05 : 0;
      const ox = sx * (R * 0.04 + drift * Math.sin(a * 2 + i));
      const oy = sy * (R * 0.04 + drift * Math.cos(a * 2.3 + i));
      const x0 = sx < 0 ? -W : 0;
      const y0 = sy < 0 ? -H : 0;
      g.save();
      g.translate(ox, oy);
      g.rotate(phase >= 4 ? sx * sy * 0.03 * Math.sin(a * 1.5 + i) : 0);
      box(g, x0, y0, W, H, rgba(P.d, 0.92), P.c, lw);
      // 빛 반사: 비스듬한 두 줄이 천천히 흐른다
      g.save();
      g.beginPath(); g.rect(x0, y0, W, H); g.clip();
      const sweep = ((a * 0.18 + i * 0.13) % 1.6) - 0.3;
      for (const [off, wd, al] of [[0, R * 0.12, 0.18], [R * 0.2, R * 0.04, 0.3]]) {
        g.fillStyle = rgba(P.l, al + charge * 0.2);
        g.beginPath();
        const bx = x0 + sweep * W * 1.6 + off;
        g.moveTo(bx, y0); g.lineTo(bx + wd, y0); g.lineTo(bx + wd - H * 0.5, y0 + H); g.lineTo(bx - H * 0.5, y0 + H);
        g.closePath(); g.fill();
      }
      g.restore();
      g.restore();
    });
    // 단계에 따라 늘어나는 금
    const cracks = [[-0.9, -0.7, -0.3, -0.1, -0.5, 0.2], [0.8, -0.8, 0.4, -0.2, 0.6, 0.3], [-0.7, 0.8, -0.2, 0.3, -0.4, 0.1], [0.9, 0.7, 0.3, 0.2, 0.7, -0.1], [0, -1, 0.1, -0.5, -0.2, -0.2]];
    g.strokeStyle = rgba(P.w, 0.8); g.lineWidth = lw * 0.7; g.lineCap = 'round';
    for (let i = 0; i < Math.min(cracks.length, phase + (phase >= 3 ? 1 : 0)); i++) {
      const c = cracks[i];
      g.beginPath(); g.moveTo(c[0] * W, c[1] * H); g.lineTo(c[2] * W, c[3] * H); g.lineTo(c[4] * W, c[5] * H); g.stroke();
    }
    // 십자 창틀
    g.strokeStyle = P.l; g.lineWidth = lw * 2;
    g.beginPath(); g.moveTo(-W, 0); g.lineTo(W, 0); g.moveTo(0, -H); g.lineTo(0, H); g.stroke();
    eye(g, 0, 0, R * 0.38, P, look, phase >= 3 ? '#ffffff' : P.c);
    ghostBox(g, e, R, P, R * 0.7);
  }
});
