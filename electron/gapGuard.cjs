// 창 분할의 틈을 덮는 거의 투명한 창.
//
// 마우스 잠금 중에도 숨은 OS 커서는 창 영역 안을 돌아다닌다. 도려낸 틈 위에서 누르면 클릭이
// 뒤의 다른 앱으로 가서 게임이 일시정지되고 그 앱이 눌린다. 이 창이 클릭을 대신 받아
// (활성화되지 않은 채) 게임 창으로 넘긴다.
'use strict';

const { BrowserWindow } = require('electron');

const OPACITY = 0.01; // 0 이면 클릭이 통과해 버린다
const MARGIN = 1; // 배율 반올림으로 틈이 새지 않게
const BLANK = 'data:text/html,<body style="margin:0;cursor:none;background:%23000"></body>';

function createGapGuard({ getMain }) {
  const guards = []; // {win, applied}

  function forward(win, input) {
    if (input.type !== 'mouseDown' && input.type !== 'mouseUp') return;
    if (input.button && input.button !== 'left') return;
    const main = getMain();
    if (!main || main.isDestroyed()) return;
    const from = win.getContentBounds();
    const to = main.getContentBounds();
    main.webContents.sendInputEvent({
      type: input.type,
      button: 'left',
      clickCount: 1,
      x: Math.round(from.x - to.x + (input.x ?? 0)),
      y: Math.round(from.y - to.y + (input.y ?? 0))
    });
  }

  function create(bounds) {
    const win = new BrowserWindow({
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
      backgroundColor: '#000000',
      title: 'WINDOW BREAKER',
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    win.setOpacity(OPACITY);
    win.setMenu(null);
    win.webContents.on('input-event', (_event, input) => forward(win, input));
    win.loadURL(BLANK).catch(() => {});
    return { win, applied: '' };
  }

  return {
    /** 화면 좌표(DIP)의 틈 목록을 덮는다. 빈 배열이면 숨긴다. */
    cover(bands) {
      const main = getMain();
      if (!main || main.isDestroyed()) return;
      bands.forEach((band, i) => {
        const bounds = {
          x: Math.round(band.x - MARGIN),
          y: Math.round(band.y - MARGIN),
          width: Math.round(band.width + MARGIN * 2),
          height: Math.round(band.height + MARGIN * 2)
        };
        const g = (guards[i] ??= create(bounds));
        const key = `${bounds.x},${bounds.y},${bounds.width},${bounds.height}`;
        if (key !== g.applied) {
          g.applied = key;
          g.win.setBounds(bounds);
        }
        if (!g.win.isVisible()) g.win.showInactive();
      });
      for (const g of guards.slice(bands.length)) if (!g.win.isDestroyed() && g.win.isVisible()) g.win.hide();
    },
    destroy() {
      for (const g of guards) if (!g.win.isDestroyed()) g.win.destroy();
      guards.length = 0;
    }
  };
}

module.exports = { createGapGuard };
