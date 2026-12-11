// 창 분열 중 조각 사이(바탕화면이 보이는 곳)를 덮는 투명한 창.
//
// 마우스 잠금 중에도 숨은 OS 커서는 게임 창(stage) 영역 안을 돌아다닌다. 조각 사이에서 누르면
// 클릭이 뒤의 다른 앱으로 가서 게임이 일시정지되고 그 앱이 눌린다. 이 창이 클릭을 대신 받아
// (활성화되지 않은 채) 게임 창으로 넘긴다. 창은 하나이고, 모양은 조각을 뺀 나머지다.
'use strict';

const { BrowserWindow } = require('electron');

// 불투명도를 낮추는 방식(setOpacity)은 Windows 11 에서 흰 판으로 칠해졌다. 완전 투명 창을 쓴다.
const BLANK = 'data:text/html,<body style="margin:0;cursor:none;background:transparent"></body>';

function createGapGuard({ getMain }) {
  let win = null;
  let boundsKey = '';
  let shapeKey = '';

  // 게임 창과 같은 자리에 있으므로 좌표를 그대로 넘긴다
  function forward(input) {
    if (input.type !== 'mouseDown' && input.type !== 'mouseUp') return;
    if (input.button && input.button !== 'left') return;
    const main = getMain();
    if (!main || main.isDestroyed()) return;
    main.webContents.sendInputEvent({
      type: input.type, button: 'left', clickCount: 1,
      x: Math.round(input.x ?? 0), y: Math.round(input.y ?? 0)
    });
  }

  function create(bounds) {
    win = new BrowserWindow({
      ...bounds,
      parent: getMain(),
      frame: false,
      thickFrame: false,
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      show: false,
      transparent: true,
      roundedCorners: false,
      backgroundColor: '#00000000',
      title: 'WINDOW BREAKER',
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    win.setMenu(null);
    win.webContents.on('input-event', (_event, input) => forward(input));
    win.on('closed', () => { win = null; });
    win.loadURL(BLANK).catch(() => {});
    boundsKey = shapeKey = '';
  }

  const usable = () => win && !win.isDestroyed();

  return {
    /** bounds = 게임 창 bounds, holes = 그 안에서 덮을 사각형들. 비어 있으면 숨긴다. */
    cover(bounds, holes) {
      const main = getMain();
      if (!main || main.isDestroyed()) return;
      if (!holes.length) {
        if (usable() && win.isVisible()) win.hide();
        return;
      }
      if (!usable()) create(bounds);
      const nextBounds = JSON.stringify(bounds);
      if (nextBounds !== boundsKey) {
        boundsKey = nextBounds;
        win.setBounds(bounds);
      }
      const nextShape = JSON.stringify(holes);
      if (nextShape !== shapeKey) {
        shapeKey = nextShape;
        win.setShape(holes);
      }
      if (!win.isVisible()) win.showInactive();
    },
    destroy() {
      if (usable()) win.destroy();
      win = null;
    }
  };
}

module.exports = { createGapGuard };
