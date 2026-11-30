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

// Status update teras exe dihantar ke paparan (Settings + pil di atas) dan dilog ke fail.
let updateState = { state: 'idle' };
function sendUpdate(patch) {
  updateState = { ...updateState, ...patch, appVersion: app.getVersion() };
  if (win && !win.isDestroyed()) win.webContents.send('acg:updateStatus', updateState);
}
function setupUpdates() {
  const logFile = path.join(app.getPath('userData'), 'update.log');
  const write = (lvl, args) => { try { fs.appendFileSync(logFile, `${new Date().toISOString()} ${lvl} ${args.map(String).join(' ')}\n`); } catch { /* abaikan */ } };
  autoUpdater.logger = { info: (...a) => write('INFO', a), warn: (...a) => write('WARN', a), error: (...a) => write('ERROR', a), debug: () => {} };
  ipcMain.handle('acg:updateStatus', () => ({ ...updateState, appVersion: app.getVersion(), web: live && live.active ? live.active.sha : '' }));
  ipcMain.handle('acg:checkUpdate', () => { check(); live && live.check(); return true; });
  ipcMain.handle('acg:installUpdate', () => { if (updateState.state === 'ready') autoUpdater.quitAndInstall(); return true; });
  if (!app.isPackaged) { sendUpdate({ state: 'dev' }); return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => sendUpdate({ state: 'checking', error: '' }));
  autoUpdater.on('update-not-available', () => sendUpdate({ state: 'latest' }));
  autoUpdater.on('update-available', (info) => sendUpdate({ state: 'downloading', version: info.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => sendUpdate({ state: 'downloading', percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', async (info) => {
    sendUpdate({ state: 'ready', version: info.version, percent: 100 });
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
  autoUpdater.on('error', (err) => sendUpdate({ state: 'error', error: String(err?.message || err).split('\n')[0].slice(0, 200) }));
  // Teras app (jarang berubah): semak setiap 10 minit; muat turun hanya bahagian yang
  // berubah (blockmap). Paparan & logik pula dikemas kini live setiap minit (liveupdate.js).
  let busy = false;
  function check() {
    if (busy || updateState.state === 'downloading' || updateState.state === 'ready') return;
    busy = true;
    autoUpdater.checkForUpdates().catch(() => {}).finally(() => { busy = false; });
  }
  check();
  setInterval(check, 10 * 60 * 1000);
  setupUpdates.check = check;
}

/* ---------- autopost (melalui extension Chrome) & fail ---------- */
const TEMP_DIR = path.join(app.getPath('temp'), 'auto-cut-game');
const EXT_SRC = app.isPackaged ? path.join(process.resourcesPath, 'extension') : path.join(__dirname, '..', 'extension');
// Folder extension di tempat yang mudah dicari dalam dialog "Load unpacked" Chrome:
// Windows: C:\AutoCutGame\chrome-extension (fallback ke folder data app kalau tak boleh tulis).
const EXT_DIR = (() => {
  if (process.platform === 'win32') {
    const dir = path.join((process.env.SystemDrive || 'C:') + '\\', 'AutoCutGame', 'chrome-extension');
    try { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); return dir; } catch { /* guna fallback */ }
  }
  return path.join(app.getPath('userData'), 'chrome-extension');
})();
const bundledExtVersion = () => { try { return JSON.parse(fs.readFileSync(path.join(EXT_SRC, 'manifest.json'), 'utf8')).version; } catch { return ''; } };
const extVersion = () => (live && live.active && live.active.ext) || bundledExtVersion();

// Salin extension ke folder tetap. Chrome muat dari sini; bila app update, extension
// nampak versi baru melalui /api/ping dan muat semula dirinya sendiri.
function syncExtension() {
  try {
    fs.mkdirSync(EXT_DIR, { recursive: true });
    // Versi live (lebih baru) kalau ada, kalau tidak versi dalam installer.
    const liveExt = live && live.active && path.join(live.active.dir, 'ext');
    const src = liveExt && fs.existsSync(liveExt) ? liveExt : EXT_SRC;
    for (const f of fs.readdirSync(src)) fs.copyFileSync(path.join(src, f), path.join(EXT_DIR, f));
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

// yt-dlp (alat sumber terbuka untuk ambil audio YouTube). Windows: muat turun yt-dlp.exe sekali.
let ytDlpPath = null;
async function ytDlp() {
  if (ytDlpPath && fs.existsSync(ytDlpPath)) return ytDlpPath;
  if (process.platform !== 'win32') return (ytDlpPath = 'yt-dlp');
  const dir = path.join(app.getPath('userData'), 'bin');
  const exe = path.join(dir, 'yt-dlp.exe');
  if (!fs.existsSync(exe)) {
    await fs.promises.mkdir(dir, { recursive: true });
    const r = await net.fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe');
    if (!r.ok) throw new Error('Tak dapat muat turun yt-dlp (' + r.status + ')');
    await fs.promises.writeFile(exe + '.part', Buffer.from(await r.arrayBuffer()));
    await fs.promises.rename(exe + '.part', exe);
  } else if (Date.now() - fs.statSync(exe).mtimeMs > 7 * 864e5) {
    // YouTube kerap berubah: kemas kini yt-dlp seminggu sekali (di belakang).
    spawn(exe, ['-U'], { windowsHide: true, stdio: 'ignore' }).on('close', () => { try { fs.utimesSync(exe, new Date(), new Date()); } catch { /* abaikan */ } });
  }
  return (ytDlpPath = exe);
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
  // Lagu dari link YouTube (tiada API key): guna yt-dlp, dimuat turun sekali ke folder app.
  ipcMain.handle('acg:fetchAudio', async (_e, url) => {
    if (!/^https:\/\/(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//.test(String(url))) throw new Error('Link YouTube tak sah');
    const exe = await ytDlp();
    await fs.promises.mkdir(TEMP_DIR, { recursive: true });
    const out = await new Promise((resolve, reject) => {
      const p = spawn(exe, ['-f', 'bestaudio[ext=m4a]/bestaudio', '--no-playlist', '--no-warnings', '--no-simulate',
        '--print', 'title', '--print', 'after_move:filepath', '-o', path.join(TEMP_DIR, 'lagu-%(id)s.%(ext)s'), String(url)],
        { windowsHide: true });
      let so = '', se = '';
      p.stdout.on('data', d => { so += d; });
      p.stderr.on('data', d => { se += d; });
      const timer = setTimeout(() => { p.kill(); reject(new Error('Masa tamat muat turun lagu')); }, 5 * 60000);
      p.on('error', (e) => { clearTimeout(timer); reject(e); });
      p.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve(so); else reject(new Error((se.trim().split('\n').pop() || 'yt-dlp gagal').slice(0, 300)));
      });
    });
    const lines = out.trim().split(/\r?\n/).filter(Boolean);
    const file = lines[lines.length - 1];
    if (!file || !fs.existsSync(file)) throw new Error('Fail lagu tak dijumpai selepas muat turun');
    return { path: file, title: lines.length > 1 ? lines[0] : path.basename(file) };
  });
  ipcMain.handle('acg:readTemp', async (_e, file) => {
    const f = path.resolve(String(file));
    if (!f.startsWith(path.resolve(TEMP_DIR))) throw new Error('Tak dibenarkan');
    const buf = await fs.promises.readFile(f);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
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
  // Mod pembangunan (npm start) guna folder docs/ terus, kecuali ACG_LIVE_URL ditetapkan.
  const liveOn = app.isPackaged || !!process.env.ACG_LIVE_URL;
  live = liveupdate.create({
    enabled: liveOn,
    cacheRoot: path.join(app.getPath('userData'), 'site-cache'),
    bundledSite: SITE_DIR,
    extDir: EXT_DIR,
    onUpdate: (v) => {
      if (win && !win.isDestroyed()) { win.setTitle(winTitle()); win.webContents.send('acg:siteUpdated', v.sha); }
    },
  });
  syncExtension();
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
  setupIpc();
  createWindow();
  setupUpdates();
  live.startPolling();
});

app.on('window-all-closed', () => app.quit());
