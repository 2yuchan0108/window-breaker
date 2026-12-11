// 광섬유의 예고 경로와 지나온 케이블, 돌격하는 새의 방향 표시
import { TAU, clamp, project } from '../core/shared.js';
import { rgba, pathPoints, FONT_UI } from './util.js';
import { drawGlow } from './sprites.js';

const FIBER_Z = 120;
const TRAIL = 0.55; // 지나온 케이블이 남는 시간

export function createNetFx() {
  let trails = new Map(); // 광섬유 → [{x, y, z, at}]

  function reset() {
    trails = new Map();
  }

  function stroke(ctx, points) {
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  }

  // 들어오기 전의 지그재그 경로
  function warning(ctx, view, e, W, H, t) {
    const path = e.data.path;
    const pts = path.map((q) => project(q.x, q.y, e.data.z ?? FIBER_Z, view));
    const color = e.color ?? '#5ff4ff';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(color, 0.16);
    ctx.lineWidth = 22;
    stroke(ctx, pts);
    ctx.strokeStyle = rgba(color, 0.85);
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = -t * 60; // 진행 방향으로 흐른다
    stroke(ctx, pts);
    ctx.setLineDash([]);
    // 꺾이는 곳
    ctx.fillStyle = rgba(color, 0.9);
    for (let i = 1; i < pts.length - 1; i++) {
      ctx.beginPath(); ctx.arc(pts[i].x, pts[i].y, 3.5, 0, TAU); ctx.fill();
    }
    // 들어오는 가장자리 표시
    const first = path[0];
    const next = path[1] ?? first;
    const up = e.data.dir ? e.data.dir === 'up' : next.y < first.y;
    const start = pts[0];
    const x = clamp(start.x, 30, W - 30);
    const y = up ? H - 92 : 112;
    drawGlow(ctx, color, x, y, 30, 0.55);
    ctx.fillStyle = '#ffffff';
    const d = up ? -1 : 1;
    pathPoints(ctx, [x - 13, y - d * 6, x + 13, y - d * 6, x, y + d * 12]);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 11px ${FONT_UI}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.strokeText('광섬유', x, y - d * 18);
    ctx.fillText('광섬유', x, y - d * 18);
  }

  // 탄과 적보다 아래: 경로와 케이블
  function drawUnder(ctx, world, view, W, H, t, dt) {
    const alive = new Set();
    for (const e of world.enemies ?? []) {
      if (e.type !== 'fiber' || e.dead) continue;
      alive.add(e);
      const warning_ = (e.data?.warn ?? 0) > 0;
      if (warning_) {
        if (e.data.path?.length > 1) warning(ctx, view, e, W, H, t);
        continue;
      }
      let trail = trails.get(e);
      if (!trail) trails.set(e, (trail = []));
      if (dt > 0) trail.push({ x: e.x, y: e.y, z: e.z, at: t });
      while (trail.length && t - trail[0].at > TRAIL) trail.shift();
    }
    for (const [e, trail] of trails) {
      if (!alive.has(e)) {
        trails.delete(e);
        continue;
      }
      if (trail.length < 2) continue;
      const pts = trail.map((q) => project(q.x, q.y, q.z, view));
      const color = e.color ?? '#5ff4ff';
      const s = pts.at(-1).s;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = rgba(color, 0.22);
      ctx.lineWidth = (e.r ?? 24) * s * 1.1;
      stroke(ctx, pts);
      ctx.strokeStyle = rgba(color, 0.75);
      ctx.lineWidth = Math.max(2, (e.r ?? 24) * s * 0.42);
      stroke(ctx, pts);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, (e.r ?? 24) * s * 0.12);
      stroke(ctx, pts);
    }
  }

  // 무엇보다 위: 돌격 중인 새에서 기체까지의 방향
  function drawOver(ctx, world, view, W, H, t) {
    const player = world.player;
    if (!player || player.alive === false) return;
    const ship = project(player.x, player.y, 0, view);
    for (const e of world.enemies ?? []) {
      if (e.type !== 'bird' || e.dead || e.data?.state !== 'charge') continue;
      const q = project(e.x, e.y, e.z, view);
      const dx = ship.x - q.x;
      const dy = ship.y - q.y;
      const d = Math.hypot(dx, dy);
      const R = Math.max(14, (e.r ?? 24) * q.s * 1.5);
      ctx.strokeStyle = 'rgba(255,80,90,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(q.x, q.y, R, 0, TAU); ctx.stroke();
      if (d > R + 40) {
        // 기체를 향해 흐르는 점선과 화살촉
        const ux = dx / d;
        const uy = dy / d;
        ctx.strokeStyle = 'rgba(255,80,90,0.5)';
        ctx.setLineDash([7, 8]);
        ctx.lineDashOffset = -t * 40;
        ctx.beginPath();
        ctx.moveTo(q.x + ux * R, q.y + uy * R);
        ctx.lineTo(ship.x - ux * 34, ship.y - uy * 34);
        ctx.stroke();
        ctx.setLineDash([]);
        const tip = R + 15;
        ctx.fillStyle = '#ff5b6e';
        pathPoints(ctx, [q.x + ux * tip, q.y + uy * tip, q.x + ux * R - uy * 7, q.y + uy * R + ux * 7,
          q.x + ux * R + uy * 7, q.y + uy * R - ux * 7]);
        ctx.fill();
      }
      // 화면 밖의 새는 가장자리에 표시
      if (q.x < 0 || q.x > W || q.y < 0 || q.y > H) {
        const x = clamp(q.x, 22, W - 22);
        const y = clamp(q.y, 52, H - 22);
        drawGlow(ctx, '#ff5b6e', x, y, 24, 0.8);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 18px ${FONT_UI}`;
        ctx.fillText('!', x, y);
      }
    }
  }

  return { reset, drawUnder, drawOver };
}
