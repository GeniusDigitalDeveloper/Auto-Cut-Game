// Jambatan selamat antara website (docs/) dan ciri desktop (autopost, fail).
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('acgDesktop', {
  pathForFile: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch { return ''; } },
  saveTemp: (name, buffer) => ipcRenderer.invoke('acg:saveTemp', name, buffer),
  status: () => ipcRenderer.invoke('acg:status'),
  installExtension: () => ipcRenderer.invoke('acg:installExtension'),
  openInChrome: (url) => ipcRenderer.invoke('acg:openInChrome', url),
  upload: (job) => ipcRenderer.invoke('acg:upload', job),
  onLog: (cb) => ipcRenderer.on('acg:log', (_e, msg) => cb(msg)),
  version: () => ipcRenderer.invoke('acg:version'),
});
