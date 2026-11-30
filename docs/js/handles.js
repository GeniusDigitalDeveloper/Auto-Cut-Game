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
