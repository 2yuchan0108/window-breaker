// 렌더러 조립: 배경 → 장판 → 깊이순 객체 → 착탄 마커/조준 → 기체 → 파티클 → 연출 → HUD
import { VIEW, TAU, clamp, project } from '../core/shared.js';
import { createBackground } from './background.js';
import { drawEnemy } from './enemies.js';
import { drawBullet, drawShot, drawImpactMarkers } from './bullets.js';
import { createPlayerView } from './player.js';
import { drawHazardWarn, drawHazardFire } from './hazards.js';
import { drawItem } from './items.js';
import { drawGlow } from './sprites.js';
import { createParticles } from './particles.js';
import { createOverlay } from './overlay.js';
import { createHud } from './hud.js';
import { createPortalView } from './portals.js';
import { setKernelColors } from './kernel.js';
import { createTransition } from './transition.js';
import { createWindowLayer } from './windows.js';
import { createSplitFx, largestPiece } from './split.js';
import { createNetFx } from './netfx.js';
import { createTimeFx } from './timefx.js';
import { createHwFx } from './hwfx.js';
import { createDbFx, safeArea } from './dbfx.js';
import { createDisplayFx } from './displayfx.js';
import { createArcadeFx } from './arcadefx.js';
import { loadSettings } from '../ui/settings.js';
import { createSupportView, drawSupport } from './support.js';

const BUCKETS = 72;
const SLIM_AT = 900; // 이보다 탄이 많으면 광원 생략
const Z_MIN = VIEW.Z_BEHIND;
const Z_SPAN = VIEW.Z_FAR * 1.1 - Z_MIN;

// 깊이 버킷: 2000발도 정렬/할당 없이 먼 것부터 그린다
function createLayers() {
  const make = () => Array.from({ length: BUCKETS }, () => []);
  // front: 탄막의 구멍을 막고 선 방화벽은 같은 깊이의 탄보다 앞에 그린다
  const layers = { enemy: make(), support: make(), shot: make(), item: make(), bullet: make(), front: make() };
  const index = (z) => clamp(Math.floor(((z - Z_MIN) / Z_SPAN) * BUCKETS), 0, BUCKETS - 1) | 0;
  const split = index(0); // 이 버킷 이하는 플레이어보다 앞(카메라 쪽)

  function fill(name, list) {
    const buckets = layers[name];
    for (const b of buckets) b.length = 0;
    if (name === 'enemy') for (const b of layers.front) b.length = 0;
    if (!list) return;
    for (const o of list) {
      if (!o || o.dead) continue;
      if (o.type === 'firewall') layers.front[index((o.z || 0) - 40)].push(o);
      else buckets[index(o.z || 0)].push(o);
    }
  }
  return { layers, fill, split };
}

export function createRenderer(canvas) {
  const screen = canvas.getContext('2d', { alpha: false });
  // 지금 그리는 곳. 창이 분열된 동안에는 원래 크기의 보조 화면에 그린 뒤 조각낸다.
  let ctx = screen;
  let surface = canvas;
  const background = createBackground();
  const playerView = createPlayerView();
  const particles = createParticles();
  const overlay = createOverlay();
  const hud = createHud();
  const portals = createPortalView();
  const transition = createTransition();
  const windows = createWindowLayer();
  const splitFx = createSplitFx();
  const netFx = createNetFx();
  const timeFx = createTimeFx();
  const hwFx = createHwFx();
  const dbFx = createDbFx();
  const displayFx = createDisplayFx();
  const arcadeFx = createArcadeFx();
  const supportView = createSupportView();
  const depth = createLayers();
  const base = { dpr: 1, ox: 0, oy: 0, tilt: 0, margin: 0, m: [1, 0, 0, 1, 0, 0] };
  const view = { cx: VIEW.W / 2, cy: VIEW.H / 2, camX: 0, camY: 0 };

  let W = VIEW.W;
  let H = VIEW.H;
  let current = null;
  let unsubscribe = [];
  let time = 0;
  let idleTime = 0;

  // 화면 중심을 축으로 tilt 만큼 돌리고 흔들림(ox, oy)을 더한 변환
  function applyBase() {
    const { dpr, ox, oy, tilt, m } = base;
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    m[0] = c * dpr;
    m[1] = s * dpr;
    m[2] = -s * dpr;
    m[3] = c * dpr;
    m[4] = (view.cx + ox - c * view.cx + s * view.cy) * dpr;
    m[5] = (view.cy + oy - s * view.cx - c * view.cy) * dpr;
    ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
  }

  function setScene(ox, oy, tilt) {
    base.ox = ox;
    base.oy = oy;
    base.tilt = tilt;
    // 기울면 화면 밖이던 곳이 모서리에 들어온다
    base.margin = tilt ? (Math.hypot(W, H) - Math.min(W, H)) / 2 : 0;
    applyBase();
  }

  // 장면 좌표 → 기울어진 뒤의 화면 좌표
  function toScreen(x, y, tilt) {
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    const dx = x - view.cx;
    const dy = y - view.cy;
    return { x: view.cx + dx * c - dy * s, y: view.cy + dx * s + dy * c };
  }

  // 기울거나 하드웨어 구역이면 배경을 대각선 크기로 그려 모서리가 비지 않게 한다
  function drawBackground(world) {
    if (!base.tilt && world.zone !== 'hardware') {
      background.draw(ctx, view, W, H);
      return;
    }
    const size = Math.ceil(Math.hypot(W, H)) + 40;
    ctx.save();
    ctx.translate((W - size) / 2, (H - size) / 2);
    background.draw(ctx, { cx: size / 2, cy: size / 2, camX: view.camX, camY: view.camY }, size, size);
    ctx.restore();
  }

  // 손전등 위치: 조준점(마우스)과 기체. 마우스가 없으면 기체 앞쪽
  function aimPoint(world, tilt) {
    if (world.cursor) return toScreen(view.cx + world.cursor.x, view.cy + world.cursor.y, tilt);
    const p = world.player;
    const q = world.aim ? project(world.aim.x, world.aim.y, world.aim.z, view) : project(p.x, p.y, 900, view);
    return toScreen(q.x, q.y, tilt);
  }

  function resize(cssW, cssH, dpr = 1) {
    W = Math.max(1, cssW);
    H = Math.max(1, cssH);
    base.dpr = Math.min(2, dpr || 1);
    const pw = Math.round(W * base.dpr);
    const ph = Math.round(H * base.dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    view.cx = W / 2;
    view.cy = H / 2;
    // 일시정지 중에 창 크기가 바뀌어도 빈 화면이 되지 않게 다시 그린다
    if (current) render(current, 0);
  }

  function attach(world) {
    for (const off of unsubscribe) off?.();
    current = world;
    time = 0;
    particles.clear();
    overlay.reset();
    playerView.reset();
    hud.reset();
    portals.reset();
    transition.reset();
    splitFx.reset();
    netFx.reset();
    document.body.classList.remove('split');
    timeFx.reset();
    hwFx.reset();
    dbFx.reset();
    supportView.reset();
    background.setStage(world.startStage ?? 0, world.zone);
    background.setTint(world.tint, true);
    const mine = (fn) => (data) => { if (current === world) fn(data ?? {}); };
    unsubscribe = [
      world.on?.('fx', mine((d) => particles.emit(d))),
      world.on?.('shake', mine((d) => overlay.shake(d))),
      world.on?.('flash', mine((d) => overlay.flash(d))),
      world.on?.('banner', mine((d) => overlay.banner(d))),
      world.on?.('support', mine((d) => supportView.on(d))),
      // 창/사운드와 같은 신호로 화면 연출을 맞춘다
      world.on?.('sfx', mine((d) => {
        if (d.name === 'locked') portals.deny(world);
        else if (d.name === 'glitch') transition.glitch();
      }))
    ].filter((f) => typeof f === 'function');
  }

  function drawDepth(world, from, to, t) {
    const { enemy, support, shot, item, bullet, front } = depth.layers;
    const player = world.player;
    const slim = (world.bullets?.length ?? 0) > SLIM_AT;
    for (let i = from; i >= to; i--) {
      for (const e of enemy[i]) drawEnemy(ctx, e, view, player, t);
      for (const u of support[i]) drawSupport(ctx, u, view, t);
      for (const s of shot[i]) drawShot(ctx, s, view);
      for (const it of item[i]) drawItem(ctx, it, view, t);
      for (const b of bullet[i]) drawBullet(ctx, b, view, base, t, W, H, slim);
      for (const e of front[i]) drawEnemy(ctx, e, view, player, t);
    }
  }

  function render(world, dt = 0) {
    if (!world) return;
    const layout = splitFx.layoutFor(world, W, H);
    // 창 테두리와 제목 줄(DOM)은 분열 중에 숨긴다 (styles.css)
    document.body.classList.toggle('split', !!layout);
    if (!layout) {
      renderScene(world, dt);
      return;
    }
    // 게임 화면은 분열 전 크기로 그린다
    const full = { W, H };
    const offscreen = splitFx.target(layout, base.dpr);
    ctx = offscreen.ctx;
    surface = offscreen.canvas;
    W = layout.logicalW;
    H = layout.logicalH;
    view.cx = W / 2;
    view.cy = H / 2;
    try {
      renderScene(world, dt);
    } finally {
      ctx = screen;
      surface = canvas;
      W = full.W;
      H = full.H;
      view.cx = W / 2;
      view.cy = H / 2;
    }
    const p = world.player ?? { x: 0, y: 0 };
    splitFx.compose(ctx, layout, base.dpr, W, H, {
      x: layout.logicalW / 2 + p.x * (1 - VIEW.CAM_FOLLOW),
      y: layout.logicalH / 2 + p.y * (1 - VIEW.CAM_FOLLOW)
    });
  }

  function renderScene(world, dt) {
    // 감속(LAG) 중에는 배경과 파티클도 느리게 흐른다
    const slow = timeFx.flowSpeed(world);
    time += dt * slow;
    const t = time;
    const p = world.player ?? { x: 0, y: 0 };
    view.camX = (p.x ?? 0) * VIEW.CAM_FOLLOW;
    view.camY = (p.y ?? 0) * VIEW.CAM_FOLLOW;

    transition.update(dt, world);
    portals.update(dt);
    background.setStage(world.stageIndex ?? 0, world.zone);
    background.setTint(world.tint);
    setKernelColors(world.finalColors);
    timeFx.update(dt, world);
    const pace = (p.overdriveTime ?? 0) > 0 ? 1.8 : world.boss ? 0.75 : 1;
    background.update(dt * slow, pace * transition.speed() * timeFx.still());
    particles.update(dt * slow);
    supportView.update(dt);
    overlay.update(dt, world);
    playerView.update(dt, p);
    hud.update(dt, world);

    hwFx.update(dt, world);
    dbFx.update(dt, world);

    const shake = overlay.shakeOffset(loadSettings().screenShake && dt > 0);
    const tilt = Number.isFinite(world.tilt) ? world.tilt : 0;
    setScene(shake.x, shake.y, tilt);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    drawBackground(world);
    drawBounds(world);

    dbFx.drawGrid(ctx, world, view);
    dbFx.drawMarks(ctx, world, view);

    const hazards = world.hazards ?? [];
    for (const h of hazards) if (!h.dead) drawHazardWarn(ctx, h, view, t);

    portals.draw(ctx, world, view, t);
    netFx.drawUnder(ctx, world, view, W, H, t, dt * slow);
    displayFx.drawCracks(ctx, world, view);

    depth.fill('enemy', world.enemies);
    depth.fill('support', world.supports);
    depth.fill('shot', world.shots);
    depth.fill('item', world.items);
    depth.fill('bullet', world.bullets);

    const noReticle = !!world.hudHidden?.reticle;
    if (!noReticle) playerView.drawAim(ctx, world, view, t, dt);
    drawDepth(world, BUCKETS - 1, depth.split + 1, t);
    if (!noReticle) playerView.drawLock(ctx, world, view);
    for (const h of hazards) if (!h.dead) drawHazardFire(ctx, h, view, t);
    playerView.draw(ctx, world, view, t);
    supportView.drawShip(ctx, world, view, t);
    drawImpactMarkers(ctx, world, view, t); // 기체에 가려지지 않게 위에
    drawDepth(world, depth.split, 0, t);
    particles.draw(ctx, view);
    playerView.drawHitbox(ctx, world, view, t);
    hwFx.drawWind(ctx, world, view, W, H);
    timeFx.drawFrozen(ctx, world, view);
    netFx.drawOver(ctx, world, view, W, H, t);
    displayFx.drawMirror(ctx, world, view, t);
    arcadeFx.drawGravity(ctx, world, view, W, H, t, dt);
    splitFx.preview(ctx, world, view, W, H, t);
    // 해상도 저하: 장면만 큰 네모로 뭉갠다(HUD 와 배너는 그 위에)
    if ((world.pixel ?? 1) > 1.2) displayFx.pixelate(ctx, world.pixel, base.dpr);

    // 어둠: 그 위에 착탄 마커와 장판 예고를 다시 그려 어둠 속에서도 보이게 한다
    setScene(0, 0, 0);
    const aimAt = aimPoint(world, tilt);
    const ship = project(p.x, p.y, 0, view);
    const shipAt = toScreen(ship.x, ship.y, tilt);
    if (hwFx.drawDarkness(ctx, W, H, [[aimAt.x, aimAt.y, hwFx.LIGHT_R], [shipAt.x, shipAt.y, hwFx.SHIP_R]])) {
      setScene(shake.x, shake.y, tilt);
      for (const h of hazards) {
        if (h.dead) continue;
        drawHazardWarn(ctx, h, view, t);
        drawHazardFire(ctx, h, view, t);
      }
      drawImpactMarkers(ctx, world, view, t);
      // 지원 아이콘은 스스로 빛난다
      for (const u of world.supports ?? []) if (!u.dead) drawSupport(ctx, u, view, t);
      netFx.drawOver(ctx, world, view, W, H, t);
      playerView.drawHitbox(ctx, world, view, t);
      // 전원 버튼의 대기등: 어디 있는지는 알 수 있게
      const boss = world.boss;
      if (boss?.sprite === 'boss_power') {
        const q = project(boss.x, boss.y, boss.z, view);
        drawGlow(ctx, '#ff9a3d', q.x, q.y, 26 + (boss.r ?? 80) * q.s * 0.5, 0.55 * hwFx.darkness);
      }
      setScene(0, 0, 0);
    }
    // 창이 갈라진 동안에는 보스 바와 배너를 가장 넓은 조각에 맞춘다
    // 지워진 가장자리가 있으면 보스 바와 배너는 남은 곳에
    const safe = safeArea(world, W, H);
    const area = world.split ? largestPiece(world.split, W, H) : safe;
    transition.draw(ctx, surface, base.dpr, W, H, loadSettings().screenShake);
    overlay.drawScreen(ctx, world, W, H);
    timeFx.drawScreen(ctx, world, W, H, area);
    overlay.drawCracks(ctx, W, H);
    supportView.drawScreen(ctx, world, view, W, H, t);
    hud.draw(ctx, world, view, W, H, dt, t, area);
    timeFx.drawChip(ctx, world, area);
    hwFx.drawWindChip(ctx, area, tilt);
    hwFx.drawHeatBar(ctx, world, W, H);
    // 창의 클릭 좌표는 기울이기 전 좌표이므로 장면과 함께 돌려 그린다
    setScene(0, 0, tilt);
    windows.draw(ctx, world, view, W, H, t); // 창은 HUD 까지 가린다
    setScene(0, 0, 0);
    hwFx.drawHeat(ctx, world, aimAt, W);
    dbFx.drawConfused(ctx, world, view, W, H);
    dbFx.drawErased(ctx, world, W, H, t, !!world.overlaysInCanvas);
    // 조건은 팝업 창으로 뜬다. 팝업이 떠 있다는 확인이 없으면(창 효과 끔, 생성 지연·실패)
    // 조건을 못 읽는 일이 없도록 화면 안에도 그린다.
    if (world.overlaysInCanvas || !world.query || world.popupText !== world.query.text) {
      dbFx.drawQuery(ctx, world, area, !!world.boss);
    }
    if (noReticle) dbFx.drawCursorDot(ctx, aimAt.x, aimAt.y);
    ctx.save();
    ctx.translate(area.x, area.y);
    overlay.drawBanners(ctx, area.w, area.h);
    ctx.restore();
  }

  // 이동 가능 영역 모서리 표시
  function drawBounds(world) {
    const b = world.bounds;
    if (!b) return;
    const a = project(-b.halfW - 14, -b.halfH - 14, 0, view);
    const c = project(b.halfW + 14, b.halfH + 14, 0, view);
    const len = 22;
    ctx.strokeStyle = 'rgba(160,220,255,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const [x, dx] of [[a.x, 1], [c.x, -1]]) {
      for (const [y, dy] of [[a.y, 1], [c.y, -1]]) {
        ctx.moveTo(x + dx * len, y);
        ctx.lineTo(x, y);
        ctx.lineTo(x, y + dy * len);
      }
    }
    ctx.stroke();
  }

  // 타이틀 화면: 터널 위를 떠다니는 깨진 창 틀
  const panes = Array.from({ length: 11 }, (_, i) => ({
    x: Math.cos(i * 2.4) * (380 + (i % 3) * 150),
    y: Math.sin(i * 2.4) * (250 + (i % 4) * 70),
    z: (i / 11) * VIEW.Z_FAR,
    rot: (i % 5 - 2) * 0.12
  }));

  function renderIdle(dt = 0) {
    if (current) {
      current = null;
      document.body.classList.remove('split');
      background.setStage(0);
      background.setTint(null, true);
    }
    idleTime += dt;
    view.camX = Math.sin(idleTime * 0.23) * 50;
    view.camY = Math.cos(idleTime * 0.31) * 30;
    setScene(0, 0, 0);
    background.update(dt, 0.45);
    background.draw(ctx, view, W, H);
    for (const pane of panes) {
      pane.z -= dt * 120;
      if (pane.z < -150) pane.z += VIEW.Z_FAR;
    }
    for (const pane of [...panes].sort((a, b) => b.z - a.z)) drawPane(pane);
  }

  function drawPane(pane) {
    const q = project(pane.x, pane.y, pane.z, view);
    const w = 190 * q.s;
    const h = 130 * q.s;
    const alpha = clamp(1 - pane.z / VIEW.Z_FAR, 0, 1) * clamp((pane.z + 150) / 250, 0, 1);
    ctx.save();
    ctx.translate(q.x, q.y);
    ctx.rotate(pane.rot + Math.sin(idleTime * 0.4 + pane.rot * 9) * 0.05);
    ctx.globalAlpha = alpha * 0.7;
    ctx.fillStyle = 'rgba(10,30,56,0.55)';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = 'rgba(80,190,230,0.3)';
    ctx.fillRect(-w / 2, -h / 2, w, h * 0.14);
    ctx.strokeStyle = '#4fd6ee';
    ctx.lineWidth = Math.max(0.8, 1.6 * q.s);
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#d8f8ff';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(w / 2 - (8 + i * 11) * q.s, -h / 2 + h * 0.07, 3 * q.s, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(215,245,255,0.55)';
    ctx.beginPath();
    ctx.moveTo(-w * 0.1, h * 0.05);
    for (const [x, y] of [[-0.3, -0.1], [-0.5, -0.05], [-0.1, 0.05], [0.12, 0.28], [0.05, 0.5], [-0.1, 0.05], [0.2, -0.06], [0.5, -0.24]]) {
      ctx.lineTo(w * x, h * y);
    }
    ctx.stroke();
    ctx.restore();
  }

  return { resize, attach, render, renderIdle };
}
