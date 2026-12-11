// 구역 이동 연출(통로를 빨려 들어감)과 약한 화면 글리치.
// 광과민 배려: 어두운 색으로만 덮고, 글리치는 느리고 작게, 연달아 일어나지 않는다.
import { TAU, clamp, createRng } from '../core/shared.js';
import { rgba, mix, polyPath, fitText, FONT_MONO } from './util.js';

const WARP = 1.5;
const GLITCH = 0.55;
const GLITCH_GAP = 1.6;

const PATHS = { terminal: '/home/terminal', virus: '/sector/virus', network: '/sector/network', hardware: '/sector/hardware', database: '/sector/database' };

export function createTransition() {
  const rng = createRng(31);
  let warp = null;
  let zone;
  let color = '#2bff84';
  let glitchLeft = 0;
  let cooldown = 0;
  let slices = [];
  const streaks = Array.from({ length: 56 }, () => ({ a: rng.range(0, TAU), r: rng.range(0.1, 1), l: rng.range(0.05, 0.22) }));

  function reset() {
    warp = null;
    zone = undefined;
    glitchLeft = cooldown = 0;
    color = '#2bff84';
  }

  function glitch(strength = 1) {
    if (cooldown > 0) return;
    cooldown = GLITCH_GAP;
    glitchLeft = GLITCH;
    slices = Array.from({ length: 4 }, () => ({
      y: rng.range(0.05, 0.9), h: rng.range(0.015, 0.06), dx: rng.sign() * rng.range(4, 12) * strength
    }));
  }

  function update(dt, world) {
    cooldown = Math.max(0, cooldown - dt);
    glitchLeft = Math.max(0, glitchLeft - dt);
    if (warp) {
      warp.age += dt;
      if (warp.age >= WARP) warp = null;
    }
    // 지금 서 있는 포탈의 색을 기억해 두었다가 이동할 때 쓴다
    const p = world.player;
    for (const o of world.portals ?? []) {
      if (!o.locked && !o.cleared && Math.hypot(p.x - o.x, p.y - o.y) < (o.r ?? 70) * 1.3) color = o.color ?? color;
    }
    if (world.zone !== zone) {
      const entering = world.zone;
      if (entering) {
        warp = { age: 0, color: entering === 'terminal' ? '#2bff84' : color, text: PATHS[entering] ?? entering };
      }
      zone = entering;
    }
  }

  // 배경 속도 배율
  const speed = () => (warp ? 1 + 5 * Math.pow(1 - warp.age / WARP, 2) : 1);

  // 월드 위, HUD 아래
  function draw(ctx, canvas, dpr, W, H, allowGlitch) {
    if (allowGlitch && glitchLeft > 0) {
      const k = Math.sin((glitchLeft / GLITCH) * Math.PI);
      ctx.globalAlpha = 0.7 * k;
      for (const s of slices) {
        const y = Math.floor(s.y * H);
        const h = Math.max(4, Math.floor(s.h * H));
        ctx.drawImage(canvas, 0, y * dpr, canvas.width, h * dpr, s.dx * k, y, W, h);
        ctx.fillStyle = s.dx > 0 ? 'rgba(255,62,165,0.16)' : 'rgba(53,215,255,0.16)';
        ctx.fillRect(0, y, W, 1.5);
      }
      ctx.globalAlpha = 1;
    }
    if (!warp) return;
    const u = warp.age / WARP;
    const cover = Math.min(1, warp.age / 0.18) * Math.pow(1 - u, 1.4);
    const cx = W / 2;
    const cy = H / 2;
    const max = Math.hypot(W, H) * 0.62;
    ctx.fillStyle = rgba(mix('#010503', warp.color, 0.1), 0.88 * cover);
    ctx.fillRect(0, 0, W, H);
    // 바깥으로 밀려나는 통로 고리
    ctx.lineJoin = 'round';
    for (let i = 0; i < 9; i++) {
      const k = ((i / 9 + warp.age * 0.9) % 1) ** 2;
      ctx.strokeStyle = rgba(warp.color, 0.55 * cover * k);
      ctx.lineWidth = 1 + k * 7;
      polyPath(ctx, 8, 14 + k * max, Math.PI / 8 + i * 0.06, cx, cy);
      ctx.stroke();
    }
    ctx.strokeStyle = rgba(mix(warp.color, '#ffffff', 0.5), 0.45 * cover);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const s of streaks) {
      const r = ((s.r + warp.age * 0.8) % 1) * max;
      ctx.moveTo(cx + Math.cos(s.a) * r, cy + Math.sin(s.a) * r);
      ctx.lineTo(cx + Math.cos(s.a) * (r + s.l * r), cy + Math.sin(s.a) * (r + s.l * r));
    }
    ctx.stroke();
    ctx.globalAlpha = clamp(cover * 1.6, 0, 1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#eafff2';
    const typed = `> cd ${warp.text}`.slice(0, Math.floor(warp.age * 34));
    fitText(ctx, `${typed}_`, cx, H * 0.7, W - 60, 18, 700, FONT_MONO);
    ctx.globalAlpha = 1;
  }

  return { reset, update, glitch, speed, draw };
}
