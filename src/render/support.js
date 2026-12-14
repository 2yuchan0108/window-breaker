// 지원 아이콘과 그 효과의 그림. 모양과 색으로 종류를 가른다(평면 네온: 어두운 면 + 빛나는 윤곽).
// 적·아이템과 다른 공통 표식: 흰 점선 고리, 아래의 한글 이름표, 부순 만큼 차는 호.
import { TAU, clamp, project } from '../core/shared.js';
import { SUPPORT_KINDS, droneAt } from '../content/support.js';
import { rgba, pathPoints, polyPath, FONT_UI } from './util.js';
import { drawGlow } from './sprites.js';

const FILL = '#0a1024';
const TOAST_TIME = 1.7;
const FLY_TIME = 0.4;

function neon(g, color, width) {
  g.fillStyle = FILL;
  g.fill();
  g.lineJoin = 'round';
  g.strokeStyle = rgba(color, 0.3);
  g.lineWidth = width * 2.6;
  g.stroke();
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

// 지원기(화살촉). 아이콘 속 그림과 실제 지원기가 같은 모양이다.
function drone(g, x, y, s, color, t) {
  g.save();
  g.translate(x, y);
  drawGlow(g, color, 0, s * 0.7, s * (0.9 + Math.sin(t * 22) * 0.15), 0.7);
  pathPoints(g, [0, -s, s * 0.8, s * 0.65, 0, s * 0.25, -s * 0.8, s * 0.65]);
  neon(g, color, Math.max(1, s * 0.16));
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(0, 0, s * 0.17, 0, TAU); g.fill();
  g.restore();
}

// 종류별 그림. 원점 중심, 반지름 R.
export function drawGlyph(g, kind, R, t) {
  const color = SUPPORT_KINDS[kind].color;
  const line = Math.max(1.4, R * 0.11);
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (kind === 'shield') {
    const crest = (k) => {
      g.beginPath();
      g.moveTo(0, -R * k);
      g.lineTo(R * 0.88 * k, -R * 0.66 * k);
      g.bezierCurveTo(R * 0.88 * k, R * 0.3 * k, R * 0.45 * k, R * 0.82 * k, 0, R * 1.06 * k);
      g.bezierCurveTo(-R * 0.45 * k, R * 0.82 * k, -R * 0.88 * k, R * 0.3 * k, -R * 0.88 * k, -R * 0.66 * k);
      g.closePath();
    };
    crest(1.05);
    neon(g, color, line);
    const beat = (t * 0.9) % 1;
    crest(0.45 + beat * 0.5);
    g.strokeStyle = rgba(color, 0.55 * (1 - beat));
    g.lineWidth = line * 0.7;
    g.stroke();
    g.beginPath();
    g.moveTo(-R * 0.36, -R * 0.02); g.lineTo(-R * 0.06, R * 0.3); g.lineTo(R * 0.42, -R * 0.3);
    g.strokeStyle = '#ffffff';
    g.lineWidth = line * 1.3;
    g.stroke();
  } else if (kind === 'scan') {
    g.rotate(Math.sin(t * 1.6) * 0.14);
    const a = R * 0.36;
    const b = R * 1.02;
    const cross = () => pathPoints(g, [-a, -b, a, -b, a, -a, b, -a, b, a, a, a, a, b, -a, b, -a, a, -b, a, -b, -a, -a, -a]);
    cross();
    neon(g, color, line);
    g.save();
    cross();
    g.clip();
    const y = Math.sin(t * 3.2) * b;
    g.fillStyle = rgba(color, 0.45);
    g.fillRect(-b, y - R * 0.13, b * 2, R * 0.26);
    g.fillStyle = '#ffffff';
    g.fillRect(-b, y - R * 0.03, b * 2, R * 0.06);
    g.restore();
  } else if (kind === 'slow') {
    // 모래시계: 모래가 천천히 떨어지고, 다 떨어지면 뒤집힌다
    const cycle = (t * 0.4) % 1;
    const run = Math.min(1, cycle / 0.82);
    g.rotate(cycle > 0.82 ? ((cycle - 0.82) / 0.18) * Math.PI : 0);
    const w = R * 0.82;
    const h = R * 1.02;
    const glass = () => pathPoints(g, [-w, -h, w, -h, w * 0.14, 0, w, h, -w, h, -w * 0.14, 0]);
    glass();
    neon(g, color, line);
    g.save();
    glass();
    g.clip();
    g.fillStyle = rgba(color, 0.75);
    g.fillRect(-w, -h * 0.72 * (1 - run), w * 2, h * 0.72 * (1 - run));
    g.fillRect(-w, h - h * 0.72 * run, w * 2, h * 0.72 * run);
    g.fillStyle = '#ffffff';
    if (run < 1) g.fillRect(-R * 0.04, 0, R * 0.08, h);
    g.restore();
    g.strokeStyle = color;
    g.lineWidth = line * 1.5;
    g.beginPath();
    for (const y of [-h, h]) { g.moveTo(-w * 1.18, y); g.lineTo(w * 1.18, y); }
    g.stroke();
  } else if (kind === 'helper') {
    g.strokeStyle = rgba(color, 0.4);
    g.lineWidth = line * 0.6;
    g.beginPath(); g.ellipse(0, 0, R * 0.95, R * 0.5, 0, 0, TAU); g.stroke();
    polyPath(g, 6, R * 0.42, t * 0.8);
    neon(g, color, line);
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(0, 0, R * 0.13, 0, TAU); g.fill();
    for (const off of [0, Math.PI]) {
      const a = t * 2.2 + off;
      drone(g, Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.5, R * (0.42 + Math.sin(a) * 0.08), color, t);
    }
  } else {
    // 복원: 거꾸로 도는 화살표 안의 뛰는 하트
    g.save();
    g.rotate(-t * 1.8);
    g.beginPath(); g.arc(0, 0, R * 0.92, 0.5, TAU - 0.35);
    g.strokeStyle = rgba(color, 0.3); g.lineWidth = line * 3.2; g.stroke();
    g.strokeStyle = color; g.lineWidth = line * 1.5; g.stroke();
    const end = 0.5;
    const x = Math.cos(end) * R * 0.92;
    const y = Math.sin(end) * R * 0.92;
    g.translate(x, y);
    g.rotate(end - Math.PI / 2);
    pathPoints(g, [R * 0.32, 0, -R * 0.1, -R * 0.3, -R * 0.1, R * 0.3]);
    g.fillStyle = color;
    g.fill();
    g.restore();
    const k = 0.5 * (1 + Math.max(0, Math.sin(t * 5)) * 0.18);
    g.beginPath();
    g.moveTo(0, R * 0.85 * k);
    g.bezierCurveTo(-R * 1.4 * k, -R * 0.1 * k, -R * 0.65 * k, -R * 1.15 * k, 0, -R * 0.4 * k);
    g.bezierCurveTo(R * 0.65 * k, -R * 1.15 * k, R * 1.4 * k, -R * 0.1 * k, 0, R * 0.85 * k);
    neon(g, color, line * 0.8);
  }
  g.restore();
}

function label(g, text, x, y, color, size = 12) {
  g.font = `800 ${size}px ${FONT_UI}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const w = g.measureText(text).width + 14;
  g.fillStyle = 'rgba(5,9,22,0.85)';
  g.fillRect(x - w / 2, y - size * 0.75, w, size * 1.5);
  g.strokeStyle = color;
  g.lineWidth = 1.2;
  g.strokeRect(x - w / 2, y - size * 0.75, w, size * 1.5);
  g.fillStyle = '#ffffff';
  g.fillText(text, x, y + 0.5);
}

export function drawSupport(g, s, view, t) {
  const q = project(s.x, s.y, s.z, view);
  const color = s.color;
  // 튀어나오며 등장, 사라지기 전에는 깜빡인다
  const u = Math.min(1, s.age / 0.35);
  const pop = u < 1 ? u * (1 + Math.sin(u * Math.PI) * 0.35) : 1;
  const left = s.life - s.age;
  const R = s.r * q.s * 0.82 * pop * (s.hitFlash > 0 ? 1.1 : 1);
  if (R < 1) return;
  g.save();
  g.translate(q.x, q.y + Math.sin(t * 3 + s.fy * 6) * 2.5);
  if (left < 2) g.globalAlpha *= 0.45 + 0.55 * Math.abs(Math.cos(left * Math.PI * 3));
  drawGlow(g, color, 0, 0, R * 2.7, 0.5);
  // 흰 점선 고리: 아군 표식
  g.setLineDash([R * 0.34, R * 0.26]);
  g.lineDashOffset = -t * R * 0.9;
  g.strokeStyle = 'rgba(255,255,255,0.75)';
  g.lineWidth = 1.5;
  g.beginPath(); g.arc(0, 0, R * 1.55, 0, TAU); g.stroke();
  g.setLineDash([]);
  const done = clamp(1 - s.hp / s.maxHp, 0, 1);
  if (done > 0) {
    g.strokeStyle = color;
    g.lineWidth = 4;
    g.beginPath(); g.arc(0, 0, R * 1.55, -Math.PI / 2, -Math.PI / 2 + TAU * done); g.stroke();
  }
  drawGlyph(g, s.kind, R, t);
  if (s.hitFlash > 0) drawGlow(g, '#ffffff', 0, 0, R * 1.6, 0.75);
  label(g, SUPPORT_KINDS[s.kind].name, 0, R * 1.55 + 11, color);
  if (s.first) {
    g.font = `700 11px ${FONT_UI}`;
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(0,0,0,0.8)';
    g.strokeText('겨눠 쏘면 획득', 0, -R * 1.55 - 10);
    g.fillStyle = '#ffffff';
    g.fillText('겨눠 쏘면 획득', 0, -R * 1.55 - 10);
  }
  // 등장 고리
  if (s.age < 0.6) {
    const k = s.age / 0.6;
    g.strokeStyle = rgba(color, 1 - k);
    g.lineWidth = 2.5;
    g.beginPath(); g.arc(0, 0, R * (1.4 + k * 2), 0, TAU); g.stroke();
  }
  g.restore();
}

export function createSupportView() {
  let toasts = [];
  let flights = []; // 얻은 효과가 기체로 날아간다
  let shards = [];  // 보호막 파편
  let sweep = 0;    // 백신의 화면 훑기

  function reset() {
    toasts = [];
    flights = [];
    shards = [];
    sweep = 0;
  }

  function on({ phase, kind, x, y, z }) {
    const info = SUPPORT_KINDS[kind];
    if (!info) return;
    if (phase === 'get') {
      toasts = toasts.filter((o) => o.at !== 'icon');
      toasts.push({ at: 'icon', x, y, z, color: info.color, title: info.name, sub: info.get, age: 0 });
      flights.push({ x, y, z, kind, age: 0 });
      if (kind === 'scan') sweep = 0.6;
    } else if (phase === 'end') {
      if (kind !== 'scan') toasts.push({ at: 'ship', color: info.color, title: `${info.name} 끝`, age: 0 });
    } else if (phase === 'block') {
      toasts.push({ at: 'ship', color: info.color, title: '보호막이 막았다!', age: 0 });
      shards = Array.from({ length: 14 }, (_, i) => ({ a: (i / 14) * TAU, speed: 120 + (i % 3) * 70, spin: (i % 5) - 2, age: 0, x, y }));
    }
  }

  function update(dt) {
    for (const list of [toasts, flights, shards]) for (const o of list) o.age += dt;
    toasts = toasts.filter((o) => o.age < TOAST_TIME);
    flights = flights.filter((o) => o.age < FLY_TIME);
    shards = shards.filter((o) => o.age < 0.55);
    sweep = Math.max(0, sweep - dt);
  }

  // 기체 둘레의 효과 (기체 뒤에 이어 그린다)
  function drawShip(g, world, view, t) {
    const p = world.player;
    if (!p || p.alive === false) return;
    const buffs = world.buffs ?? {};
    const q = project(p.x, p.y, 0, view);
    if (buffs.helper > 0) {
      const blink = buffs.helper < 2 ? 0.4 + 0.6 * Math.abs(Math.cos(buffs.helper * Math.PI * 3)) : 1;
      g.save();
      g.globalAlpha *= blink;
      for (const i of [0, 1]) {
        const at = droneAt(world, i);
        const d = project(at.x, at.y, 0, view);
        drone(g, d.x, d.y, 13, SUPPORT_KINDS.helper.color, t + i);
      }
      g.restore();
    }
    if (buffs.shield > 0) {
      // 둥근 막과 도는 방패판 세 장 (피격 직후 무적의 육각형과 헷갈리지 않게)
      const color = SUPPORT_KINDS.shield.color;
      const r = 54 + Math.sin(t * 4) * 2;
      g.save();
      g.translate(q.x, q.y);
      const skin = g.createRadialGradient(0, 0, r * 0.5, 0, 0, r);
      skin.addColorStop(0, rgba(color, 0));
      skin.addColorStop(1, rgba(color, 0.22));
      g.fillStyle = skin;
      g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
      g.strokeStyle = rgba(color, 0.5);
      g.lineWidth = 1;
      g.stroke();
      for (let i = 0; i < 3; i++) {
        const a = t * 1.3 + (i / 3) * TAU;
        g.strokeStyle = rgba(color, 0.95);
        g.lineWidth = 4;
        g.beginPath(); g.arc(0, 0, r, a, a + 1.1); g.stroke();
        g.save();
        g.translate(Math.cos(a + 0.55) * r, Math.sin(a + 0.55) * r);
        pathPoints(g, [-7, -6, 0, -8, 7, -6, 5, 3, 0, 8, -5, 3]);
        neon(g, color, 1.5);
        g.restore();
      }
      g.restore();
    }
    if (buffs.scan > 0) {
      const color = SUPPORT_KINDS.scan.color;
      for (const off of [0, 0.5]) {
        const u = (t * 1.6 + off) % 1;
        g.strokeStyle = rgba(color, 0.8 * (1 - u));
        g.lineWidth = 2;
        g.beginPath(); g.arc(q.x, q.y, 24 + u * 110, 0, TAU); g.stroke();
      }
    }
    for (const o of shards) {
      const d = 46 + o.speed * o.age;
      g.save();
      g.translate(q.x + Math.cos(o.a) * d, q.y + Math.sin(o.a) * d);
      g.rotate(o.a + o.spin * o.age * 6);
      g.globalAlpha *= 1 - o.age / 0.55;
      pathPoints(g, [0, -7, 6, 4, -6, 4]);
      neon(g, SUPPORT_KINDS.shield.color, 1.5);
      g.restore();
    }
  }

  // 화면 전체: 감속의 보랏빛 가장자리, 백신의 훑기, 날아가는 빛과 알림 글
  function drawScreen(g, world, view, W, H, t) {
    const buffs = world.buffs ?? {};
    const p = world.player;
    if (!p) return;
    if (buffs.slow > 0) {
      const color = SUPPORT_KINDS.slow.color;
      // 끝나기 1.5초 전부터 깜빡여 알린다
      const k = buffs.slow < 1.5 ? 0.35 + 0.65 * Math.abs(Math.cos(buffs.slow * Math.PI * 3)) : 1;
      const edge = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.36, W / 2, H / 2, Math.hypot(W, H) * 0.56);
      edge.addColorStop(0, rgba(color, 0));
      edge.addColorStop(1, rgba(color, 0.3 * k));
      g.fillStyle = edge;
      g.fillRect(0, 0, W, H);
    }
    if (sweep > 0) {
      const y = (1 - sweep / 0.6) * H;
      const color = SUPPORT_KINDS.scan.color;
      g.fillStyle = rgba(color, 0.16);
      g.fillRect(0, y - 70, W, 70);
      g.fillStyle = rgba(color, 0.9);
      g.fillRect(0, y - 2, W, 3);
    }
    const ship = project(p.x, p.y, 0, view);
    for (const f of flights) {
      const from = project(f.x, f.y, f.z, view);
      const u = f.age / FLY_TIME;
      const at = (k) => ({ x: from.x + (ship.x - from.x) * k * k, y: from.y + (ship.y - from.y) * k * k - Math.sin(k * Math.PI) * 50 });
      const color = SUPPORT_KINDS[f.kind].color;
      for (let i = 4; i >= 0; i--) {
        const q = at(Math.max(0, u - i * 0.06));
        drawGlow(g, color, q.x, q.y, 18 - i * 2.6, 0.95 - i * 0.16);
      }
    }
    for (const o of toasts) {
      const u = o.age / TOAST_TIME;
      const q = o.at === 'ship' ? { x: ship.x, y: ship.y - 66 } : project(o.x, o.y, o.z, view);
      const x = clamp(q.x, 110, W - 110);
      const y = clamp(q.y - u * 30, 120, H - 110);
      g.save();
      g.globalAlpha *= u > 0.75 ? (1 - u) / 0.25 : 1;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 4;
      g.lineJoin = 'round';
      g.strokeStyle = 'rgba(0,0,0,0.85)';
      g.font = `900 ${o.sub ? 22 : 15}px ${FONT_UI}`;
      g.strokeText(o.title, x, y);
      g.fillStyle = o.color;
      g.fillText(o.title, x, y);
      if (o.sub) {
        g.font = `700 13px ${FONT_UI}`;
        g.strokeText(o.sub, x, y + 20);
        g.fillStyle = '#ffffff';
        g.fillText(o.sub, x, y + 20);
      }
      g.restore();
    }
  }

  return { reset, on, update, drawShip, drawScreen };
}
