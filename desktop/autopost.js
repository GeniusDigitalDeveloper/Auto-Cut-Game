// Jambatan autopost: app <-> extension Chrome "Auto Cut Game".
// Extension guna akaun YouTube/TikTok yang DAH login dalam Chrome ustaz, jadi tiada
// email/password ditaip dalam app. Komunikasi melalui pelayan lokal 127.0.0.1 sahaja.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = 47321;
const MOCK = process.env.ACG_MOCK_BASE || ''; // ujian automatik sahaja

const state = {
  lastSeen: 0,
  extVersion: '',
  accounts: [],      // [{ email, authuser }]
  tiktok: false,
  jobs: new Map(),   // id -> { job, token, claimed, resolve, reject, timers }
  log: () => {},
  expectedExtVersion: () => '',
};

const connected = () => Date.now() - state.lastSeen < 75000;

function json(res, code, body, extra = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
  });
}

function openUrlFor(job) {
  if (MOCK) return `${MOCK}/${job.platform}.html?authuser=${job.authuser ?? 0}`;
  if (job.platform === 'youtube') return `https://www.youtube.com/upload?authuser=${job.authuser ?? 0}`;
  return 'https://www.tiktok.com/tiktokstudio/upload?from=webapp';
}

async function handle(req, res) {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const parts = url.pathname.split('/').filter(Boolean); // api, action, id

  // Fail video: diambil oleh skrip upload dalam tab YouTube/TikTok (token sekali guna).
  if (parts[1] === 'file') {
    const entry = state.jobs.get(parts[2]);
    if (!entry || url.searchParams.get('t') !== entry.token) return json(res, 404, { error: 'not found' });
    const stat = fs.statSync(entry.job.path);
    res.writeHead(200, {
      'Content-Type': entry.job.path.endsWith('.webm') ? 'video/webm' : 'video/mp4',
      'Content-Length': stat.size,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(entry.job.path).pipe(res);
    return;
  }

  // Selain fail, hanya extension dibenarkan (header khas => halaman web biasa disekat oleh CORS).
  if (req.method === 'OPTIONS' || req.headers['x-acg'] !== '1') return json(res, 403, { error: 'forbidden' });

  if (parts[1] === 'ping') {
    return json(res, 200, {
      app: 'auto-cut-game', extVersion: state.expectedExtVersion(),
      accountsUrl: MOCK ? `${MOCK}/accounts.json` : 'https://accounts.google.com/ListAccounts?gpsia=1&source=ChromiumBrowser&json=standard',
    });
  }
  if (parts[1] === 'hello' && req.method === 'POST') {
    const b = await readBody(req);
    state.lastSeen = Date.now();
    state.extVersion = String(b.version || '');
    if (Array.isArray(b.accounts)) state.accounts = b.accounts.filter(a => a && a.email).slice(0, 20);
    state.tiktok = !!b.tiktok;
    return json(res, 200, { ok: true });
  }
  if (parts[1] === 'next') {
    state.lastSeen = Date.now();
    for (const [id, e] of state.jobs) {
      if (e.claimed) continue;
      e.claimed = true;
      clearTimeout(e.claimTimer);
      const j = e.job;
      state.log(`[${j.platform === 'youtube' ? 'YouTube' : 'TikTok'}] Chrome mula upload ${j.name}`);
      return json(res, 200, {
        id, platform: j.platform, fileName: j.name, title: j.title || '', description: j.description || '',
        caption: j.caption || '', visibility: j.visibility || 'PUBLIC', focus: !!j.show,
        openUrl: openUrlFor(j), fileUrl: `http://127.0.0.1:${PORT}/api/file/${id}?t=${e.token}`,
      });
    }
    return json(res, 204);
  }
  const entry = state.jobs.get(parts[2]);
  if (parts[1] === 'log' && req.method === 'POST') {
    const b = await readBody(req);
    state.lastSeen = Date.now();
    if (entry) state.log(`[${entry.job.platform === 'youtube' ? 'YouTube' : 'TikTok'}] ${String(b.msg || '').slice(0, 300)}`);
    return json(res, 200, { ok: true });
  }
  if (parts[1] === 'report' && req.method === 'POST') {
    const b = await readBody(req);
    state.lastSeen = Date.now();
    if (entry) {
      state.jobs.delete(parts[2]);
      clearTimeout(entry.claimTimer); clearTimeout(entry.doneTimer);
      if (b.ok) entry.resolve({ ok: true, url: b.url || '' });
      else entry.reject(new Error(b.error || 'Upload gagal'));
    }
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { error: 'not found' });
}

let server = null;
function start({ log, extVersion }) {
  state.log = log || state.log;
  state.expectedExtVersion = typeof extVersion === 'function' ? extVersion : () => extVersion || '';
  if (server) return;
  server = http.createServer((req, res) => { handle(req, res).catch(() => json(res, 500, { error: 'server' })); });
  server.on('error', (e) => console.error('Bridge autopost:', e.message));
  server.listen(PORT, '127.0.0.1');
}

function status() {
  return { extension: connected(), extVersion: state.extVersion, accounts: state.accounts, tiktok: state.tiktok };
}

function upload(job) {
  if (!connected()) {
    return Promise.reject(new Error('Extension Chrome tak aktif. Buka Chrome dan pastikan extension Auto Cut Game dipasang.'));
  }
  if (job.platform === 'tiktok' && !state.tiktok) {
    return Promise.reject(new Error('TikTok belum login dalam Chrome. Buka tiktok.com di Chrome dan login dulu.'));
  }
  return new Promise((resolve, reject) => {
    const id = crypto.randomBytes(6).toString('hex');
    const entry = { job, token: crypto.randomBytes(16).toString('hex'), claimed: false, resolve, reject };
    entry.claimTimer = setTimeout(() => {
      if (!entry.claimed) { state.jobs.delete(id); reject(new Error('Chrome tak ambil kerja upload dalam masa 2 minit. Pastikan Chrome terbuka.')); }
    }, 120000);
    entry.doneTimer = setTimeout(() => {
      state.jobs.delete(id); reject(new Error('Upload terlalu lama (lebih 90 minit).'));
    }, 90 * 60000);
    state.jobs.set(id, entry);
  });
}

module.exports = { start, status, upload, PORT };
