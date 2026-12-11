// 메인 창 주변의 장식용 위성 창. 포커스를 절대 가져가지 않는다.
'use strict';

const path = require('node:path');
const { BrowserWindow, screen } = require('electron');

const PANEL = { eye: [230, 240], popup: [320, 200], terminal: [360, 240] };
const PAD = 36; // 파편이 날아갈 투명 여백 (satellite.css 의 --pad 와 같은 값)
const GAP = 14;
const MAX = 6;
const ENTER_SEC = 0.45;
const CLOSE_MS = { shatter: 800, plain: 280 };

const clamp = (v, a, b) => (v < a ? a : v > b ? Math.max(a, b) : v);
const easeOutBack = (t) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);
const DIR = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
const FALLBACK = {
  left: ['left', 'right', 'top', 'bottom'],
  right: ['right', 'left', 'top', 'bottom'],
  top: ['top', 'bottom', 'right', 'left'],
  bottom: ['bottom', 'top', 'right', 'left']
};

function createSatellites({ getMain, getMainBounds, getZoom, onWindow, wake }) {
  const live = new Map(); // id -> entry
  const dying = new Set();

  // 요청한 쪽에 자리가 없으면 다른 쪽을 고른다 (생성/갱신 때 한 번만 정해서 튀지 않게)
  function pickSide(side, kind) {
    const m = getMainBounds();
    const wa = screen.getDisplayMatching(m).workArea;
    const z = getZoom();
    const [pw, ph] = PANEL[kind].map((v) => v * z);
    const room = {
      left: (m.x - wa.x) / pw,
      right: (wa.x + wa.width - m.x - m.width) / pw,
      top: (m.y - wa.y) / ph,
      bottom: (wa.y + wa.height - m.y - m.height) / ph
    };
    const found = FALLBACK[side].find((s) => room[s] >= 0.6);
    // 어디에도 자리가 없으면 게임 화면을 가장 덜 가리는 쪽
    return found ?? FALLBACK[side].reduce((best, s) => (room[s] > room[best] ? s : best));
  }

  // 같은 쪽에 이미 위성이 있으면 겹치지 않는 높이(위/가운데/아래)로 비켜 놓는다
  function pickSlot(cmd) {
    const side = pickSide(cmd.side, cmd.kind);
    let offset = cmd.offset;
    // 위/아래에 자리가 없어 옆으로 온 경우에는 원래 방향 쪽 모서리에 둔다
    if (side !== cmd.side && (cmd.side === 'top' || cmd.side === 'bottom')) offset = cmd.side === 'top' ? -1 : 1;
    const others = [...live.values()].filter((o) => o.side === side && o.id !== cmd.id);
    const gap = (v) => Math.min(Infinity, ...others.map((o) => Math.abs(o.offset - v)));
    if (gap(offset) < 0.8) offset = [-1, 1, 0].reduce((best, v) => (gap(v) > gap(best) ? v : best), offset);
    return { side, offset };
  }

  // 패널이 workArea 안에 들어오는 창 좌상단
  function targetOf(e) {
    const m = getMainBounds();
    const wa = screen.getDisplayMatching(m).workArea;
    const z = getZoom();
    const pw = PANEL[e.kind][0] * z;
    const ph = PANEL[e.kind][1] * z;
    let px;
    let py;
    if (e.side === 'left' || e.side === 'right') {
      px = e.side === 'left' ? m.x - GAP - pw : m.x + m.width + GAP;
      py = m.y + m.height / 2 + e.offset * Math.max(0, m.height - ph) / 2 - ph / 2;
    } else {
      px = m.x + m.width / 2 + e.offset * Math.max(0, m.width - pw) / 2 - pw / 2;
      py = e.side === 'top' ? m.y - GAP - ph : m.y + m.height + GAP;
    }
    px = clamp(px, wa.x, wa.x + wa.width - pw);
    py = clamp(py, wa.y, wa.y + wa.height - ph);
    return [px - PAD * z, py - PAD * z];
  }

  function sizeOf(kind) {
    const z = getZoom();
    return [Math.round((PANEL[kind][0] + PAD * 2) * z), Math.round((PANEL[kind][1] + PAD * 2) * z)];
  }

  function place(e, x, y) {
    const [width, height] = sizeOf(e.kind);
    const b = { x: Math.round(x), y: Math.round(y), width, height };
    const key = `${b.x},${b.y},${width},${height}`;
    if (key === e.applied) return;
    e.applied = key;
    e.win.setBounds(b);
  }

  const send = (e, msg) => {
    if (e.ready && !e.win.isDestroyed()) e.win.webContents.send('wb:sat', msg);
  };

  const initMessage = (e) => ({
    type: 'init', id: e.id, kind: e.kind, title: e.title, text: e.text,
    side: e.side, hp: e.hp, charge: e.charge
  });

  function open(cmd) {
    const main = getMain();
    if (!main || main.isDestroyed() || main.isMinimized()) return;
    let e = live.get(cmd.id);
    if (e && e.kind !== cmd.kind) {
      close(cmd.id, false);
      e = null;
    }
    if (e) {
      const { side, offset } = pickSlot(cmd);
      const changed = e.title !== cmd.title || e.text !== cmd.text || e.side !== side;
      Object.assign(e, { side, offset, title: cmd.title, text: cmd.text });
      if (changed) send(e, initMessage(e));
      wake();
      return;
    }
    if (live.size >= MAX) close(live.keys().next().value, false);

    e = {
      id: cmd.id, kind: cmd.kind, ...pickSlot(cmd),
      title: cmd.title, text: cmd.text, hp: 1, charge: 0,
      ready: false, shown: false, enter: 0, pos: null, applied: ''
    };
    const [tx, ty] = targetOf(e);
    const [width, height] = sizeOf(e.kind);
    e.win = new BrowserWindow({
      parent: main,
      x: Math.round(tx), y: Math.round(ty), width, height,
      useContentSize: true,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      thickFrame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      show: false,
      title: 'WINDOW BREAKER',
      webPreferences: {
        preload: path.join(__dirname, 'preload-satellite.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
        zoomFactor: getZoom()
      }
    });
    e.win.setIgnoreMouseEvents(true);
    live.set(e.id, e);
    onWindow?.(e.win, e.id);
    // 숨겨진 투명 창은 ready-to-show 가 한참 늦거나 안 올 수 있어 load 완료를 기준으로 띄운다
    e.win.webContents.once('did-finish-load', () => {
      if (live.get(e.id) !== e || e.win.isDestroyed()) return;
      e.ready = true;
      e.shown = true;
      e.win.webContents.setZoomFactor(getZoom());
      e.win.showInactive();
      send(e, initMessage(e));
      wake();
    });
    e.win.on('closed', () => {
      if (live.get(e.id) === e) live.delete(e.id);
      dying.delete(e);
    });
    e.win.loadFile(path.join(__dirname, '..', 'satellite.html')).catch(() => {});
  }

  function setState(cmd) {
    const e = live.get(cmd.id);
    if (!e) return;
    if (cmd.hp !== undefined) e.hp = cmd.hp;
    if (cmd.charge !== undefined) e.charge = cmd.charge;
    send(e, { type: 'state', hp: e.hp, charge: e.charge });
  }

  function close(id, shatter) {
    const e = live.get(id);
    if (!e) return;
    live.delete(id);
    if (!e.shown) {
      if (!e.win.isDestroyed()) e.win.destroy();
      return;
    }
    dying.add(e);
    send(e, { type: shatter ? 'shatter' : 'close' });
    e.timer = setTimeout(() => {
      dying.delete(e);
      if (!e.win.isDestroyed()) e.win.destroy();
    }, shatter ? CLOSE_MS.shatter : CLOSE_MS.plain);
  }

  return {
    open,
    setState,
    close,
    closeAll() { for (const id of [...live.keys()]) close(id, false); },
    destroyAll() {
      for (const e of [...live.values(), ...dying]) {
        clearTimeout(e.timer);
        if (!e.win.isDestroyed()) e.win.destroy();
      }
      live.clear();
      dying.clear();
    },
    entries: () => [...live.values()].filter((e) => e.shown && !e.win.isDestroyed()),
    zoomChanged() {
      for (const e of live.values()) {
        e.applied = '';
        if (e.ready && !e.win.isDestroyed()) e.win.webContents.setZoomFactor(getZoom());
      }
      wake();
    },
    /** 메인 루프에서 호출. 아직 움직이는 창이 있으면 true */
    tick(dt) {
      let moving = false;
      const k = 1 - Math.exp(-dt * 16);
      for (const e of live.values()) {
        if (!e.shown || e.win.isDestroyed()) continue;
        const [tx, ty] = targetOf(e);
        if (!e.pos) e.pos = [tx, ty];
        e.pos[0] += (tx - e.pos[0]) * k;
        e.pos[1] += (ty - e.pos[1]) * k;
        let x = e.pos[0];
        let y = e.pos[1];
        if (e.enter < 1) {
          e.enter = Math.min(1, e.enter + dt / ENTER_SEC);
          const back = (1 - easeOutBack(e.enter)) * 90; // 메인 창 쪽에서 튀어나온다
          x -= DIR[e.side][0] * back;
          y -= DIR[e.side][1] * back;
          moving = true;
        }
        if (Math.abs(tx - e.pos[0]) > 0.5 || Math.abs(ty - e.pos[1]) > 0.5) moving = true;
        else if (e.enter >= 1) { x = tx; y = ty; }
        place(e, x, y);
      }
      return moving;
    }
  };
}

module.exports = { createSatellites };
