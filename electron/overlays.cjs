// 게임 속 창형 객체(world.overlays)를 실제 창으로 보여 준다. 판정은 게임이 하므로
// 모든 창은 포커스를 받지 않고 클릭이 통과한다.
'use strict';

const path = require('node:path');
const { BrowserWindow, screen } = require('electron');
const { MAX_OVERLAYS } = require('./commands.cjs');

const PAD = 36; // 폭발 파편/조준점이 나갈 투명 여백 (overlay.js 의 PAD 와 같은 값)
const GAP = 8;
const LINGER_MS = { exploding: 700, charge: 380 }; // 사라진 뒤에도 연출을 마저 보여 주는 시간
const CHARGE_FOLLOW = 18; // 돌진 위치를 부드럽게 따라가는 속도

const clamp = (v, a, b) => (v < a ? a : v > b ? Math.max(a, b) : v);

function createOverlays({ getMain, getMainBounds, getZoom, onWindow, wake, onQueryShown = () => {}, log = () => {} }) {
  const live = new Map(); // id -> entry
  const dying = new Set();
  let cursor = null; // 게임 창 중심 기준 논리 px
  let parked = null; // 숨겨 둔 쿼리 팝업. 매번 새로 만들면 늦게 뜨거나 빠질 수 있어 재사용한다

  const usable = (e) => e.shown && !e.win.isDestroyed();

  // 랜섬웨어/영상 창은 게임 창 바깥 위쪽이 기본. 위에 자리가 없으면 게임 화면을 덜 가리게 옆으로 보낸다.
  function besideMain(e, m, wa, pw, ph, y) {
    const z = getZoom();
    if (clamp(y, wa.y, wa.y + wa.height - ph) + ph - m.y <= 44 * z) {
      e.side = null;
      return null;
    }
    const room = { right: (wa.x + wa.width - m.x - m.width) / pw, left: (m.x - wa.x) / pw };
    if (!e.side || room[e.side] < 0.6) e.side = room.right >= room.left ? 'right' : 'left';
    if (room[e.side] < 0.6) return null; // 옆에도 자리가 없으면 위에 겹쳐 둔다
    return [e.side === 'right' ? m.x + m.width + GAP : m.x - GAP - pw, m.y + 40 * z];
  }

  /** 패널(창에서 투명 여백을 뺀 부분)의 화면 좌상단. workArea 안으로 맞춘다. */
  function targetOf(e) {
    const { kind, x, y, w, h } = e.data;
    if (kind !== 'ad') return follow(e);
    // 광고창은 처음 뜬 자리에 고정한다 (게임 창이 흔들리거나 옮겨져도 그대로)
    const key = `${x},${y},${w},${h},${getZoom()}`;
    if (e.pin?.key !== key) e.pin = { key, at: follow(e) };
    return e.pin.at;
  }

  // 게임 창을 따라가는 위치
  function follow(e) {
    const m = getMainBounds();
    const wa = screen.getDisplayMatching(m).workArea;
    const z = getZoom();
    const { kind, x, y, w, h } = e.data;
    const pw = w * z;
    const ph = h * z;
    let px = m.x + m.width / 2 + x * z - pw / 2;
    let py = m.y + m.height / 2 + y * z - ph / 2;
    // 영상 창은 게임 창 위쪽에 두려는 경우에만 옆으로 피한다
    if (kind === 'ransom' || (kind === 'video' && y * z < -m.height / 2)) {
      [px, py] = besideMain(e, m, wa, pw, ph, py) ?? [px, py];
    }
    return [clamp(px, wa.x, wa.x + wa.width - pw), clamp(py, wa.y, wa.y + wa.height - ph)];
  }

  const sizeOf = (e) => {
    const z = getZoom();
    return [Math.round((e.data.w + PAD * 2) * z), Math.round((e.data.h + PAD * 2) * z)];
  };

  /** 위치를 갱신한다. 아직 따라가는 중이면 true */
  function place(e, dt) {
    const [tx, ty] = targetOf(e);
    let moving = false;
    if (e.data.state === 'charge' && e.pos) {
      const k = 1 - Math.exp(-dt * CHARGE_FOLLOW);
      e.pos = [e.pos[0] + (tx - e.pos[0]) * k, e.pos[1] + (ty - e.pos[1]) * k];
      if (Math.abs(tx - e.pos[0]) > 0.5 || Math.abs(ty - e.pos[1]) > 0.5) moving = true;
      else e.pos = [tx, ty];
    } else {
      e.pos = [tx, ty];
    }
    const z = getZoom();
    const [width, height] = sizeOf(e);
    const x = Math.round(e.pos[0] - PAD * z);
    const y = Math.round(e.pos[1] - PAD * z);
    const key = `${x},${y},${width},${height}`;
    if (key !== e.applied) {
      e.applied = key;
      e.win.setBounds({ x, y, width, height });
    }
    return moving;
  }

  // 조준점이 패널을 가리는 위치면 패널 좌표로 바꿔 준다
  function localCursor(e) {
    if (!cursor || !e.pos) return null;
    const m = getMainBounds();
    const z = getZoom();
    const x = Math.round((m.x + m.width / 2 - e.pos[0]) / z + cursor.x);
    const y = Math.round((m.y + m.height / 2 - e.pos[1]) / z + cursor.y);
    const edge = 18;
    return x > -edge && y > -edge && x < e.data.w + edge && y < e.data.h + edge ? { x, y } : null;
  }

  function push(e) {
    if (!e.ready || e.win.isDestroyed()) return;
    const { x, y, ...view } = e.data;
    view.cursor = localCursor(e);
    const key = JSON.stringify(view);
    if (key === e.sent) return;
    e.sent = key;
    // 조건 팝업은 다른 보조 창에 덮이면 안 된다
    if (e.data.kind === 'query' && e.shown) e.win.moveTop();
    e.win.webContents.send('wb:sat', { type: 'state', ...view });
  }

  function destroy(e) {
    if (e.data.kind === 'query') {
      onQueryShown(null);
      log(`query 창 닫음 ready=${e.ready}`);
    }
    clearTimeout(e.timer);
    dying.delete(e);
    if (live.get(e.data.id) === e) live.delete(e.data.id);
    if (!e.win.isDestroyed()) e.win.destroy();
  }

  function remove(e, instant) {
    if (e.data.kind === 'query' && e.ready && !e.win.isDestroyed()) {
      e.win.hide();
      e.shown = false;
      onQueryShown(null);
      log('query 숨김');
      live.delete(e.data.id);
      parked = e;
      return;
    }
    const linger = LINGER_MS[e.data.state];
    if (instant || !linger || !usable(e)) return destroy(e);
    live.delete(e.data.id);
    dying.add(e);
    let wait = linger;
    if (e.data.state === 'exploding') wait = Math.max(0, linger - (Date.now() - e.explodedAt));
    else e.win.webContents.send('wb:sat', { type: 'boom' });
    e.timer = setTimeout(() => destroy(e), wait);
  }

  function create(data) {
    const main = getMain();
    if (data.kind === 'query' && parked && !parked.win.isDestroyed()) {
      const e = parked;
      parked = null;
      Object.assign(e, { data, sent: '', applied: '', shown: true });
      live.set(data.id, e);
      place(e, 0);
      push(e);
      e.win.showInactive();
      e.win.moveTop();
      onQueryShown(data.text);
      log(`query 재사용 표시 visible=${e.win.isVisible()} ${JSON.stringify(e.win.getBounds())}`);
      return e;
    }
    const e = { data, ready: false, shown: false, pos: null, applied: '', sent: '', side: null, explodedAt: 0 };
    const [tx, ty] = targetOf(e);
    const z = getZoom();
    const [width, height] = sizeOf(e);
    e.win = new BrowserWindow({
      parent: main, // 소유 창은 항상 게임 창 위에 있다
      x: Math.round(tx - PAD * z), y: Math.round(ty - PAD * z), width, height,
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
        zoomFactor: z
      }
    });
    e.win.setIgnoreMouseEvents(true);
    if (data.kind === 'query') log('query 창 생성');
    live.set(data.id, e);
    onWindow?.(e.win, data.id);
    e.win.webContents.once('did-finish-load', () => {
      if (live.get(e.data.id) !== e || e.win.isDestroyed()) return;
      e.ready = true;
      e.win.webContents.setZoomFactor(getZoom());
      place(e, 0);
      push(e);
      e.shown = true;
      e.win.showInactive();
      if (e.data.kind === 'query') {
        e.win.moveTop();
        onQueryShown(e.data.text);
        log(`query 표시 visible=${e.win.isVisible()} ${JSON.stringify(e.win.getBounds())}`);
      }
      // 광고창이 눌러야 하는 창(idiot)이나 중요한 창을 덮지 않게 한다
      if (e.data.kind === 'ad') {
        for (const other of live.values()) if (other.data.kind !== 'ad' && usable(other)) other.win.moveTop();
      }
      wake();
    });
    e.win.on('closed', () => {
      if (live.get(e.data.id) === e) live.delete(e.data.id);
      dying.delete(e);
    });
    e.win.loadFile(path.join(__dirname, '..', 'overlay.html')).catch((error) => log(`${data.kind} 로드 실패 ${error.message}`));
    return e;
  }

  return {
    /** list 는 commands.cjs 를 통과한 값. instant 면 연출 없이 바로 닫는다. */
    sync(list, nextCursor, instant) {
      cursor = nextCursor;
      const ids = new Set(list.map((o) => o.id));
      for (const e of [...live.values()]) if (!ids.has(e.data.id)) remove(e, instant);
      const main = getMain();
      if (!main || main.isDestroyed() || main.isMinimized()) return;
      let following = false;
      for (const data of list) {
        let e = live.get(data.id);
        if (e && e.data.kind !== data.kind) {
          destroy(e);
          e = null;
        }
        // 연출 중인 창까지 합쳐 상한을 넘기지 않는다
        if (!e && live.size + dying.size >= MAX_OVERLAYS) continue;
        if (data.state === 'exploding' && e?.data.state !== 'exploding') {
          if (!e) continue; // 이미 터지는 중인 것은 새로 띄우지 않는다
          e.explodedAt = Date.now();
        }
        if (!e) {
          create(data);
          continue;
        }
        e.data = data;
        if (!usable(e)) continue;
        if (data.state === 'charge') following = true; // 위치는 tick 이 부드럽게 옮긴다
        else place(e, 0);
        push(e);
      }
      if (following) wake();
    },
    destroyAll() {
      for (const e of [...live.values(), ...dying]) destroy(e);
      if (parked) destroy(parked);
      parked = null;
      cursor = null;
    },
    entries: () => [...live.values()].filter(usable),
    zoomChanged() {
      for (const e of live.values()) {
        e.applied = '';
        if (e.ready && !e.win.isDestroyed()) e.win.webContents.setZoomFactor(getZoom());
      }
      wake();
    },
    /** 메인 루프에서 호출(게임 창이 움직일 때 따라간다). 아직 움직이는 창이 있으면 true */
    tick(dt) {
      let moving = false;
      for (const e of live.values()) {
        if (!usable(e)) continue;
        if (place(e, dt)) moving = true;
        push(e);
      }
      return moving;
    }
  };
}

module.exports = { createOverlays };
