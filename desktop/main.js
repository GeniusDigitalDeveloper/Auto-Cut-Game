// Auto Cut Game — versi desktop (Windows .exe).
// Membuka website yang sama (folder docs/) dalam tetingkap sendiri, dan
// mengemas kini diri secara automatik daripada GitHub Releases.
const { app, BrowserWindow, clipboard, dialog, ipcMain, net, protocol, session, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { autoUpdater } = require('electron-updater');
const autopost = require('./autopost');
const liveupdate = require('./liveupdate');

// app://site/... = folder website. Skema "secure" supaya WebCodecs, Worker dan
// File System Access berfungsi sama seperti di website.
protocol.registerSchemesAsPrivileged([{
  scheme: 'app',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
}]);

const SITE_DIR = app.isPackaged
  ? path.join(process.resourcesPath, 'site')
  : path.join(__dirname, '..', 'docs');

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let live = null; // update live website + extension (lihat liveupdate.js)
const winTitle = () => `Auto Cut Game ${app.getVersion()}${live && live.active ? ' · web ' + live.active.sha.slice(0, 7) : ''}`;

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#070b1a',
    title: winTitle(),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') },
  });
  win.loadURL('app://site/index.html');
  win.on('page-title-updated', (e) => e.preventDefault());
  // Pautan luar dibuka dalam browser biasa.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function setupUpdates() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-downloaded', async (info) => {
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      buttons: ['Restart sekarang', 'Nanti'],
      defaultId: 0,
      cancelId: 1,
      title: 'Update tersedia',
      message: `Auto Cut Game ${info.version} dah dimuat turun.`,
      detail: 'Restart sekarang untuk guna versi baru. Kalau pilih "Nanti", update dipasang bila app ditutup.\n\nJangan restart semasa video sedang dipotong.',
    });
    if (response === 0) autoUpdater.quitAndInstall();
  });
  autoUpdater.on('error', (err) => console.error('Auto update:', err?.message || err));
  // Teras app (jarang berubah): semak setiap 10 minit; muat turun hanya bahagian yang
  // berubah (blockmap). Paparan & logik pula dikemas kini live setiap minit (liveupdate.js).
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 10 * 60 * 1000);
}

/* ---------- autopost (melalui extension Chrome) & fail ---------- */
const TEMP_DIR = path.join(app.getPath('temp'), 'auto-cut-game');
const EXT_SRC = app.isPackaged ? path.join(process.resourcesPath, 'extension') : path.join(__dirname, '..', 'extension');
const EXT_DIR = path.join(app.getPath('userData'), 'chrome-extension');
const bundledExtVersion = () => { try { return JSON.parse(fs.readFileSync(path.join(EXT_SRC, 'manifest.json'), 'utf8')).version; } catch { return ''; } };
const extVersion = () => (live && live.active && live.active.ext) || bundledExtVersion();

// Salin extension ke folder tetap. Chrome muat dari sini; bila app update, extension
// nampak versi baru melalui /api/ping dan muat semula dirinya sendiri.
function syncExtension() {
  if (live && live.active && live.active.ext) return; // versi live dah disalin oleh liveupdate.js
  try {
    fs.mkdirSync(EXT_DIR, { recursive: true });
    for (const f of fs.readdirSync(EXT_SRC)) fs.copyFileSync(path.join(EXT_SRC, f), path.join(EXT_DIR, f));
  } catch (e) { console.error('Salin extension:', e.message); }
}

function findChrome() {
  const roots = [process.env['PROGRAMFILES'], process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
  for (const r of roots) {
    const p = path.join(r, 'Google', 'Chrome', 'Application', 'chrome.exe');
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function setupIpc() {
  const log = (m) => { if (win && !win.isDestroyed()) win.webContents.send('acg:log', m); };
  autopost.start({ log, extVersion });
  ipcMain.handle('acg:version', () => app.getVersion());
  ipcMain.handle('acg:status', () => autopost.status());
  ipcMain.handle('acg:installExtension', () => {
    syncExtension();
    clipboard.writeText(EXT_DIR);
    const chrome = findChrome();
    if (chrome) spawn(chrome, ['chrome://extensions/'], { detached: true, stdio: 'ignore' }).unref();
    shell.openPath(EXT_DIR);
    return { dir: EXT_DIR, chrome: !!chrome };
  });
  ipcMain.handle('acg:openInChrome', (_e, url) => {
    if (!/^https:\/\/(www\.)?(tiktok|youtube)\.com\//.test(url)) return false;
    const chrome = findChrome();
    if (chrome) spawn(chrome, [url], { detached: true, stdio: 'ignore' }).unref(); else shell.openExternal(url);
    return true;
  });
  ipcMain.handle('acg:saveTemp', async (_e, name, buffer) => {
    await fs.promises.mkdir(TEMP_DIR, { recursive: true });
    const file = path.join(TEMP_DIR, path.basename(String(name)).replace(/[<>:"/\\|?*]/g, '-'));
    await fs.promises.writeFile(file, Buffer.from(buffer));
    return file;
  });
  ipcMain.handle('acg:upload', async (_e, job) => {
    if (!job || !job.path || !fs.existsSync(job.path)) throw new Error('Fail video tak dijumpai: ' + (job && job.path));
    return autopost.upload(job);
  });
}

app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});

app.whenReady().then(() => {
  live = liveupdate.create({
    cacheRoot: path.join(app.getPath('userData'), 'site-cache'),
    bundledSite: SITE_DIR,
    extDir: EXT_DIR,
    onUpdate: (v) => {
      if (win && !win.isDestroyed()) { win.setTitle(winTitle()); win.webContents.send('acg:siteUpdated', v.sha); }
    },
  });
  protocol.handle('app', async (req) => {
    const root = live.siteDir();
    const { pathname } = new URL(req.url);
    const file = path.normalize(path.join(root, decodeURIComponent(pathname)));
    if (!file.startsWith(root)) return new Response('Not found', { status: 404 });
    const r = await net.fetch(pathToFileURL(file).toString());
    const headers = new Headers(r.headers);
    headers.set('Cache-Control', 'no-store');
    return new Response(r.body, { status: r.status, headers });
  });
  // Benarkan pilih folder output, wake lock dan notifikasi tanpa soalan tambahan.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(['fileSystem', 'screen-wake-lock', 'notifications', 'clipboard-sanitized-write'].includes(permission));
  });
  syncExtension();
  setupIpc();
  createWindow();
  setupUpdates();
  live.startPolling();
});

app.on('window-all-closed', () => app.quit());
