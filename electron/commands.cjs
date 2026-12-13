// 렌더러에서 온 창 명령 검증. 여기를 통과한 값만 창을 움직인다.
'use strict';

const LIMITS = { minW: 560, minH: 480, maxW: 1200, maxH: 800 };
const SIDES = ['left', 'right', 'top', 'bottom'];
const KINDS = ['eye', 'popup', 'terminal'];
const MAX_OVERLAYS = 14;
const OVERLAY_STATES = {
  idiot: ['open', 'exploding'],
  bomb: ['warn', 'armed', 'charge'],
  ransom: ['locked', 'failed', 'paid'],
  ad: ['open'],
  video: ['play', 'buffering', 'rewind', 'adding'],
  query: ['read']
};
const OVERLAY_SIZE = { idiot: [220, 170], bomb: [200, 210], ransom: [320, 190], ad: [230, 150], video: [320, 220], query: [480, 100] };
const TARGETS = ['virus', 'worm', 'trojan'];

const num = (v, min, max, def) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;

const text = (v, max) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').slice(0, max) : '';

const satId = (v) => {
  if (typeof v !== 'string' && !Number.isFinite(v)) return null;
  const s = text(String(v), 64);
  return s.length ? s : null;
};

/** 창형 객체 하나. 알 수 없는 종류나 id 가 없으면 null */
function parseOverlay(o) {
  if (!o || typeof o !== 'object' || !Object.hasOwn(OVERLAY_STATES, o.kind)) return null;
  const id = satId(o.id);
  if (!id) return null;
  const { kind } = o;
  const [w, h] = OVERLAY_SIZE[kind];
  const out = {
    id,
    kind,
    x: num(o.x, -4000, 4000, 0),
    y: num(o.y, -4000, 4000, 0),
    w: num(o.w, 120, 480, w),
    h: num(o.h, 100, 360, h),
    state: OVERLAY_STATES[kind].includes(o.state) ? o.state : OVERLAY_STATES[kind][0]
  };
  if (kind === 'idiot') {
    out.hitsLeft = Math.round(num(o.hitsLeft, 0, 9, 3));
  } else if (kind === 'ad') {
    out.variant = Math.round(num(o.variant, 0, 5, 0));
  } else if (kind === 'query') {
    out.text = text(o.text, 80);
    out.join = o.join === 'OR' ? 'OR' : 'AND';
    out.rows = Math.round(num(o.rows, 1, 4, 3));
    out.cols = Math.round(num(o.cols, 1, 4, 3));
    out.terms = (Array.isArray(o.terms) ? o.terms.slice(0, 2) : []).map((t) => ({
      key: ['색', '행', '열'].includes(t?.key) ? t.key : '색',
      value: typeof t?.value === 'number' ? num(t.value, 1, 4, 1) : text(t?.value, 4),
      not: !!t?.not
    }));
    out.left = num(o.left, 0, 99, 0);
    out.total = num(o.total, 0, 99, 0);
  } else if (kind === 'video') {
    out.progress = num(o.progress, 0, 1, 0);
    out.favorites = (Array.isArray(o.favorites) ? o.favorites.slice(0, 6) : [])
      .map((name) => text(name, 20)).filter(Boolean);
  } else {
    out.timeLeft = num(o.timeLeft, 0, 999, 0);
    out.timeMax = num(o.timeMax, 0, 999, 0);
    if (kind === 'bomb') out.targetType = TARGETS.includes(o.targetType) ? o.targetType : TARGETS[0];
    else {
      out.points = Math.round(num(o.points, 0, 1e7, 0));
      out.goal = Math.round(num(o.goal, 0, 1e7, 0));
    }
  }
  return out;
}

/** 창 분열 배치. 쓸 수 없는 값이면 null (= 원래 창) */
function parseLayout({ stageW, stageH, pieces }) {
  const w = num(stageW, 320, 4000, null);
  const h = num(stageH, 240, 3000, null);
  if (w === null || h === null || !Array.isArray(pieces)) return null;
  const out = [];
  for (const p of pieces.slice(0, 4)) {
    if (!p || ![p.x, p.y, p.w, p.h].every(Number.isFinite)) continue;
    const x = num(p.x, 0, w, 0);
    const y = num(p.y, 0, h, 0);
    const piece = { x, y, w: num(p.x + p.w, 0, w, 0) - x, h: num(p.y + p.h, 0, h, 0) - y };
    if (piece.w >= 1 && piece.h >= 1) out.push(piece);
  }
  return out.length ? { stageW: w, stageH: h, pieces: out } : null;
}

/** 잘못된 명령이면 null, 아니면 정규화한 복사본을 돌려준다. */
function parseCommand(cmd) {
  if (!cmd || typeof cmd !== 'object') return null;
  const action = cmd.action;
  switch (action) {
    case 'shake':
      return { action, power: num(cmd.power, 0, 40, 8), duration: num(cmd.duration, 0, 6, 0.3) };
    case 'resize':
      return {
        action,
        width: num(cmd.width, LIMITS.minW, LIMITS.maxW, null),
        height: num(cmd.height, LIMITS.minH, LIMITS.maxH, null),
        duration: num(cmd.duration, 0, 20, 0.5)
      };
    case 'move':
      return {
        action,
        dx: num(cmd.dx, -4000, 4000, 0),
        dy: num(cmd.dy, -4000, 4000, 0),
        duration: num(cmd.duration, 0, 20, 0.6)
      };
    case 'wander':
      return {
        action,
        radius: num(cmd.radius, 0, 600, 80),
        speed: num(cmd.speed, 0, 2000, 1.2),
        duration: num(cmd.duration, 0, 180, 6)
      };
    case 'reset':
      return { action, duration: num(cmd.duration, 0, 10, 0.5) };
    case 'satellite': {
      const id = satId(cmd.id);
      if (!id) return null;
      return {
        action,
        id,
        side: SIDES.includes(cmd.side) ? cmd.side : 'right',
        offset: num(cmd.offset, -1, 1, 0),
        kind: KINDS.includes(cmd.kind) ? cmd.kind : 'popup',
        title: text(cmd.title, 60),
        text: text(cmd.text, 600)
      };
    }
    case 'satelliteState': {
      const id = satId(cmd.id);
      if (!id) return null;
      const out = { action, id };
      if (Number.isFinite(cmd.hp)) out.hp = num(cmd.hp, 0, 1, 1);
      if (Number.isFinite(cmd.charge)) out.charge = num(cmd.charge, 0, 1, 0);
      return out;
    }
    case 'closeSatellite': {
      const id = satId(cmd.id);
      return id ? { action, id, shatter: !!cmd.shatter } : null;
    }
    case 'split': return { action, layout: parseLayout(cmd) };
    case 'pause':
      return { action, paused: !!cmd.paused };
    case 'closeAllSatellites':
    case 'closeAllOverlays':
      return { action };
    case 'overlays': {
      if (!Array.isArray(cmd.list)) return null;
      const list = [];
      const seen = new Set();
      for (const raw of cmd.list.slice(0, MAX_OVERLAYS * 2)) {
        const o = parseOverlay(raw);
        if (!o || seen.has(o.id) || list.length >= MAX_OVERLAYS) continue;
        seen.add(o.id);
        list.push(o);
      }
      const c = cmd.cursor;
      const cursor = c && Number.isFinite(c.x) && Number.isFinite(c.y)
        ? { x: num(c.x, -4000, 4000, 0), y: num(c.y, -4000, 4000, 0) }
        : null;
      return { action, list, cursor };
    }
    default:
      return null;
  }
}

module.exports = { parseCommand, LIMITS, MAX_OVERLAYS };
