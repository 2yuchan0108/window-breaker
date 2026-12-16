// 스테이지 5 「디스플레이」의 화면 효과: 해상도가 떨어져 뭉개지는 화면(world.pixel), 유리의 금, 거울 속의 내 모습.
import { TAU, clamp, project, createRng } from '../core/shared.js';
import { rgba, makeCanvas } from './util.js';
import { drawGlow } from './sprites.js';

export function createDisplayFx() {
  let tmp = null;

  // 화면을 block(CSS px) 크기의 네모로 뭉갠다. 장면(HUD 전)에만 쓴다.
  function pixelate(ctx, block, dpr) {
    if (!(block > 1.2)) return;
    const cv = ctx.canvas;
    const k = Math.max(2, block * dpr);
    const tw = Math.max(1, Math.round(cv.width / k));
    const th = Math.max(1, Math.round(cv.height / k));
    if (!tmp) tmp = makeCanvas(tw, th);
    if (tmp.width !== tw || tmp.height !== th) { tmp.width = tw; tmp.height = th; }
    const g = tmp.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.clearRect(0, 0, tw, th);
    g.drawImage(cv, 0, 0, cv.width, cv.height, 0, 0, tw, th);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tmp, 0, 0, tw, th, 0, 0, cv.width, cv.height);
    ctx.restore();
  }

  // 유리에 남은 금: 부딪친 점에서 갈라진 선과 잔가지. 한 번 생기면 보스가 쓰러질 때까지 남는다.
  function drawCracks(ctx, world, view) {
    const list = world.boss?.data?.cracks;
    if (!list?.length) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const c of list) {
      const age = Math.max(0, (world.t ?? 0) - c.t);
      const grow = clamp(age / 0.25, 0, 1);
      const rng = createRng(Math.floor(c.a0 * 1000) + 7);
      const o = project(c.x, c.y, 0, view);
      const L = 330 * o.s * grow;
      for (let k = 0; k < 7; k++) {
        const a = c.a0 + (k / 7) * TAU + rng.range(-0.18, 0.18);
        let x = o.x;
        let y = o.y;
        let ang = a;
        const steps = 6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        const branches = [];
        for (let s = 1; s <= steps; s++) {
          ang += rng.range(-0.28, 0.28);
          x += Math.cos(ang) * (L / steps) * rng.range(0.7, 1.2);
          y += Math.sin(ang) * (L / steps) * rng.range(0.7, 1.2);
          ctx.lineTo(x, y);
          if (s % 2 === 0) branches.push([x, y, ang + rng.sign() * rng.range(0.6, 1.0)]);
        }
        ctx.strokeStyle = rgba('#c8b6ff', 0.3);
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = rgba('#ffffff', 0.75);
        ctx.lineWidth = 1.2;
        ctx.stroke();
        for (const [bx, by, ba] of branches) {
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.cos(ba) * L * 0.18, by + Math.sin(ba) * L * 0.18);
          ctx.strokeStyle = rgba('#e8e0ff', 0.5);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
      drawGlow(ctx, '#ffffff', o.x, o.y, 22 * o.s + 6, 0.35 * grow);
    }
    ctx.restore();
  }

  // 거울 속의 나: 멈추면 빛나며 나를 겨눈다
  function drawMirror(ctx, world, view, t) {
    const m = world.boss?.data?.mirror;
    if (!m?.pts?.length) return;
    const p = world.player;
    const me = project(p.x, p.y, 0, view);
    const tele = m.tele ?? 0;
    for (const g of m.pts) {
      const q = project(g.x, g.y, 0, view);
      const flick = m.frozen ? 0.65 + 0.35 * Math.sin(t * (14 + tele * 20)) : 0.55;
      ctx.save();
      ctx.translate(q.x, q.y);
      ctx.globalAlpha = clamp(flick, 0.25, 1);
      drawGlow(ctx, '#c8b6ff', 0, 0, 38 + tele * 22, 0.3 + tele * 0.4);
      // 마주 보는 평평한 기체: 어두운 면 + 빛나는 외곽선
      ctx.beginPath();
      ctx.moveTo(0, 20); ctx.lineTo(-16, -14); ctx.lineTo(-6, -8); ctx.lineTo(0, -18); ctx.lineTo(6, -8); ctx.lineTo(16, -14);
      ctx.closePath();
      ctx.fillStyle = 'rgba(30,20,60,0.85)';
      ctx.fill();
      ctx.strokeStyle = rgba('#e8e0ff', 0.95);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      if (m.frozen) {
        // 겨누는 선: 차오를수록 또렷해진다
        ctx.save();
        ctx.setLineDash([8, 8]);
        ctx.lineDashOffset = -t * 60;
        ctx.strokeStyle = rgba('#e8e0ff', 0.2 + tele * 0.6);
        ctx.lineWidth = 1 + tele * 1.5;
        ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(me.x, me.y); ctx.stroke();
        ctx.restore();
      }
    }
  }

  return { pixelate, drawCracks, drawMirror };
}
