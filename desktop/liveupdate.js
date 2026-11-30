// Update "live": app semak website (GitHub Pages) setiap minit. Bila ada versi baru,
// muat turun fail website + extension (kecil, ~100 KB) ke cache, tukar ke versi itu,
// dan beritahu tetingkap supaya muat semula sendiri. Tiada installer, tiada restart.
const { net } = require('electron');
const fs = require('fs');
const path = require('path');

const LIVE = (process.env.ACG_LIVE_URL || 'https://geniusdigitaldeveloper.github.io/Auto-Cut-Game').replace(/\/$/, '');
const POLL_MS = +process.env.ACG_LIVE_POLL_MS || 60000;

function create({ enabled = true, cacheRoot, bundledSite, extDir, onUpdate }) {
  const stateFile = path.join(cacheRoot, 'active.json');
  let active = null; // { sha, ext, dir }
  if (enabled) try {
    const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    if (saved && fs.existsSync(path.join(saved.dir, 'index.html'))) active = saved;
  } catch { /* belum ada cache */ }

  const siteDir = () => (active ? active.dir : bundledSite);

  async function get(url) {
    const r = await net.fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return Buffer.from(await r.arrayBuffer());
  }

  let checking = false;
  async function check() {
    if (!enabled || checking) return false;
    checking = true;
    try {
      const v = JSON.parse((await get(`${LIVE}/version.json?t=${Date.now()}`)).toString('utf8'));
      if (!v || !v.sha || !Array.isArray(v.files) || (active && active.sha === v.sha)) return false;
      const dir = path.join(cacheRoot, v.sha.replace(/[^\w.-]/g, ''));
      const tmp = dir + '.part';
      fs.rmSync(tmp, { recursive: true, force: true });
      for (const rel of v.files) {
        if (rel.includes('..')) continue;
        const buf = await get(`${LIVE}/${rel.split('/').map(encodeURIComponent).join('/')}?v=${v.sha}`);
        const out = path.join(tmp, rel);
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, buf);
      }
      if (!fs.existsSync(path.join(tmp, 'index.html'))) throw new Error('version tak lengkap');
      fs.rmSync(dir, { recursive: true, force: true });
      fs.renameSync(tmp, dir);
      // Extension Chrome ikut sekali (ia muat semula sendiri bila nampak versi baru).
      const extSrc = path.join(dir, 'ext');
      if (fs.existsSync(extSrc)) {
        fs.mkdirSync(extDir, { recursive: true });
        for (const f of fs.readdirSync(extSrc)) fs.copyFileSync(path.join(extSrc, f), path.join(extDir, f));
      }
      const old = active;
      active = { sha: v.sha, ext: v.ext || '', dir };
      fs.writeFileSync(stateFile, JSON.stringify(active));
      if (old && old.dir !== dir) fs.rmSync(old.dir, { recursive: true, force: true });
      onUpdate(active);
      return true;
    } catch (e) {
      console.error('Live update:', e.message);
      return false;
    } finally {
      checking = false;
    }
  }

  function startPolling() {
    if (!enabled) return;
    setTimeout(check, 3000);
    setInterval(check, POLL_MS);
  }

  return { siteDir, check, startPolling, get active() { return active; } };
}

module.exports = { create };
