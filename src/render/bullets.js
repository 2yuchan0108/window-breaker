// 적 탄, 아군 탄, 착탄 마커
import { VIEW, TAU, clamp, project } from '../core/shared.js';
import { bulletSprite, bulletAtlas, drawGlow, SIZE } from './sprites.js';
import { rgba } from './util.js';

const SPIN = { big: 1.6, mine: 0.9, star: 3.2, shard: 4.5, coin: 2.6 };

// base = {dpr, m, tilt, margin} : 현재 화면 변환 m (흔들림·기울기 포함), margin = 기울었을 때 더 그릴 여백
// slim: 탄이 아주 많으면 바깥 광원을 빼고 그리는 면적을 줄여 60fps 를 지킨다.
export function drawBullet(ctx, b, view, base, t, w, h, slim) {
  const z = b.z || 0;
  // project() 를 풀어 쓴 것: 수천 발에서 객체 생성을 피한다
  const s = VIEW.FOCAL / (VIEW.FOCAL + Math.max(z, -VIEW.FOCAL * 0.75));
  const x = view.cx + (b.x - view.camX) * s;
  const y = view.cy + (b.y - view.camY) * s;
  // 플레이어를 지나간 탄은 위험하지 않다: 커지면서 화면을 덮지 않게 빨리 지운다
  if (z < -90) return;
  let r = (b.r || 10) * s;
  if (r < 2.6) r = 2.6;
  const pad = r * 4 + base.margin;
  if (x < -pad || x > w + pad || y < -pad || y > h + pad) return;
  const kind = b.kind || 'orb';
  const cell = bulletSprite(kind, b.color || '#ff4d8d', slim);
  // 먼 탄은 살짝 어둡게. z≈0 에 머무는 탄(|z|<20)은 또렷해야 한다.
  let alpha = z > -20 ? 1 - clamp(z / VIEW.Z_FAR, 0, 1) * 0.45 : 0.4 * (1 + (z + 20) / 70);
  if (b.age < 0.18) alpha *= 0.35 + (b.age / 0.18) * 0.65;
  ctx.globalAlpha = alpha;

  // 원본에서 잘라 쓰는 반폭/반높이 (BODY = SIZE/4)
  const needle = kind === 'needle' || kind === 'bone';
  const hw = slim && !needle ? SIZE * 0.36 : SIZE / 2;
  const hh = slim ? (needle ? SIZE * 0.26 : SIZE * 0.36) : SIZE / 2;
  const k = (r * 4) / SIZE;
  const dw = hw * k;
  const dh = hh * k;
  const sx = cell.x + SIZE / 2 - hw;
  const sy = cell.y + SIZE / 2 - hh;

  let angle = 0;
  if (needle) {
    // 화면상의 진행 방향 (원근 포함): 소실점에서 멀어지는 성분까지 반영
    const vz = (b.vz || 0) * s / VIEW.FOCAL;
    const dx = (b.vx || 0) - (b.x - view.camX) * vz;
    const dy = (b.vy || 0) - (b.y - view.camY) * vz;
    angle = Math.abs(dx) + Math.abs(dy) > 0.5 ? Math.atan2(dy, dx) : Math.PI / 2;
  } else if (SPIN[kind]) {
    angle = t * SPIN[kind] + (b.x + b.y) * 0.01;
  }

  if (angle) {
    const m = base.m;
    const c = Math.cos(angle + base.tilt) * base.dpr;
    const sn = Math.sin(angle + base.tilt) * base.dpr;
    ctx.setTransform(c, sn, -sn, c, m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
    ctx.drawImage(bulletAtlas(), sx, sy, hw * 2, hh * 2, -dw, -dh, dw * 2, dh * 2);
    ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
  } else {
    ctx.drawImage(bulletAtlas(), sx, sy, hw * 2, hh * 2, x - dw, y - dh, dw * 2, dh * 2);
  }
  if (kind === 'mine' && !slim && Math.sin(t * 7 + b.x) > 0.4) {
    drawGlow(ctx, '#ffffff', x, y, r * 0.8, 0.7);
  }
  ctx.globalAlpha = 1;
  // 태어나는 순간: 작은 섬광이 몸으로 모여든다(0.16초, 낮은 밝기)
  if (b.age < 0.16 && !slim) {
    const k = b.age / 0.16;
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, b.color || '#ff4d8d', x, y, r * (3.6 - 1.8 * k), 0.5 * (1 - k));
    ctx.globalCompositeOperation = 'source-over';
  }
}

const SHOT_STYLE = {
  main: { color: '#5ff4ff', len: 90, w: 4.2 },
  side: { color: '#7dffb0', len: 70, w: 3 },
  homing: { color: '#c79bff', len: 55, w: 3.4 }
};

export function drawShot(ctx, shot, view) {
  const st = SHOT_STYLE[shot.kind] ?? SHOT_STYLE.main;
  const z = shot.z ?? 0;
  // 꼬리는 속도의 반대 방향
  const v = Math.hypot(shot.vx ?? 0, shot.vy ?? 0, shot.vz ?? 1) || 1;
  const k = Math.min(st.len, Math.max(0, z)) / v;
  const head = project(shot.x, shot.y, z, view);
  const tail = project(shot.x - (shot.vx ?? 0) * k, shot.y - (shot.vy ?? 0) * k, z - (shot.vz ?? v) * k, view);
  const w = Math.max(1, st.w * head.s * (1 + ((shot.power ?? 1) - 1) * 0.08));
  const near = clamp(z / 220, 0.35, 1); // 기체 근처에서는 옅게 (시야 확보)
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgba(st.color, 0.32 * near);
  ctx.lineWidth = w * 2.6;
  ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(head.x, head.y); ctx.stroke();
  ctx.strokeStyle = rgba('#eaffff', 0.9 * near);
  ctx.lineWidth = w * 0.8;
  ctx.beginPath(); ctx.moveTo((tail.x + head.x) / 2, (tail.y + head.y) / 2); ctx.lineTo(head.x, head.y); ctx.stroke();
  if (shot.kind === 'homing') drawGlow(ctx, st.color, head.x, head.y, w * 2.6, 0.9);
}

const MARK_TIME = 0.7;
const MARK_MAX = 70;
const marks = [];
const pool = [];

// 곧 플레이어 평면에 닿을 탄의 착탄 지점 표시
export function drawImpactMarkers(ctx, world, view, t) {
  const bounds = world.bounds ?? { halfW: 440, halfH: 320 };
  const pl = world.player ?? { x: 0, y: 0, hitR: 5 };
  marks.length = 0;
  let n = 0;
  // 되감는 중에는 뒤에서 되돌아오는 탄의 자리를 알려 준다
  const flow = world.bulletTime < 0 ? world.bulletTime : world.bulletSlow ?? 1; // 감속 중이면 늦게 닿는다
  for (const b of world.bullets ?? []) {
    const vz = b.vz * flow;
    if (b.dead || !(flow < 0 ? b.z * vz < 0 : vz < 0 && b.z > 0)) continue;
    const eta = -b.z / vz;
    if (eta > MARK_TIME) continue;
    const x = b.x + (b.vx ?? 0) * flow * eta;
    const y = b.y + (b.vy ?? 0) * flow * eta;
    if (Math.abs(x) > bounds.halfW + 30 || Math.abs(y) > bounds.halfH + 30) continue;
    const dist = Math.hypot(x - pl.x, y - pl.y);
    if (dist > 240) continue; // 기체에서 먼 곳은 표시하지 않는다
    const m = pool[n] ?? (pool[n] = {});
    n++;
    m.x = x; m.y = y; m.eta = eta; m.dist = dist; m.r = b.r ?? 10; m.color = b.color ?? '#ff4d8d';
    m.hit = dist < m.r * 0.7 + (pl.hitR ?? 5) + 2;
    m.pri = eta + dist / 500 - (m.hit ? 1 : 0);
    marks.push(m);
  }
  if (marks.length > MARK_MAX) {
    marks.sort((a, b) => a.pri - b.pri);
    marks.length = MARK_MAX;
  }
  const crowd = marks.length > 30 ? 0.7 : 1;
  for (const m of marks) {
    const q = project(m.x, m.y, 0, view);
    const k = 1 - m.eta / MARK_TIME; // 0 → 1 (임박)
    const near = 1 - clamp((m.dist - 90) / 190, 0, 0.75);
    const a = (0.08 + k * 0.72) * near * (m.hit ? 1 : crowd);
    const r = m.r * 0.8;
    ctx.lineWidth = m.hit ? 2 : 1.2;
    ctx.strokeStyle = m.hit ? rgba('#fff3a8', a) : rgba(m.color, a * 0.75);
    ctx.fillStyle = rgba(m.color, a * 0.2);
    ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.fill(); ctx.stroke();
    // 기체 가까이에서만: 줄어드는 바깥 원이 안쪽 원에 겹치는 순간이 착탄
    if (m.hit || m.dist < 90) {
      ctx.beginPath(); ctx.arc(q.x, q.y, r + (1 - k) * 18, 0, TAU); ctx.stroke();
    }
    if (m.hit) {
      const c = r + 7 + Math.sin(t * 14) * 1.5;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const ang = Math.PI / 4 + (i * Math.PI) / 2;
        ctx.moveTo(q.x + Math.cos(ang) * c, q.y + Math.sin(ang) * c);
        ctx.lineTo(q.x + Math.cos(ang) * (c + 6), q.y + Math.sin(ang) * (c + 6));
      }
      ctx.stroke();
    }
  }
}
