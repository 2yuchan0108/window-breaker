// 하드웨어 구역의 연출: 과열 게이지, 바람, 손전등 어둠.
// 광과민 배려: 어둠과 경고는 서서히 바뀌고 깜빡이지 않는다.
import { TAU, clamp, lerp, project, createRng } from '../core/shared.js';
import { rgba, makeCanvas, pathPoints, FONT_UI, FONT_MONO } from './util.js';

const DARK_RATE = 1.4; // 어둠이 1초에 바뀔 수 있는 최대 양
const LIGHT_R = 165;   // 손전등 반경
const SHIP_R = 105;

export function createHwFx() {
  const rng = createRng(808);
  const streaks = Array.from({ length: 46 }, () => ({ u: rng(), v: rng(), len: rng.range(26, 80), speed: rng.range(0.8, 1.3) }));
  let dark = 0;
  let wind = 0;
  let dirX = 1;
  let dirY = 0;
  let force = 0;
  let travel = 0;
  let soon = 0; // 곧 불 바람의 예고
  let soonX = 1;
  let soonY = 0;
  let mask = null;

  function reset() {
    dark = wind = travel = soon = 0;
  }

  function update(dt, world) {
    const goal = clamp(world.darkness ?? 0, 0, 1);
    dark += clamp(goal - dark, -DARK_RATE * dt, DARK_RATE * dt);
    const w = world.wind;
    const mag = w ? Math.hypot(w.x ?? 0, w.y ?? 0) : 0;
    if (mag > 1) {
      dirX = w.x / mag;
      dirY = w.y / mag;
      force = mag;
    }
    wind = lerp(wind, mag > 1 ? 1 : 0, Math.min(1, dt * 5));
    travel += dt * (140 + force * 3);

    // 자리를 잡은 팬은 바람을 일으키기 전에 잠깐 뜸을 들인다 (data.warn 이 줄어드는 동안)
    const fan = (world.enemies ?? []).find((e) => e.type === 'fan' && !e.dead && !e.data?.blowing && e.data?.warn > 0 && e.data.warn < 1.19);
    if (fan) {
      const m = Math.hypot(fan.data.wx ?? 0, fan.data.wy ?? 0) || 1;
      soonX = (fan.data.wx ?? 0) / m;
      soonY = (fan.data.wy ?? 0) / m;
    }
    soon = lerp(soon, fan ? 1 : 0, Math.min(1, dt * 8));
  }

  // 게임 장면 위: 바람 줄기 (장면과 같은 좌표라 화면이 기울면 함께 기운다)
  // 예고: 불어올 방향으로 흐르는 큰 화살표 줄
  function drawComing(ctx, W, H) {
    if (soon <= 0.02) return;
    const nx = -soonY;
    const ny = soonX;
    ctx.strokeStyle = rgba('#aee9ff', 0.45 * soon);
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const shift = (travel * 0.5) % 90;
    for (const row of [-0.28, 0.28]) {
      for (let i = -3; i <= 3; i++) {
        const along = i * 90 + shift - 45;
        const x = W / 2 + soonX * along + nx * row * H;
        const y = H / 2 + soonY * along + ny * row * H;
        ctx.moveTo(x - soonX * 14 + nx * 18, y - soonY * 14 + ny * 18);
        ctx.lineTo(x, y);
        ctx.lineTo(x - soonX * 14 - nx * 18, y - soonY * 14 - ny * 18);
      }
    }
    ctx.stroke();
  }

  function drawWind(ctx, world, view, W, H) {
    drawComing(ctx, W, H);
    if (wind <= 0.02) return;
    const span = Math.hypot(W, H);
    const nx = -dirY;
    const ny = dirX;
    ctx.lineCap = 'round';
    ctx.lineWidth = 2;
    ctx.strokeStyle = rgba('#d8f6ff', 0.26 * wind);
    ctx.beginPath();
    for (const s of streaks) {
      const along = ((s.u * span + travel * s.speed) % span) - span / 2;
      const across = (s.v - 0.5) * span;
      const x = W / 2 + dirX * along + nx * across;
      const y = H / 2 + dirY * along + ny * across;
      ctx.moveTo(x, y);
      ctx.lineTo(x + dirX * s.len, y + dirY * s.len);
    }
    ctx.stroke();
    // 기체를 미는 방향
    const p = world.player;
    if (!p || p.alive === false) return;
    const q = project(p.x, p.y, 0, view);
    ctx.strokeStyle = rgba('#aee9ff', 0.85 * wind);
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const d = 52 + i * 13 + ((travel * 0.12) % 13);
      const x = q.x + dirX * d;
      const y = q.y + dirY * d;
      ctx.moveTo(x - dirX * 7 + nx * 10, y - dirY * 7 + ny * 10);
      ctx.lineTo(x, y);
      ctx.lineTo(x - dirX * 7 - nx * 10, y - dirY * 7 - ny * 10);
    }
    ctx.stroke();
  }

  // HUD: 상단 가운데에 큰 화살표
  function drawWindChip(ctx, area, tilt) {
    const level = Math.max(wind, soon);
    if (level <= 0.02) return;
    const coming = soon > wind;
    const x = area.x + area.w / 2;
    const y = 36;
    ctx.globalAlpha = level;
    ctx.fillStyle = 'rgba(6,16,28,0.85)';
    ctx.fillRect(x - 58, y, 116, 30);
    ctx.strokeStyle = '#7fd6f0';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 58, y, 116, 30);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `800 13px ${FONT_UI}`;
    ctx.fillStyle = '#e8fbff';
    ctx.fillText(coming ? '곧 바람' : '바람', x - (coming ? 52 : 46), y + 16);
    ctx.save();
    ctx.translate(x + 24, y + 15);
    ctx.rotate((coming ? Math.atan2(soonY, soonX) : Math.atan2(dirY, dirX)) + tilt);
    pathPoints(ctx, [-24, -4, 4, -4, 4, -11, 22, 0, 4, 11, 4, 4, -24, 4]);
    ctx.fillStyle = '#aee9ff';
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // 손전등: light = 화면 좌표의 [x, y, 반경] 목록
  function drawDarkness(ctx, W, H, lights) {
    if (dark <= 0.01) return false;
    const scale = 0.5;
    const w = Math.max(1, Math.round(W * scale));
    const h = Math.max(1, Math.round(H * scale));
    mask ??= makeCanvas(w, h);
    if (mask.width !== w || mask.height !== h) {
      mask.width = w;
      mask.height = h;
    }
    const g = mask.getContext('2d');
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, h);
    g.fillStyle = `rgba(0,0,4,${0.97 * dark})`;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-out';
    for (const [x, y, r] of lights) {
      const grad = g.createRadialGradient(x * scale, y * scale, 0, x * scale, y * scale, r * scale);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.62, 'rgba(0,0,0,0.92)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    }
    ctx.drawImage(mask, 0, 0, W, H);
    return true;
  }

  // 과열 게이지: 조준점을 두르는 호. at = 화면 좌표
  function drawHeat(ctx, world, at, W) {
    const p = world.player;
    if (!world.heatEnabled || !p || p.alive === false) return;
    const heat = clamp(p.heat ?? 0, 0, 1);
    const jam = p.overheat ?? 0;
    const color = jam > 0 ? '#ff4d5e' : heat > 0.75 ? '#ff8a3d' : heat > 0.45 ? '#ffd45e' : '#7dffb0';
    const start = Math.PI * 0.75;
    const sweep = Math.PI * 1.5;
    const r = 27;
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.beginPath(); ctx.arc(at.x, at.y, r, start, start + sweep); ctx.stroke();
    if (heat > 0.01) {
      ctx.lineWidth = 4;
      ctx.strokeStyle = color;
      ctx.beginPath(); ctx.arc(at.x, at.y, r, start, start + sweep * heat); ctx.stroke();
    }
    // 과열 직전 눈금
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    const mark = start + sweep * 0.75;
    ctx.beginPath();
    ctx.moveTo(at.x + Math.cos(mark) * (r - 4), at.y + Math.sin(mark) * (r - 4));
    ctx.lineTo(at.x + Math.cos(mark) * (r + 4), at.y + Math.sin(mark) * (r + 4));
    ctx.stroke();

    const text = jam > 0 ? `과열! ${jam.toFixed(1)}초` : heat > 0.75 ? '곧 과열 · 끊어 쏘기' : '';
    if (!text) return;
    const x = clamp(at.x, 74, W - 74);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${jam > 0 ? 15 : 12}px ${FONT_UI}`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(text, x, at.y + r + 15);
    ctx.fillStyle = jam > 0 ? '#ff8a94' : '#ffd0a0';
    ctx.fillText(text, x, at.y + r + 15);
  }

  // HUD: 오른쪽 아래 패널 위의 온도 막대
  function drawHeatBar(ctx, world, W, H) {
    const p = world.player;
    if (!world.heatEnabled || !p) return;
    const w = W < 720 ? 160 : 208;
    const x = W - 12 - w;
    const y = H - 94;
    const heat = clamp(p.heat ?? 0, 0, 1);
    const jam = (p.overheat ?? 0) > 0;
    ctx.fillStyle = 'rgba(4,8,20,0.7)';
    ctx.fillRect(x, y, w, 20);
    ctx.strokeStyle = jam ? 'rgba(255,77,94,0.8)' : 'rgba(255,170,90,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, 20);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 10px ${FONT_UI}`;
    ctx.fillStyle = jam ? '#ff8a94' : '#ffc79a';
    ctx.fillText(jam ? '과열' : 'HEAT', x + 8, y + 11);
    const bx = x + 40;
    const bw = w - 50;
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(bx, y + 6, bw, 8);
    ctx.fillStyle = jam ? '#ff4d5e' : heat > 0.75 ? '#ff8a3d' : '#ffd45e';
    ctx.fillRect(bx, y + 6, bw * heat, 8);
    if (world.player.overdriveTime > 0) {
      ctx.textAlign = 'right';
      ctx.font = `700 9px ${FONT_MONO}`;
      ctx.fillStyle = '#9ff4ff';
      ctx.fillText('OD: 발열 없음', x + w - 12, y + 11);
    }
  }

  return { reset, update, drawWind, drawWindChip, drawDarkness, drawHeat, drawHeatBar, get darkness() { return dark; }, LIGHT_R, SHIP_R };
}
