chrome.storage.session.get(['connected', 'accounts', 'tiktok', 'diag']).then((s) => {
  const set = (id, ok, text) => { const el = document.getElementById(id); el.textContent = text; el.className = ok ? 'ok' : 'bad'; };
  set('app', s.connected, s.connected ? 'Bersambung' : 'App tak dibuka');
  const n = (s.accounts || []).length;
  set('yt', n > 0, n ? `${n} akaun` : 'Belum login');
  set('tt', !!s.tiktok, s.tiktok ? 'Dah login' : 'Belum login');
  if (n) document.getElementById('yt').title = s.accounts.map(a => a.email).join(', ');
  document.getElementById('diag').textContent = s.diag ? 'Diagnostik: ' + s.diag : '';
});
