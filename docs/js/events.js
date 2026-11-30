// Logik tulen (tiada DOM/video): bacaan OCR -> kill sendiri -> game -> klip.
// Diuji dengan: node --test tests/

// Pengumuman MLBB -> label fail. Susunan = keutamaan bila satu klip ada beberapa.
export const ANNOUNCEMENTS = [
  ['SAVAGE', 'SAVAGE'],
  ['MANIAC', 'MANIAC'],
  ['LEGENDARY', 'LEGENDARY'],
  ['GODLIKE', 'GODLIKE'],
  ['UNSTOPPABLE', 'UNSTOPPABLE'],
  ['MEGAKILL', 'MEGA KILL'],
  ['MONSTERKILL', 'MONSTER KILL'],
  ['TRIPLEKILL', 'TRIPLE KILL'],
  ['KILLINGSPREE', 'KILLING SPREE'],
  ['SHUTDOWN', 'SHUT DOWN'],
  ['DOUBLEKILL', 'DOUBLE KILL'],
  ['FIRSTBLOOD', 'FIRST BLOOD'],
];
export const PRIORITY = [...ANNOUNCEMENTS.map(a => a[1]), 'SOLO KILL'];
const rank = (label) => PRIORITY.indexOf(label);

const TYPE_OF_LABEL = {
  'SOLO KILL': 'solo', 'DOUBLE KILL': 'double', 'TRIPLE KILL': 'triple', MANIAC: 'maniac', SAVAGE: 'savage',
};
export const typeOf = (label) => TYPE_OF_LABEL[label] || 'best';

/* ---------- padanan teks (tahan typo OCR) ---------- */
export const normalize = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9/]/g, '');

// Nisbah persamaan ala difflib (2*padan / jumlah panjang) guna LCS.
function ratio(a, b) {
  if (!a.length && !b.length) return 1;
  const dp = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let prev = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return (2 * dp[b.length]) / (a.length + b.length);
}

export function partialRatio(needle, hay) {
  if (!needle || !hay) return 0;
  if (hay.includes(needle)) return 1;
  const n = needle.length;
  if (hay.length <= n) return ratio(needle, hay);
  let best = 0;
  for (let i = 0; i + n <= hay.length; i++) best = Math.max(best, ratio(needle, hay.slice(i, i + n + 1)));
  return best;
}

export function matchAnnouncement(text, threshold = 0.8) {
  const t = normalize(text);
  let bestLabel = null, best = 0;
  for (const [key, label] of ANNOUNCEMENTS) {
    const r = partialRatio(key, t);
    const need = threshold + (key.length <= 7 ? 0.05 : 0);
    if (r >= need && r > best) { best = r; bestLabel = label; }
  }
  return bestLabel;
}

export function matchResult(text) {
  const t = normalize(text);
  for (const key of ['VICTORY', 'DEFEAT']) if (partialRatio(key, t) >= 0.84) return key;
  return null;
}

// Bilangan kill SENDIRI daripada kawasan K/D/A peribadi (nombor pertama daripada K/D/A).
// Mesti ada 3 nombor (K, D, A) supaya skor pasukan ("12  9") atau jam ("05:32") ditolak.
export function parseKills(text) {
  const s = String(text || '').replace(/[Oo]/g, '0').replace(/[lI|]/g, '1');
  const nums = s.match(/\d{1,2}/g) || [];
  if (nums.length < 3) return null;
  const k = parseInt(nums[0], 10);
  return k >= 0 && k <= 60 ? k : null;
}

/* ---------- kill sendiri daripada K/D/A ---------- */
// Terima nilai hanya bila bacaan seterusnya mengesahkannya (buang hingar OCR).
export function stableReads(reads) {
  const out = [];
  reads.forEach(([t, v], i) => {
    const nxt = i + 1 < reads.length ? reads[i + 1][1] : v;
    if (v === nxt && (!out.length || out[out.length - 1][1] !== v)) out.push([t, v]);
  });
  return out;
}

export function killsFromKda(reads, maxJump = 5) {
  const kills = [], resets = [];
  let prev = null;
  for (const [t, v] of stableReads(reads)) {
    if (prev === null) { prev = v; continue; }
    if (v > prev) {
      if (v - prev <= maxJump) { for (let i = 0; i < v - prev; i++) kills.push(t); prev = v; }
    } else if (v < prev) { resets.push(t); prev = v; }
  }
  return { kills, resets };
}

export function dedupe(items, gap) {
  const out = [];
  for (const [t, label] of [...items].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && last[1] === label && t - last[0] <= gap) continue;
    out.push([t, label]);
  }
  return out;
}

/* ---------- game ---------- */
// scan = { duration, kdaReads:[[t,k]], banners:[[t,label]], results:[[t,'VICTORY'|'DEFEAT']] }
export function buildGames(scan) {
  const reads = [...scan.kdaReads].sort((a, b) => a[0] - b[0]);
  const kdaOk = reads.length >= 3;
  const banners = dedupe(scan.banners, 3);
  const sortedResults = [...scan.results].sort((a, b) => a[0] - b[0]);
  const results = dedupe(sortedResults.map(([t]) => [t, 'END']), 30).map(([t]) => t);
  const resultLabel = new Map(results.map(rt => [rt, sortedResults.find(([t]) => t >= rt)[1]]));

  let kills, resets;
  if (kdaOk) {
    const k = killsFromKda(reads);
    resets = k.resets;
    kills = k.kills.map(t => ({ t, label: 'SOLO KILL' }));
    const used = new Set();
    for (const [tb, label] of banners) {
      const cands = kills.map((k, i) => i).filter(i => kills[i].t >= tb - 4 && kills[i].t <= tb + 2);
      if (!cands.length) continue; // banner kawan sepasukan: K/D/A saya tak berubah
      cands.sort((a, b) => (used.has(a) - used.has(b)) || (Math.abs(kills[a].t - tb) - Math.abs(kills[b].t - tb)));
      const i = cands[0];
      if (rank(label) < rank(kills[i].label)) kills[i].label = label;
      used.add(i);
    }
  } else {
    // K/D/A ustaz tak terbaca: tak boleh pastikan kill milik hero ustaz, jadi tiada kill dikira
    // (lebih baik tiada klip daripada ambil kill hero lain).
    resets = [];
    kills = [];
  }

  // Sempadan game: skrin VICTORY/DEFEAT, atau kiraan kill reset.
  const bounds = [
    ...results.map(t => ({ end: t + 10, raw: t, kind: 'result' })),
    ...resets.map(t => ({ end: t - 2, raw: t, kind: 'reset' })),
  ].sort((a, b) => a.end - b.end);
  const segments = [];
  let start = 0;
  for (const b of bounds) {
    if (b.end > start) {
      segments.push([start, Math.min(b.end, scan.duration), b.kind === 'result' ? resultLabel.get(b.raw) : null]);
      start = b.end;
    }
  }
  if (start < scan.duration) segments.push([start, scan.duration, null]);

  const games = [];
  for (const [s, e, res] of segments) {
    const segReads = reads.filter(([t]) => t >= s && t < e).map(([t]) => t);
    const segKills = kills.filter(k => k.t >= s && k.t < e);
    if (!segReads.length && !segKills.length) continue;
    let gStart = s, gEnd = e;
    if (segReads.length) gStart = Math.max(s, Math.min(...segReads) - 5);
    if (!res && segReads.length) {
      gEnd = Math.min(e, Math.max(Math.max(...segReads), ...segKills.map(k => k.t), 0) + 5);
    }
    if (gEnd - gStart < 30 && !segKills.length) continue;
    games.push({ index: games.length + 1, start: gStart, end: gEnd, result: res, kills: segKills });
  }
  return { games, kdaOk };
}

/* ---------- klip ---------- */
export function buildClips(games, cfg, duration) {
  const enabled = new Set(Object.entries(cfg.types || {}).filter(([, v]) => v).map(([k]) => k));
  const pre = +cfg.pre_seconds, post = +cfg.post_seconds, minLen = +cfg.min_length;
  const maxLen = +cfg.max_length, gap = +cfg.merge_gap;
  const clips = [];
  for (const g of games) {
    const groups = [];
    for (const k of [...g.kills].sort((a, b) => a.t - b.t)) {
      const last = groups[groups.length - 1];
      if (last && k.t - last[last.length - 1].t <= gap) last.push(k); else groups.push([k]);
    }
    for (const grp of groups) {
      if (!grp.some(k => enabled.has(typeOf(k.label)))) continue;
      const label = grp.map(k => k.label).sort((a, b) => rank(a) - rank(b))[0];
      let start = Math.max(0, grp[0].t - pre);
      let end = Math.min(duration, grp[grp.length - 1].t + post);
      if (end - start < minLen) end = Math.min(duration, start + minLen);
      if (end - start > maxLen) start = Math.max(0, end - maxLen);
      clips.push({ game: g.index, start: +start.toFixed(2), end: +end.toFixed(2), label, killTimes: grp.map(k => k.t) });
    }
  }
  return clips;
}

/* ---------- nama fail ---------- */
const STAMP = /(\d{4})-(\d{2})-(\d{2})[ _T](\d{2})[-.](\d{2})[-.](\d{2})/;

// Masa mula rakaman: dari nama fail OBS (2026-11-09 19-06-43) atau masa fail diubah.
export function recordingStart(fileName, lastModified, duration) {
  const m = String(fileName).match(STAMP);
  if (m) {
    const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    if (!isNaN(d)) return d;
  }
  return new Date((lastModified || Date.now()) - duration * 1000);
}

export function stamp(base, seconds) {
  const d = new Date(base.getTime() + seconds * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

export const safeName = (s) => String(s).replace(/[<>:"/\\|?*]/g, '-').trim();
