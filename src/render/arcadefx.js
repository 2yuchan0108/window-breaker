// 스테이지 5 효과: HI-SCORE 조이스틱의 쏠림 표시(미끄러지는 쪽 가장자리의 화살표 띠와 이름표).
import { clamp } from '../core/shared.js';
import { rgba, FONT_UI } from './util.js';

const COLOR = '#ff9ec8';
const EDGE = 130;   // 가장자리 띠의 두께(px)
const CHEVRONS = 9; // 한 줄에 흐르는 꺾쇠 수
const LEVEL_RATE = 8; // 표시가 켜지고 꺼지는 속도(1/s)

export function createArcadeFx() {
  let level = 0;
  let dir = 1;

  // 미끄러지는 쪽을 향해 꺾쇠가 줄지어 흐른다
  function chevrons(ctx, W, H, t, alpha) {
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < CHEVRONS; i++) {
      const y = ((i + 0.5) / CHEVRONS) * H;
      for (let k = 0; k < 3; k++) {
        const flow = (((t * 1.4 + k / 3) % 1) + 1) % 1; // 0 안쪽 → 1 가장자리
        const x = dir > 0 ? W - 80 + (0.12 + flow * 0.88) * 70 : 80 - (0.12 + flow * 0.88) * 70;
        ctx.strokeStyle = rgba(COLOR, alpha * Math.sin(flow * Math.PI));
        ctx.beginPath();
        ctx.moveTo(x - dir * 9, y - 12); ctx.lineTo(x, y); ctx.lineTo(x - dir * 9, y + 12);
        ctx.stroke();
      }
    }
  }

  function drawStick(ctx, world, view, W, H, t, dt = 0) {
    const s = world.boss?.data?.stick;
    if (s) dir = s.side === 'right' ? 1 : -1;
    level = clamp(level + ((s ? 1 : 0) - level) * Math.min(1, dt * LEVEL_RATE), 0, 1);
    if (level < 0.02) return;
    const warn = (s?.state ?? 'pull') === 'warn';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const edge = dir > 0 ? W : 0;
    const grad = ctx.createLinearGradient(edge, 0, edge - dir * EDGE, 0);
    grad.addColorStop(0, rgba(COLOR, (warn ? 0.5 * (0.45 + 0.4 * Math.sin(t * 16)) : 0.3) * level));
    grad.addColorStop(1, rgba(COLOR, 0));
    ctx.fillStyle = grad;
    ctx.fillRect(dir > 0 ? W - EDGE : 0, 0, EDGE, H);
    chevrons(ctx, W, H, t, (warn ? 0.9 : 0.5) * level);
    ctx.globalCompositeOperation = 'source-over';
    // 이름표
    ctx.globalAlpha = level;
    ctx.fillStyle = 'rgba(24,6,16,0.82)';
    ctx.fillRect(W / 2 - 78, 70, 156, 28);
    ctx.strokeStyle = COLOR;
    ctx.lineWidth = 1;
    ctx.strokeRect(W / 2 - 78, 70, 156, 28);
    ctx.font = `800 14px ${FONT_UI}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe3f0';
    ctx.fillText(`스틱 ${dir > 0 ? '오른쪽' : '왼쪽'}${warn ? ' · 곧' : ''}`, W / 2 - 10, 85);
    ctx.save();
    ctx.translate(W / 2 + 54, 84);
    ctx.scale(dir, 1);
    ctx.beginPath();
    ctx.moveTo(-10, -4); ctx.lineTo(2, -4); ctx.lineTo(2, -9); ctx.lineTo(12, 0); ctx.lineTo(2, 9); ctx.lineTo(2, 4); ctx.lineTo(-10, 4);
    ctx.closePath();
    ctx.fillStyle = COLOR;
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  return { drawStick };
}
