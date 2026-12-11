// 위성 창 preload: 메인 프로세스의 연출 메시지를 받기만 한다.
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('satellite', {
  onMessage: (fn) => ipcRenderer.on('wb:sat', (_event, msg) => fn(msg))
});
