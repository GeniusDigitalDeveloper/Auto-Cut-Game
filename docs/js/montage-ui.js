// Editor montage: pilih bahagian kill, lagu, effect -> render -> preview -> simpan / post.
import { MONTAGE_DEFAULTS, buildSegments, decodeMusic, planTimeline, renderMontage } from './montage.js';
import { addManualPosts, HAS_DESKTOP } from './autopost.js';
import { nextName } from './handles.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (t) => { t = Math.max(0, Math.round(t || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const store = {
  get(k, f) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : f; } catch { return f; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* penuh */ } },
};
const D = window.acgDesktop || null;

const FX = [
  ['intro', 'Intro bertajuk'], ['killText', 'Teks kill beranimasi'], ['zoom', 'Zoom & gegar bila kill'],
  ['flash', 'Transisi flash + whoosh'], ['counter', 'Kaunter KILL 3/20'], ['outro', 'Outro Like & Follow'],
  ['grade', 'Gred warna (lebih terang)'], ['sfx', 'Sound effect (dentuman, whoosh)'],
];

let OPTS = { ...MONTAGE_DEFAULTS, ...store.get('acg.montage', {}) };
const saveOpts = () => store.set('acg.montage', OPTS);

// Data rakaman yang boleh dimontage (fail kekal dalam memori selagi tab terbuka).
const SOURCES = new Map(); // jobId -> { job, file, info, profile, clips, recName, dir }
let current = null;        // jobId
let excluded = new Set();  // indeks bahagian yang dibuang
let music = null;          // { name, buffer }
let rendering = null;      // AbortController
let result = null;         // { blob, url, ext, duration, kills, name, handle }
export const montageBusy = () => !!rendering;
// Ada rakaman dalam editor: jangan muat semula halaman (fail akan hilang dari memori).
export const montageKeepAlive = () => SOURCES.size > 0;

function segments() {
  const src = SOURCES.get(current);
  if (!src) return [];
  if (src.clipFiles) {
    // Klip yang dah dipotong: kill berada 'pre' saat dari awal klip; potong semula ikut tetapan montage.
    return src.clipFiles.map(c => {
      const dur = c.end - c.start;
      const k0 = Math.min(dur, c.pre), k1 = Math.max(k0, dur - c.post);
      const kills = k1 - k0 > 0.5 ? [k0, k1] : [k0];
      return {
        file: c.file, mode: 'clip', game: c.game,
        start: +Math.max(0, k0 - +OPTS.pre).toFixed(2), end: +Math.min(dur, k1 + +OPTS.post).toFixed(2),
        kills, labels: [{ t: k1, label: c.label }],
      };
    }).filter(sg => sg.end - sg.start >= 0.5);
  }
  return buildSegments(src.clips, { pre: +OPTS.pre, post: +OPTS.post }, src.info.duration);
}
const chosen = () => segments().filter((_, i) => !excluded.has(i));

function renderList() {
  const segs = segments();
  const keep = segs.filter((_, i) => !excluded.has(i));
  const tl = planTimeline(keep, OPTS);
  const src = SOURCES.get(current);
  const dropped = src && src.clips ? src.clips.filter(c => c.killTimes && c.killTimes[0] - +OPTS.pre >= src.info.duration).length : 0;
  $('#mgCount').textContent = `${keep.length}/${segs.length} · ${fmt(tl.total)}`;
  $('#mgSegs').innerHTML = segs.map((s, i) => `
    <label class="seg ${excluded.has(i) ? 'off' : ''}">
      <input type="checkbox" data-seg="${i}" ${excluded.has(i) ? '' : 'checked'}>
      <span class="seg-no">${i + 1}</span>
      <span class="grow"><b>${esc(s.labels.map(l => l.label).join(' + '))}</b><br><small>Game ${s.game ?? '-'} · ${fmt(s.start)} · ${Math.round(s.end - s.start)} s · ${s.kills.length} kill</small></span>
    </label>`).join('') || '<div class="bubble small">Tiada kill dijumpai dalam rakaman ini.</div>';
  const long = OPTS.format === '9:16' && tl.total > 180;
  const notes = [];
  if (dropped) notes.push(`${dropped} kill dilangkau kerana berada selepas hujung fail video (${fmt(src.info.duration)}). Pastikan fail ini rakaman asal yang sama.`);
  if (long) notes.push(`Tempoh ${fmt(tl.total)}: YouTube Shorts maksimum 3:00. Buang beberapa bahagian, atau post sebagai video biasa.`);
  $('#mgMsg').textContent = notes.join(' ');
  $('#mgMsg').className = 'msg' + (notes.length ? ' err' : '');
}

function fillForm() {
  $('#mgPre').value = OPTS.pre; $('#mgPost').value = OPTS.post;
  $('#mgFormat').value = OPTS.format; $('#mgTitle').value = OPTS.title; $('#mgChannel').value = OPTS.channel;
  $('#mgMusicVol').value = OPTS.musicVolume; $('#mgGameVol').value = OPTS.gameVolume; $('#mgMusicStart').value = OPTS.musicStart;
  $('#mgMusicVolV').textContent = Math.round(OPTS.musicVolume * 100) + '%';
  $('#mgGameVolV').textContent = Math.round(OPTS.gameVolume * 100) + '%';
  $('#mgFx').innerHTML = FX.map(([k, l]) => `<label class="chk"><input type="checkbox" data-fx="${k}" ${OPTS[k] ? 'checked' : ''}> ${l}</label>`).join('');
}
function readForm() {
  OPTS.pre = +$('#mgPre').value || 0; OPTS.post = +$('#mgPost').value || 0;
  OPTS.format = $('#mgFormat').value; OPTS.title = $('#mgTitle').value.trim().toUpperCase() || 'HIGHLIGHT KILL';
  OPTS.channel = $('#mgChannel').value.trim();
  OPTS.musicVolume = +$('#mgMusicVol').value; OPTS.gameVolume = +$('#mgGameVol').value; OPTS.musicStart = +$('#mgMusicStart').value || 0;
  document.querySelectorAll('[data-fx]').forEach(c => { OPTS[c.dataset.fx] = c.checked; });
  $('#mgMusicVolV').textContent = Math.round(OPTS.musicVolume * 100) + '%';
  $('#mgGameVolV').textContent = Math.round(OPTS.gameVolume * 100) + '%';
  saveOpts();
}

function fillJobs() {
  const sel = $('#mgJob');
  sel.innerHTML = [...SOURCES.values()].reverse().map(s =>
    `<option value="${s.job.id}" ${s.job.id === current ? 'selected' : ''}>${esc(s.job.source)} · ${(s.clips || s.clipFiles).length} bahagian${s.clipFiles ? ' (dari klip dalam folder)' : ''}</option>`).join('');
  $('#mgEmpty').hidden = SOURCES.size > 0;
  $('#mgBody').hidden = SOURCES.size === 0;
}

/** Dipanggil oleh app.js selepas scan siap (mod montage). */
export function addMontageSource(src, { open = true, musicUrl = '' } = {}) {
  SOURCES.set(src.job.id, src);
  if (open || !current) { current = src.job.id; excluded = new Set(); result = null; $('#mgPreview').hidden = true; }
  fillJobs(); renderList();
  if (open) document.querySelector('[data-tab=montage]').click();
  // Lagu yang dipaste dalam Clip Maker: ambil sendiri kalau belum ada lagu.
  if (musicUrl && !music && D?.fetchAudio && !$('#mgYtBtn').disabled) { $('#mgYt').value = musicUrl; $('#mgYtBtn').click(); }
}
export const hasMontageSource = (id) => SOURCES.has(id);
export function openMontage(id) { if (SOURCES.has(id)) { addMontageSource(SOURCES.get(id)); } }

/* ---------- lagu ---------- */
async function setMusic(name, arrayBuffer) {
  $('#mgMusicInfo').textContent = 'Nyahkod lagu...';
  try {
    const buffer = await decodeMusic(arrayBuffer);
    music = { name, buffer };
    $('#mgMusicInfo').innerHTML = `Lagu: <b>${esc(name)}</b> · ${fmt(buffer.duration)} <button class="btn sm danger" id="mgMusicDel">Buang</button>`;
  } catch (e) {
    music = null;
    $('#mgMusicInfo').textContent = 'Lagu tak dapat dibaca: ' + (e.message || e);
  }
}

/* ---------- render ---------- */
async function doRender() {
  const src = SOURCES.get(current);
  if (!src) return;
  readForm();
  const segs = chosen();
  if (!segs.length) { $('#mgMsg').textContent = 'Pilih sekurang-kurangnya satu bahagian.'; return; }
  rendering = new AbortController();
  $('#mgRender').disabled = true; $('#mgCancel').hidden = false; $('#mgBar').hidden = false; $('#mgPreview').hidden = true;
  const bar = $('#mgBar i');
  const t0 = Date.now();
  try {
    const r = await renderMontage({
      file: src.file, info: src.info, profile: src.profile, segments: segs, opts: OPTS, musicBuffer: music?.buffer,
      signal: rendering.signal,
      onProgress: (p, m) => { bar.style.transform = `scaleX(${p})`; $('#mgMsg').textContent = m; $('#mgMsg').className = 'msg'; },
    });
    if (result?.url) URL.revokeObjectURL(result.url);
    const d = new Date();
    const stampTxt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}-${String(d.getMinutes()).padStart(2, '0')}`;
    result = { ...r, url: URL.createObjectURL(r.blob), name: `${stampTxt} MONTAGE ${r.kills} KILL.${r.ext}` };
    $('#mgVideo').src = result.url;
    $('#mgDownload').href = result.url; $('#mgDownload').download = result.name;
    $('#mgInfo').textContent = `${result.name} · ${fmt(r.duration)} · ${(r.blob.size / 1e6).toFixed(1)} MB · siap dalam ${Math.round((Date.now() - t0) / 1000)} s`;
    $('#mgSave').hidden = true;
    $('#mgPostBox').hidden = !HAS_DESKTOP;
    $('#mgPTitle').value = `${r.kills} KILL MONTAGE?! ${OPTS.title} | Mobile Legends${OPTS.format === '9:16' && r.duration <= 180 ? ' #shorts' : ''}`.slice(0, 100);
    $('#mgPDesc').value = `${r.kills} kill dalam satu video 🔥\n\n#mobilelegends #mlbb #mlbbmalaysia #montage`;
    $('#mgPCap').value = `${r.kills} KILL MONTAGE 🔥 #mobilelegends #mlbb #mlbbmalaysia #fyp #montage`;
    $('#mgPreview').hidden = false;
    $('#mgMsg').textContent = 'Siap! Tengok preview di bawah sebelum post.'; $('#mgMsg').className = 'msg ok';
    if (src.dir) {
      try { await saveToFolder(); } catch (e) { $('#mgMsg').textContent += ` (Tak dapat simpan ke folder: ${e.message})`; }
    } else {
      result.name = `${await nextName(null, src.nameTpl || 'AUTO CUT {n}')}.${result.ext}`;
      $('#mgDownload').download = result.name;
      const out = (src.job.outputs || []).find(o => o.url === result.url);
      if (out) out.name = result.name;
      $('#mgInfo').textContent = $('#mgInfo').textContent.replace(/^[^·]+/, result.name + ' ');
    }
    src.job.outputs = src.job.outputs || [];
    src.job.outputs.push({ type: 'montage', label: `Montage ${r.kills} kill`, game: '-', start: 0, end: r.duration, name: result.name, url: result.url, size: r.blob.size });
    window.dispatchEvent(new CustomEvent('acg:jobs-changed'));
    $('#mgPreview').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  } catch (e) {
    console.error(e);
    $('#mgMsg').textContent = rendering.signal.aborted ? 'Render dibatalkan.' : 'Ralat render: ' + (e.message || e);
    $('#mgMsg').className = 'msg err';
  } finally {
    rendering = null;
    $('#mgRender').disabled = false; $('#mgCancel').hidden = true; $('#mgBar').hidden = true;
  }
}

async function saveToFolder() {
  const src = SOURCES.get(current);
  if (!result || !src?.dir) return;
  // Terus dalam folder output, nama ikut turutan: AUTO CUT 1, AUTO CUT 2, ...
  const name = `${await nextName(src.dir, src.nameTpl || 'AUTO CUT {n}')}.${result.ext}`;
  const h = await src.dir.getFileHandle(name, { create: true });
  const w = await h.createWritable(); await w.write(result.blob); await w.close();
  result.handle = h;
  const out = (src.job.outputs || []).find(o => o.url === result.url);
  if (out) { out.name = name; out.handle = h; window.dispatchEvent(new CustomEvent('acg:jobs-changed')); }
  result.name = name;
  $('#mgDownload').download = name;
  const where = `${src.dir.name}\\${name}`;
  $('#mgInfo').textContent = `${name} · ${fmt(result.duration)} · ${(result.blob.size / 1e6).toFixed(1)} MB · disimpan: ${where}`;
  $('#mgMsg').textContent = `Siap & disimpan: ${where}. Tengok preview di bawah sebelum post.`;
  $('#mgMsg').className = 'msg ok';
}

async function post(when) {
  if (!result || !D) return;
  const platforms = [$('#mgPYt').checked && 'youtube', $('#mgPTt').checked && 'tiktok'].filter(Boolean);
  if (!platforms.length) { $('#mgPostMsg').textContent = 'Pilih YouTube atau TikTok.'; return; }
  $('#mgPostMsg').textContent = 'Sediakan fail...';
  let path = '';
  if (result.handle) path = D.pathForFile(await result.handle.getFile());
  if (!path) path = await D.saveTemp(result.name, await result.blob.arrayBuffer());
  const n = addManualPosts({
    path, name: result.name, platforms, when, label: 'MONTAGE',
    title: $('#mgPTitle').value, description: $('#mgPDesc').value, caption: $('#mgPCap').value,
  });
  $('#mgPostMsg').textContent = when === 'now' ? `${n} post dimulakan. Lihat tab Autopost.` : `${n} post dijadualkan. Lihat tab Autopost.`;
  $('#mgPostMsg').className = 'msg ok';
}

export function initMontage() {
  fillForm(); fillJobs();
  $('#mgJob').addEventListener('change', (e) => { current = e.target.value; excluded = new Set(); renderList(); });
  $('#tab-montage').addEventListener('change', (e) => {
    if (e.target.dataset.seg !== undefined) {
      const i = +e.target.dataset.seg;
      if (e.target.checked) excluded.delete(i); else excluded.add(i);
      renderList(); return;
    }
    if (e.target.closest('.box') && !e.target.closest('#mgPostBox') && e.target.id !== 'mgMusicFile') { readForm(); renderList(); }
  });
  $('#mgMusicVol').addEventListener('input', readForm);
  $('#mgGameVol').addEventListener('input', readForm);
  $('#mgAll').addEventListener('click', () => { excluded = new Set(); renderList(); });
  $('#mgNone').addEventListener('click', () => { excluded = new Set(segments().map((_, i) => i)); renderList(); });
  $('#mgRender').addEventListener('click', doRender);
  $('#mgCancel').addEventListener('click', () => rendering?.abort());
  $('#mgSave').addEventListener('click', () => saveToFolder().catch(e => { $('#mgMsg').textContent = e.message; }));
  $('#mgPostNow').addEventListener('click', () => post('now').catch(e => { $('#mgPostMsg').textContent = e.message; }));
  $('#mgPostSched').addEventListener('click', () => post('schedule').catch(e => { $('#mgPostMsg').textContent = e.message; }));
  $('#mgMusicFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    await setMusic(f.name.replace(/\.[^.]+$/, ''), await f.arrayBuffer());
    e.target.value = '';
  });
  $('#mgMusicInfo').addEventListener('click', (e) => {
    if (e.target.id === 'mgMusicDel') { music = null; $('#mgMusicInfo').textContent = 'Tiada lagu dipilih.'; }
  });
  if (D?.fetchAudio) {
    $('#mgYtHint').textContent = 'Paste link, tekan Ambil lagu. Pastikan lagu tu bebas hak cipta.';
    $('#mgYtBtn').addEventListener('click', async () => {
      const url = $('#mgYt').value.trim();
      if (!url) return;
      $('#mgYtBtn').disabled = true; $('#mgMusicInfo').textContent = 'Muat turun lagu dari YouTube... (kali pertama ambil masa sedikit)';
      try {
        const r = await D.fetchAudio(url);
        await setMusic(r.title, await D.readTemp(r.path));
      } catch (e) {
        const m = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
        $('#mgMusicInfo').textContent = /not a bot|Sign in to confirm/i.test(m)
          ? 'YouTube sekat sementara (minta sahkan bukan bot). Cuba lagi beberapa minit lagi, atau muat turun lagu tu dan pilih fail mp3 di bawah.'
          : /not available|Private video|unavailable/i.test(m) ? 'Video tu tak boleh diakses (private / dipadam / live). Cuba link lain.'
          : 'Gagal ambil lagu: ' + m;
      } finally { $('#mgYtBtn').disabled = false; }
    });
  } else {
    $('#mgYt').disabled = true; $('#mgYtBtn').disabled = true;
    $('#mgYtHint').innerHTML = D
      ? 'App ustaz perlu <b>update teras</b> untuk ambil lagu dari YouTube: tab <b>Settings</b> → <b>Semak update sekarang</b> → <b>Restart &amp; pasang</b>. Sementara tu, pilih fail lagu di bawah.'
      : 'Ambil lagu dari link YouTube hanya dalam <b>app Windows</b>. Di website, pilih fail lagu di bawah.';
  }
}
