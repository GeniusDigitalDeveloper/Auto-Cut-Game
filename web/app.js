// Auto Cut Game — UI
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* ---------- ikon SVG (lucide, MIT) ---------- */
const ICONS = {
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>',
  crosshair: '<circle cx="12" cy="12" r="10"/><line x1="22" y1="12" x2="18" y2="12"/><line x1="6" y1="12" x2="2" y2="12"/><line x1="12" y1="6" x2="12" y2="2"/><line x1="12" y1="22" x2="12" y2="18"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  settings: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  swords: '<polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" y1="19" x2="19" y2="13"/><line x1="16" y1="16" x2="20" y2="20"/><line x1="19" y1="21" x2="21" y2="19"/><polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5"/><line x1="5" y1="14" x2="9" y2="18"/><line x1="7" y1="17" x2="4" y2="20"/><line x1="3" y1="19" x2="5" y2="21"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  loader: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  rewind: '<polygon points="11 19 2 12 11 5 11 19"/><polygon points="22 19 13 12 22 5 22 19"/>',
  fastforward: '<polygon points="13 19 22 12 13 5 13 19"/><polygon points="2 19 11 12 2 5 2 19"/>',
  scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="7" y1="12" x2="17" y2="12"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
};
const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
function paintIcons(root = document) { $$('[data-icon]', root).forEach(el => { if (!el.dataset.painted) { el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)); el.dataset.painted = 1; } }); }

/* ---------- API ---------- */
async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  if (!r.ok) {
    let msg = r.statusText;
    try { msg = (await r.json()).detail || msg; } catch {}
    throw new Error(msg);
  }
  const ct = r.headers.get('content-type') || '';
  return ct.includes('json') ? r.json() : r;
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (t) => { t = Math.max(0, Math.floor(t || 0)); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
const base = (p) => String(p || '').split(/[\\/]/).pop();
function say(el, text, kind = '') { el.textContent = text; el.className = 'msg ' + kind; }

let S = null; // tetapan

/* ---------- tabs ---------- */
$$('.tab').forEach(b => b.addEventListener('click', () => {
  $$('.tab').forEach(x => x.classList.toggle('active', x === b));
  $$('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + b.dataset.tab));
  if (b.dataset.tab === 'history') renderJobs();
}));

/* ---------- jenis klip ---------- */
const TYPES = [
  ['solo', 'Solo kill', 'kill biasa, satu-satu'],
  ['double', 'Double kill', ''],
  ['triple', 'Triple kill', ''],
  ['maniac', 'Maniac', ''],
  ['savage', 'Savage', ''],
  ['best', 'Best moment', 'Legendary, Mega, Shut down, First blood…'],
];

function fillMaker() {
  const c = S.clip;
  $('#optFull').checked = S.make_full_games;
  $('#optMinKills').value = S.yt_min_kills;
  $('#optShort').checked = S.make_short_kills;
  $('#optPre').value = c.pre_seconds; $('#optPost').value = c.post_seconds;
  $('#optMin').value = c.min_length; $('#optGap').value = c.merge_gap;
  $('#typeChecks').innerHTML = TYPES.map(([k, label, sub]) =>
    `<div><label class="chk"><input type="checkbox" data-type="${k}" ${c.types[k] ? 'checked' : ''}> ${label}</label>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`).join('');
  fillProfiles();
}

function fillProfiles() {
  const names = Object.keys(S.profiles);
  for (const sel of [$('#profileSel'), $('#calProfile')]) {
    const cur = sel.value || S.active_profile;
    sel.innerHTML = names.map(n => `<option ${n === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
    if (!names.includes(cur)) sel.value = S.active_profile;
  }
  updateProfileHint();
}
function updateProfileHint() {
  const p = S.profiles[$('#profileSel').value];
  $('#profileHint').innerHTML = p && p.calibrated ? '<span class="accent">✓</span> Dah ditala' :
    'Belum ditala: pergi tab <b>Check</b> dan lukis kotak K/D/A, banner kill dan skrin keputusan.';
}
$('#profileSel').addEventListener('change', updateProfileHint);

function makerOptions() {
  const types = {};
  $$('#typeChecks [data-type]').forEach(i => types[i.dataset.type] = i.checked);
  return {
    make_full_games: $('#optFull').checked,
    yt_min_kills: +$('#optMinKills').value || 0,
    make_short_kills: $('#optShort').checked,
    clip: {
      types, pre_seconds: +$('#optPre').value, post_seconds: +$('#optPost').value,
      min_length: +$('#optMin').value, merge_gap: +$('#optGap').value,
    },
  };
}

/* ---------- input fail ---------- */
async function browseInto(input) {
  try { const r = await api('/api/browse', { method: 'POST' }); if (r.path) { input.value = r.path; input.dispatchEvent(new Event('change')); } }
  catch (e) { alert(e.message); }
}
$('#browseBtn').addEventListener('click', () => browseInto($('#srcPath')));
$('#calBrowse').addEventListener('click', () => browseInto($('#calPath')));

const drop = $('#drop');
drop.addEventListener('click', (e) => { e.preventDefault(); browseInto($('#srcPath')); });
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', async (e) => {
  const f = e.dataTransfer.files[0];
  if (!f) return;
  const msg = $('#startMsg');
  say(msg, `Salin ${f.name} (${(f.size / 1e9).toFixed(2)} GB) ke folder kerja… untuk fail besar, guna Browse (lebih laju).`);
  const fd = new FormData(); fd.append('file', f);
  try {
    const r = await fetch('/api/upload', { method: 'POST', body: fd });
    if (!r.ok) throw new Error((await r.json()).detail);
    $('#srcPath').value = (await r.json()).path;
    say(msg, 'Fail sedia. Tekan "Mula potong".', 'ok');
  } catch (err) { say(msg, err.message, 'err'); }
});

/* ---------- mula kerja ---------- */
$('#startBtn').addEventListener('click', async () => {
  const msg = $('#startMsg');
  const url = $('#ytUrl').value.trim();
  const path = $('#srcPath').value.trim();
  const source = url || path;
  if (!source) return say(msg, 'Pilih rakaman atau paste link YouTube dulu.', 'err');
  try {
    await api('/api/jobs', { method: 'POST', body: JSON.stringify({ source, profile: $('#profileSel').value, options: makerOptions() }) });
    say(msg, 'Masuk barisan. Ustaz boleh tinggal, app potong sendiri.', 'ok');
    $('#ytUrl').value = '';
    pollJobs();
  } catch (e) { say(msg, e.message, 'err'); }
});

/* ---------- senarai kerja ---------- */
let JOBS = [];
const ACTIVE = ['queued', 'downloading', 'scanning', 'cutting'];
const STATUS_BM = { queued: 'Menunggu', downloading: 'Muat turun', scanning: 'Scan', cutting: 'Potong', done: 'Siap', error: 'Ralat', cancelled: 'Batal' };

function jobCard(j, full) {
  const active = ACTIVE.includes(j.status);
  const games = (j.games || []).map(g => `<span>Game ${g.index}: ${g.kills} kill${g.result ? ' · ' + g.result : ''}</span>`).join('');
  const outs = (j.outputs || []).map(o =>
    `<button class="out ${o.type}" data-play="${esc(o.path)}" title="${esc(base(o.path))}">${icon('play')}<span><b>${esc(o.label)}</b> · Game ${o.game} · ${fmt(o.end - o.start)}</span></button>`).join('');
  return `<div class="job">
    <div class="job-top">
      <div><div class="job-name">${esc(j.kind === 'youtube' ? j.source : base(j.source))}</div>
        <div class="job-meta">${esc(j.profile)} · ${new Date(j.created * 1000).toLocaleString()}</div></div>
      <div class="job-btns">
        <span class="badge ${j.status}">${STATUS_BM[j.status] || j.status}</span>
        ${active ? `<button class="btn ghost sm" data-cancel="${j.id}">${icon('x')}Batal</button>` : ''}
        ${j.out_dir && !active ? `<button class="btn ghost sm" data-open="${esc(j.out_dir)}">${icon('folder')}Folder</button>` : ''}
        ${full && !active ? `<button class="btn ghost sm danger" data-del="${j.id}" aria-label="Buang dari history">${icon('trash')}</button>` : ''}
      </div>
    </div>
    ${active ? `<div class="bar"><i style="transform:scaleX(${j.progress || 0})"></i></div>` : ''}
    <div class="job-meta">${esc(j.message)}</div>
    ${(j.warnings || []).map(w => `<p class="warn">⚠ ${esc(w)}</p>`).join('')}
    ${games ? `<div class="games">${games}</div>` : ''}
    ${full && outs ? `<div class="outs">${outs}</div>` : ''}
  </div>`;
}

function renderJobs() {
  const act = JOBS.filter(j => ACTIVE.includes(j.status) || Date.now() / 1000 - (j.finished || 0) < 120);
  $('#activeJobs').innerHTML = act.length ? act.map(j => jobCard(j, true)).join('') : '<div class="empty-s">Tiada kerja sekarang.</div>';
  const hist = JOBS.filter(j => !ACTIVE.includes(j.status));
  $('#historyList').innerHTML = hist.length ? hist.map(j => jobCard(j, true)).join('') : '<div class="empty-s">Belum ada history.</div>';
}

let pollTimer = null;
async function pollJobs() {
  clearTimeout(pollTimer);
  try { JOBS = await api('/api/jobs'); renderJobs(); } catch {}
  pollTimer = setTimeout(pollJobs, JOBS.some(j => ACTIVE.includes(j.status)) ? 1500 : 5000);
}

document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-cancel],[data-open],[data-del],[data-play]');
  if (!t) return;
  if (t.dataset.cancel) await api(`/api/jobs/${t.dataset.cancel}/cancel`, { method: 'POST' });
  if (t.dataset.del) await api(`/api/jobs/${t.dataset.del}`, { method: 'DELETE' });
  if (t.dataset.open) await api('/api/open', { method: 'POST', body: JSON.stringify({ path: t.dataset.open }) }).catch(err => alert(err.message));
  if (t.dataset.play) {
    $('#playerTitle').textContent = base(t.dataset.play);
    $('#playerVideo').src = '/api/media?path=' + encodeURIComponent(t.dataset.play);
    $('#player').showModal();
  }
  pollJobs();
});
$('#playerClose').addEventListener('click', () => { $('#playerVideo').pause(); $('#player').close(); });
$('#player').addEventListener('close', () => $('#playerVideo').pause());

/* ---------- CHECK: kalibrasi ---------- */
const ROIS = [
  ['kda', 'K/D/A saya', '#3ddc97'],
  ['banner', 'Banner kill', '#ffd23f'],
  ['result', 'Victory/Defeat', '#ff4d5e'],
  ['facecam', 'Facecam', '#c77dff'],
  ['gameplay', 'Gameplay', '#4fc3f7'],
];
let cal = { roi: 'kda', img: null, rois: {}, info: null, drag: null };
const cv = $('#calCanvas'), cx = cv.getContext('2d');
const pv = $('#prevCanvas'), px = pv.getContext('2d');

$('#roiBtns').innerHTML = ROIS.map(([k, l, c]) => `<button class="roi-btn ${k === cal.roi ? 'active' : ''}" data-roi="${k}"><i style="background:${c}"></i>${l}</button>`).join('');
$('#roiBtns').addEventListener('click', e => {
  const b = e.target.closest('[data-roi]'); if (!b) return;
  cal.roi = b.dataset.roi;
  $$('.roi-btn').forEach(x => x.classList.toggle('active', x === b));
});

function loadCalProfile() {
  const p = S.profiles[$('#calProfile').value];
  if (!p) return;
  cal.rois = JSON.parse(JSON.stringify(p.rois));
  $('#calLayout').value = p.layout;
  $('#calRatio').value = p.facecam_ratio;
  $('#calRatioV').textContent = Math.round(p.facecam_ratio * 100) + '%';
  drawCal();
}
$('#calProfile').addEventListener('change', loadCalProfile);
$('#calLayout').addEventListener('change', drawCal);
$('#calRatio').addEventListener('input', () => { $('#calRatioV').textContent = Math.round($('#calRatio').value * 100) + '%'; drawCal(); });

async function loadFrame() {
  const path = $('#calPath').value.trim();
  if (!path || !cal.info) return;
  const t = +$('#calTime').value;
  $('#calClock').textContent = fmt(t) + ' / ' + fmt(cal.info.duration);
  const img = new Image();
  img.onload = () => { cal.img = img; cv.width = img.width; cv.height = img.height; $('#calEmpty').hidden = true; drawCal(); };
  img.src = `/api/frame?path=${encodeURIComponent(path)}&t=${t}`;
}
$('#calLoad').addEventListener('click', async () => {
  const path = $('#calPath').value.trim();
  try {
    cal.info = await api('/api/info?path=' + encodeURIComponent(path));
    $('#calTime').max = Math.floor(cal.info.duration);
    $('#calTime').value = Math.min(60, Math.floor(cal.info.duration / 3));
    say($('#calMsg'), `${cal.info.width}×${cal.info.height} · ${fmt(cal.info.duration)}`);
    loadFrame();
  } catch (e) { say($('#calMsg'), e.message, 'err'); }
});
$('#calPath').addEventListener('change', () => $('#calLoad').click());
let seekTimer;
$('#calTime').addEventListener('input', () => { $('#calClock').textContent = fmt(+$('#calTime').value); clearTimeout(seekTimer); seekTimer = setTimeout(loadFrame, 250); });
$('#calBack').addEventListener('click', () => { $('#calTime').value = +$('#calTime').value - 5; loadFrame(); });
$('#calFwd').addEventListener('click', () => { $('#calTime').value = +$('#calTime').value + 5; loadFrame(); });

function drawCal() {
  cx.clearRect(0, 0, cv.width, cv.height);
  if (cal.img) cx.drawImage(cal.img, 0, 0);
  const W = cv.width, H = cv.height;
  for (const [k, label, color] of ROIS) {
    const r = cal.rois[k]; if (!r || r[2] <= 0 || r[3] <= 0) continue;
    cx.lineWidth = Math.max(2, W / 400); cx.strokeStyle = color;
    cx.setLineDash(k === cal.roi ? [] : [8, 6]);
    cx.strokeRect(r[0] * W, r[1] * H, r[2] * W, r[3] * H);
    cx.setLineDash([]);
    cx.font = `700 ${Math.max(12, W / 70)}px Segoe UI, sans-serif`;
    const tw = cx.measureText(label).width + 10, th = Math.max(16, W / 55);
    cx.fillStyle = color; cx.fillRect(r[0] * W, r[1] * H - th, tw, th);
    cx.fillStyle = '#000'; cx.fillText(label, r[0] * W + 5, r[1] * H - th * 0.22);
  }
  drawPreview();
}

function drawCover(ctx, img, sx, sy, sw, sh, dx, dy, dw, dh) {
  // object-fit: cover
  const s = Math.max(dw / sw, dh / sh), cw = dw / s, ch = dh / s;
  ctx.drawImage(img, sx + (sw - cw) / 2, sy + (sh - ch) / 2, cw, ch, dx, dy, dw, dh);
}
function drawPreview() {
  const W = pv.width, H = pv.height;
  px.fillStyle = '#000'; px.fillRect(0, 0, W, H);
  if (!cal.img) return;
  const iw = cal.img.width, ih = cal.img.height;
  const R = (r) => [r[0] * iw, r[1] * ih, r[2] * iw, r[3] * ih];
  const g = R(cal.rois.gameplay || [0, 0, 1, 1]);
  const layout = $('#calLayout').value;
  const fc = cal.rois.facecam;
  if (layout === 'stack' && fc && fc[2] > 0.02 && fc[3] > 0.02) {
    const top = Math.round(H * $('#calRatio').value);
    drawCover(px, cal.img, ...R(fc), 0, 0, W, top);
    drawCover(px, cal.img, ...g, 0, top, W, H - top);
  } else if (layout === 'fill') {
    drawCover(px, cal.img, ...g, 0, 0, W, H);
  } else {
    px.filter = 'blur(8px) brightness(.85)'; drawCover(px, cal.img, ...g, 0, 0, W, H); px.filter = 'none';
    const s = Math.min(W / g[2], H / g[3]), dw = g[2] * s, dh = g[3] * s;
    px.drawImage(cal.img, ...g, (W - dw) / 2, (H - dh) / 2, dw, dh);
  }
}

function canvasPos(e) {
  const b = cv.getBoundingClientRect();
  return [Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), Math.min(1, Math.max(0, (e.clientY - b.top) / b.height))];
}
cv.addEventListener('pointerdown', e => { if (!cal.img) return; cv.setPointerCapture(e.pointerId); cal.drag = canvasPos(e); });
cv.addEventListener('pointermove', e => {
  if (!cal.drag) return;
  const [x0, y0] = cal.drag, [x1, y1] = canvasPos(e);
  cal.rois[cal.roi] = [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)].map(v => +v.toFixed(4));
  drawCal();
});
cv.addEventListener('pointerup', () => { cal.drag = null; });

$('#calTest').addEventListener('click', async () => {
  const path = $('#calPath').value.trim();
  if (!path || !cal.info) return say($('#calMsg'), 'Muat rakaman dulu.', 'err');
  $('#ocrOut').innerHTML = '<div>Membaca…</div>';
  try {
    const r = await api('/api/ocr-test', { method: 'POST', body: JSON.stringify({ path, t: +$('#calTime').value, rois: cal.rois }) });
    $('#ocrOut').innerHTML = `
      <div><b>K/D/A:</b> “${esc(r.kda.text)}” → kill = <b class="accent">${r.kda.kills ?? '—'}</b></div>
      <div><b>Banner:</b> “${esc(r.banner.text)}” → <b class="accent">${r.banner.match ?? '—'}</b></div>
      <div><b>Keputusan:</b> “${esc(r.result.text)}” → <b class="accent">${r.result.match ?? '—'}</b></div>`;
  } catch (e) { $('#ocrOut').innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
});

$('#calSave').addEventListener('click', async () => {
  const name = $('#calProfile').value;
  S.profiles[name] = { ...S.profiles[name], rois: cal.rois, layout: $('#calLayout').value,
    facecam_ratio: +$('#calRatio').value, calibrated: true };
  try { S = await api('/api/settings', { method: 'PUT', body: JSON.stringify(S) }); fillProfiles(); say($('#calMsg'), 'Profil disimpan.', 'ok'); }
  catch (e) { say($('#calMsg'), e.message, 'err'); }
});
$('#calNew').addEventListener('click', async () => {
  const name = prompt('Nama profil baru (cth "OBS live malam"):');
  if (!name || S.profiles[name]) return;
  S.profiles[name] = JSON.parse(JSON.stringify(S.profiles[$('#calProfile').value]));
  S.profiles[name].calibrated = false;
  S = await api('/api/settings', { method: 'PUT', body: JSON.stringify(S) });
  fillProfiles(); $('#calProfile').value = name; loadCalProfile();
});
$('#calDel').addEventListener('click', async () => {
  const name = $('#calProfile').value;
  if (Object.keys(S.profiles).length <= 1 || !confirm(`Padam profil "${name}"?`)) return;
  delete S.profiles[name];
  if (S.active_profile === name) S.active_profile = Object.keys(S.profiles)[0];
  S = await api('/api/settings', { method: 'PUT', body: JSON.stringify(S) });
  $('#calProfile').value = S.active_profile; fillProfiles(); loadCalProfile();
});

/* ---------- SETTINGS ---------- */
function fillSettings() {
  $('#setOut').value = S.output_dir; $('#setWork').value = S.work_dir;
  $('#setFps').value = String(Math.round(S.sample_fps)); $('#setEnc').value = S.encoder;
  $('#setHw').checked = S.hwaccel; $('#setMax').value = S.clip.max_length;
}
$('#setSave').addEventListener('click', async () => {
  Object.assign(S, makerOptions(), { clip: { ...S.clip, ...makerOptions().clip } });
  S.output_dir = $('#setOut').value.trim(); S.work_dir = $('#setWork').value.trim();
  S.sample_fps = +$('#setFps').value; S.encoder = $('#setEnc').value; S.hwaccel = $('#setHw').checked;
  S.clip.max_length = +$('#setMax').value || 60;
  S.active_profile = $('#profileSel').value;
  try { S = await api('/api/settings', { method: 'PUT', body: JSON.stringify(S) }); say($('#setMsg'), 'Disimpan. Pilihan Clip Maker semasa juga jadi default.', 'ok'); }
  catch (e) { say($('#setMsg'), e.message, 'err'); }
});

/* ---------- mula ---------- */
(async function init() {
  paintIcons();
  try {
    S = await api('/api/settings');
    fillMaker(); fillSettings();
    $('#calProfile').value = S.active_profile; loadCalProfile();
    const st = await api('/api/status');
    $('#pills').innerHTML = `<span class="pill ${st.ffmpeg ? '' : 'bad'}">ffmpeg</span><span class="pill">OCR offline</span><span class="pill">${Object.keys(S.profiles).length} profil</span>`;
  } catch (e) { alert('Tak dapat sambung ke app: ' + e.message); }
  pollJobs();
})();
