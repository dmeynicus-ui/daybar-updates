const { contextBridge, ipcRenderer } = require('electron');
const api = Object.fromEntries(['load', 'rects', 'press', 'icon', 'windows', 'act', 'keys', 'find', 'open', 'pin', 'go', 'set'].map(c => [c, (...a) => ipcRenderer.invoke('d-' + c, ...a)]));
api.on = (c, f) => ipcRenderer.on(c, (_e, d) => f(d));
contextBridge.exposeInMainWorld('dock', api);
