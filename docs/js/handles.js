// Ingat folder output (cth AUTOCUT) walaupun app/website ditutup: handle folder disimpan
// dalam IndexedDB, dan kebenaran diminta semula secara automatik bila perlu.
const DB = 'acg-handles';

function db() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('h');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function saveHandle(key, handle) {
  try {
    const d = await db();
    await new Promise((resolve, reject) => {
      const t = d.transaction('h', 'readwrite');
      t.objectStore('h').put(handle, key);
      t.oncomplete = resolve; t.onerror = () => reject(t.error);
    });
  } catch (e) { console.warn('simpan folder', e); }
}

export async function loadHandle(key) {
  try {
    const d = await db();
    return await new Promise((resolve) => {
      const r = d.transaction('h').objectStore('h').get(key);
      r.onsuccess = () => resolve(r.result || null);
      r.onerror = () => resolve(null);
    });
  } catch { return null; }
}

/** true kalau boleh baca/tulis. Panggil dari klik (gesture) supaya kebenaran boleh diminta. */
export async function ensurePermission(handle, ask = true) {
  if (!handle) return false;
  const opt = { mode: 'readwrite' };
  try {
    if ((await handle.queryPermission(opt)) === 'granted') return true;
    return ask ? (await handle.requestPermission(opt)) === 'granted' : false;
  } catch { return false; }
}

/**
 * Nama fail ikut turutan dari templat, cth "AUTO CUT {n}" -> "AUTO CUT 4" kalau 1-3 dah ada
 * dalam folder. Tanpa folder (mod muat turun), guna kaunter dalam browser.
 */
export async function nextName(dir, template) {
  let tpl = String(template || 'AUTO CUT {n}').trim();
  if (!tpl.includes('{n}')) tpl += ' {n}';
  const esc = tpl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('\\{n\\}', '(\\d+)');
  const re = new RegExp(`^${esc}\\.[A-Za-z0-9]+$`, 'i');
  let max = 0;
  if (dir) {
    try { for await (const [n] of dir.entries()) { const m = n.match(re); if (m) max = Math.max(max, +m[1]); } } catch { /* abaikan */ }
  }
  const key = 'acg.counter.' + tpl;
  let saved = 0;
  try { saved = +localStorage.getItem(key) || 0; } catch { /* abaikan */ }
  const n = Math.max(max, dir ? 0 : saved) + 1;
  try { localStorage.setItem(key, String(Math.max(n, saved))); } catch { /* abaikan */ }
  return tpl.replace('{n}', String(n));
}
