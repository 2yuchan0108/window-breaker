// 렌더러에서 온 창 명령 검증. 여기를 통과한 값만 창을 움직인다.
'use strict';

const LIMITS = { minW: 560, minH: 480, maxW: 1200, maxH: 800 };
const SIDES = ['left', 'right', 'top', 'bottom'];
const KINDS = ['eye', 'popup', 'terminal'];

const num = (v, min, max, def) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;

const text = (v, max) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').slice(0, max) : '';

const satId = (v) => {
  if (typeof v !== 'string' && !Number.isFinite(v)) return null;
  const s = text(String(v), 64);
  return s.length ? s : null;
};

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
    case 'pause':
      return { action, paused: !!cmd.paused };
    case 'closeAllSatellites':
      return { action };
    default:
      return null;
  }
}

module.exports = { parseCommand, LIMITS };
