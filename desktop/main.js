// Auto Cut Game — versi desktop (Windows .exe).
// Membuka website yang sama (folder docs/) dalam tetingkap sendiri, dan
// mengemas kini diri secara automatik daripada GitHub Releases.
const { app, BrowserWindow, dialog, ipcMain, net, protocol, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { autoUpdater } = require('electron-updater');
const autopost = require('./autopost');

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

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#070b1a',
    title: `Auto Cut Game ${app.getVersion()}`,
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
  autoUpdater.checkForUpdates().catch(() => {});
  // Semak semula setiap 3 jam kalau app dibiar terbuka lama.
  setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 3 * 60 * 60 * 1000);
}

/* ---------- autopost & fail (dipanggil dari website melalui preload) ---------- */
const TEMP_DIR = path.join(app.getPath('temp'), 'auto-cut-game');
function setupIpc() {
  ipcMain.handle('acg:version', () => app.getVersion());
  ipcMain.handle('acg:status', () => autopost.status());
  ipcMain.handle('acg:login', (_e, platform) => autopost.login(platform, win));
  ipcMain.handle('acg:logout', (_e, platform) => autopost.logout(platform));
  ipcMain.handle('acg:saveTemp', async (_e, name, buffer) => {
    await fs.promises.mkdir(TEMP_DIR, { recursive: true });
    const file = path.join(TEMP_DIR, path.basename(String(name)).replace(/[<>:"/\\|?*]/g, '-'));
    await fs.promises.writeFile(file, Buffer.from(buffer));
    return file;
  });
  ipcMain.handle('acg:upload', async (_e, job, opts = {}) => {
    if (!job || !job.path || !fs.existsSync(job.path)) throw new Error('Fail video tak dijumpai: ' + (job && job.path));
    const log = (m) => { if (win && !win.isDestroyed()) win.webContents.send('acg:log', m); };
    return autopost.upload(job, { show: opts.show !== false, log });
  });
}

app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const { pathname } = new URL(req.url);
    const file = path.normalize(path.join(SITE_DIR, decodeURIComponent(pathname)));
    if (!file.startsWith(SITE_DIR)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  // Benarkan pilih folder output, wake lock dan notifikasi tanpa soalan tambahan.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(['fileSystem', 'screen-wake-lock', 'notifications', 'clipboard-sanitized-write'].includes(permission));
  });
  setupIpc();
  createWindow();
  setupUpdates();
});

app.on('window-all-closed', () => app.quit());
