// Logik tulen autopost: templat tajuk/caption dan pilih slot jadual. Diuji dengan node --test.

export const AP_DEFAULTS = {
  enabled: true,
  youtubeShorts: true,
  youtubeFull: true,
  tiktokShorts: true,
  mode: 'schedule',            // schedule | now | private
  days: [true, true, true, true, true, true, true], // Ahad..Sabtu
  slots: '12:00, 19:00',
  perSlot: 1,                  // berapa video setiap platform dalam satu slot
  review: 30,                  // minit untuk semak sebelum upload
  showWindow: true,
  ytTitle: '{LABEL}?! Game {GAME} | Mobile Legends #shorts',
  ytDesc: '{LABEL} dalam Game {GAME} 🔥\n\n#mobilelegends #mlbb #mlbbmalaysia #shorts',
  ytFullTitle: 'Full Game {GAME}: {KILLS} Kill {RESULT} | Mobile Legends',
  ytFullDesc: 'Full gameplay Game {GAME} ({KILLS} kill, {RESULT}).\n\n#mobilelegends #mlbb #mlbbmalaysia',
  ttCaption: '{LABEL}?! 🔥 #mobilelegends #mlbb #mlbbmalaysia #fyp',
};

const title = (s) => String(s || '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

export function fill(tpl, v) {
  return String(tpl || '')
    .replaceAll('{LABEL}', v.label || '')
    .replaceAll('{Label}', title(v.label))
    .replaceAll('{GAME}', v.game ?? '')
    .replaceAll('{KILLS}', v.kills ?? '')
    .replaceAll('{RESULT}', v.result || '')
    .replaceAll('{DATE}', v.date || '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function parseSlots(text) {
  return [...new Set(String(text || '').split(/[,\s]+/).map(s => s.trim()).filter(Boolean)
    .map(s => s.match(/^(\d{1,2})[:.](\d{2})$/)).filter(Boolean)
    .map(m => [Math.min(23, +m[1]), Math.min(59, +m[2])])
    .map(([h, m]) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`))].sort();
}

/**
 * Cari masa slot seterusnya yang masih kosong untuk satu platform.
 * taken: senarai masa (ms) yang dah diambil oleh item lain bagi platform ini.
 */
export function nextSlot(now, cfg, taken) {
  const slots = parseSlots(cfg.slots);
  const days = cfg.days || AP_DEFAULTS.days;
  if (!slots.length || !days.some(Boolean)) return now + (cfg.review || 0) * 60e3;
  const earliest = now + (+cfg.review || 0) * 60e3;
  const per = Math.max(1, +cfg.perSlot || 1);
  const base = new Date(now);
  base.setHours(0, 0, 0, 0);
  for (let d = 0; d < 120; d++) {
    const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + d);
    if (!days[day.getDay()]) continue;
    for (const s of slots) {
      const [h, m] = s.split(':').map(Number);
      const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
      if (t < earliest) continue;
      if (taken.filter(x => x === t).length < per) return t;
    }
  }
  return earliest;
}

/** Bina item barisan autopost daripada output satu kerja potong. */
export function planPosts(outputs, cfg, now, queue, dateText = '') {
  const items = [];
  const takenFor = (platform) => [...queue, ...items].filter(q => q.platform === platform && q.status !== 'failed').map(q => q.due);
  for (const o of outputs) {
    const v = { label: o.label, game: o.game, kills: o.kills, result: o.result, date: dateText };
    const targets = [];
    if (o.type === 'short' && cfg.youtubeShorts) targets.push('youtube');
    if (o.type === 'full' && cfg.youtubeFull) targets.push('youtube');
    if (o.type === 'short' && cfg.tiktokShorts) targets.push('tiktok');
    for (const platform of targets) {
      const item = {
        id: Math.random().toString(36).slice(2, 10), platform, kind: o.type, name: o.name, path: o.path,
        label: o.label, game: o.game, created: now, status: 'waiting', url: '', error: '',
      };
      if (platform === 'youtube') {
        item.title = fill(o.type === 'full' ? cfg.ytFullTitle : cfg.ytTitle, v);
        item.description = fill(o.type === 'full' ? cfg.ytFullDesc : cfg.ytDesc, v);
        item.visibility = cfg.mode === 'private' ? 'PRIVATE' : 'PUBLIC';
      } else {
        item.caption = fill(cfg.ttCaption, v);
      }
      if (cfg.mode === 'schedule') item.due = nextSlot(now, cfg, takenFor(platform));
      else item.due = now + (+cfg.review || 0) * 60e3;
      // TikTok tiada mod "private" yang selamat diautomasi: tunggu ustaz tekan "Post sekarang".
      if (cfg.mode === 'private' && platform === 'tiktok') item.status = 'review';
      items.push(item);
    }
  }
  return items;
}
