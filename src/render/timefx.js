// 시간 이상 연출: LAG(전체 감속), 버퍼링(탄 정지), 되감기.
// 광과민 배려: 서서히 나타나고 사라지며, 깜빡임 없이 천천히 움직인다.
import { TAU, clamp, lerp, project } from '../core/shared.js';
import { rgba, FONT_UI, FONT_MONO } from './util.js';

export function createTimeFx() {
  let lag = 0;
  let buffering = 0;
  let rewind = 0;
  let scale = 0.5;
  let time = 0;

  function reset() {
    lag = buffering = rewind = time = 0;
  }

  function update(dt, world) {
    time += dt;
    const k = Math.min(1, dt * 9);
    const slow = world.timeScale ?? 1;
    const flow = world.bulletTime ?? 1;
    const playing = world.state !== 'gameover' && world.state !== 'clear';
    if (slow < 0.99) scale = slow;
    lag = lerp(lag, playing && slow < 0.99 ? 1 : 0, k);
    buffering = lerp(buffering, playing && flow === 0 ? 1 : 0, k);
    rewind = lerp(rewind, playing && flow < 0 ? 1 : 0, k);
  }

  function spinner(ctx, x, y, r, color, alpha) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      const lit = (((i / 10 - time * 0.8) % 1) + 1) % 1;
      ctx.fillStyle = rgba(color, alpha * (0.15 + lit * 0.8));
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.17, 0, TAU);
      ctx.fill();
    }
  }

  // 버퍼링으로 멈춘 기체: 둘레에 로딩 고리
  function drawFrozen(ctx, world, view) {
    const p = world.player;
    if (!p?.frozen || p.alive === false) return;
    const q = project(p.x, p.y, 0, view);
    spinner(ctx, q.x, q.y, 40, '#ffffff', 1);
    label(ctx, '멈춤', q.x, q.y + 62, '#ffffff', 1);
  }

  // 월드 위, HUD 아래
  function drawScreen(ctx, world, W, H, area) {
    if (lag > 0.02) {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.55);
      g.addColorStop(0, 'rgba(90,120,160,0)');
      g.addColorStop(1, `rgba(90,130,180,${0.3 * lag})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    const cx = area.x + area.w / 2;
    const cy = area.y + area.h * 0.42;
    if (buffering > 0.02) {
      ctx.fillStyle = `rgba(4,6,16,${0.22 * buffering})`;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = `rgba(4,6,16,${0.55 * buffering})`;
      ctx.beginPath(); ctx.arc(cx, cy, 38, 0, TAU); ctx.fill();
      spinner(ctx, cx, cy, 24, '#ffffff', buffering);
      label(ctx, '버퍼링 중…', cx, cy + 56, '#ffffff', buffering);
    }
    if (rewind > 0.02) {
      ctx.fillStyle = `rgba(60,30,100,${0.17 * rewind})`;
      ctx.fillRect(0, 0, W, H);
      // 천천히 올라가는 옅은 띠
      ctx.fillStyle = `rgba(210,200,255,${0.055 * rewind})`;
      for (let i = 0; i < 5; i++) {
        const y = H - ((time * 90 + (i * H) / 5) % H);
        ctx.fillRect(0, y, W, 5 + (i % 3) * 4);
      }
      ctx.fillStyle = rgba('#e6dcff', 0.8 * rewind);
      for (let i = 0; i < 3; i++) {
        const x = cx + (i - 1) * 30 - ((time * 24) % 30) + 15;
        ctx.globalAlpha = i === 0 ? 0.55 : i === 2 ? 0.75 : 1;
        ctx.beginPath();
        ctx.moveTo(x - 13, cy);
        ctx.lineTo(x + 11, cy - 16);
        ctx.lineTo(x + 11, cy + 16);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      label(ctx, '되감기', cx, cy + 40, '#e6dcff', rewind);
    }
  }

  function label(ctx, text, x, y, color, alpha) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 17px ${FONT_UI}`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = `rgba(0,0,0,${0.8 * alpha})`;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = rgba(color, alpha);
    ctx.fillText(text, x, y);
  }

  // HUD 와 함께: 상단 가운데의 LAG 표시
  function drawChip(ctx, world, area) {
    if (lag <= 0.02) return;
    const worms = (world.enemies ?? []).filter((e) => e.type === 'worm' && !e.dead).length;
    const x = area.x + area.w / 2;
    const y = 36;
    ctx.globalAlpha = lag;
    ctx.fillStyle = 'rgba(6,10,24,0.85)';
    ctx.fillRect(x - 62, y, 124, worms ? 38 : 24);
    ctx.strokeStyle = '#8fb8e8';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 62, y, 124, worms ? 38 : 24);
    spinner(ctx, x - 46, y + 12, 7, '#bfe0ff', 1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 13px ${FONT_MONO}`;
    ctx.fillStyle = '#e4f2ff';
    ctx.fillText(`LAG ×${scale.toFixed(1)}`, x + 8, y + 13);
    if (worms) {
      ctx.font = `700 10px ${FONT_UI}`;
      ctx.fillStyle = '#d6ff7a';
      ctx.fillText(`웜 ${worms}마디를 없애라`, x, y + 29);
    }
    ctx.globalAlpha = 1;
  }

  // 배경/파티클이 흐르는 빠르기
  const flowSpeed = (world) => clamp(world.timeScale ?? 1, 0.1, 1);
  const still = () => 1 - Math.max(buffering, rewind) * 0.9;

  return { reset, update, drawFrozen, drawScreen, drawChip, flowSpeed, still };
}
