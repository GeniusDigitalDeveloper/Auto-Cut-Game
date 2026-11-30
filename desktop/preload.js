// Jambatan selamat antara website (docs/) dan ciri desktop (autopost, fail).
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('acgDesktop', {
  pathForFile: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch { return ''; } },
  saveTemp: (name, buffer) => ipcRenderer.invoke('acg:saveTemp', name, buffer),
  status: () => ipcRenderer.invoke('acg:status'),
  login: (platform) => ipcRenderer.invoke('acg:login', platform),
  logout: (platform) => ipcRenderer.invoke('acg:logout', platform),
  upload: (job, opts) => ipcRenderer.invoke('acg:upload', job, opts),
  onLog: (cb) => ipcRenderer.on('acg:log', (_e, msg) => cb(msg)),
  version: () => ipcRenderer.invoke('acg:version'),
});
