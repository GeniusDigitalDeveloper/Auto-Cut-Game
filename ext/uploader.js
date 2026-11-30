// Dijalankan dalam tab YouTube Studio / TikTok Studio. Isi borang upload secara automatik.
// Nota: bergantung pada rupa halaman upload. Kalau platform tukar UI, kemas kini fail ini.
(() => {
  if (window.__acgRun) return;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  function find(sel, root = document) {
    const hit = root.querySelector(sel);
    if (hit) return hit;
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) { const r = find(sel, el.shadowRoot); if (r) return r; }
      if (el.tagName === 'IFRAME') { try { const d = el.contentDocument; if (d) { const r = find(sel, d); if (r) return r; } } catch { /* iframe luar */ } }
    }
    return null;
  }
  function byText(texts, sel = 'button, [role=button]') {
    const want = texts.map(t => t.toLowerCase());
    return [...document.querySelectorAll(sel)].find(e => {
      const t = (e.innerText || e.textContent || '').trim().toLowerCase();
      return t && want.some(w => t === w || t.startsWith(w));
    }) || null;
  }
  const enabled = (b) => b && !b.disabled && !b.hasAttribute('disabled') && b.getAttribute('aria-disabled') !== 'true' && b.getAttribute('data-disabled') !== 'true';

  async function waitFor(fn, what, timeout = 60000, every = 700) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      try { const v = fn(); if (v) return v; } catch { /* halaman sedang bertukar */ }
      await sleep(every);
    }
    throw new Error(`Masa tamat menunggu ${what}`);
  }
  function type(el, text) {
    el.scrollIntoView({ block: 'center' });
    el.focus();
    document.execCommand('selectAll', false);
    document.execCommand('insertText', false, text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function click(el) { el.scrollIntoView({ block: 'center' }); el.click(); }

  async function setFile(input, job, log) {
    log('Ambil video dari app...');
    const blob = await (await fetch(job.fileUrl)).blob();
    const file = new File([blob], job.fileName, { type: blob.type || 'video/mp4' });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function youtube(job, log) {
    if (/accounts\.google\.com/.test(location.href)) throw new Error('Akaun YouTube belum login dalam Chrome');
    const input = await waitFor(() => find('input[type=file]'), 'butang upload YouTube', 90000);
    await setFile(input, job, log);
    const title = await waitFor(() => find('#title-textarea #textbox'), 'borang butiran video', 180000);
    await sleep(1500);
    log('Isi tajuk & keterangan...');
    type(title, job.title.slice(0, 100));
    const desc = find('#description-textarea #textbox');
    if (desc && job.description) type(desc, job.description.slice(0, 4900));
    const notKids = find('tp-yt-paper-radio-button[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]');
    if (notKids) click(notKids);
    for (let i = 0; i < 3; i++) {
      const next = await waitFor(() => { const b = find('#next-button'); return enabled(b) && b; }, 'butang Next');
      click(next);
      await sleep(1500);
    }
    const vis = (job.visibility || 'PUBLIC').toUpperCase();
    log(`Keterlihatan: ${vis}`);
    click(await waitFor(() => find(`tp-yt-paper-radio-button[name="${vis}"]`), 'pilihan keterlihatan'));
    log('Tunggu upload selesai...');
    const done = await waitFor(() => { const b = find('#done-button'); return enabled(b) && b; }, 'upload YouTube selesai', 60 * 60000, 2000);
    const link = find('.video-url-fadeable a, ytcp-video-info a');
    const url = link ? link.href : '';
    click(done);
    await waitFor(() => !find('ytcp-uploads-dialog[opened] #done-button') || find('ytcp-video-share-dialog, ytcp-uploads-still-processing-dialog'), 'pengesahan YouTube', 120000).catch(() => {});
    return url;
  }

  async function tiktok(job, log) {
    if (/\/login/.test(location.href)) throw new Error('TikTok belum login dalam Chrome');
    const input = await waitFor(() => find('input[type=file][accept*="video"]') || find('input[type=file]'), 'butang upload TikTok', 90000);
    await setFile(input, job, log);
    const cap = await waitFor(() => find('.public-DraftEditor-content') || find('div[contenteditable="true"]'), 'kotak caption TikTok', 180000);
    await sleep(2000);
    log('Isi caption...');
    type(cap, job.caption.slice(0, 2100));
    document.activeElement && document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    log('Tunggu upload selesai...');
    const post = await waitFor(() => { const b = find('button[data-e2e="post_video_button"]') || byText(['post', 'siarkan']); return enabled(b) && b; }, 'upload TikTok selesai', 45 * 60000, 2000);
    await sleep(1500);
    click(post);
    await sleep(2500);
    const confirmBtn = byText(['post now', 'siarkan sekarang']);
    if (confirmBtn) click(confirmBtn);
    await waitFor(() => /tiktokstudio\/content|\/manage/.test(location.href) || /uploaded|dimuat naik|has been posted/i.test(document.body.innerText), 'pengesahan TikTok', 180000, 1500);
    return '';
  }

  window.__acgRun = async (job) => {
    const log = (text) => chrome.runtime.sendMessage({ acg: true, type: 'log', id: job.id, text });
    try {
      log('Halaman upload dibuka');
      const url = job.platform === 'youtube' ? await youtube(job, log) : await tiktok(job, log);
      log('Siap ✓');
      chrome.runtime.sendMessage({ acg: true, type: 'done', id: job.id, ok: true, url });
    } catch (e) {
      chrome.runtime.sendMessage({ acg: true, type: 'done', id: job.id, ok: false, error: String(e && e.message || e) });
    }
  };
})();
