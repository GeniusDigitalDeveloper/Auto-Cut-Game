// Auto Cut Game: service worker extension.
// Tanya app (127.0.0.1:47321) jika ada video untuk dipost, buka halaman upload dalam
// Chrome (akaun yang dah login) dan jalankan uploader.js di situ.
const BRIDGE = 'http://127.0.0.1:47321/api';
const H = { 'X-ACG': '1' };

async function api(path, body) {
  const res = await fetch(BRIDGE + path, body === undefined ? { headers: H } : {
    method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (res.status === 204) return null;
  if (!res.ok) throw new Error('bridge ' + res.status);
  return res.json();
}

// Senarai akaun Google yang dah login dalam Chrome (urutan = authuser 0, 1, 2...).
// Cara 1: ListAccounts (POST; GET dibalas 400) — semua akaun yang login di web.
// Cara 2: akaun profil Chrome (gambar di kanan atas Chrome) melalui chrome.identity.
let accountsDiag = '';
async function googleAccounts(url) {
  const diag = [];
  let accounts = [];
  try {
    const res = await fetch(url, { method: 'POST', credentials: 'include' });
    const txt = await res.text();
    diag.push(`ListAccounts ${res.status}`);
    try {
      const data = JSON.parse(txt.replace(/^\)\]\}'\s*/, ''));
      const list = Array.isArray(data) && Array.isArray(data[1]) ? data[1] : [];
      accounts = list.filter(e => Array.isArray(e) && typeof e[3] === 'string' && e[3].includes('@') && e[14] !== 1)
        .map((e, authuser) => ({ email: e[3], authuser }));
      diag.push(`${list.length} entri`);
    } catch {
      const emails = [...new Set(txt.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [])];
      accounts = emails.map((email, authuser) => ({ email, authuser }));
      diag.push(`bukan JSON, ${emails.length} email`);
    }
  } catch (e) { diag.push('ListAccounts gagal: ' + e.message); }
  if (!accounts.length) {
    try {
      const info = await chrome.identity.getProfileUserInfo({ accountStatus: 'ANY' });
      if (info && info.email) { accounts = [{ email: info.email, authuser: 0 }]; diag.push('guna akaun profil Chrome'); }
      else diag.push('profil Chrome tiada email');
    } catch (e) { diag.push('identity gagal: ' + e.message); }
  }
  accountsDiag = diag.join(' · ');
  return accounts;
}

async function tiktokLoggedIn() {
  try {
    const c = await chrome.cookies.get({ url: 'https://www.tiktok.com', name: 'sessionid' });
    return !!(c && c.value);
  } catch { return false; }
}

async function setBadge(on) {
  await chrome.action.setBadgeText({ text: on ? '' : '!' });
  await chrome.action.setBadgeBackgroundColor({ color: '#ff4d5e' });
}

let polling = false;
async function poll() {
  if (polling) return;
  polling = true;
  try {
    const ping = await api('/ping');
    // App dah update extension di cakera: muat semula diri supaya guna versi baru.
    // Had sekali setiap 5 minit supaya tak berulang kalau folder lain dimuatkan.
    if (ping.extVersion && ping.extVersion !== chrome.runtime.getManifest().version) {
      const { lastReload = 0 } = await chrome.storage.local.get('lastReload');
      if (Date.now() - lastReload > 5 * 60000) {
        await chrome.storage.local.set({ lastReload: Date.now() });
        chrome.runtime.reload();
        return;
      }
    }
    const [accounts, tiktok] = await Promise.all([googleAccounts(ping.accountsUrl), tiktokLoggedIn()]);
    await api('/hello', { version: chrome.runtime.getManifest().version, accounts, tiktok });
    await chrome.storage.session.set({ connected: true, accounts, tiktok, seen: Date.now(), diag: accountsDiag });
    await setBadge(true);

    const { current } = await chrome.storage.session.get('current');
    if (current) return; // satu upload pada satu masa
    const job = await api('/next');
    if (job) await startJob(job);
  } catch {
    await chrome.storage.session.set({ connected: false });
    await setBadge(false);
  } finally {
    polling = false;
  }
}

async function startJob(job) {
  const tab = await chrome.tabs.create({ url: job.openUrl, active: !!job.focus });
  await chrome.storage.session.set({ current: { id: job.id, tabId: tab.id, started: Date.now() } });
  // Tunggu halaman siap dimuat, kemudian suntik skrip upload.
  await new Promise((resolve) => {
    const done = (id, info) => { if (id === tab.id && info.status === 'complete') { chrome.tabs.onUpdated.removeListener(done); resolve(); } };
    chrome.tabs.onUpdated.addListener(done);
    setTimeout(() => { chrome.tabs.onUpdated.removeListener(done); resolve(); }, 60000);
  });
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['uploader.js'] });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: (j) => { window.__acgRun(j); }, args: [job] });
  } catch (e) {
    await finish(job.id, { ok: false, error: 'Tak dapat jalankan skrip upload: ' + e.message });
  }
}

async function finish(id, result) {
  const { current } = await chrome.storage.session.get('current');
  try { await api('/report/' + id, result); } catch { /* app ditutup */ }
  if (current && current.id === id) {
    await chrome.storage.session.remove('current');
    if (result.ok) setTimeout(() => chrome.tabs.remove(current.tabId).catch(() => {}), 4000);
  }
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || !msg.acg) return;
  if (msg.type === 'log') api('/log/' + msg.id, { msg: msg.text }).catch(() => {});
  if (msg.type === 'done') finish(msg.id, { ok: !!msg.ok, url: msg.url || '', error: msg.error || '' });
});

// Tab upload ditutup sebelum siap = gagal.
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { current } = await chrome.storage.session.get('current');
  if (current && current.tabId === tabId) await finish(current.id, { ok: false, error: 'Tab upload ditutup sebelum siap' });
});

chrome.alarms.create('poll', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'poll') poll(); });
chrome.runtime.onStartup.addListener(poll);
chrome.runtime.onInstalled.addListener(poll);
poll();
