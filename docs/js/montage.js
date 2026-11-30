// Montage highlight: gabung semua bahagian kill jadi SATU video yang dah diedit
// (intro, teks kill beranimasi, zoom & gegar, flash, kaunter, outro, gred warna)
// dengan bunyi game + lagu + sound effect. Semua dalam browser (WebCodecs).
import {
  ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, CanvasSource, Input, Mp4OutputFormat,
  Output, QUALITY_HIGH, VideoSampleSink, WebMOutputFormat, canEncodeAudio, canEncodeVideo,
} from 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.0/dist/bundles/mediabunny.min.mjs';
import { Cancelled, makeComposer } from './engine.js';

export const MONTAGE_DEFAULTS = {
  format: '9:16',
  pre: 4, post: 2,
  intro: true, outro: true, killText: true, zoom: true, flash: true, counter: true, grade: true, sfx: true,
  title: 'HIGHLIGHT KILL', channel: '',
  gameVolume: 0.9, musicVolume: 0.35, musicStart: 0,
};
const FPS = 30;
const INTRO = 2.2, OUTRO = 2.6;

/* ================= logik tulen (diuji dengan node --test) ================= */

/** Klip kill -> bahagian montage (masa sumber), bertindih digabung, ikut kronologi. */
export function buildSegments(clips, { pre = 4, post = 2 } = {}, duration = Infinity) {
  const raw = clips
    .filter(c => c.killTimes && c.killTimes.length)
    .map(c => ({
      start: Math.max(0, c.killTimes[0] - pre),
      end: Math.min(duration, c.killTimes[c.killTimes.length - 1] + post),
      kills: [...c.killTimes], label: c.label, game: c.game,
    }))
    .sort((a, b) => a.start - b.start);
  const out = [];
  for (const s of raw) {
    const last = out[out.length - 1];
    if (last && s.start <= last.end + 0.3) {
      last.end = Math.max(last.end, s.end);
      last.kills.push(...s.kills);
      last.labels.push({ t: s.kills[s.kills.length - 1], label: s.label });
    } else {
      out.push({ ...s, labels: [{ t: s.kills[s.kills.length - 1], label: s.label }] });
    }
  }
  // Buang bahagian yang rosak (cth kill tercatat selepas hujung fail video).
  return out.map(s => ({ ...s, start: +s.start.toFixed(2), end: +s.end.toFixed(2) })).filter(s => s.end - s.start >= 0.5);
}

/** Susun intro, bahagian dan outro pada garis masa output. */
export function planTimeline(segments, opts = MONTAGE_DEFAULTS) {
  const items = [];
  let t = 0;
  if (opts.intro) { items.push({ type: 'intro', outStart: 0, outEnd: INTRO }); t = INTRO; }
  let killNo = 0;
  const totalKills = segments.reduce((n, s) => n + s.kills.length, 0);
  for (const seg of segments) {
    const d = seg.end - seg.start;
    const kills = seg.kills.map(k => ({ at: t + (k - seg.start), no: ++killNo }));
    const labels = seg.labels.map(l => ({ at: t + (l.t - seg.start), label: l.label }));
    items.push({ type: 'clip', seg, outStart: t, outEnd: t + d, kills, labels });
    t += d;
  }
  if (opts.outro) { items.push({ type: 'outro', outStart: t, outEnd: t + OUTRO }); t += OUTRO; }
  return { items, total: +t.toFixed(3), totalKills };
}

/* ================= animasi ================= */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOutBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2; };
const easeOutCubic = (x) => 1 - (1 - x) ** 3;

const LABEL_COLORS = {
  SAVAGE: ['#ff2e4d', '#ffd23f'], MANIAC: ['#a24bff', '#ffe066'], 'TRIPLE KILL': ['#ff8a1f', '#fff3b0'],
  'DOUBLE KILL': ['#1fb6ff', '#e6fbff'], 'SOLO KILL': ['#ffffff', '#ffd23f'], LEGENDARY: ['#ffcc00', '#ff4d6d'],
  'FIRST BLOOD': ['#ff3b3b', '#ffffff'], 'SHUT DOWN': ['#00d1b2', '#ffffff'],
};
const FONT = '"Anton", "Bebas Neue", Impact, "Arial Black", sans-serif';

function comicText(ctx, text, x, y, size, fill, accent, align = 'center') {
  ctx.save();
  ctx.font = `${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // bayang "pop" gaya komik
  ctx.fillStyle = '#111';
  ctx.fillText(text, x + size * 0.06, y + size * 0.07);
  ctx.lineWidth = Math.max(6, size * 0.14);
  ctx.strokeStyle = '#111';
  ctx.strokeText(text, x, y);
  const g = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
  g.addColorStop(0, accent);
  g.addColorStop(0.55, fill);
  g.addColorStop(1, fill);
  ctx.fillStyle = g;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function burst(ctx, cx, cy, r, color, spikes = 14) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const rr = i % 2 ? r * 0.62 : r;
    const a = (i / (spikes * 2)) * Math.PI * 2;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#111';
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/* ================= bunyi ================= */
async function makeSfx(sr) {
  const render = async (dur, build) => {
    const ctx = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
    build(ctx);
    return ctx.startRendering();
  };
  const noise = (ctx, dur) => {
    const b = ctx.createBuffer(1, Math.ceil(dur * sr), sr);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = b; return s;
  };
  const whoosh = await render(0.45, (ctx) => {
    const n = noise(ctx, 0.45);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(300, 0); f.frequency.exponentialRampToValueAtTime(4500, 0.38);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(0.9, 0.3); g.gain.exponentialRampToValueAtTime(0.001, 0.45);
    n.connect(f).connect(g).connect(ctx.destination); n.start();
  });
  const impact = await render(0.9, (ctx) => {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(120, 0); o.frequency.exponentialRampToValueAtTime(38, 0.5);
    const g = ctx.createGain(); g.gain.setValueAtTime(1, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.85);
    o.connect(g).connect(ctx.destination); o.start(); o.stop(0.9);
    const n = noise(ctx, 0.12);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
    const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.7, 0); g2.gain.exponentialRampToValueAtTime(0.001, 0.12);
    n.connect(hp).connect(g2).connect(ctx.destination); n.start();
  });
  const ding = await render(0.6, (ctx) => {
    for (const [f, v] of [[1320, 0.35], [1980, 0.2]]) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.setValueAtTime(v, 0); g.gain.exponentialRampToValueAtTime(0.001, 0.55);
      o.connect(g).connect(ctx.destination); o.start(); o.stop(0.6);
    }
  });
  return { whoosh, impact, ding };
}

/** Campur bunyi game + lagu + sound effect jadi satu AudioBuffer stereo 48 kHz. */
async function buildAudio(sources, timeline, opts, musicBuffer, onStatus) {
  const SR = 48000;
  const ctx = new OfflineAudioContext(2, Math.ceil(timeline.total * SR), SR);
  const master = ctx.createDynamicsCompressor();
  master.threshold.value = -12; master.ratio.value = 6; master.attack.value = 0.003;
  const out = ctx.createGain(); out.gain.value = 0.85; // ruang kepala supaya tak pecah
  master.connect(out).connect(ctx.destination);

  if (opts.gameVolume > 0) {
    const clipsIt = timeline.items.filter(x => x.type === 'clip');
    let i = 0;
    for (const it of clipsIt) {
      onStatus?.(`Sediakan bunyi game ${++i}/${clipsIt.length}`);
      const src = await sources.get(it.seg);
      if (!src.audio) continue;
      const parts = [];
      for await (const wb of src.audio.buffers(it.seg.start, it.seg.end)) parts.push(wb);
      if (!parts.length) continue;
      const sr = parts[0].buffer.sampleRate;
      const first = parts[0].timestamp;
      const len = Math.ceil((parts[parts.length - 1].timestamp + parts[parts.length - 1].duration - first) * sr);
      const buf = ctx.createBuffer(2, Math.max(1, len), sr);
      for (const p of parts) {
        const off = Math.round((p.timestamp - first) * sr);
        for (let ch = 0; ch < 2; ch++) {
          const d = p.buffer.getChannelData(Math.min(ch, p.buffer.numberOfChannels - 1));
          buf.getChannelData(ch).set(d.subarray(0, Math.max(0, Math.min(d.length, len - off))), off);
        }
      }
      const node = ctx.createBufferSource(); node.buffer = buf;
      const g = ctx.createGain();
      const t0 = it.outStart, t1 = it.outEnd;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(opts.gameVolume, t0 + 0.04);
      g.gain.setValueAtTime(opts.gameVolume, Math.max(t0 + 0.05, t1 - 0.05)); g.gain.linearRampToValueAtTime(0, t1);
      node.connect(g).connect(master);
      node.start(t0, Math.max(0, it.seg.start - first), Math.max(0.05, t1 - t0));
    }
  }

  if (musicBuffer && opts.musicVolume > 0) {
    const node = ctx.createBufferSource(); node.buffer = musicBuffer; node.loop = true;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(opts.musicVolume, 1.2);
    g.gain.setValueAtTime(opts.musicVolume, Math.max(1.3, timeline.total - 2.2)); g.gain.linearRampToValueAtTime(0, timeline.total);
    node.connect(g).connect(master);
    node.start(0, Math.min(Math.max(0, +opts.musicStart || 0), Math.max(0, musicBuffer.duration - 1)));
  }

  if (opts.sfx) {
    const sfx = await makeSfx(SR);
    const play = (buf, at, vol) => {
      if (at < 0 || at >= timeline.total) return;
      const n = ctx.createBufferSource(); n.buffer = buf;
      const g = ctx.createGain(); g.gain.value = vol;
      n.connect(g).connect(master); n.start(at);
    };
    for (const it of timeline.items) {
      if (it.type !== 'intro' && opts.flash) play(sfx.whoosh, it.outStart - 0.25, 0.6);
      if (it.type === 'intro') { play(sfx.whoosh, 0.1, 0.7); play(sfx.impact, 0.45, 0.8); }
      if (it.type === 'outro') play(sfx.ding, it.outStart + 0.4, 0.8);
      if (it.type === 'clip') for (const k of it.kills) play(sfx.impact, k.at, opts.killText ? 0.85 : 0.6);
    }
  }
  onStatus?.('Campur audio...');
  return ctx.startRendering();
}

/* ================= format ================= */
async function pickFormat(w, h) {
  if (await canEncodeVideo('avc', { width: w, height: h })) {
    const acodec = (await canEncodeAudio('aac')) ? 'aac' : 'opus';
    return { ext: 'mp4', mime: 'video/mp4', vcodec: 'avc', acodec, make: () => new Mp4OutputFormat({ fastStart: 'in-memory' }) };
  }
  return { ext: 'webm', mime: 'video/webm', vcodec: 'vp9', acodec: 'opus', make: () => new WebMOutputFormat() };
}

function landscapeComposer(info) {
  const c = new OffscreenCanvas(1920, 1080);
  const ctx = c.getContext('2d');
  return (draw) => {
    const s = Math.max(1920 / info.width, 1080 / info.height);
    const cw = 1920 / s, ch = 1080 / s;
    draw(ctx, (info.width - cw) / 2, (info.height - ch) / 2, cw, ch, 0, 0, 1920, 1080);
    return c;
  };
}

// Klip yang dah dipotong (cth 1080x1920): penuhkan bingkai output; kalau nisbah lain, letak di tengah atas latar blur.
function clipComposer(info, W, H) {
  const c = new OffscreenCanvas(W, H);
  const ctx = c.getContext('2d');
  const bg = new OffscreenCanvas(48, Math.round(48 * H / W));
  const bgx = bg.getContext('2d');
  const same = Math.abs(info.width / info.height - W / H) < 0.04;
  return (draw) => {
    if (same) { draw(ctx, 0, 0, info.width, info.height, 0, 0, W, H); return c; }
    draw(bgx, 0, 0, info.width, info.height, 0, 0, bg.width, bg.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bg, 0, 0, W, H);
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(0, 0, W, H);
    const k = Math.min(W / info.width, H / info.height);
    const dw = info.width * k, dh = info.height * k;
    draw(ctx, 0, 0, info.width, info.height, (W - dw) / 2, (H - dh) / 2, dw, dh);
    return c;
  };
}

/** Sumber setiap bahagian: rakaman mentah (guna profil/layout) atau fail klip yang dah dipotong. */
function makeSources({ file, info, profile, format, W, H }) {
  const cache = new Map();
  const open = async (f, raw) => {
    if (cache.has(f)) return cache.get(f);
    const input = new Input({ source: new BlobSource(f), formats: ALL_FORMATS });
    const vtrack = await input.getPrimaryVideoTrack();
    const atrack = await input.getPrimaryAudioTrack();
    const inf = raw && info ? info : { width: await vtrack.getDisplayWidth(), height: await vtrack.getDisplayHeight() };
    const entry = {
      sink: new VideoSampleSink(vtrack),
      audio: atrack && await atrack.canDecode() ? new AudioBufferSink(atrack) : null,
      compose: raw ? (format === '16:9' ? landscapeComposer(inf) : makeComposer(profile, inf)) : clipComposer(inf, W, H),
    };
    cache.set(f, entry);
    return entry;
  };
  return { get: (seg) => (seg.file ? open(seg.file, seg.mode !== 'clip') : open(file, true)) };
}

/* ================= render ================= */
export async function renderMontage({ file, info, profile, segments, opts, musicBuffer, onProgress, signal }) {
  const o = { ...MONTAGE_DEFAULTS, ...opts };
  const W = o.format === '16:9' ? 1920 : 1080, H = o.format === '16:9' ? 1080 : 1920;
  const tl = planTimeline(segments, o);
  if (!tl.items.some(i => i.type === 'clip')) throw new Error('Tiada bahagian kill untuk digabung');
  try { await document.fonts.load(`120px ${FONT}`); } catch { /* guna font ganti */ }

  const sources = makeSources({ file, info, profile, format: o.format, W, H });
  const audio = await buildAudio(sources, tl, o, musicBuffer, (m) => onProgress?.(0, m));
  if (signal?.aborted) throw new Cancelled();

  const fmt = await pickFormat(W, H);
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const target = new BufferTarget();
  const output = new Output({ format: fmt.make(), target });
  const vsrc = new CanvasSource(canvas, { codec: fmt.vcodec, bitrate: QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(vsrc, { frameRate: FPS });
  const asrc = new AudioBufferSource({ codec: fmt.acodec, bitrate: 192000 });
  output.addAudioTrack(asrc);
  await output.start();
  await asrc.add(audio);
  asrc.close();

  const still = new OffscreenCanvas(W, H); // bingkai terakhir untuk latar intro/outro
  const sctx = still.getContext('2d');
  const totalFrames = Math.ceil(tl.total * FPS);
  let frame = 0;
  let killsShown = 0;

  const drawBase = (base, t, it) => {
    // zoom & gegar bila kill
    let z = 1, dx = 0, dy = 0;
    if (o.zoom && it) {
      for (const k of it.kills) {
        const e = t - k.at;
        if (e >= 0 && e < 0.6) { z = Math.max(z, 1 + 0.1 * (1 - easeOutCubic(e / 0.6))); }
        if (e >= 0 && e < 0.28) { const a = 18 * (1 - e / 0.28); dx += Math.sin(e * 90) * a; dy += Math.cos(e * 70) * a; }
      }
    }
    ctx.save();
    if (o.grade) ctx.filter = 'contrast(1.12) saturate(1.28) brightness(1.03)';
    ctx.translate(W / 2 + dx, H / 2 + dy);
    ctx.scale(z, z);
    ctx.drawImage(base, -W / 2, -H / 2, W, H);
    ctx.restore();
  };

  const overlays = (t, it) => {
    // flash putih di awal setiap bahagian
    if (o.flash && t - it.outStart < 0.18) {
      ctx.fillStyle = `rgba(255,255,255,${0.75 * (1 - (t - it.outStart) / 0.18)})`;
      ctx.fillRect(0, 0, W, H);
    }
    // teks kill
    if (o.killText) {
      for (const l of it.labels) {
        const e = t - l.at;
        if (e < -0.05 || e > 1.7) continue;
        const [fill, accent] = LABEL_COLORS[l.label] || ['#ffd23f', '#ffffff'];
        const sIn = easeOutBack(clamp((e + 0.05) / 0.32));
        const alpha = e > 1.4 ? clamp(1 - (e - 1.4) / 0.3) : 1;
        const cy = H * (o.format === '16:9' ? 0.3 : 0.32);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(W / 2, cy);
        ctx.rotate(-0.06);
        ctx.scale(sIn, sIn);
        burst(ctx, 0, 0, W * 0.34, '#fff36b');
        comicText(ctx, l.label, 0, 0, Math.round(W * (l.label.length > 9 ? 0.12 : 0.15)), fill, accent);
        ctx.restore();
      }
    }
    // kaunter kill
    if (o.counter) {
      for (const k of it.kills) if (t >= k.at && k.no > killsShown) killsShown = k.no;
      if (killsShown > 0) {
        const txt = `KILL ${killsShown}/${tl.totalKills}`;
        ctx.save();
        ctx.font = `${Math.round(W * 0.05)}px ${FONT}`;
        const tw = ctx.measureText(txt).width;
        const x = W * 0.04, y = H * 0.035, h = W * 0.075;
        ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#111'; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.roundRect(x, y, tw + h * 0.8, h, 14); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#111'; ctx.textBaseline = 'middle';
        ctx.fillText(txt, x + h * 0.4, y + h / 2 + 2);
        ctx.restore();
      }
    }
    if (o.channel) {
      ctx.save();
      ctx.font = `${Math.round(W * 0.032)}px ${FONT}`;
      ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.strokeStyle = '#111'; ctx.lineWidth = 5;
      ctx.strokeText(o.channel, W * 0.96, H * 0.965); ctx.fillText(o.channel, W * 0.96, H * 0.965);
      ctx.restore();
    }
  };

  const card = (t, start, dur, lines, isIntro) => {
    const e = t - start;
    ctx.fillStyle = '#fff8e7'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalAlpha = 0.35; ctx.filter = 'blur(6px)'; ctx.drawImage(still, 0, 0, W, H); ctx.restore();
    // jalur halftone & sinar gaya komik
    ctx.save();
    ctx.translate(W / 2, H / 2); ctx.rotate(e * 0.25);
    for (let i = 0; i < 18; i++) {
      ctx.rotate(Math.PI / 9);
      ctx.fillStyle = i % 2 ? 'rgba(255,210,63,.35)' : 'rgba(255,90,140,.22)';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W * 1.5, -W * 0.12); ctx.lineTo(W * 1.5, W * 0.12); ctx.fill();
    }
    ctx.restore();
    const k = easeOutBack(clamp(e / 0.45));
    const fade = clamp((dur - e) / 0.3);
    ctx.save(); ctx.globalAlpha = fade;
    ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.rotate(-0.05);
    lines.forEach((ln, i) => comicText(ctx, ln.text, 0, ln.y * H, Math.round(W * ln.size), ln.fill, ln.accent));
    ctx.restore();
    if (isIntro && e > dur - 0.2) { ctx.fillStyle = `rgba(255,255,255,${(e - (dur - 0.2)) / 0.2})`; ctx.fillRect(0, 0, W, H); }
  };

  const tick = async (t) => {
    await vsrc.add(t, 1 / FPS);
    frame++;
    if (frame % 15 === 0) onProgress?.(frame / totalFrames, `Render ${Math.round((frame / totalFrames) * 100)}%`);
    if (signal?.aborted) throw new Cancelled();
  };

  // bingkai pertama sebagai latar intro
  {
    const first = tl.items.find(i => i.type === 'clip');
    const src0 = await sources.get(first.seg);
    const s = await src0.sink.getSample(first.seg.start);
    if (s) { sctx.drawImage(src0.compose((c, ...a) => s.draw(c, ...a)), 0, 0, W, H); s.close(); }
  }
  const dateTxt = new Date().toLocaleDateString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase();

  try {
    for (const it of tl.items) {
      if (it.type === 'intro') {
        for (let t = it.outStart; t < it.outEnd - 1e-6; t += 1 / FPS) {
          card(t, it.outStart, INTRO, [
            { text: 'MOBILE LEGENDS', y: -0.11, size: 0.07, fill: '#1fb6ff', accent: '#e6fbff' },
            { text: o.title || 'HIGHLIGHT KILL', y: 0, size: 0.13, fill: '#ff2e63', accent: '#ffd23f' },
            { text: `${tl.totalKills} KILL · ${dateTxt}`, y: 0.1, size: 0.06, fill: '#ffd23f', accent: '#ffffff' },
          ], true);
          await tick(t);
        }
      } else if (it.type === 'clip') {
        const dur = it.outEnd - it.outStart;
        const n = Math.max(1, Math.round(dur * FPS));
        function* times() { for (let i = 0; i < n; i++) yield it.seg.start + i / FPS; }
        let i = 0;
        const { sink, compose } = await sources.get(it.seg);
        for await (const s of sink.samplesAtTimestamps(times())) {
          const t = it.outStart + i / FPS;
          i++;
          if (s) {
            const base = compose((c, ...a) => s.draw(c, ...a));
            s.close();
            drawBase(base, t, it);
            sctx.drawImage(base, 0, 0, W, H);
          } else {
            ctx.drawImage(still, 0, 0, W, H);
          }
          overlays(t, it);
          await tick(t);
        }
      } else if (it.type === 'outro') {
        for (let t = it.outStart; t < it.outEnd - 1e-6; t += 1 / FPS) {
          card(t, it.outStart, OUTRO, [
            { text: `${tl.totalKills} KILL!`, y: -0.08, size: 0.15, fill: '#ffd23f', accent: '#ffffff' },
            { text: 'LIKE & FOLLOW', y: 0.04, size: 0.09, fill: '#ff2e63', accent: '#ffd23f' },
            ...(o.channel ? [{ text: o.channel, y: 0.13, size: 0.055, fill: '#1fb6ff', accent: '#ffffff' }] : []),
          ], false);
          await tick(t);
        }
      }
    }
    vsrc.close();
    await output.finalize();
  } catch (e) {
    try { await output.cancel(); } catch { /* abaikan */ }
    throw e;
  }
  onProgress?.(1, 'Siap');
  return { blob: new Blob([target.buffer], { type: fmt.mime }), ext: fmt.ext, duration: tl.total, kills: tl.totalKills };
}

/** Nyahkod fail lagu (mp3/m4a/webm) jadi AudioBuffer. */
export async function decodeMusic(arrayBuffer) {
  const ctx = new OfflineAudioContext(2, 48000, 48000);
  return ctx.decodeAudioData(arrayBuffer);
}
