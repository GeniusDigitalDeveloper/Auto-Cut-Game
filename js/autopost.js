// Tab Autopost (hanya dalam app Windows): login sekali, jadual, barisan post YouTube & TikTok.
import { AP_DEFAULTS, nextSlot, parseSlots, planPosts } from './schedule.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const D = window.acgDesktop || null;
export const HAS_DESKTOP = !!D;

const store = {
  get(k, f) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : f; } catch { return f; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* penuh */ } },
};
let CFG = { ...AP_DEFAULTS, ...store.get('acg.autopost', {}) };
let QUEUE = store.get('acg.postQueue', []);
for (const q of QUEUE) if (q.status === 'uploading') { q.status = 'failed'; q.error = 'Terhenti (app ditutup semasa upload)'; }
const saveCfg = () => store.set('acg.autopost', CFG);
const saveQueue = () => store.set('acg.postQueue', QUEUE.slice(-300));

const PLAT = { youtube: 'YouTube', tiktok: 'TikTok' };
const ST = { waiting: 'Dijadualkan', review: 'Perlu semakan', uploading: 'Sedang upload', done: 'Dah post', failed: 'Gagal' };
const DAYS = ['Ahd', 'Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab'];
const when = (t) => new Date(t).toLocaleString('ms-MY', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/* ---------- laluan fail untuk upload ---------- */
async function pathOf(output) {
  let file = null;
  if (output.handle) file = await output.handle.getFile();
  else if (output.url) file = new File([await (await fetch(output.url)).blob()], output.name);
  if (!file) return '';
  const p = D.pathForFile(file);
  if (p) return p;
  if (file.size > 1.5e9) return '';
  return D.saveTemp(output.name, await file.arrayBuffer());
}

/** Dipanggil oleh app.js bila satu kerja potong siap. */
export async function enqueueFromJob(job) {
  if (!D || !CFG.enabled) return 0;
  const outs = [];
  for (const o of job.outputs) {
    try { const path = await pathOf(o); if (path) outs.push({ ...o, path }); } catch (e) { console.warn('autopost path', e); }
  }
  const items = planPosts(outs, CFG, Date.now(), QUEUE, new Date().toLocaleDateString('ms-MY'));
  QUEUE.push(...items); saveQueue(); render();
  return items.length;
}

/** Post video yang dah dipreview (cth montage). when: 'now' | 'schedule'. */
export function addManualPosts({ path, name, platforms, when, label, title, description, caption }) {
  if (!D) return 0;
  const now = Date.now();
  const items = platforms.map((platform) => {
    const taken = QUEUE.filter(q => q.platform === platform && q.status !== 'failed').map(q => q.due);
    return {
      id: Math.random().toString(36).slice(2, 10), platform, kind: 'montage', name, path, label, game: '-',
      created: now, status: 'waiting', url: '', error: '',
      due: when === 'now' ? now : nextSlot(now, { ...CFG, review: 0 }, taken),
      ...(platform === 'youtube'
        ? { title, description, visibility: CFG.mode === 'private' ? 'PRIVATE' : 'PUBLIC' }
        : { caption }),
    };
  });
  QUEUE.push(...items); saveQueue(); render();
  if (when === 'now') setTimeout(tick, 500);
  return items.length;
}

/* ---------- pelari jadual ---------- */
let busy = false;
export const autopostBusy = () => busy;
const logLines = [];
function log(m) {
  logLines.push(`${new Date().toLocaleTimeString('ms-MY')} ${m}`);
  if (logLines.length > 60) logLines.shift();
  const el = $('#apLog'); if (el) { el.textContent = logLines.join('\n'); el.scrollTop = el.scrollHeight; }
}
async function runOne(item) {
  busy = true; item.status = 'uploading'; item.error = ''; saveQueue(); render();
  try {
    let authuser = 0;
    if (item.platform === 'youtube') {
      const st = await D.status();
      const acc = (st.accounts || []).find(a => a.email === CFG.ytAccount);
      if (!acc) throw new Error(CFG.ytAccount ? `Akaun ${CFG.ytAccount} tak login dalam Chrome` : 'Pilih akaun YouTube dalam tab Autopost dulu');
      authuser = acc.authuser;
    }
    const res = await D.upload({ ...item, authuser, show: CFG.showWindow });
    item.status = 'done'; item.url = res?.url || ''; item.posted = Date.now();
    log(`✓ ${PLAT[item.platform]}: ${item.name}`);
  } catch (e) {
    item.status = 'failed'; item.error = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    log(`✗ ${PLAT[item.platform]}: ${item.error}`);
  } finally { busy = false; saveQueue(); render(); }
}
async function tick() {
  if (!D || busy) return;
  // Video yang dipost manual (montage) tetap jalan walaupun autopilot dimatikan.
  const due = QUEUE.filter(q => q.status === 'waiting' && q.due <= Date.now() && (CFG.enabled || q.kind === 'montage'))
    .sort((a, b) => a.due - b.due)[0];
  if (due) await runOne(due);
}

/* ---------- UI ---------- */
function render() {
  const box = $('#apQueue'); if (!box) return;
  const list = [...QUEUE].sort((a, b) => (a.status === 'done') - (b.status === 'done') || a.due - b.due);
  box.innerHTML = list.length ? list.map(q => `
    <div class="ap-item ${q.status}">
      <span class="ap-plat ${q.platform}">${PLAT[q.platform]}</span>
      <div class="ap-main">
        <input class="ap-title" data-edit="${q.id}" value="${esc(q.platform === 'youtube' ? q.title : q.caption)}" aria-label="Tajuk / caption" ${q.status === 'done' || q.status === 'uploading' ? 'disabled' : ''}>
        <div class="job-meta">${esc(q.name)} · ${ST[q.status]}${q.status === 'waiting' ? ' · ' + when(q.due) : ''}${q.platform === 'youtube' && q.visibility === 'PRIVATE' ? ' · Private' : ''}
          ${q.url ? ` · <a href="${esc(q.url)}" target="_blank" rel="noopener">buka</a>` : ''}</div>
        ${q.error ? `<p class="warn">⚠ ${esc(q.error)}</p>` : ''}
      </div>
      <div class="job-btns">
        ${['waiting', 'review', 'failed'].includes(q.status) ? `<button class="btn ghost sm" data-apnow="${q.id}">Post sekarang</button>` : ''}
        ${q.status !== 'uploading' ? `<button class="btn ghost sm danger icon" data-apdel="${q.id}" aria-label="Buang dari barisan"><svg class="ic" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>` : ''}
      </div>
    </div>`).join('') : '<div class="empty-s">Barisan kosong. Klip baru akan masuk sendiri selepas dipotong.</div>';
}

async function refreshStatus() {
  if (!D) return;
  const s = await D.status();
  const pill = (id, ok, text) => { const el = $(id); el.textContent = text; el.className = 'pill ' + (ok ? '' : 'bad'); };
  pill('#apSt-ext', s.extension, s.extension ? 'Bersambung' : 'Belum bersambung');
  $('#apInstall').hidden = s.extension;
  const sel = $('#apYtAccount');
  const accs = s.accounts || [];
  const cur = CFG.ytAccount || '';
  const opts = accs.map(a => a.email);
  if (cur && !opts.includes(cur)) opts.unshift(cur);
  sel.innerHTML = opts.length ? ['<option value="">Pilih akaun...</option>', ...opts.map(e => `<option ${e === cur ? 'selected' : ''} value="${esc(e)}">${esc(e)}${accs.some(a => a.email === e) ? '' : ' (tak login dalam Chrome)'}</option>`)].join('')
    : '<option value="">Tiada akaun dijumpai</option>';
  const ytOk = !!cur && accs.some(a => a.email === cur);
  pill('#apSt-youtube', ytOk, ytOk ? 'Sedia' : (cur ? 'Tak login' : 'Belum pilih'));
  pill('#apSt-tiktok', s.tiktok, s.tiktok ? 'Dah login' : 'Belum login');
}

function fillForm() {
  $('#apEnabled').checked = CFG.enabled;
  $('#apYtShort').checked = CFG.youtubeShorts; $('#apYtFull').checked = CFG.youtubeFull; $('#apTtShort').checked = CFG.tiktokShorts;
  document.querySelectorAll('[name=apMode]').forEach(r => { r.checked = r.value === CFG.mode; });
  $('#apDays').innerHTML = DAYS.map((d, i) => `<label class="chip"><input type="checkbox" data-day="${i}" ${CFG.days[i] ? 'checked' : ''}><span>${d}</span></label>`).join('');
  $('#apSlots').value = CFG.slots; $('#apPerSlot').value = CFG.perSlot; $('#apReview').value = String(CFG.review);
  $('#apShow').checked = CFG.showWindow;
  for (const k of ['ytTitle', 'ytDesc', 'ytFullTitle', 'ytFullDesc', 'ttCaption']) $('#ap-' + k).value = CFG[k];
}
function readForm() {
  CFG.enabled = $('#apEnabled').checked;
  CFG.youtubeShorts = $('#apYtShort').checked; CFG.youtubeFull = $('#apYtFull').checked; CFG.tiktokShorts = $('#apTtShort').checked;
  CFG.mode = document.querySelector('[name=apMode]:checked')?.value || 'schedule';
  CFG.days = [...document.querySelectorAll('[data-day]')].map(c => c.checked);
  CFG.slots = parseSlots($('#apSlots').value).join(', ') || AP_DEFAULTS.slots;
  CFG.perSlot = Math.max(1, +$('#apPerSlot').value || 1); CFG.review = +$('#apReview').value || 0;
  CFG.showWindow = $('#apShow').checked;
  for (const k of ['ytTitle', 'ytDesc', 'ytFullTitle', 'ytFullDesc', 'ttCaption']) CFG[k] = $('#ap-' + k).value;
}

export function initAutopost() {
  const tab = document.querySelector('[data-tab=autopost]');
  if (!D) {
    $('#apDesktopOnly').hidden = false;
    $('#apBody').hidden = true;
    return;
  }
  tab.hidden = false;
  fillForm(); render(); refreshStatus();
  D.onLog(log);
  $('#tab-autopost').addEventListener('change', (e) => {
    if (e.target.closest('.ap-form')) { readForm(); saveCfg(); $('#apSlots').value = CFG.slots; }
  });
  $('#tab-autopost').addEventListener('click', async (e) => {
    const t = e.target.closest('[data-apnow],[data-apdel],#apInstall,#apOpenTikTok');
    if (!t) return;
    if (t.id === 'apInstall') {
      const r = await D.installExtension();
      const easy = /^[A-Z]:\\AutoCutGame\\/i.test(r.dir);
      // Folder dipilih dengan klik, jadi papan klip lebih berguna untuk alamat halaman extension.
      if (easy) { try { await navigator.clipboard.writeText('chrome://extensions'); } catch { /* abaikan */ } }
      $('#apSteps').hidden = false;
      $('#apSteps').innerHTML = `
        <li>Dalam Chrome, klik <b>bar alamat</b> di atas, tekan <b>Ctrl+V</b> (atau taip <b>chrome://extensions</b>) dan <b>Enter</b>. Chrome tak benarkan app buka halaman ini secara terus.</li>
        <li>Hidupkan <b>Developer mode</b> di kanan atas.</li>
        <li>Tekan <b>Load unpacked</b> di kiri atas.</li>
        ${easy
          ? `<li>Di sebelah kiri tetingkap, klik <b>This PC</b> → <b>Local Disk (${esc(r.dir.slice(0, 2))})</b> → <b>AutoCutGame</b> → klik sekali pada folder <b>chrome-extension</b>.</li>`
          : `<li>Klik bar alamat di <b>kiri atas</b> tetingkap, tekan <b>Ctrl+V</b> dan <b>Enter</b> (alamat dah disalin).</li>`}
        <li>Tekan <b>Select Folder</b>. Siap. Status di atas jadi <b>Bersambung</b> dalam masa 30 saat.</li>`;
      $('#apExtHint').innerHTML = `Folder extension: <code>${esc(r.dir)}</code>`;
      return;
    }
    if (t.id === 'apOpenTikTok') { D.openInChrome('https://www.tiktok.com/login'); return; }
    const q = QUEUE.find(x => x.id === (t.dataset.apnow || t.dataset.apdel));
    if (!q) return;
    if (t.dataset.apdel) { QUEUE = QUEUE.filter(x => x !== q); saveQueue(); render(); return; }
    if (busy) return alert('Ada upload lain sedang berjalan. Cuba sekejap lagi.');
    q.status = 'waiting'; q.due = Date.now(); runOne(q);
  });
  $('#apYtAccount').addEventListener('change', (e) => { CFG.ytAccount = e.target.value; saveCfg(); refreshStatus(); });
  setInterval(refreshStatus, 10000);
  $('#apQueue').addEventListener('change', (e) => {
    const id = e.target.dataset.edit; const q = QUEUE.find(x => x.id === id);
    if (!q) return;
    if (q.platform === 'youtube') q.title = e.target.value; else q.caption = e.target.value;
    saveQueue();
  });
  $('#apClearDone').addEventListener('click', () => { QUEUE = QUEUE.filter(q => q.status !== 'done'); saveQueue(); render(); });
  setInterval(tick, 20000);
  setTimeout(tick, 3000);
}
