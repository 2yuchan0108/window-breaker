// 스테이지 6 효과: JACKPOT 의 중력 표시(끌려가는 쪽 가장자리의 화살표 띠와 이름표).
import { clamp } from '../core/shared.js';
import { rgba, FONT_UI } from './util.js';

const DIR = { bottom: [0, 1], top: [0, -1], left: [-1, 0], right: [1, 0] };
const NAME = { bottom: '아래', top: '위', left: '왼쪽', right: '오른쪽' };

export function createArcadeFx() {
  let level = 0;
  let side = 'bottom';

  // 가장자리를 향한 꺾쇠가 줄지어 흐른다
  function chevrons(ctx, W, H, [dx, dy], t, alpha, color) {
    const horizontal = dx === 0;
    const n = horizontal ? 14 : 9;
    const span = horizontal ? W : H;
    ctx.strokeStyle = rgba(color, alpha);
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      for (let k = 0; k < 3; k++) {
        const flow = (((t * 1.4 + k / 3) % 1) + 1) % 1; // 0 안쪽 → 1 가장자리
        const depth = (0.12 + flow * 0.88) * 70;
        const a = alpha * Math.sin(flow * Math.PI);
        ctx.strokeStyle = rgba(color, a);
        ctx.beginPath();
        if (horizontal) {
          const x = u * span;
          const y = dy > 0 ? H - 80 + depth : 80 - depth;
          ctx.moveTo(x - 12, y - dy * 9); ctx.lineTo(x, y); ctx.lineTo(x + 12, y - dy * 9);
        } else {
          const y = u * span;
          const x = dx > 0 ? W - 80 + depth : 80 - depth;
          ctx.moveTo(x - dx * 9, y - 12); ctx.lineTo(x, y); ctx.lineTo(x - dx * 9, y + 12);
        }
        ctx.stroke();
      }
    }
  }

  function drawGravity(ctx, world, view, W, H, t, dt = 0) {
    const g = world.boss?.data?.gravity;
    if (g) side = g.side;
    level = clamp(level + ((g ? 1 : 0) - level) * Math.min(1, dt * 8), 0, 1);
    if (level < 0.02) return;
    const state = g?.state ?? 'press';
    const dir = DIR[side];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (state === 'warn') {
      // 경고: 깜빡이는 띠와 큰 화살표
      const blink = 0.45 + 0.4 * Math.sin(t * 16);
      const horizontal = dir[0] === 0;
      const grad = horizontal
        ? ctx.createLinearGradient(0, dir[1] > 0 ? H : 0, 0, dir[1] > 0 ? H - 130 : 130)
        : ctx.createLinearGradient(dir[0] > 0 ? W : 0, 0, dir[0] > 0 ? W - 130 : 130, 0);
      grad.addColorStop(0, rgba('#ffe14d', 0.5 * blink * level));
      grad.addColorStop(1, rgba('#ffe14d', 0));
      ctx.fillStyle = grad;
      if (horizontal) ctx.fillRect(0, dir[1] > 0 ? H - 130 : 0, W, 130);
      else ctx.fillRect(dir[0] > 0 ? W - 130 : 0, 0, 130, H);
      chevrons(ctx, W, H, dir, t, 0.9 * level, '#ffe14d');
    } else {
      chevrons(ctx, W, H, dir, t, 0.5 * level, '#ffe14d');
      if (state === 'press') {
        // 짓눌린 쪽 가장자리가 붉게 달아오른다
        const horizontal = dir[0] === 0;
        const grad = horizontal
          ? ctx.createLinearGradient(0, dir[1] > 0 ? H : 0, 0, dir[1] > 0 ? H - 70 : 70)
          : ctx.createLinearGradient(dir[0] > 0 ? W : 0, 0, dir[0] > 0 ? W - 70 : 70, 0);
        grad.addColorStop(0, rgba('#ff5a3d', 0.35 * level));
        grad.addColorStop(1, rgba('#ff5a3d', 0));
        ctx.fillStyle = grad;
        if (horizontal) ctx.fillRect(0, dir[1] > 0 ? H - 70 : 0, W, 70);
        else ctx.fillRect(dir[0] > 0 ? W - 70 : 0, 0, 70, H);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    // 이름표
    const label = `중력 ${NAME[side]}${state === 'warn' ? ' · 곧' : ''}`;
    ctx.globalAlpha = level;
    ctx.fillStyle = 'rgba(20,12,0,0.82)';
    ctx.fillRect(W / 2 - 78, 70, 156, 28);
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 1;
    ctx.strokeRect(W / 2 - 78, 70, 156, 28);
    ctx.font = `800 14px ${FONT_UI}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff3b0';
    ctx.fillText(label, W / 2 - 10, 85);
    ctx.save();
    ctx.translate(W / 2 + 54, 84);
    ctx.rotate(Math.atan2(dir[1], dir[0]));
    ctx.beginPath();
    ctx.moveTo(-10, -4); ctx.lineTo(2, -4); ctx.lineTo(2, -9); ctx.lineTo(12, 0); ctx.lineTo(2, 9); ctx.lineTo(2, 4); ctx.lineTo(-10, 4);
    ctx.closePath();
    ctx.fillStyle = '#ffe14d';
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  return { drawGravity };
}
