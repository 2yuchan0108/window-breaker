// 게임 창 preload: 렌더러에는 아래 함수만 노출한다.
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  windowCommand: (cmd) => ipcRenderer.send('wb:window', cmd),
  quit: () => ipcRenderer.send('wb:quit'),
  minimize: () => ipcRenderer.send('wb:minimize'),
  onBlur: (fn) => {
    const listener = () => fn();
    ipcRenderer.on('wb:blur', listener);
    return () => ipcRenderer.removeListener('wb:blur', listener);
  }
});
