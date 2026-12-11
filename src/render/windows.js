// 창형 객체(world.overlays)를 게임 화면 안에 그린다 (창 효과를 끈 경우).
// 모양은 보조 창(src/window/overlay.*)과 맞춘다. 클릭 판정은 콘텐츠가 한다.
// 폭탄이 날아올 때의 회피 안내는 보조 창을 쓸 때도 보여 준다.
import { TAU, clamp, project, closeButton } from '../core/shared.js';
import { rgba, polyPath, pathPoints, fitText, FONT_UI, FONT_MONO } from './util.js';
import { drawGlow } from './sprites.js';
import { drawIcon } from './enemies.js';
import { pieceShift } from './split.js';
import { drawAd, drawVideo } from './media.js';

const HEAD = 36;
const BOOM = 0.6;

export function createWindowLayer() {
  const born = new WeakMap(); // overlay → 처음 본 시각
  const burst = new WeakMap(); // overlay → 폭발 시작 시각

  const since = (map, o, t) => {
    if (!map.has(o)) map.set(o, t);
    return Math.max(0, t - map.get(o));
  };

  function frame(ctx, o, accent, title) {
    const { w, h } = o;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(7, 9, w, h);
    const grad = ctx.createLinearGradient(0, 0, w * 0.4, h);
    grad.addColorStop(0, '#17102c');
    grad.addColorStop(1, '#070914');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w, HEAD);
    ctx.fillStyle = '#0a0714';
    polyPath(ctx, 4, 6, 0, 14, HEAD / 2);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    fitText(ctx, title, 26, HEAD / 2 + 1, w - 78, 13, 800, FONT_MONO);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
  }

  function smiley(ctx, x, y, r, tilt) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.fillStyle = '#ffe14d';
    ctx.strokeStyle = '#8a6200';
    ctx.lineWidth = r * 0.09;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a1100';
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(side * r * 0.35, -r * 0.26, r * 0.13, r * 0.24, 0, 0, TAU); ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(-r * 0.6, r * 0.22);
    ctx.quadraticCurveTo(0, r, r * 0.6, r * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ff6b8a';
    ctx.beginPath(); ctx.ellipse(0, r * 0.52, r * 0.24, r * 0.1, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function closeMark(ctx, o, hover) {
    const x = o.w - 22;
    const y = 18;
    if (hover) drawGlow(ctx, '#ffffff', x, y, 30, 0.8);
    ctx.fillStyle = '#ff3d6e';
    ctx.strokeStyle = hover ? '#ffffff' : '#0a0714';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, hover ? 17 : 16, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6);
    ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6);
    ctx.stroke();
  }

  function idiot(ctx, o, t, cursor) {
    const { w } = o;
    frame(ctx, o, '#ffe14d', 'IDIOT');
    const c = closeButton(o);
    closeMark(ctx, o, !!cursor && Math.hypot(cursor.x - c.x, cursor.y - c.y) < c.r);
    smiley(ctx, w / 2, 81, 39, Math.sin(t * 3.9) * 0.1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe14d';
    fitText(ctx, 'You are an idiot!', w / 2, 135, w - 20, 18, 800, FONT_MONO);
    const left = clamp(o.hitsLeft ?? 3, 0, 3);
    ctx.fillStyle = '#e8f6ff';
    ctx.textAlign = 'right';
    fitText(ctx, `X 를 ${left}번 더`, w / 2 + 14, 157, w / 2, 12, 700);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(w / 2 + 26 + i * 14, 157, 4.5, 0, TAU);
      ctx.fillStyle = i < left ? '#ff3d6e' : 'transparent';
      ctx.fill();
      ctx.strokeStyle = '#ff3d6e';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function bombIcon(ctx, x, y, r, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#171a2b';
    ctx.strokeStyle = '#ff4d5e';
    ctx.lineWidth = r * 0.13;
    ctx.beginPath(); ctx.arc(-r * 0.1, r * 0.2, r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.save();
    ctx.translate(r * 0.55, -r * 0.62);
    ctx.rotate(0.62);
    ctx.fillStyle = '#2b3050';
    ctx.fillRect(-r * 0.28, -r * 0.24, r * 0.56, r * 0.48);
    ctx.strokeRect(-r * 0.28, -r * 0.24, r * 0.56, r * 0.48);
    ctx.restore();
    ctx.strokeStyle = '#e8d6a0';
    ctx.beginPath();
    ctx.moveTo(r * 0.7, -r * 0.82);
    ctx.quadraticCurveTo(r * 1.0, -r * 1.3, r * 1.32, -r);
    ctx.stroke();
    drawGlow(ctx, '#ffb02e', r * 1.32, -r, r * (0.7 + Math.sin(t * 9) * 0.08), 0.9);
    ctx.fillStyle = '#fff1a8';
    polyPath(ctx, 4, r * 0.22, t * 4, r * 1.32, -r);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.beginPath(); ctx.ellipse(-r * 0.52, -r * 0.16, r * 0.2, r * 0.32, 0.7, 0, TAU); ctx.fill();
    ctx.restore();
  }

  const bombAccent = (state) => (state === 'warn' ? '#ffb02e' : '#ff4d5e');

  function bomb(ctx, o, t) {
    const { w, h } = o;
    const warn = o.state === 'warn';
    const accent = bombAccent(o.state);
    frame(ctx, o, accent, '논리 폭탄');
    const shiver = warn ? 0 : Math.sin(t * (o.state === 'charge' ? 22 : 13)) * 3;
    if (!warn) {
      bombIcon(ctx, w / 2 + shiver, 88, 30, t);
    } else if (o.targetType === 'trojan') {
      // 목마와, 게임 속에서 위장한 모습을 함께 보여 준다
      drawIcon(ctx, 'trojan', w / 2 - 18, 90 + Math.sin(t * 3) * 3, 32, t, undefined, { revealed: true, fuse: 0 });
      drawIcon(ctx, 'trojan', w - 38, 106, 15, t);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 10px ${FONT_UI}`;
      ctx.fillStyle = '#b8ffd6';
      ctx.fillText('위장 모습', w - 38, 132);
    } else {
      drawIcon(ctx, o.targetType, w / 2, 88 + Math.sin(t * 3) * 3, 32, t);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    fitText(ctx, warn ? 'Danger' : o.state === 'armed' ? '폭탄 가동' : '돌진!', w / 2, 153, w - 20, 26, 800, FONT_MONO);
    ctx.fillStyle = '#e8f6ff';
    const left = Math.max(0, Math.ceil(o.timeLeft ?? 0));
    fitText(ctx, warn ? `이 몹을 없애면 폭발 · ${left}초` : '대시로 피해라!', w / 2, 178, w - 16, 12, 600);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(14, h - 16, w - 28, 6);
    ctx.fillStyle = accent;
    const k = warn && o.timeMax > 0 ? clamp((o.timeLeft ?? 0) / o.timeMax, 0, 1) : 1;
    ctx.fillRect(14, h - 16, (w - 28) * k, 6);
  }

  function explosion(ctx, o, age) {
    const k = clamp(age / BOOM, 0, 1);
    const cx = o.w / 2;
    const cy = o.h / 2;
    drawGlow(ctx, '#ff9a3d', cx, cy, o.w * (0.35 + k * 0.55), 0.85 * (1 - k));
    drawGlow(ctx, '#fff1c0', cx, cy, o.w * (0.2 + k * 0.25), 0.7 * (1 - k));
    const colors = ['#ffe14d', '#ff9a3d', '#ff3d6e', '#ffffff'];
    const reach = (1 - (1 - k) * (1 - k)) * o.w * 0.75;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU + (i % 3) * 0.2;
      const d = reach * (0.6 + (i % 4) * 0.13);
      ctx.save();
      ctx.translate(cx + Math.cos(a) * d, cy + Math.sin(a) * d + k * k * 40);
      ctx.rotate(a + k * 5 * (i % 2 ? 1 : -1));
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = colors[i % 4];
      pathPoints(ctx, [-9, -7, 11, -2, -3, 10]);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // 돌진하는 폭탄 뒤의 속도선
  function trail(ctx, o, cx, cy, W, H, t) {
    const dx = cx - W / 2;
    const dy = cy - H / 2;
    const d = Math.hypot(dx, dy);
    if (d < 12) return;
    const ux = dx / d;
    const uy = dy / d;
    ctx.strokeStyle = 'rgba(255,110,90,0.55)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = -3; i <= 3; i++) {
      const px = cx - uy * i * 26 + ux * (o.w * 0.5 + 14);
      const py = cy + ux * i * 26 + uy * (o.h * 0.5 + 14);
      const len = 34 + ((i * 17 + Math.floor(t * 10) * 13) % 30 + 30) % 30;
      ctx.moveTo(px, py);
      ctx.lineTo(px + ux * len, py + uy * len);
    }
    ctx.stroke();
  }

  // 창이 게임 화면 밖에 있으면 가장자리에 방향 표시
  function pointer(ctx, o, cx, cy, W, H, t) {
    const x = clamp(cx, 58, W - 58);
    const y = clamp(cy, 118, H - 118);
    const angle = Math.atan2(cy - y, cx - x);
    const accent = bombAccent(o.state);
    const pulse = 1 + Math.sin(t * 4) * 0.05;
    drawGlow(ctx, accent, x, y, 52 * pulse, 0.45);
    ctx.fillStyle = 'rgba(12,6,20,0.9)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, y, 27, 0, TAU); ctx.fill(); ctx.stroke();
    if (o.timeMax > 0 && o.state === 'warn') {
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, 32, -Math.PI / 2, -Math.PI / 2 + TAU * clamp((o.timeLeft ?? 0) / o.timeMax, 0, 1));
      ctx.stroke();
    }
    if (o.state === 'warn') drawIcon(ctx, o.targetType, x, y, 15, t);
    else bombIcon(ctx, x, y, 13, t);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = accent;
    pathPoints(ctx, [50, 0, 36, -11, 36, 11]);
    ctx.fill();
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 11px ${FONT_UI}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    const text = o.state === 'warn' ? 'Danger' : '폭탄!';
    ctx.strokeText(text, x, y + 44);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, x, y + 44);
  }

  function dodgeWarning(ctx, world, view, W, H, t) {
    const p = world.player;
    if (!p || p.alive === false) return;
    const q = project(p.x, p.y, 0, view);
    const moved = pieceShift(world.split, q.x, q.y, W, H);
    q.x += moved.dx;
    q.y += moved.dy;
    const k = (t * 1.6) % 1;
    ctx.strokeStyle = rgba('#ff4d5e', 0.85);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(q.x, q.y, 50, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba('#ff4d5e', 0.55 * (1 - k * 0.4));
    ctx.beginPath(); ctx.arc(q.x, q.y, 50 + (1 - k) * 34, 0, TAU); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 13px ${FONT_UI}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    const text = (p.dashLock ?? 0) > 0 ? '폭탄 접근!' : '대시로 회피!';
    ctx.strokeText(text, q.x, q.y - 62);
    ctx.fillStyle = '#ffd0d6';
    ctx.fillText(text, q.x, q.y - 62);
  }

  // 조준점(창 중심 기준). 엔진이 주지 않으면 적을 잡지 않은 조준점에서 되돌려 계산한다.
  function cursorOf(world, view, W, H) {
    if (world.cursor) return world.cursor;
    const aim = world.aim;
    if (!aim || aim.target) return null;
    const q = project(aim.x, aim.y, aim.z, view);
    return { x: q.x - W / 2, y: q.y - H / 2 };
  }

  function reticle(ctx, x, y) {
    for (const [color, width] of [['#001018', 5], ['#7df9ff', 2]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath(); ctx.arc(x, y, 11, 0, TAU); ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const c = Math.round(Math.cos((i * Math.PI) / 2));
        const s = Math.round(Math.sin((i * Math.PI) / 2));
        ctx.moveTo(x + c * 7, y + s * 7);
        ctx.lineTo(x + c * 17, y + s * 17);
      }
      ctx.stroke();
    }
  }

  function dock(ctx, world, view, o, W, paintVideo) {
    const scale = W < 720 ? 0.48 : 0.6;
    const x = 12;
    const y = 134;
    const q = project(world.player.x, world.player.y, 0, view);
    const under = q.x < x + o.w * scale + 30 && q.y > y - 30 && q.y < y + o.h * scale + 30;
    ctx.save();
    ctx.globalAlpha = under ? 0.35 : 0.94;
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    paintVideo(o);
    ctx.restore();
  }

  function draw(ctx, world, view, W, H, t) {
    const list = world.overlays;
    if (!list?.length) return;
    let incoming = false;
    let covered = false;
    const inCanvas = !!world.overlaysInCanvas;
    const cursor = inCanvas ? cursorOf(world, view, W, H) : null;

    const paint = { idiot: (o) => idiot(ctx, o, t, cursor), bomb: (o) => bomb(ctx, o, t), ad: (o) => drawAd(ctx, o, frame), video: (o) => drawVideo(ctx, o, frame, t) };

    for (const o of list) {
      if (o.kind === 'bomb' && (o.state === 'armed' || o.state === 'charge')) incoming = true;
      if (!inCanvas || !paint[o.kind]) continue;
      // 창이 갈라져 있으면 그 조각과 함께 밀린다 (클릭 좌표는 갈라지기 전 좌표다)
      const anchor = o.kind === 'idiot' ? closeButton(o) : o;
      const moved = pieceShift(world.split, W / 2 + anchor.x, H / 2 + anchor.y, W, H);
      let cx = W / 2 + o.x + moved.dx;
      let cy = H / 2 + o.y + moved.dy;
      // 광고창은 바탕화면에 흩뿌려지는 것이라, 화면 안에 그릴 때는 안쪽으로 당겨 가리는 효과를 살린다
      if (o.kind === 'ad') {
        cx = clamp(cx, o.w / 2, W - o.w / 2);
        cy = clamp(cy, 28 + o.h / 2, H - o.h / 2);
      }
      const x = cx - o.w / 2;
      const y = cy - o.h / 2;
      const visible = x < W && x + o.w > 0 && y < H && y + o.h > 0;
      // 영상 창은 게임 창 위쪽 바깥에 놓인다: 화면 안 왼쪽에 작게 붙여 보여 준다
      if (o.kind === 'video' && y + o.h / 2 < 0) {
        dock(ctx, world, view, o, W, paint.video);
        continue;
      }
      if (o.kind === 'bomb' && o.state === 'charge') trail(ctx, o, cx, cy, W, H, t);
      if (visible) {
        ctx.save();
        ctx.translate(x, y);
        if (o.state === 'exploding') {
          explosion(ctx, o, since(burst, o, t));
        } else {
          // 나타날 때 살짝 커지며 등장
          const grow = Math.min(1, since(born, o, t) / 0.22);
          ctx.globalAlpha = grow;
          ctx.translate(o.w / 2, o.h / 2);
          ctx.scale(0.7 + grow * 0.3, 0.7 + grow * 0.3);
          ctx.translate(-o.w / 2, -o.h / 2);
          paint[o.kind](o);
        }
        ctx.restore();
        covered ||= !!cursor && Math.abs(cursor.x - o.x) < o.w / 2 && Math.abs(cursor.y - o.y) < o.h / 2;
      }
      if (o.kind === 'bomb' && (cx < 0 || cx > W || cy < 0 || cy > H)) pointer(ctx, o, cx, cy, W, H, t);
    }
    if (incoming) dodgeWarning(ctx, world, view, W, H, t);
    if (covered) {
      const moved = pieceShift(world.split, W / 2 + cursor.x, H / 2 + cursor.y, W, H);
      reticle(ctx, W / 2 + cursor.x + moved.dx, H / 2 + cursor.y + moved.dy);
    }
  }

  return { draw };
}
