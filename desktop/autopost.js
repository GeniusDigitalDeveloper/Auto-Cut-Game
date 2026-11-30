// Autopost YouTube & TikTok tanpa API key: app buka halaman upload rasmi dalam
// tetingkap sendiri (akaun yang ustaz login sekali) dan isi borang secara automatik.
// Nota: bergantung pada rupa halaman upload. Kalau platform tukar UI, kemas kini fail ini.
const { BrowserWindow, net, session, powerSaveBlocker } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

// UA Chrome biasa: Google/TikTok menolak login dari UA "Electron".
const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

const PLATFORMS = {
  youtube: {
    name: 'YouTube',
    partition: 'persist:youtube',
    loginUrl: 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fstudio.youtube.com%2F',
    cookieUrl: 'https://www.youtube.com',
    cookies: ['SAPISID', '__Secure-3PAPISID'],
  },
  tiktok: {
    name: 'TikTok',
    partition: 'persist:tiktok',
    loginUrl: 'https://www.tiktok.com/login',
    cookieUrl: 'https://www.tiktok.com',
    cookies: ['sessionid', 'sessionid_ss'],
  },
};

const mocked = new Set();
function ses(platform) {
  const s = session.fromPartition(PLATFORMS[platform].partition);
  s.setUserAgent(CHROME_UA);
  // Ujian automatik sahaja: ACG_MOCK_DIR menggantikan laman sebenar dengan halaman tiruan.
  if (process.env.ACG_MOCK_DIR && !mocked.has(platform)) {
    mocked.add(platform);
    const dir = process.env.ACG_MOCK_DIR;
    s.protocol.handle('https', async (req) => {
      const u = new URL(req.url);
      if (u.hostname === 'mock.result') {
        fs.writeFileSync(path.join(dir, `result-${platform}.json`), await req.text());
        return new Response('ok');
      }
      return net.fetch(pathToFileURL(path.join(dir, `${platform}.html`)).toString());
    });
  }
  return s;
}

async function isLoggedIn(platform) {
  const p = PLATFORMS[platform];
  const cookies = await ses(platform).cookies.get({ url: p.cookieUrl });
  return cookies.some(c => p.cookies.includes(c.name));
}

async function status() {
  return { youtube: await isLoggedIn('youtube'), tiktok: await isLoggedIn('tiktok') };
}

function login(platform, parent) {
  const p = PLATFORMS[platform];
  return new Promise((resolve) => {
    const win = new BrowserWindow({
      width: 520, height: 760, parent, title: `Login ${p.name}`, autoHideMenuBar: true,
      webPreferences: { session: ses(platform), contextIsolation: true, sandbox: true },
    });
    win.loadURL(p.loginUrl, { userAgent: CHROME_UA });
    const timer = setInterval(async () => {
      if (win.isDestroyed()) return;
      if (await isLoggedIn(platform)) { clearInterval(timer); setTimeout(() => !win.isDestroyed() && win.close(), 1500); }
    }, 2000);
    win.on('closed', async () => { clearInterval(timer); resolve(await isLoggedIn(platform)); });
  });
}

async function logout(platform) {
  await ses(platform).clearStorageData();
  return false;
}

/* ---------- pembantu automasi ---------- */
// Cari elemen menembusi shadow DOM dan iframe sama-origin.
const DEEP = `
window.__acgFind = function (sel, root) {
  root = root || document;
  const hit = root.querySelector(sel);
  if (hit) return hit;
  const all = root.querySelectorAll('*');
  for (const el of all) {
    if (el.shadowRoot) { const r = window.__acgFind(sel, el.shadowRoot); if (r) return r; }
    if (el.tagName === 'IFRAME') { try { const d = el.contentDocument; if (d) { const r = window.__acgFind(sel, d); if (r) return r; } } catch (e) {} }
  }
  return null;
};
window.__acgByText = function (texts, sel) {
  const want = texts.map(t => t.toLowerCase());
  const els = [...document.querySelectorAll(sel || 'button, [role=button], tp-yt-paper-item, ytcp-button')];
  return els.find(e => { const t = (e.innerText || e.textContent || '').trim().toLowerCase(); return t && want.some(w => t === w || t.startsWith(w)); }) || null;
};
true;`;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

class Driver {
  constructor(win, log) { this.win = win; this.wc = win.webContents; this.log = log; }
  async js(code) {
    await this.wc.executeJavaScript(DEEP, true);
    return this.wc.executeJavaScript(code, true);
  }
  async waitFor(code, { timeout = 60000, every = 700, what = 'elemen' } = {}) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (this.win.isDestroyed()) throw new Error('Tetingkap upload ditutup');
      try { const v = await this.js(code); if (v) return v; } catch { /* halaman sedang bertukar */ }
      await sleep(every);
    }
    throw new Error(`Masa tamat menunggu ${what}`);
  }
  async cdp(method, params) {
    const dbg = this.wc.debugger;
    if (!dbg.isAttached()) dbg.attach('1.3');
    return dbg.sendCommand(method, params);
  }
  async setFile(selector, filePath) {
    await this.js(DEEP);
    const { result } = await this.cdp('Runtime.evaluate', { expression: `window.__acgFind(${JSON.stringify(selector)})` });
    if (!result || !result.objectId) throw new Error('Butang pilih fail tak dijumpai');
    await this.cdp('DOM.setFileInputFiles', { files: [filePath], objectId: result.objectId });
  }
  // Taip seperti manusia: fokus, pilih semua, padam, kemudian masukkan teks.
  async type(selector, text) {
    const ok = await this.js(`(() => { const el = window.__acgFind(${JSON.stringify(selector)}); if (!el) return false; el.scrollIntoView({block:'center'}); el.focus(); el.click(); return true; })()`);
    if (!ok) throw new Error(`Kotak teks tak dijumpai (${selector})`);
    await sleep(200);
    const key = (type, k, code, vk, modifiers = 0, commands) => this.cdp('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, modifiers, ...(commands ? { commands } : {}) });
    await key('keyDown', 'a', 'KeyA', 65, 2, ['selectAll']); await key('keyUp', 'a', 'KeyA', 65, 2);
    await key('keyDown', 'Backspace', 'Backspace', 8); await key('keyUp', 'Backspace', 'Backspace', 8);
    await sleep(150);
    await this.cdp('Input.insertText', { text });
    await sleep(300);
  }
  async click(selector) {
    const ok = await this.js(`(() => { const el = window.__acgFind(${JSON.stringify(selector)}); if (!el) return false; el.scrollIntoView({block:'center'}); el.click(); return true; })()`);
    if (!ok) throw new Error(`Butang tak dijumpai (${selector})`);
  }
}

/* ---------- YouTube ---------- */
async function uploadYouTube(d, job) {
  d.log('Buka YouTube Studio...');
  await d.wc.loadURL('https://www.youtube.com/upload', { userAgent: CHROME_UA });
  if (/accounts\.google\.com/.test(d.wc.getURL())) throw new Error('Belum login YouTube. Tekan "Login" di tab Autopost.');
  await d.waitFor(`!!window.__acgFind('input[type=file]')`, { what: 'butang upload YouTube', timeout: 90000 });
  d.log('Pilih fail video...');
  await d.setFile('input[type=file]', job.path);

  await d.waitFor(`!!window.__acgFind('#title-textarea #textbox')`, { what: 'borang butiran video', timeout: 120000 });
  await sleep(1500);
  d.log('Isi tajuk & keterangan...');
  await d.type('#title-textarea #textbox', job.title.slice(0, 100));
  if (job.description) await d.type('#description-textarea #textbox', job.description.slice(0, 4900));
  await d.click('tp-yt-paper-radio-button[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]');

  for (let i = 0; i < 3; i++) {
    await d.waitFor(`(() => { const b = window.__acgFind('#next-button'); return b && !b.hasAttribute('disabled') && b.getAttribute('aria-disabled') !== 'true'; })()`, { what: 'butang Next' });
    await d.click('#next-button');
    await sleep(1500);
  }
  const vis = (job.visibility || 'PUBLIC').toUpperCase();
  d.log(`Tetapkan keterlihatan: ${vis}`);
  await d.waitFor(`!!window.__acgFind('tp-yt-paper-radio-button[name="${vis}"]')`, { what: 'pilihan keterlihatan' });
  await d.click(`tp-yt-paper-radio-button[name="${vis}"]`);

  d.log('Tunggu upload selesai...');
  await d.waitFor(`(() => { const b = window.__acgFind('#done-button'); return b && !b.hasAttribute('disabled') && b.getAttribute('aria-disabled') !== 'true'; })()`, { what: 'upload YouTube selesai', timeout: 45 * 60000, every: 2000 });
  const url = await d.js(`(() => { const a = window.__acgFind('.video-url-fadeable a, ytcp-video-info a'); return a ? a.href : ''; })()`);
  await d.click('#done-button');
  // Tunggu dialog ditutup / dialog kongsi muncul.
  await d.waitFor(`!window.__acgFind('ytcp-uploads-dialog[opened], tp-yt-paper-dialog#dialog[opened] #done-button') || !!window.__acgFind('ytcp-video-share-dialog, ytcp-uploads-still-processing-dialog')`, { what: 'pengesahan YouTube', timeout: 120000 }).catch(() => {});
  return url;
}

/* ---------- TikTok ---------- */
async function uploadTikTok(d, job) {
  d.log('Buka TikTok Studio...');
  await d.wc.loadURL('https://www.tiktok.com/tiktokstudio/upload?from=webapp', { userAgent: CHROME_UA });
  await sleep(2500);
  if (/\/login/.test(d.wc.getURL())) throw new Error('Belum login TikTok. Tekan "Login" di tab Autopost.');
  await d.waitFor(`!!window.__acgFind('input[type=file][accept*="video"], input[type=file]')`, { what: 'butang upload TikTok', timeout: 90000 });
  d.log('Pilih fail video...');
  await d.setFile('input[type=file][accept*="video"], input[type=file]', job.path);

  const CAPTION = '.public-DraftEditor-content, div[contenteditable="true"]';
  await d.waitFor(`!!window.__acgFind('${CAPTION}')`, { what: 'kotak caption TikTok', timeout: 120000 });
  await sleep(2000);
  d.log('Isi caption...');
  await d.type(CAPTION, job.caption.slice(0, 2100));
  await d.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); // tutup cadangan hashtag
  await d.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });

  d.log('Tunggu upload selesai...');
  const POST = 'button[data-e2e="post_video_button"]';
  await d.waitFor(`(() => { const b = window.__acgFind('${POST}') || window.__acgByText(['post']); return b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && b.getAttribute('data-disabled') !== 'true'; })()`, { what: 'upload TikTok selesai', timeout: 30 * 60000, every: 2000 });
  await sleep(1500);
  await d.js(`(() => { const b = window.__acgFind('${POST}') || window.__acgByText(['post']); b.click(); return true; })()`);
  // Kadang-kadang TikTok tanya pengesahan ("Post now").
  await sleep(2500);
  await d.js(`(() => { const b = window.__acgByText(['post now', 'siarkan sekarang']); if (b) b.click(); return true; })()`);
  await d.waitFor(`/tiktokstudio\\/content|\\/manage/.test(location.href) || /uploaded|dimuat naik|has been posted/i.test(document.body.innerText)`, { what: 'pengesahan TikTok', timeout: 180000, every: 1500 });
  return '';
}

/* ---------- jalankan satu upload ---------- */
async function upload(job, { show = true, log = () => {} } = {}) {
  if (!PLATFORMS[job.platform]) throw new Error('Platform tak disokong');
  if (!(await isLoggedIn(job.platform))) throw new Error(`Belum login ${PLATFORMS[job.platform].name}.`);
  const blocker = powerSaveBlocker.start('prevent-app-suspension');
  const win = new BrowserWindow({
    width: 1280, height: 860, show, title: `Upload ${PLATFORMS[job.platform].name}: ${job.name}`, autoHideMenuBar: true,
    webPreferences: { session: ses(job.platform), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  const d = new Driver(win, (m) => log(`[${PLATFORMS[job.platform].name}] ${m}`));
  try {
    const url = job.platform === 'youtube' ? await uploadYouTube(d, job) : await uploadTikTok(d, job);
    d.log('Siap ✓');
    await sleep(3000);
    return { ok: true, url };
  } finally {
    powerSaveBlocker.stop(blocker);
    if (!win.isDestroyed()) { try { win.webContents.debugger.detach(); } catch { /* abaikan */ } win.close(); }
  }
}

module.exports = { status, login, logout, upload };
