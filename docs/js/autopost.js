// Tab Autopost (hanya dalam app Windows): login sekali, jadual, barisan post YouTube & TikTok.
import { AP_DEFAULTS, parseSlots, planPosts } from './schedule.js';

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

/* ---------- pelari jadual ---------- */
let busy = false;
const logLines = [];
function log(m) {
  logLines.push(`${new Date().toLocaleTimeString('ms-MY')} ${m}`);
  if (logLines.length > 60) logLines.shift();
  const el = $('#apLog'); if (el) { el.textContent = logLines.join('\n'); el.scrollTop = el.scrollHeight; }
}
async function runOne(item) {
  busy = true; item.status = 'uploading'; item.error = ''; saveQueue(); render();
  try {
    const res = await D.upload(item, { show: CFG.showWindow });
    item.status = 'done'; item.url = res?.url || ''; item.posted = Date.now();
    log(`✓ ${PLAT[item.platform]}: ${item.name}`);
  } catch (e) {
    item.status = 'failed'; item.error = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    log(`✗ ${PLAT[item.platform]}: ${item.error}`);
  } finally { busy = false; saveQueue(); render(); }
}
async function tick() {
  if (!D || busy || !CFG.enabled) return;
  const due = QUEUE.filter(q => q.status === 'waiting' && q.due <= Date.now()).sort((a, b) => a.due - b.due)[0];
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
  for (const p of ['youtube', 'tiktok']) {
    const el = $(`#apSt-${p}`);
    el.textContent = s[p] ? 'Dah login' : 'Belum login';
    el.className = 'pill ' + (s[p] ? '' : 'bad');
    $(`#apLogin-${p}`).textContent = s[p] ? 'Log keluar' : `Login ${PLAT[p]}`;
    $(`#apLogin-${p}`).dataset.logged = s[p] ? '1' : '';
  }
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
    const t = e.target.closest('[data-apnow],[data-apdel],[id^=apLogin-]');
    if (!t) return;
    if (t.id?.startsWith('apLogin-')) {
      const p = t.id.slice(8);
      t.disabled = true;
      try { if (t.dataset.logged) { if (confirm(`Log keluar ${PLAT[p]}?`)) await D.logout(p); } else await D.login(p); } finally { t.disabled = false; refreshStatus(); }
      return;
    }
    const q = QUEUE.find(x => x.id === (t.dataset.apnow || t.dataset.apdel));
    if (!q) return;
    if (t.dataset.apdel) { QUEUE = QUEUE.filter(x => x !== q); saveQueue(); render(); return; }
    if (busy) return alert('Ada upload lain sedang berjalan. Cuba sekejap lagi.');
    q.status = 'waiting'; q.due = Date.now(); runOne(q);
  });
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
