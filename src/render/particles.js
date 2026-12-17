// 파티클: 폭발, 스파크, 파편, 그레이즈, 폭탄 충격파 등. 월드 좌표에서 움직이고 투영해 그린다.
import { TAU, clamp, project, createRng } from '../core/shared.js';
import { rgba } from './util.js';
import { drawGlow } from './sprites.js';

const MAX = 900;

export function createParticles() {
  const rng = createRng(9);
  const list = [];
  const queue = []; // 지연 폭발 (보스 격파)
  let budget = 0; // 프레임당 clearBullet 상한

  function add(p) {
    if (list.length >= MAX) list.splice(0, 40);
    p.age = 0;
    list.push(p);
  }

  function burst(type, n, x, y, z, color, speed, life, size) {
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, TAU);
      const v = rng.range(speed * 0.35, speed);
      add({
        type, x, y, z, color,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rng.range(-speed, speed) * 0.5,
        life: life * rng.range(0.6, 1.25), size: size * rng.range(0.6, 1.3),
        rot: rng.range(0, TAU), spin: rng.range(-9, 9)
      });
    }
  }

  const still = (type, x, y, z, color, life, size) => add({ type, x, y, z, color, life, size, vx: 0, vy: 0, vz: 0 });

  function explosion(x, y, z, color, size) {
    const k = clamp(size / 28, 0.5, 4);
    still('flash', x, y, z, color, 0.22, size * 2.2);
    still('ring', x, y, z, color, 0.4, size * 2.4);
    burst('spark', Math.round(10 + k * 6), x, y, z, color, 220 + k * 110, 0.5, 3);
    burst('debris', Math.round(4 + k * 3), x, y, z, color, 130 + k * 60, 0.8, 5 + k * 2);
    burst('smoke', Math.round(3 + k), x, y, z, color, 50 + k * 20, 0.7, size * 0.8);
  }

  function emit({ kind, x = 0, y = 0, z = 0, color, size, life } = {}) {
    switch (kind) {
      case 'gap': still('gap', x, y, z, '#a8ff6a', life ?? 2.5, size ?? 90); break;
      case 'explosion': explosion(x, y, z, color ?? '#ff9a4a', size ?? 28); break;
      case 'spark': burst('spark', 4, x, y, z, color ?? '#aef6ff', 190, 0.26, 2.2); break;
      case 'graze':
        burst('spark', 3, x, y, z, '#bff8ff', 230, 0.25, 1.8);
        still('ring', x, y, z, '#8ff0ff', 0.18, 14);
        break;
      case 'muzzle': // z=0 은 플레이어 총구: 기수 앞에 작게
        still('flash', x, z <= 1 ? y - 30 : y, z + 20, color ?? '#6ff4ff', 0.06, z <= 1 ? 13 : 30);
        break;
      case 'playerHit':
        explosion(x, y, z, color ?? '#ff3b6a', 40);
        still('ring', x, y, z, '#ffffff', 0.55, 150);
        break;
      case 'bombWave':
        still('wave', x, y, z, color ?? '#8ee8ff', 0.8, 900);
        burst('spark', 50, x, y, z, '#c8f6ff', 760, 0.7, 3);
        break;
      case 'dash': burst('spark', 10, x, y, z, color ?? '#8fe6ff', 260, 0.25, 2); break;
      case 'pickup':
        still('ring', x, y, z, color ?? '#ffe98a', 0.3, 34);
        burst('spark', 6, x, y, z, color ?? '#ffe98a', 120, 0.35, 2);
        break;
      case 'bossDeath':
        explosion(x, y, z, color ?? '#ffb347', size ?? 120);
        for (let i = 1; i <= 12; i++) {
          queue.push({
            t: i * 0.11, x: x + rng.range(-130, 130), y: y + rng.range(-100, 100), z: z + rng.range(-60, 60),
            color: rng.pick(['#ffd45e', '#ff7a4a', '#ffffff', color ?? '#ff4d8d']), size: rng.range(30, 70)
          });
        }
        queue.push({ t: 1.5, x, y, z, color: '#ffffff', size: 170 });
        break;
      case 'clearBullet':
        if (budget < 120) {
          budget++;
          still('pop', x, y, z, color ?? '#ffffff', 0.3, 9);
          // 처음 40발은 작은 고리와 불똥도 남긴다(탄이 한꺼번에 지워질 때 화면이 어지럽지 않게 상한)
          if (budget <= 40) {
            still('ring', x, y, z, color ?? '#ffffff', 0.22, 15);
            burst('spark', 2, x, y, z, color ?? '#ffffff', 110, 0.2, 1.4);
          }
        }
        break;
      default: break;
    }
  }

  function update(dt) {
    budget = 0;
    for (let i = queue.length - 1; i >= 0; i--) {
      const q = queue[i];
      q.t -= dt;
      if (q.t <= 0) {
        explosion(q.x, q.y, q.z, q.color, q.size);
        queue.splice(i, 1);
      }
    }
    const drag = Math.exp(-dt * 3);
    let n = 0;
    for (const p of list) {
      p.age += dt;
      if (p.age >= p.life) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= drag; p.vy *= drag; p.vz *= drag;
      if (p.type === 'debris') { p.vy += 190 * dt; p.rot += p.spin * dt; }
      list[n++] = p;
    }
    list.length = n;
  }

  function draw(ctx, view) {
    // 1) 연기·파편 (일반 합성)  2) 빛 (가산 합성)
    for (const p of list) {
      if (p.type !== 'smoke' && p.type !== 'debris') continue;
      const q = project(p.x, p.y, p.z, view);
      const k = p.age / p.life;
      if (p.type === 'smoke') {
        drawGlow(ctx, '#171024', q.x, q.y, p.size * q.s * (0.6 + k), 0.6 * (1 - k));
      } else {
        const s = p.size * q.s * (1 - k * 0.4);
        const c = Math.cos(p.rot);
        const si = Math.sin(p.rot);
        ctx.globalAlpha = 1 - k * k;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(q.x + c * s, q.y + si * s);
        ctx.lineTo(q.x - si * s * 0.6, q.y + c * s * 0.6);
        ctx.lineTo(q.x - c * s * 0.5 + si * s * 0.4, q.y - si * s * 0.5 - c * s * 0.4);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const p of list) {
      if (p.type === 'smoke' || p.type === 'debris') continue;
      const q = project(p.x, p.y, p.z, view);
      const k = p.age / p.life;
      const ease = 1 - (1 - k) * (1 - k);
      if (p.type === 'spark') {
        const tail = project(p.x - p.vx * 0.035, p.y - p.vy * 0.035, p.z - p.vz * 0.035, view);
        ctx.strokeStyle = rgba(p.color, 1 - k);
        ctx.lineWidth = Math.max(0.8, p.size * q.s);
        ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      } else if (p.type === 'flash') {
        drawGlow(ctx, p.color, q.x, q.y, p.size * q.s * (0.7 + k * 0.5), 0.8 * (1 - k));
      } else if (p.type === 'ring') {
        ctx.strokeStyle = rgba(p.color, 0.8 * (1 - k));
        ctx.lineWidth = Math.max(1, 4 * (1 - k) * q.s);
        ctx.beginPath(); ctx.arc(q.x, q.y, p.size * q.s * ease, 0, TAU); ctx.stroke();
      } else if (p.type === 'gap') {
        // 벽의 통과 지점: 서서히 나타나 도착할 때까지 유지되는 점선 원
        const alpha = Math.min(1, p.age / 0.2, (p.life - p.age) / 0.25);
        const r = p.size * q.s * 0.8;
        ctx.strokeStyle = rgba(p.color, 0.9 * alpha);
        ctx.lineWidth = 4;
        ctx.setLineDash([14, 10]);
        ctx.lineDashOffset = -p.age * 40;
        ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(q.x - 10, q.y); ctx.lineTo(q.x + 10, q.y);
        ctx.moveTo(q.x, q.y - 10); ctx.lineTo(q.x, q.y + 10);
        ctx.stroke();
      } else if (p.type === 'wave') {
        const r = p.size * ease;
        ctx.strokeStyle = rgba(p.color, 0.6 * (1 - k));
        ctx.lineWidth = 26 * (1 - k) + 2;
        ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.stroke();
        ctx.strokeStyle = rgba('#ffffff', 0.55 * (1 - k));
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(q.x, q.y, r * 0.94, 0, TAU); ctx.stroke();
        ctx.strokeStyle = rgba(p.color, 0.3 * (1 - k));
        ctx.beginPath(); ctx.arc(q.x, q.y, r * 0.62, 0, TAU); ctx.stroke();
      } else if (p.type === 'pop') {
        drawGlow(ctx, p.color, q.x, q.y, Math.max(3, p.size * q.s * (1 + k)), 0.8 * (1 - k));
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function clear() {
    list.length = 0;
    queue.length = 0;
  }

  return { emit, update, draw, clear };
}
