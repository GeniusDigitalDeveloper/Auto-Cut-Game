// Auto Cut Game — UI website (semua proses dalam browser)
import { buildClips, buildGames, recordingStart, safeName, stamp } from './events.js';
import { Cancelled, FolderSink, MemorySink, cutFull, cutShort, fmt, frameAt, makeComposer, probe, scanVideo } from './engine.js';
import { prepCrop } from './ocr.js';
import { ensurePermission, loadHandle, nextName, saveHandle } from './handles.js';
import { autopostBusy, enqueueFromJob, initAutopost } from './autopost.js';
import { addMontageSource, hasMontageSource, initMontage, montageBusy, montageKeepAlive, openMontage } from './montage-ui.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* ---------- ikon SVG (lucide, ISC) ---------- */
const ICONS = {
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>',
  crosshair: '<circle cx="12" cy="12" r="10"/><line x1="22" y1="12" x2="18" y2="12"/><line x1="6" y1="12" x2="2" y2="12"/><line x1="12" y1="6" x2="12" y2="2"/><line x1="12" y1="22" x2="12" y2="18"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  settings: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  film: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M3 7.5h4"/><path d="M3 12h18"/><path d="M3 16.5h4"/><path d="M17 3v18"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/>',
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
  send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
};
const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
function paintIcons(root = document) {
  $$('[data-icon]', root).forEach(el => { if (!el.dataset.painted) { el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)); el.dataset.painted = 1; } });
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function say(el, text, kind = '') { el.textContent = text; el.className = 'msg ' + kind; }
const mb = (n) => (n / 1e6).toFixed(n > 1e8 ? 0 : 1) + ' MB';

/* ---------- tetapan (localStorage, dengan default selamat) ---------- */
const DEFAULT_PROFILES = {
  'OBS 16:9 + facecam': { layout: 'stack', facecam_ratio: 0.38, calibrated: false, rois: {
    kda: [0.80, 0.00, 0.14, 0.05], banner: [0.30, 0.16, 0.40, 0.18], result: [0.25, 0.08, 0.50, 0.30],
    facecam: [0.72, 0.62, 0.28, 0.38], gameplay: [0.17, 0.0, 0.66, 1.0] } },
  'OBS 9:16 vertical': { layout: 'fill', facecam_ratio: 0.38, calibrated: false, rois: {
    kda: [0.70, 0.36, 0.25, 0.03], banner: [0.15, 0.40, 0.70, 0.08], result: [0.10, 0.35, 0.80, 0.20],
    facecam: [0.0, 0.0, 1.0, 0.33], gameplay: [0.0, 0.0, 1.0, 1.0] } },
  'Phone screen record': { layout: 'fit', facecam_ratio: 0.38, calibrated: false, rois: {
    kda: [0.80, 0.00, 0.14, 0.05], banner: [0.30, 0.16, 0.40, 0.18], result: [0.25, 0.08, 0.50, 0.30],
    facecam: [0, 0, 0, 0], gameplay: [0.0, 0.0, 1.0, 1.0] } },
};
const DEFAULTS = {
  sample_fps: 2, result_every: 3, yt_min_kills: 10, make_full_games: true, make_short_kills: true, output_mode: 'montage', quality: 'high',
  name_clip: 'AUTO CUT {n}', name_full: 'AUTO CUT YOUTUBE {n}',
  clip: { types: { solo: true, double: true, triple: true, maniac: true, savage: true, best: true },
    pre_seconds: 8, post_seconds: 3, min_length: 4, max_length: 60, merge_gap: 6 },
  active_profile: 'OBS 16:9 + facecam',
  profiles: DEFAULT_PROFILES,
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const store = {
  get(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
  set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* storan penuh/disekat */ } },
};
function loadSettings() {
  const saved = store.get('acg.settings', {});
  const s = { ...clone(DEFAULTS), ...saved };
  s.clip = { ...clone(DEFAULTS.clip), ...(saved.clip || {}) };
  s.clip.types = { ...DEFAULTS.clip.types, ...((saved.clip || {}).types || {}) };
  s.profiles = saved.profiles && Object.keys(saved.profiles).length ? saved.profiles : clone(DEFAULT_PROFILES);
  if (!s.profiles[s.active_profile]) s.active_profile = Object.keys(s.profiles)[0];
  return s;
}
let S = loadSettings();
const saveSettings = () => store.set('acg.settings', S);

/* ---------- semakan browser ---------- */
const HAS_WEBCODECS = 'VideoDecoder' in window && 'VideoEncoder' in window && 'OffscreenCanvas' in window;
const HAS_FSA = 'showDirectoryPicker' in window;
if (!HAS_WEBCODECS) {
  const w = $('#browserWarn');
  w.hidden = false;
  w.textContent = 'Browser ini tak menyokong pemprosesan video. Sila buka website ini dengan Google Chrome atau Microsoft Edge versi terbaru di PC/laptop.';
}

/* ---------- tabs ---------- */
$$('.tab').forEach(b => b.addEventListener('click', () => {
  $$('.tab').forEach(x => x.classList.toggle('active', x === b));
  $$('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + b.dataset.tab));
  if (b.dataset.tab === 'history') renderJobs();
}));

/* ---------- Clip Maker ---------- */
const TYPES = [
  ['solo', 'Solo kill', 'kill biasa, satu-satu'], ['double', 'Double kill', ''], ['triple', 'Triple kill', ''],
  ['maniac', 'Maniac', ''], ['savage', 'Savage', ''], ['best', 'Best moment', 'Legendary, Mega, Shut down, First blood…'],
];
function syncMusicRow() {
  const montage = (document.querySelector('[name=outMode]:checked')?.value || 'montage') === 'montage';
  $('#mkMusicRow').hidden = !montage; $('#mkMusicHint').hidden = !montage;
  if (!window.acgDesktop?.fetchAudio) {
    $('#mkMusic').disabled = true;
    $('#mkMusicHint').innerHTML = window.acgDesktop
      ? 'App perlu <b>update teras</b> dulu untuk ambil lagu dari YouTube: tab <b>Settings</b> → <b>Semak update sekarang</b> → <b>Restart &amp; pasang</b>.'
      : 'Lagu dari link YouTube hanya dalam <b>app Windows</b>. Di website, pilih fail lagu dalam tab Montage.';
  }
}
document.addEventListener('change', (e) => { if (e.target.name === 'outMode') syncMusicRow(); });
function fillMaker() {
  const c = S.clip;
  $('#optFull').checked = S.make_full_games;
  $('#optMinKills').value = S.yt_min_kills;
  $('#optShort').checked = S.make_short_kills;
  document.querySelectorAll('[name=outMode]').forEach(r => { r.checked = r.value === (S.output_mode || 'montage'); });
  syncMusicRow();
  $('#optPre').value = c.pre_seconds; $('#optPost').value = c.post_seconds;
  $('#optMin').value = c.min_length; $('#optGap').value = c.merge_gap;
  $('#typeChecks').innerHTML = TYPES.map(([k, label, sub]) =>
    `<div><label class="chk"><input type="checkbox" data-type="${k}" ${c.types[k] ? 'checked' : ''}> ${label}</label>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`).join('');
  fillProfiles();
}
function fillProfiles() {
  const names = Object.keys(S.profiles);
  for (const sel of [$('#profileSel'), $('#calProfile')]) {
    const cur = names.includes(sel.value) ? sel.value : S.active_profile;
    sel.innerHTML = names.map(n => `<option ${n === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
  }
  updateProfileHint();
}
function updateProfileHint() {
  const p = S.profiles[$('#profileSel').value];
  $('#profileHint').innerHTML = p && p.calibrated ? '<span class="accent">✓</span> Dah ditala' :
    'Belum ditala: pergi tab <b>Check</b> dan lukis kotak K/D/A, banner kill dan skrin keputusan.';
}
$('#profileSel').addEventListener('change', () => { S.active_profile = $('#profileSel').value; saveSettings(); updateProfileHint(); });

function makerOptions() {
  const types = {};
  $$('#typeChecks [data-type]').forEach(i => { types[i.dataset.type] = i.checked; });
  return {
    make_full_games: $('#optFull').checked, yt_min_kills: +$('#optMinKills').value || 0,
    make_short_kills: $('#optShort').checked,
    output_mode: document.querySelector('[name=outMode]:checked')?.value || 'montage',
    music_url: ($('#mkMusic')?.value || '').trim(),
    clip: { ...S.clip, types, pre_seconds: +$('#optPre').value, post_seconds: +$('#optPost').value,
      min_length: +$('#optMin').value, merge_gap: +$('#optGap').value },
  };
}
// Ingat pilihan Clip Maker untuk kali seterusnya.
$('#tab-maker').addEventListener('change', (e) => {
  if (e.target.closest('.box') && e.target.id !== 'profileSel') { Object.assign(S, makerOptions()); saveSettings(); }
});

/* fail dipilih */
let FILES = [];
function addFiles(list) {
  for (const f of list) if (f.type.startsWith('video/') || /\.(mkv|mov|webm|mp4|m4v)$/i.test(f.name)) FILES.push(f);
  renderFiles();
}
function renderFiles() {
  $('#fileList').innerHTML = FILES.map((f, i) =>
    `<div class="file-item">${icon('film')}<span class="grow">${esc(f.name)}</span><span class="muted">${mb(f.size)}</span>
     <button class="btn ghost icon sm" data-rmfile="${i}" aria-label="Buang ${esc(f.name)}">${icon('x')}</button></div>`).join('');
}
const drop = $('#drop');
drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#fileInput').click(); } });
$('#fileInput').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => addFiles(e.dataTransfer.files));

/* folder output */
let OUT_DIR = null;       // folder output yang boleh digunakan sekarang
let SAVED_DIR = null;     // folder yang diingat (mungkin perlu kebenaran semula)
const outLabel = (d) => `Output: ${d.name}\\<nama rakaman>\\ (diingat)`;
$('#outBtn').addEventListener('click', async () => {
  if (!HAS_FSA) return say($('#outMsg'), 'Browser ini tak boleh pilih folder. Klip akan dimuat turun satu-satu.', 'err');
  try {
    OUT_DIR = SAVED_DIR = await window.showDirectoryPicker({ id: 'acg-out', mode: 'readwrite', startIn: 'videos' });
    await saveHandle('outDir', OUT_DIR);
    say($('#outMsg'), outLabel(OUT_DIR), 'ok');
  } catch (e) { if (e.name !== 'AbortError') say($('#outMsg'), e.message, 'err'); }
});
/** Folder output sedia guna; minta kebenaran semula kalau perlu (panggil dari klik). */
async function getOutDir(ask = true) {
  if (OUT_DIR) return OUT_DIR;
  if (SAVED_DIR && await ensurePermission(SAVED_DIR, ask)) { OUT_DIR = SAVED_DIR; say($('#outMsg'), outLabel(OUT_DIR), 'ok'); }
  return OUT_DIR;
}
loadHandle('outDir').then(async (h) => {
  if (!h) return;
  SAVED_DIR = h;
  say($('#outMsg'), outLabel(h), 'ok');
  await getOutDir(false);
});
if (!HAS_FSA) say($('#outMsg'), 'Browser ini tak boleh pilih folder: klip disimpan dalam memori untuk dimuat turun.');

/* ---------- barisan kerja ---------- */
let JOBS = store.get('acg.history', []).map(j => ({ ...j, outputs: (j.outputs || []).map(o => ({ ...o, url: null, handle: null })) }));
for (const j of JOBS) if (['queued', 'scanning', 'cutting'].includes(j.status)) { j.status = 'error'; j.message = 'Terhenti (tab ditutup semasa proses)'; }
const ACTIVE = ['queued', 'scanning', 'cutting'];
const STATUS_BM = { queued: 'Menunggu', scanning: 'Scan', cutting: 'Potong', done: 'Siap', error: 'Ralat', cancelled: 'Batal' };
const controllers = new Map();
const fileOf = new Map();

function persist() {
  store.set('acg.history', JOBS.slice(0, 60).map(j => ({ ...j, outputs: j.outputs.map(({ url, handle, ...o }) => o) })));
}

$('#startBtn').addEventListener('click', async () => {
  const msg = $('#startMsg');
  await getOutDir(true);
  if (!HAS_WEBCODECS) return say(msg, 'Guna Chrome atau Edge terbaru.', 'err');
  if (!FILES.length) return say(msg, 'Pilih rakaman dulu.', 'err');
  const prof = S.profiles[$('#profileSel').value];
  if (prof && !prof.calibrated) {
    say(msg, 'Profil ini belum ditala. Tala kotak "K/D/A saya" dulu supaya hanya kill hero ustaz yang diambil.', 'err');
    document.querySelector('[data-tab=check]').click();
    $('#calProfile').value = $('#profileSel').value; $('#calProfile').dispatchEvent(new Event('change'));
    $('#calGuide').hidden = false;
    return;
  }
  Object.assign(S, makerOptions()); saveSettings();
  for (const f of FILES) {
    const job = {
      id: Math.random().toString(36).slice(2, 10), source: f.name, size: f.size, profile: $('#profileSel').value,
      options: makerOptions(), status: 'queued', progress: 0, message: 'Menunggu giliran', created: Date.now(),
      games: [], outputs: [], warnings: [], folder: OUT_DIR ? OUT_DIR.name : null,
    };
    fileOf.set(job.id, f);
    JOBS.unshift(job);
  }
  say(msg, `${FILES.length} rakaman masuk barisan. Ustaz boleh tinggal, website potong sendiri.`, 'ok');
  FILES = []; renderFiles(); persist(); renderJobs(); pump();
});

let running = false;
let wakeLock = null;
async function pump() {
  if (running) return;
  running = true;
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* tiada sokongan */ }
  try {
    let job;
    while ((job = JOBS.slice().reverse().find(j => j.status === 'queued'))) await runJob(job);
  } finally {
    running = false;
    try { await wakeLock?.release(); } catch { /* abaikan */ }
    wakeLock = null;
  }
}

function setJob(job, patch) { Object.assign(job, patch); scheduleRender(); }
let renderQueued = false;
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; renderJobs(); });
}

async function runJob(job) {
  const file = fileOf.get(job.id);
  const ctrl = new AbortController();
  controllers.set(job.id, ctrl);
  const { signal } = ctrl;
  try {
    const profile = S.profiles[job.profile] || S.profiles[S.active_profile];
    const o = job.options;
    setJob(job, { status: 'scanning', progress: 0, message: 'Membuka rakaman...' });
    const info = await probe(file);
    const scan = await scanVideo(info, profile, S,
      (p, m) => setJob(job, { progress: p, message: m }), signal);
    const { games, kdaOk } = buildGames(scan);
    const clips = o.make_short_kills ? buildClips(games, o.clip, info.duration) : [];
    if (!kdaOk) job.warnings.push('K/D/A hero ustaz tak terbaca, jadi tiada kill dikira (supaya kill hero lain tak terambil). Tala kotak "K/D/A saya" di tab Check, kemudian potong semula.');
    if (!profile.calibrated) job.warnings.push(`Profil '${job.profile}' belum ditala (guna kedudukan default).`);
    job.games = games.map(g => ({ index: g.index, start: g.start, end: g.end, result: g.result, kills: g.kills.length }));

    const minK = +o.yt_min_kills || 0;
    const fullGames = o.make_full_games ? games.filter(g => minK === 0 || g.kills.length >= minK) : [];
    const base = recordingStart(file.name, file.lastModified, info.duration);
    const recName = safeName(file.name.replace(/\.[^.]+$/, ''));
    // Semua video terus dalam folder output yang dipilih (cth AUTOCUT), nama ikut turutan templat.
    const dir = OUT_DIR && job.folder === OUT_DIR.name ? OUT_DIR : null;
    const sink = dir ? new FolderSink(dir) : new MemorySink();
    job.outDir = dir ? OUT_DIR.name : null;

    job.clipData = clips.map(c => ({ killTimes: c.killTimes, label: c.label, game: c.game, start: c.start, end: c.end }));
    const montageMode = o.output_mode !== 'clips' && clips.length > 0;
    if (montageMode) addMontageSource({ job, file, info, profile, clips, recName, dir, nameTpl: S.name_clip }, { open: true, musicUrl: o.music_url || '' });
    const cutList = montageMode ? [] : clips;
    const total = Math.max(1, cutList.length + fullGames.length);
    let done = 0;
    setJob(job, { status: 'cutting', progress: 0, message: `Potong ${cutList.length} klip + ${fullGames.length} full game...` });
    for (const c of cutList) {
      const name = safeName(await nextName(dir, S.name_clip));
      const res = await cutShort(file, info, c, profile, S.quality, sink, null, name,
        (p) => setJob(job, { progress: (done + p) / total, message: `Potong ${done + 1}/${total}: ${c.label}` }), signal);
      job.outputs.push({ ...res, type: 'short', label: c.label, game: c.game, start: c.start, end: c.end });
      done++; persist();
    }
    for (const g of fullGames) {
      const name = safeName(await nextName(dir, S.name_full));
      const res = await cutFull(file, info, g.start, g.end, sink, null, name,
        (p) => setJob(job, { progress: (done + p) / total, message: `Potong ${done + 1}/${total}: full Game ${g.index}` }), signal);
      job.outputs.push({ ...res, type: 'full', label: `Game ${g.index}`, game: g.index, start: g.start, end: g.end, kills: g.kills.length, result: g.result || '' });
      done++; persist();
    }

    const notes = [`Sumber: ${file.name}`, `Profil: ${job.profile}`, `Game dijumpai: ${games.length}`, '',
      ...games.map(g => `Game ${g.index}: ${g.kills.length} kill · ${g.result || '-'} · ${fmt(g.start)}-${fmt(g.end)}`), '',
      `Klip short: ${clips.length} · Full game (>= ${minK} kill): ${fullGames.length}`, ...job.warnings.map(w => '! ' + w)].join('\r\n');
    // Nota & data scan dalam subfolder _data supaya folder utama hanya ada video.
    const n1 = await sink.text('_data', `${recName} - CARA KLIP.txt`, notes);
    const n2 = await sink.text('_data', `${recName} - scan.json`, JSON.stringify({ scan, games: job.games, clips }, null, 1));
    if (n1?.url) job.extras = [n1, n2];
    setJob(job, { status: 'done', progress: 1, finished: Date.now(), montage: montageMode,
      message: montageMode
        ? `Siap scan: ${games.length} game · ${clips.length} bahagian kill sedia untuk montage${fullGames.length ? ` · ${fullGames.length} full game` : ''}`
        : `Siap: ${games.length} game · ${clips.length} klip short · ${fullGames.length} full game` });
    enqueueFromJob(job).then(n => { if (n) setJob(job, { message: job.message + ` · ${n} post masuk barisan Autopost` }); })
      .catch(e => console.warn('autopost', e));
  } catch (e) {
    console.error(e);
    if (e instanceof Cancelled || signal.aborted) setJob(job, { status: 'cancelled', message: 'Dibatalkan', finished: Date.now() });
    else setJob(job, { status: 'error', message: 'Ralat: ' + (e.message || e), finished: Date.now() });
  } finally {
    controllers.delete(job.id);
    fileOf.delete(job.id);
    persist();
    renderJobs();
  }
}

/* ---------- montage untuk rakaman lama (tanpa scan semula) ---------- */
// Data kill: disimpan sejak versi montage; untuk kerja lama, dianggar dari klip yang dah dipotong.
function killDataOf(j) {
  if (j.clipData && j.clipData.length) return j.clipData;
  const pre = +(j.options?.clip?.pre_seconds ?? 8), post = +(j.options?.clip?.post_seconds ?? 3);
  return (j.outputs || []).filter(o => o.type === 'short').map(o => {
    const a = o.start + pre, b = Math.max(a, o.end - post);
    return { killTimes: b - a > 0.5 ? [a, b] : [a], label: o.label, game: o.game, start: o.start, end: o.end };
  });
}
async function remontage(job) {
  if (!job) return;
  // 1) Guna klip yang dah dipotong dalam folder output (AUTOCUT) — tiada pilih fail.
  const shorts = (job.outputs || []).filter(o => o.type === 'short' && 'folder' in o);
  const dir = await getOutDir(true);
  if (dir && shorts.length) {
    try {
      const recName = job.outDir && job.outDir.includes('/') ? job.outDir.split('/').slice(1).join('/') : safeName(job.source.replace(/\.[^.]+$/, ''));
      const pre = +(job.options?.clip?.pre_seconds ?? 8), post = +(job.options?.clip?.post_seconds ?? 3);
      const clipFiles = [];
      for (const o of shorts) {
        try {
          // Versi baru: terus dalam folder output. Versi lama: <rakaman>/CLIP SHORT KILL/.
          const holder = o.folder ? await (await dir.getDirectoryHandle(recName)).getDirectoryHandle(o.folder) : dir;
          const f = await (await holder.getFileHandle(o.name)).getFile();
          clipFiles.push({ file: f, label: o.label, game: o.game, start: o.start, end: o.end, pre, post });
        } catch { /* fail dah dipadam: langkau */ }
      }
      if (clipFiles.length) {
        addMontageSource({ job, clipFiles, recName, dir, nameTpl: S.name_clip }, { open: true });
        renderJobs();
        return;
      }
    } catch (e) { console.warn('klip dalam folder', e); }
  }
  // 2) Sandaran: klip tak dijumpai -> pilih rakaman asal.
  alert(dir ? 'Klip untuk rakaman ini tak dijumpai dalam folder output. Pilih fail rakaman asal untuk buat montage.'
            : 'Folder output belum dipilih. Pilih fail rakaman asal untuk buat montage.');
  const inp = Object.assign(document.createElement('input'), { type: 'file', accept: 'video/*,.mkv,.mov,.webm' });
  inp.addEventListener('change', async () => {
    const file = inp.files[0];
    if (!file) return;
    if (file.name !== job.source && !confirm(`Fail ni (${file.name}) bukan rakaman asal (${job.source}). Teruskan juga?`)) return;
    try {
      const info = await probe(file);
      const lastKill = Math.max(0, ...killDataOf(job).flatMap(c => c.killTimes));
      if (lastKill > info.duration + 2 && !confirm(`Fail ni cuma ${fmt(info.duration)} panjang, tapi kill terakhir dalam rakaman asal pada ${fmt(lastKill)}. Mungkin ini fail lain. Teruskan juga? (kill di luar tempoh akan dilangkau)`)) return;
      const profile = S.profiles[job.profile] || S.profiles[S.active_profile];
      const recName = safeName(file.name.replace(/\.[^.]+$/, ''));
      addMontageSource({ job, file, info, profile, clips: killDataOf(job), recName, dir, nameTpl: S.name_clip }, { open: true });
      renderJobs();
    } catch (e) { alert('Tak dapat buka rakaman: ' + e.message); }
  });
  inp.click();
}

/* ---------- papar kerja ---------- */
function jobCard(j, open = false) {
  const active = ACTIVE.includes(j.status);
  const games = (j.games || []).map(g => `<span>Game ${g.index}: ${g.kills} kill${g.result ? ' · ' + g.result : ''}</span>`).join('');
  const outs = (j.outputs || []).map((o, i) => {
    const live = o.url || o.handle;
    return `<div class="out ${o.type}">${live ? '' : icon('film')}
      <span class="grow" title="${esc(o.name)}"><b>${esc(o.label)}</b>${o.type === 'montage' ? '' : ` · Game ${o.game}`} · ${fmt(o.end - o.start)}${o.size ? ' · ' + mb(o.size) : ''}</span>
      ${live ? `<button class="btn ghost icon sm" data-play="${j.id}:${i}" aria-label="Main ${esc(o.name)}">${icon('play')}</button>` : ''}
      ${o.url ? `<a class="btn ghost icon sm" href="${o.url}" download="${esc(o.name)}" aria-label="Muat turun ${esc(o.name)}">${icon('download')}</a>` : ''}
    </div>`;
  }).join('');
  const memDownloads = (j.outputs || []).some(o => o.url);
  const nOut = (j.outputs || []).length;
  return `<details class="job st-${j.status}" ${open || active ? 'open' : ''}>
    <summary class="job-sum">
      <span class="chev" aria-hidden="true"></span>
      <span class="grow"><span class="job-name">${esc(j.source)}</span>
        <span class="job-meta">${new Date(j.created).toLocaleString()} · ${esc(j.profile)}</span></span>
      <span class="count">${nOut} video</span>
      <span class="badge ${j.status}">${STATUS_BM[j.status] || j.status}</span>
    </summary>
    <div class="job-body">
      ${active ? `<div class="bar"><i style="transform:scaleX(${j.progress || 0})"></i></div>` : ''}
      <div class="job-meta">${esc(j.message)}${j.outDir ? ' · ' + esc(j.outDir) : ''}</div>
      ${(j.warnings || []).map(w => `<p class="warn">${esc(w)}</p>`).join('')}
      ${games ? `<div class="games">${games}</div>` : ''}
      <div class="job-btns">
        ${hasMontageSource(j.id) ? `<button class="btn sm c-pink" data-montage="${j.id}">${icon('film')}Edit montage</button>`
          : (!active && killDataOf(j).length ? `<button class="btn sm c-pink" data-remontage="${j.id}">${icon('film')}Buat montage</button>` : '')}
        ${active ? `<button class="btn ghost sm" data-cancel="${j.id}">${icon('x')}Batal</button>` : ''}
        ${memDownloads ? `<button class="btn ghost sm" data-dlall="${j.id}">${icon('download')}Muat turun semua</button>` : ''}
        ${!active ? `<button class="btn ghost sm danger" data-del="${j.id}">${icon('trash')}Buang</button>` : ''}
      </div>
      ${outs ? `<div class="outs">${outs}</div>` : ''}
    </div>
  </details>`;
}
function renderJobs() {
  const act = JOBS.filter(j => ACTIVE.includes(j.status) || Date.now() - (j.finished || 0) < 10 * 60e3);
  // Kekalkan kad yang ustaz dah buka/tutup semasa senarai dikemas kini.
  const openIds = new Set([...document.querySelectorAll('details.job[open]')].map(d => d.dataset.id));
  const closedIds = new Set([...document.querySelectorAll('details.job:not([open])')].map(d => d.dataset.id));
  const card = (where) => (j) => {
    const html = jobCard(j, where === 'act' ? !closedIds.has(where + j.id) : openIds.has(where + j.id));
    return html.replace('<details ', `<details data-id="${where}${j.id}" `);
  };
  $('#activeJobs').innerHTML = act.length ? act.map(card('act')).join('') : '<div class="empty-s">Tiada kerja sekarang.</div>';
  const hist = JOBS.filter(j => !ACTIVE.includes(j.status));
  $('#historyList').innerHTML = hist.length ? hist.map(card('his')).join('') : '<div class="empty-s">Belum ada history.</div>';
}

document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-cancel],[data-del],[data-play],[data-dlall],[data-rmfile],[data-montage],[data-remontage]');
  if (!t) return;
  if (t.dataset.montage) { openMontage(t.dataset.montage); return; }
  if (t.dataset.remontage) { remontage(JOBS.find(x => x.id === t.dataset.remontage)); return; }
  if (t.dataset.rmfile) { FILES.splice(+t.dataset.rmfile, 1); renderFiles(); return; }
  if (t.dataset.cancel) {
    const j = JOBS.find(x => x.id === t.dataset.cancel);
    if (j?.status === 'queued') setJob(j, { status: 'cancelled', message: 'Dibatalkan', finished: Date.now() });
    controllers.get(t.dataset.cancel)?.abort();
    persist();
  }
  if (t.dataset.del) { JOBS = JOBS.filter(j => j.id !== t.dataset.del); persist(); renderJobs(); }
  if (t.dataset.dlall) {
    const j = JOBS.find(x => x.id === t.dataset.dlall);
    for (const o of [...(j?.outputs || []), ...(j?.extras || [])]) {
      if (!o.url) continue;
      const a = Object.assign(document.createElement('a'), { href: o.url, download: o.name });
      document.body.append(a); a.click(); a.remove();
      await new Promise(r => setTimeout(r, 400));
    }
  }
  if (t.dataset.play) {
    const [id, i] = t.dataset.play.split(':');
    const o = JOBS.find(x => x.id === id)?.outputs[+i];
    if (!o) return;
    let url = o.url;
    if (!url && o.handle) url = URL.createObjectURL(await o.handle.getFile());
    $('#playerTitle').textContent = o.name;
    $('#playerVideo').src = url;
    $('#player').showModal();
  }
});
$('#playerClose').addEventListener('click', () => $('#player').close());
$('#player').addEventListener('close', () => $('#playerVideo').pause());
window.addEventListener('beforeunload', (e) => { if (JOBS.some(j => ACTIVE.includes(j.status))) e.preventDefault(); });

/* ---------- CHECK: kalibrasi ---------- */
const ROIS = [
  ['kda', 'K/D/A saya', '#3ddc97'], ['banner', 'Banner kill', '#ffd23f'], ['result', 'Victory/Defeat', '#ff4d5e'],
  ['facecam', 'Facecam', '#c77dff'], ['gameplay', 'Gameplay', '#4fc3f7'],
];
const cal = { roi: 'kda', img: null, rois: {}, info: null, drag: null };
const cv = $('#calCanvas'), cx = cv.getContext('2d');
const pv = $('#prevCanvas'), px = pv.getContext('2d');

$('#roiBtns').innerHTML = ROIS.map(([k, l, c]) => `<button class="roi-btn ${k === cal.roi ? 'active' : ''}" data-roi="${k}"><i style="background:${c}"></i>${l}</button>`).join('');
$('#roiBtns').addEventListener('click', e => {
  const b = e.target.closest('[data-roi]'); if (!b) return;
  cal.roi = b.dataset.roi;
  $$('.roi-btn').forEach(x => x.classList.toggle('active', x === b));
  drawCal();
});

function loadCalProfile() {
  const p = S.profiles[$('#calProfile').value];
  if (!p) return;
  cal.rois = clone(p.rois);
  $('#calLayout').value = p.layout;
  $('#calRatio').value = p.facecam_ratio;
  $('#calRatioV').textContent = Math.round(p.facecam_ratio * 100) + '%';
  drawCal();
}
$('#calProfile').addEventListener('change', loadCalProfile);
$('#calLayout').addEventListener('change', drawCal);
$('#calRatio').addEventListener('input', () => { $('#calRatioV').textContent = Math.round($('#calRatio').value * 100) + '%'; drawCal(); });

let frameToken = 0;
async function loadFrame() {
  if (!cal.info) return;
  const t = +$('#calTime').value;
  $('#calClock').textContent = fmt(t) + ' / ' + fmt(cal.info.duration);
  const my = ++frameToken;
  try {
    const c = await frameAt(cal.info, t);
    if (my !== frameToken) return;
    cal.img = c; cv.width = c.width; cv.height = c.height; $('#calEmpty').hidden = true; drawCal();
  } catch (e) { say($('#calMsg'), e.message, 'err'); }
}
$('#calFile').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    say($('#calInfo'), 'Membuka...');
    cal.info = await probe(f);
    cal.file = f;
    $('#calTime').max = Math.floor(cal.info.duration);
    $('#calTime').value = Math.min(60, Math.floor(cal.info.duration / 3));
    say($('#calInfo'), `${f.name} · ${cal.info.width}×${cal.info.height} · ${fmt(cal.info.duration)}`);
    loadFrame();
  } catch (err) { say($('#calInfo'), err.message, 'err'); }
});
let seekTimer;
$('#calTime').addEventListener('input', () => { $('#calClock').textContent = fmt(+$('#calTime').value); clearTimeout(seekTimer); seekTimer = setTimeout(loadFrame, 200); });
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
    // Label di atas kotak; kalau kotak rapat ke atas, letak di bawahnya supaya tak tutup teks.
    const ly = r[1] * H >= th ? r[1] * H : (r[1] + r[3]) * H + th;
    cx.fillStyle = color; cx.fillRect(r[0] * W, ly - th, tw, th);
    cx.fillStyle = '#000'; cx.fillText(label, r[0] * W + 5, ly - th * 0.22);
  }
  drawPreview();
}
function drawPreview() {
  px.fillStyle = '#000'; px.fillRect(0, 0, pv.width, pv.height);
  if (!cal.img) return;
  const prof = { layout: $('#calLayout').value, facecam_ratio: +$('#calRatio').value, rois: cal.rois };
  const compose = makeComposer(prof, { width: cal.img.width, height: cal.img.height });
  const out = compose((ctx, ...a) => ctx.drawImage(cal.img, ...a));
  px.drawImage(out, 0, 0, pv.width, pv.height);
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
  if (!cal.img) return say($('#calMsg'), 'Pilih rakaman dulu.', 'err');
  $('#ocrOut').innerHTML = '<div>Membaca… (kali pertama ambil masa sedikit)</div>';
  try {
    const { initOcr, recognize } = await import('./ocr.js');
    const { parseKills, matchAnnouncement, matchResult } = await import('./events.js');
    await initOcr();
    const [kda, ban, res] = await Promise.all([
      recognize('kda', prepCrop(cal.img, cal.rois.kda, 56)),
      recognize('banner', prepCrop(cal.img, cal.rois.banner, 72)),
      recognize('result', prepCrop(cal.img, cal.rois.result, 80)),
    ]);
    $('#ocrOut').innerHTML = `
      <div><b>K/D/A:</b> “${esc(kda)}” → kill = <b class="accent">${parseKills(kda) ?? '—'}</b></div>
      <div><b>Banner:</b> “${esc(ban)}” → <b class="accent">${matchAnnouncement(ban) ?? '—'}</b></div>
      <div><b>Keputusan:</b> “${esc(res)}” → <b class="accent">${matchResult(res) ?? '—'}</b></div>`;
  } catch (e) { $('#ocrOut').innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
});

$('#calSave').addEventListener('click', () => {
  const name = $('#calProfile').value;
  S.profiles[name] = { ...S.profiles[name], rois: clone(cal.rois), layout: $('#calLayout').value,
    facecam_ratio: +$('#calRatio').value, calibrated: true };
  saveSettings(); fillProfiles(); say($('#calMsg'), 'Profil disimpan.', 'ok');
});
$('#calNew').addEventListener('click', () => {
  const name = prompt('Nama profil baru (cth "OBS live malam"):')?.trim();
  if (!name || S.profiles[name]) return;
  S.profiles[name] = { ...clone(S.profiles[$('#calProfile').value]), calibrated: false };
  saveSettings(); fillProfiles(); $('#calProfile').value = name; loadCalProfile();
});
$('#calDel').addEventListener('click', () => {
  const name = $('#calProfile').value;
  if (Object.keys(S.profiles).length <= 1 || !confirm(`Padam profil "${name}"?`)) return;
  delete S.profiles[name];
  if (S.active_profile === name) S.active_profile = Object.keys(S.profiles)[0];
  saveSettings(); $('#calProfile').value = S.active_profile; fillProfiles(); loadCalProfile();
});

/* ---------- SETTINGS ---------- */
function fillSettings() {
  $('#setFps').value = String(Math.round(S.sample_fps));
  $('#setQuality').value = S.quality;
  $('#setMax').value = S.clip.max_length;
  $('#setNameClip').value = S.name_clip; $('#setNameFull').value = S.name_full;
}
$('#setSave').addEventListener('click', () => {
  S.sample_fps = +$('#setFps').value; S.quality = $('#setQuality').value;
  S.clip.max_length = +$('#setMax').value || 60;
  const tplOk = (v, d) => { v = (v || '').trim() || d; return v.includes('{n}') ? v : v + ' {n}'; };
  S.name_clip = tplOk($('#setNameClip').value, 'AUTO CUT {n}'); S.name_full = tplOk($('#setNameFull').value, 'AUTO CUT YOUTUBE {n}');
  fillSettings();
  saveSettings(); say($('#setMsg'), 'Disimpan.', 'ok');
});
$('#setReset').addEventListener('click', () => {
  if (!confirm('Set semula semua tetapan dan profil ke default?')) return;
  S = clone(DEFAULTS); saveSettings(); fillMaker(); fillSettings(); loadCalProfile();
  say($('#setMsg'), 'Tetapan default dipulihkan.', 'ok');
});

/* ---------- mula ---------- */
paintIcons();
initAutopost();
initMontage();
window.addEventListener('acg:jobs-changed', () => { persist(); renderJobs(); });
fillMaker(); fillSettings();
$('#calProfile').value = S.active_profile; loadCalProfile();
$('#pills').innerHTML = `<button class="pill upd-pill" id="updPill" hidden></button><span class="pill ${HAS_WEBCODECS ? '' : 'bad'}">WebCodecs</span><span class="pill">OCR offline</span><span class="pill">Rakaman diproses di PC</span>`;
renderJobs();

// Status update teras exe (app Windows).
const UPD_MSG = {
  idle: 'Belum semak.', dev: 'Mod pembangunan.', checking: 'Sedang semak update...', latest: 'Dah versi terbaru ✓',
  downloading: 'Muat turun update', ready: 'Update siap dimuat turun. Tekan "Restart & pasang".', error: 'Gagal semak update',
};
function showUpdate(u) {
  if (!u) return;
  $('#updCard').hidden = false;
  $('#updVer').textContent = `App ${u.appVersion || ''}${u.web ? ' · web ' + u.web.slice(0, 7) : ''}${u.version && u.state !== 'latest' ? ' · versi baru ' + u.version : ''}`;
  $('#updMsg').textContent = (UPD_MSG[u.state] || u.state) + (u.state === 'downloading' ? ` ${u.percent || 0}%` : '') + (u.error ? `: ${u.error}` : '');
  $('#updBar').hidden = u.state !== 'downloading';
  $('#updBar i').style.transform = `scaleX(${(u.percent || 0) / 100})`;
  $('#updInstall').hidden = u.state !== 'ready';
  const pill = $('#updPill');
  if (pill) {
    pill.hidden = !['downloading', 'ready'].includes(u.state);
    pill.textContent = u.state === 'ready' ? 'Update sedia: restart' : `Update ${u.percent || 0}%`;
  }
}
if (window.acgDesktop?.updateStatus) {
  window.acgDesktop.updateStatus().then(showUpdate);
  window.acgDesktop.onUpdateStatus((u) => window.acgDesktop.updateStatus().then(x => showUpdate({ ...x, ...u })));
  $('#updCheck').addEventListener('click', () => { window.acgDesktop.checkUpdate(); $('#updMsg').textContent = UPD_MSG.checking; });
  $('#updInstall').addEventListener('click', () => window.acgDesktop.installUpdate());
  $('#updPill').addEventListener('click', () => {
    if ($('#updPill').textContent.startsWith('Update sedia')) window.acgDesktop.installUpdate();
    else document.querySelector('[data-tab=settings]').click();
  });
}

// Update live (app Windows): versi baru website dimuat turun di belakang; muat semula
// sendiri bila tiada video sedang dipotong atau dipost.
let pendingReload = false;
function maybeReload() {
  if (pendingReload && !JOBS.some(j => ACTIVE.includes(j.status)) && !autopostBusy() && !montageBusy() && !montageKeepAlive()) location.reload();
}
window.acgDesktop?.onSiteUpdate?.(() => { pendingReload = true; maybeReload(); });
setInterval(maybeReload, 5000);

// Untuk ujian automatik.
window.__acg = { addFiles, get jobs() { return JOBS; }, setOutDir: (d) => { OUT_DIR = d; }, getOutDir };
