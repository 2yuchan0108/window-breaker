// 화면 연출: 흔들림, 플래시, 배너(스테이지/WARNING/스펠), 피격 비네트와 창 테두리 균열
import { TAU, clamp, createRng } from '../core/shared.js';
import { rgba, fitText, FONT_UI, FONT_MONO } from './util.js';

const MAX_CRACKS = 9;
const ease = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);

export function createOverlay() {
  const rng = createRng(4242);
  let shakes = [];
  let flash = null;
  let banners = {};
  let cracks = [];
  let hurt = 0;
  let lastHp = null;
  let time = 0;
  let deadTime = 0;

  function reset() {
    shakes = [];
    flash = null;
    banners = {};
    cracks = [];
    hurt = 0;
    lastHp = null;
    deadTime = 0;
  }

  function shake({ power = 6, duration = 0.2 } = {}) {
    if (shakes.length > 8) shakes.shift();
    shakes.push({ power: Math.min(18, power), duration, left: duration });
  }

  function addFlash({ color = '#ffffff', duration = 0.25 } = {}) {
    // 광과민 배려: 최대 밝기를 낮추고, 이미 번쩍이는 중이면 다시 올리지 않는다
    if (flash && flash.left > 0 && time - flash.at < 0.5) return;
    const d = clamp(duration, 0.15, 1.2);
    flash = { color, duration: d, left: d, at: time };
  }

  function banner({ title = '', subtitle = '', duration = 2.5, style = 'stage' } = {}) {
    banners[style] = { title: String(title), subtitle: String(subtitle ?? ''), duration, age: 0, style };
  }

  function makeCrack(side) {
    const u = rng.range(0.06, 0.94);
    const segs = [];
    // 로컬 좌표: +y 가 화면 안쪽
    const walk = (x, y, ang, len, width, depth) => {
      const steps = 3 + Math.floor(rng() * 3);
      for (let i = 0; i < steps; i++) {
        const a = ang + rng.range(-0.7, 0.7);
        const l = (len / steps) * rng.range(0.7, 1.3);
        const nx = x + Math.cos(a) * l;
        const ny = y + Math.sin(a) * l;
        segs.push([x, y, nx, ny, width * (1 - i / (steps + 1))]);
        x = nx;
        y = ny;
        if (depth > 0 && rng() < 0.45) walk(x, y, a + rng.sign() * rng.range(0.6, 1.2), len * 0.45, width * 0.6, depth - 1);
      }
    };
    const n = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < n; i++) {
      walk(0, 0, Math.PI / 2 + rng.range(-1.1, 1.1), rng.range(45, 120), rng.range(1.8, 3), 2);
    }
    return { side, u, segs, age: 0 };
  }

  function update(dt, world) {
    time += dt;
    for (const s of shakes) s.left -= dt;
    shakes = shakes.filter((s) => s.left > 0);
    if (flash) flash.left -= dt;
    for (const k of Object.keys(banners)) {
      banners[k].age += dt;
      if (banners[k].age >= banners[k].duration) delete banners[k];
    }
    hurt = Math.max(0, hurt - dt * 1.4);
    for (const c of cracks) c.age += dt;

    const p = world?.player;
    if (!p) return;
    const hp = p.hp ?? 0;
    if (lastHp !== null && hp < lastHp) {
      hurt = 1;
      const nearest = Math.abs(p.x) > Math.abs(p.y) ? (p.x < 0 ? 3 : 1) : (p.y < 0 ? 0 : 2);
      cracks.push(makeCrack(nearest), makeCrack(rng.int(0, 3)));
      while (cracks.length > MAX_CRACKS) cracks.shift();
    } else if (lastHp !== null && hp > lastHp) {
      cracks.splice(0, 2); // 회복하면 균열도 메워진다
    }
    lastHp = hp;
    if (world.state === 'gameover') {
      deadTime += dt;
      if (deadTime < 0.5 && cracks.length < 18) cracks.push(makeCrack(cracks.length % 4));
    }
  }

  const offset = { x: 0, y: 0 };
  function shakeOffset(enabled) {
    let p = 0;
    if (enabled) for (const s of shakes) p = Math.max(p, s.power * (s.left / s.duration));
    offset.x = p ? rng.range(-p, p) : 0;
    offset.y = p ? rng.range(-p, p) : 0;
    return offset;
  }

  function vignette(ctx, w, h, color, alpha) {
    if (alpha <= 0.005) return;
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.hypot(w, h) * 0.56);
    g.addColorStop(0, rgba(color, 0));
    g.addColorStop(1, rgba(color, alpha));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // 월드 위, HUD 아래
  function drawScreen(ctx, world, w, h) {
    const p = world?.player;
    if (p) {
      if ((p.overdriveTime ?? 0) > 0) vignette(ctx, w, h, '#ffb02e', 0.16);
      const low = p.hp <= 1 && (p.maxHp ?? 0) > 1 && p.alive !== false;
      vignette(ctx, w, h, '#ff1f4e', Math.max(hurt * 0.45, low ? 0.2 + Math.sin(time * 3.2) * 0.07 : 0));
    }
    if (flash && flash.left > 0) {
      const k = flash.left / flash.duration;
      ctx.fillStyle = rgba(flash.color, 0.22 * k * k);
      ctx.fillRect(0, 0, w, h);
    }
  }

  function drawCracks(ctx, w, h) {
    if (!cracks.length) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (const c of cracks) {
      ctx.save();
      if (c.side === 0) ctx.translate(c.u * w, 0);
      else if (c.side === 1) { ctx.translate(w, c.u * h); ctx.rotate(Math.PI / 2); }
      else if (c.side === 2) { ctx.translate(c.u * w, h); ctx.rotate(Math.PI); }
      else { ctx.translate(0, c.u * h); ctx.rotate(-Math.PI / 2); }
      const alpha = Math.max(0.38, 1 - c.age * 0.2);
      const grow = ease(c.age * 8);
      ctx.scale(grow, grow);
      for (const [x1, y1, x2, y2, width] of c.segs) {
        ctx.strokeStyle = `rgba(0,0,0,${alpha * 0.7})`;
        ctx.lineWidth = width + 1.6;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.strokeStyle = `rgba(215,240,255,${alpha})`;
        ctx.lineWidth = width * 0.6;
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  const alphaOf = (b) => Math.min(1, b.age / 0.3, (b.duration - b.age) / 0.4);

  function drawStage(ctx, b, w, h) {
    const a = clamp(alphaOf(b), 0, 1);
    const y = h * 0.34;
    const open = ease(b.age / 0.5);
    ctx.globalAlpha = a;
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(3,8,20,0)');
    grad.addColorStop(0.5, 'rgba(3,8,20,0.72)');
    grad.addColorStop(1, 'rgba(3,8,20,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y - 46 * open, w, 92 * open);
    ctx.fillStyle = '#6ff4ff';
    const lw = Math.min(w * 0.7, 620) * open;
    ctx.fillRect(w / 2 - lw / 2, y - 46 * open, lw, 1.5);
    ctx.fillRect(w / 2 - lw / 2, y + 46 * open, lw, 1.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = `${Math.round(3 + (1 - open) * 14)}px`;
    ctx.fillStyle = '#ffffff';
    fitText(ctx, b.title, w / 2, y - (b.subtitle ? 10 : 0), w - 60, Math.min(42, w * 0.055), 800);
    ctx.letterSpacing = '1px';
    ctx.fillStyle = '#a9dcea';
    if (b.subtitle) fitText(ctx, b.subtitle, w / 2, y + 26, w - 60, 17, 500);
    ctx.letterSpacing = '0px';
    ctx.globalAlpha = 1;
  }

  function stripes(ctx, y, w, height, dir) {
    ctx.save();
    ctx.beginPath(); ctx.rect(0, y, w, height); ctx.clip();
    ctx.fillStyle = 'rgba(30,4,10,0.85)';
    ctx.fillRect(0, y, w, height);
    ctx.fillStyle = '#ff3b5c';
    const off = ((time * 46 * dir) % 36 + 36) % 36;
    for (let x = -72 + off; x < w + 36; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, y + height); ctx.lineTo(x + height, y);
      ctx.lineTo(x + height + 16, y); ctx.lineTo(x + 16, y + height);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawWarning(ctx, b, w, h) {
    const a = clamp(alphaOf(b), 0, 1);
    const y = h * 0.36;
    const open = ease(b.age / 0.35);
    const half = 58 * open;
    ctx.globalAlpha = a * 0.95;
    ctx.fillStyle = 'rgba(48,3,14,0.62)';
    ctx.fillRect(0, y - half, w, half * 2);
    stripes(ctx, y - half - 12, w, 12, 1);
    stripes(ctx, y + half, w, 12, -1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = '12px';
    // 천천히 맥동 (초당 1회 남짓, 완전히 꺼지지 않는다)
    ctx.globalAlpha = a * (0.78 + Math.sin(time * 7) * 0.2);
    ctx.fillStyle = '#ff5873';
    fitText(ctx, 'WARNING', w / 2 + 6, y - 22, w - 40, 38, 900);
    ctx.globalAlpha = a;
    ctx.letterSpacing = '2px';
    ctx.fillStyle = '#ffffff';
    if (b.title && b.title.toUpperCase() !== 'WARNING') fitText(ctx, b.title, w / 2, y + 15, w - 50, 22, 800);
    ctx.fillStyle = '#ffb9c4';
    if (b.subtitle) fitText(ctx, b.subtitle, w / 2, y + 40, w - 50, 14, 500);
    ctx.letterSpacing = '0px';
    ctx.globalAlpha = 1;
  }

  function drawSpell(ctx, b, w) {
    const a = clamp(alphaOf(b), 0, 1);
    const slide = ease(b.age / 0.45);
    const width = Math.min(360, w * 0.62);
    const x = w - width * slide;
    const y = 132;
    ctx.globalAlpha = a * 0.95;
    const grad = ctx.createLinearGradient(x, 0, x + width, 0);
    grad.addColorStop(0, 'rgba(90,20,90,0)');
    grad.addColorStop(0.25, 'rgba(70,14,70,0.78)');
    grad.addColorStop(1, 'rgba(30,6,40,0.9)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, width, b.subtitle ? 44 : 30);
    ctx.fillStyle = '#ff8fd2';
    ctx.fillRect(x + width * 0.15, y + (b.subtitle ? 44 : 30), width, 2);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    fitText(ctx, b.title, x + width - 14, y + 15, width - 40, 18, 800);
    ctx.fillStyle = '#f4b6dd';
    if (b.subtitle) fitText(ctx, b.subtitle, x + width - 14, y + 33, width - 40, 11, 500, FONT_MONO);
    ctx.globalAlpha = 1;
  }

  function drawBanners(ctx, w, h) {
    if (banners.stage) drawStage(ctx, banners.stage, w, h);
    if (banners.spell) drawSpell(ctx, banners.spell, w);
    if (banners.warning) drawWarning(ctx, banners.warning, w, h);
  }

  return { reset, shake, flash: addFlash, banner, update, shakeOffset, drawScreen, drawCracks, drawBanners };
}
