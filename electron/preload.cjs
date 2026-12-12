// 게임 창 preload: 렌더러에는 아래 함수만 노출한다.
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  windowCommand: (cmd) => ipcRenderer.send('wb:window', cmd),
  quit: () => ipcRenderer.send('wb:quit'),
  minimize: () => ipcRenderer.send('wb:minimize'),
  // 조건 팝업이 실제로 떠 있으면 그 문장, 아니면 null
  onPopup: (fn) => ipcRenderer.on('wb:popup', (_e, text) => fn(typeof text === 'string' ? text : null)),
  onBlur: (fn) => {
    const listener = () => fn();
    ipcRenderer.on('wb:blur', listener);
    return () => ipcRenderer.removeListener('wb:blur', listener);
  }
});
