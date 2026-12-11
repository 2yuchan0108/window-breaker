// 뒤에서 본 플레이어 기체, 조준선/레티클, 판정점
import { VIEW, TAU, clamp, lerp, project } from '../core/shared.js';
import { pathPoints, rgba, polyPath } from './util.js';
import { drawGlow } from './sprites.js';
import { padlock } from './spritekit.js';

const SHOT_R = 14; // 조준 정렬 판정에 쓰는 대략적인 샷 반경

export function findTarget(world) {
  const p = world.player;
  if (!p) return null;
  // 모습을 감춘 적은 레티클로도 위치를 알려 주지 않는다
  if (world.aim) return world.aim.target && !world.aim.target.dead && !world.aim.target.hidden ? world.aim.target : null;
  let best = null;
  for (const e of world.enemies ?? []) {
    if (e.dead || e.hidden || !(e.z > 10)) continue;
    if (Math.hypot(e.x - p.x, e.y - p.y) < (e.r ?? 24) + SHOT_R && (!best || e.z < best.z)) best = e;
  }
  return best;
}

export function createPlayerView() {
  let bank = 0;
  let pitch = 0;
  let lock = 0;
  let dashMax = 0;
  const trail = [];
  let trailTimer = 0;

  function reset() {
    bank = pitch = lock = dashMax = 0;
    trail.length = 0;
  }

  function update(dt, p) {
    const k = 1 - Math.exp(-dt * 12);
    bank = lerp(bank, clamp((p.vx ?? 0) / 360, -1, 1), k);
    pitch = lerp(pitch, clamp((p.vy ?? 0) / 360, -1, 1), k);
    trailTimer -= dt;
    if ((p.dashTime ?? 0) > 0 && trailTimer <= 0) {
      trail.push({ x: p.x, y: p.y, bank, pitch, life: 0.28 });
      trailTimer = 0.022;
    }
    for (const a of trail) a.life -= dt;
    while (trail.length && trail[0].life <= 0) trail.shift();
  }

  function drawAim(ctx, world, view, t, dt) {
    const p = world.player;
    if (!p || p.alive === false) return;
    const target = findTarget(world);
    lock = target ? Math.min(1, lock + dt * 8) : Math.max(0, lock - dt * 6);
    const color = target ? '#d8ff5e' : '#5ff4ff';
    const aim = world.aim;
    const endZ = aim ? aim.z : target ? target.z : VIEW.Z_FAR;
    // 조준선은 기체에서 조준점까지 이어진다 (마우스가 없으면 정면)
    const along = (z) => {
      const k = aim ? z / endZ : 0;
      return project(p.x + (aim ? (aim.x - p.x) * k : 0), p.y + (aim ? (aim.y - p.y) * k : 0), z, view);
    };

    // 깊이 방향 점선 조준선: 일정한 월드 간격이라 거리감이 읽힌다
    ctx.lineCap = 'round';
    const flow = (t * 240) % 110;
    for (let z = 60 + flow; z < endZ; z += 110) {
      const a = along(z);
      const b = along(Math.min(endZ, z + 48));
      ctx.strokeStyle = rgba(color, (target ? 0.55 : 0.3) * (1 - (z / VIEW.Z_FAR) * 0.6));
      ctx.lineWidth = Math.max(0.8, 2.6 * a.s);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // 거리 눈금 프레임
    ctx.lineWidth = 1;
    for (const z of [220, 620]) {
      if (z > endZ - 80) continue;
      const q = along(z);
      const s = 30 * q.s;
      ctx.strokeStyle = rgba(color, 0.35);
      ctx.beginPath();
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          ctx.moveTo(q.x + sx * s, q.y + sy * s * 0.5);
          ctx.lineTo(q.x + sx * s, q.y + sy * s);
          ctx.lineTo(q.x + sx * s * 0.5, q.y + sy * s);
        }
      }
      ctx.stroke();
    }

    // 적을 잡았을 때 레티클은 적 위에, 빈 곳이면 조준점에
    const held = aim?.target?.hidden ? null : aim?.target;
    const q = held ? project(held.x, held.y, held.z, view) : aim ? project(aim.x, aim.y, aim.z, view) : project(p.x, p.y, target ? target.z : 900, view);
    const r = Math.max(9, 30 * q.s);
    ctx.strokeStyle = rgba(color, target ? 0.95 : 0.6);
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.moveTo(q.x + Math.cos(a) * (r - 3), q.y + Math.sin(a) * (r - 3));
      ctx.lineTo(q.x + Math.cos(a) * (r + 7), q.y + Math.sin(a) * (r + 7));
    }
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(q.x - 1.5, q.y - 1.5, 3, 3);
  }

  // 정렬된 적을 감싸는 잠금 괄호 (적 위에 그린다)
  function drawLock(ctx, world, view) {
    const target = findTarget(world);
    if (!target || world.player.alive === false) return;
    const q = project(target.x, target.y, target.z, view);
    const r = Math.max(10, (target.r ?? 24) * q.s) * (1.35 + (1 - lock) * 0.5);
    ctx.strokeStyle = rgba('#d8ff5e', 0.45 + lock * 0.45);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        ctx.moveTo(q.x + sx * r, q.y + sy * r * 0.62);
        ctx.lineTo(q.x + sx * r, q.y + sy * r);
        ctx.lineTo(q.x + sx * r * 0.62, q.y + sy * r);
      }
    }
    ctx.stroke();
  }

  // 기체 본체 (원점 중심, 폭 약 80px)
  function hull(g, ghost, od) {
    const accent = od ? '#ffd45e' : '#4ff0ff';
    g.lineJoin = 'round';
    g.lineWidth = 1.5;
    for (const s of [-1, 1]) {
      g.save();
      g.scale(s, 1);
      pathPoints(g, [7, -6, 38, 10, 40, 17, 28, 15, 10, 12]);
      g.fillStyle = ghost ? 'rgba(90,220,255,0.55)' : '#1d3358'; g.fill();
      g.strokeStyle = accent; g.stroke();
      if (!ghost) {
        pathPoints(g, [34, 2, 39, -3, 41, 16, 36, 15]);
        g.fillStyle = '#e8518f'; g.fill();
        pathPoints(g, [11, 0, 28, 10, 13, 8]);
        g.fillStyle = '#2f5a8c'; g.fill();
        // 꼬리날개
        pathPoints(g, [9, 2, 17, -12, 20, -11, 17, 7]);
        g.fillStyle = '#3b6ea8'; g.fill();
        g.stroke();
      }
      g.restore();
    }
    pathPoints(g, [0, -30, 7, -12, 12, 8, 9, 15, -9, 15, -12, 8, -7, -12]);
    g.fillStyle = ghost ? 'rgba(140,235,255,0.65)' : '#cfe4ff'; g.fill();
    g.strokeStyle = ghost ? accent : '#52749e'; g.stroke();
    if (ghost) return;
    pathPoints(g, [0, -30, 7, -12, 12, 8, 9, 15, 0, 15]);
    g.fillStyle = 'rgba(40,70,120,0.28)'; g.fill();
    pathPoints(g, [0, -17, 4.5, -5, 0, 1, -4.5, -5]);
    g.fillStyle = accent; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(-1.2, -14, 1.6, 6);
    // 노즐
    for (const s of [-1, 1]) {
      g.fillStyle = '#10172a';
      g.beginPath(); g.ellipse(s * 7, 14, 5.2, 4, 0, 0, TAU); g.fill();
      g.strokeStyle = '#7f9ac0'; g.stroke();
    }
  }

  function transform(ctx, q, bk, pt, view) {
    ctx.translate(q.x, q.y);
    // 기수가 소실점 쪽을 살짝 향한다
    const yaw = clamp((view.cx - q.x) / 2600, -0.16, 0.16);
    ctx.rotate(bk * 0.42 + yaw);
    ctx.transform(1 - Math.abs(bk) * 0.14, 0, -yaw * 0.4, 1 - pt * 0.14, 0, 0);
  }

  function draw(ctx, world, view, t) {
    const p = world.player;
    if (!p || p.alive === false) return;
    const q = project(p.x, p.y, 0, view);
    const od = (p.overdriveTime ?? 0) > 0;
    const accent = od ? '#ffb02e' : '#35c8ff';

    for (const a of trail) {
      const g = project(a.x, a.y, 0, view);
      ctx.save();
      ctx.globalAlpha = (a.life / 0.28) * 0.5;
      transform(ctx, g, a.bank, a.pitch, view);
      hull(ctx, true, od);
      ctx.restore();
    }

    if (od) drawGlow(ctx, '#ffb02e', q.x, q.y, 70 + Math.sin(t * 9) * 4, 0.45);

    const inv = (p.invuln ?? 0) > 0 && !(p.dashTime > 0);
    ctx.save();
    transform(ctx, q, bank, pitch, view);
    // 추진 불꽃
    const thrust = 1 - pitch * 0.45 + (p.dashTime > 0 ? 0.9 : 0);
    ctx.globalCompositeOperation = 'lighter';
    for (const s of [-1, 1]) {
      const len = (17 + Math.sin(t * 47 + s * 2) * 3 + Math.sin(t * 29) * 2) * thrust;
      pathPoints(ctx, [s * 7 - 4.5, 15, s * 7, 15 + len, s * 7 + 4.5, 15]);
      ctx.fillStyle = rgba(accent, 0.65); ctx.fill();
      pathPoints(ctx, [s * 7 - 2.2, 15, s * 7, 15 + len * 0.6, s * 7 + 2.2, 15]);
      ctx.fillStyle = 'rgba(235,252,255,0.9)'; ctx.fill();
      drawGlow(ctx, accent, s * 7, 18, 14 * Math.max(0.7, thrust), 0.55);
    }
    ctx.globalCompositeOperation = 'source-over';
    if (inv) ctx.globalAlpha = 0.74 + Math.sin(t * 14) * 0.16;
    hull(ctx, false, od);
    ctx.restore();

    if (inv) {
      polyPath(ctx, 6, 46, t * 1.5, q.x, q.y);
      ctx.fillStyle = 'rgba(120,210,255,0.08)';
      ctx.fill();
      ctx.strokeStyle = rgba('#9fe8ff', 0.55);
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    drawDash(ctx, p, q);
  }

  // 대시 재사용 대기 호
  function drawDash(ctx, p, q) {
    if ((p.dashLock ?? 0) > 0) {
      // 대시가 암호화됨: 호 대신 자물쇠
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255,90,120,0.8)';
      ctx.setLineDash([5, 6]);
      ctx.beginPath(); ctx.arc(q.x, q.y + 8, 38, Math.PI * 0.3, Math.PI * 0.7); ctx.stroke();
      ctx.setLineDash([]);
      padlock(ctx, q.x, q.y + 49, 13, '#ff6a88');
      return;
    }
    const cd = p.dashCooldown ?? 0;
    if (cd <= 0) { dashMax = 0; return; }
    dashMax = Math.max(dashMax, cd);
    ctx.lineCap = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.arc(q.x, q.y + 8, 38, Math.PI * 0.3, Math.PI * 0.7); ctx.stroke();
    ctx.strokeStyle = '#9fe8ff';
    ctx.beginPath();
    ctx.arc(q.x, q.y + 8, 38, Math.PI * 0.3, Math.PI * (0.3 + 0.4 * (1 - cd / dashMax)));
    ctx.stroke();
  }

  // 판정점: 모든 탄보다 위에 그린다
  function drawHitbox(ctx, world, view, t) {
    const p = world.player;
    if (!p || p.alive === false) return;
    const q = project(p.x, p.y, 0, view);
    const hr = Math.max(3.5, p.hitR ?? 5);
    if (!p.focus) {
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath(); ctx.arc(q.x, q.y, 2, 0, TAU); ctx.fill();
      return;
    }
    ctx.save();
    ctx.translate(q.x, q.y);
    ctx.rotate(t * 1.6);
    ctx.strokeStyle = 'rgba(160,240,255,0.6)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 7]);
    ctx.beginPath(); ctx.arc(0, 0, p.grazeR ?? 28, 0, TAU); ctx.stroke();
    ctx.restore();
    drawGlow(ctx, '#ff2f6d', q.x, q.y, hr * 3.2, 0.8);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ff2f6d';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(q.x, q.y, hr, 0, TAU); ctx.fill(); ctx.stroke();
  }

  return { reset, update, draw, drawAim, drawLock, drawHitbox };
}
