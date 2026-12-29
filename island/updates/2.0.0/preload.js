const { contextBridge, ipcRenderer } = require('electron');
const call = c => (...a) => ipcRenderer.invoke(c, ...a);
const api = Object.fromEntries(['load', 'save', 'rect', 'keys', 'search', 'open', 'reveal', 'copy', 'media', 'quick', 'power', 'lock', 'import', 'find-place', 'weather', 'econ', 'news', 'link', 'settings', 'notify', 'update', 'quit', 'win-open', 'dock'].map(c => [c.replace(/-(\w)/g, (_, x) => x.toUpperCase()), call(c)]));
api.on = (c, f) => ipcRenderer.on(c, (_e, d) => f(d));
contextBridge.exposeInMainWorld('daybar', api);
