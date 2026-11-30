// Jambatan selamat antara website (docs/) dan ciri desktop (autopost, fail).
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('acgDesktop', {
  pathForFile: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch { return ''; } },
  saveTemp: (name, buffer) => ipcRenderer.invoke('acg:saveTemp', name, buffer),
  status: () => ipcRenderer.invoke('acg:status'),
  installExtension: () => ipcRenderer.invoke('acg:installExtension'),
  openInChrome: (url) => ipcRenderer.invoke('acg:openInChrome', url),
  upload: (job) => ipcRenderer.invoke('acg:upload', job),
  fetchAudio: (url) => ipcRenderer.invoke('acg:fetchAudio', url),
  readTemp: (file) => ipcRenderer.invoke('acg:readTemp', file),
  onLog: (cb) => ipcRenderer.on('acg:log', (_e, msg) => cb(msg)),
  onSiteUpdate: (cb) => ipcRenderer.on('acg:siteUpdated', (_e, sha) => cb(sha)),
  version: () => ipcRenderer.invoke('acg:version'),
  updateStatus: () => ipcRenderer.invoke('acg:updateStatus'),
  checkUpdate: () => ipcRenderer.invoke('acg:checkUpdate'),
  installUpdate: () => ipcRenderer.invoke('acg:installUpdate'),
  onUpdateStatus: (cb) => ipcRenderer.on('acg:updateStatus', (_e, s) => cb(s)),
});
