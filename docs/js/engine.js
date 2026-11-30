// Enjin video dalam browser: scan (WebCodecs + OCR) dan potong (Mediabunny).
// Fail rakaman TIDAK diupload ke mana-mana; semuanya diproses atas PC pengguna.
import {
  ALL_FORMATS, BlobSource, BufferTarget, CanvasSink, Conversion, Input, Mp4OutputFormat, Output,
  QUALITY_HIGH, QUALITY_MEDIUM, StreamTarget, WebMOutputFormat, canEncodeAudio, canEncodeVideo,
} from 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.0/dist/bundles/mediabunny.min.mjs';
import { changed, initOcr, prepCrop, recognize, signature } from './ocr.js';
import { matchAnnouncement, matchResult, parseKills } from './events.js';

export class Cancelled extends Error { constructor() { super('Dibatalkan'); } }

const openInput = (file) => new Input({ source: new BlobSource(file), formats: ALL_FORMATS });

export async function probe(file) {
  const input = openInput(file);
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error('Tiada video dalam fail ini');
  if (!(await track.canDecode())) throw new Error('Browser ini tak dapat decode video ini. Guna Chrome/Edge terbaru.');
  const [width, height, duration, start, codec] = await Promise.all([
    track.getDisplayWidth(), track.getDisplayHeight(), input.computeDuration(), track.getFirstTimestamp(), track.getCodec(),
  ]);
  const audio = await input.getPrimaryAudioTrack();
  return { input, track, width, height, duration, start, codec, hasAudio: !!audio };
}

export function scanSize(info, longSide = 1280) {
  const s = Math.min(1, longSide / Math.max(info.width, info.height));
  return [Math.round(info.width * s / 2) * 2, Math.round(info.height * s / 2) * 2];
}

/** Ambil satu frame (untuk tab Check). */
export async function frameAt(info, t) {
  const [w, h] = scanSize(info);
  const sink = new CanvasSink(info.track, { width: w, height: h, fit: 'fill' });
  const wc = await sink.getCanvas(Math.max(info.start, Math.min(t, info.duration - 0.05)));
  if (!wc) throw new Error('Tiada frame pada masa itu');
  return wc.canvas;
}

/** Scan rakaman: K/D/A sendiri, banner kill dan skrin VICTORY/DEFEAT. */
export async function scanVideo(info, profile, settings, onProgress, signal) {
  await initOcr(onProgress && ((m) => onProgress(0, m)));
  const rois = profile.rois;
  const fps = +settings.sample_fps || 2;
  const resultEvery = +settings.result_every || 3;
  const [w, h] = scanSize(info);
  const sink = new CanvasSink(info.track, { width: w, height: h, fit: 'fill', poolSize: 4 });

  const kdaReads = [], banners = [], results = [];
  const inflight = new Set();
  const track = (p) => { inflight.add(p); p.finally(() => inflight.delete(p)); };
  let lastSig = null, lastKdaT = -1e9, lastResultT = -1e9, lastReport = 0;

  function* times() {
    for (let t = info.start; t < info.duration; t += 1 / fps) yield t;
  }

  for await (const wc of sink.canvasesAtTimestamps(times())) {
    if (signal?.aborted) throw new Cancelled();
    if (!wc) continue;
    const t = +wc.timestamp.toFixed(2);
    const cv = wc.canvas;

    // 1) K/D/A: OCR bila kawasan berubah, atau setiap 2 saat.
    if (rois.kda?.[2] > 0) {
      const sig = signature(cv, rois.kda);
      if (changed(sig, lastSig) || t - lastKdaT >= 2) {
        lastSig = sig; lastKdaT = t;
        const c = prepCrop(cv, rois.kda, 56);
        track(recognize('kda', c).then(txt => { const k = parseKills(txt); if (k !== null) kdaReads.push([t, k]); }));
      }
    }
    // 2) Banner kill.
    if (rois.banner?.[2] > 0) {
      const c = prepCrop(cv, rois.banner, 72);
      track(recognize('banner', c).then(txt => { const l = matchAnnouncement(txt); if (l) banners.push([t, l]); }));
    }
    // 3) Skrin keputusan.
    if (rois.result?.[2] > 0 && t - lastResultT >= resultEvery) {
      lastResultT = t;
      const c = prepCrop(cv, rois.result, 80);
      track(recognize('result', c).then(txt => { const r = matchResult(txt); if (r) results.push([t, r]); }));
    }
    // Tekanan balik: jangan biar OCR tertunggak terlalu banyak.
    while (inflight.size > 10) await Promise.race(inflight);

    if (onProgress && t - lastReport >= 5) {
      lastReport = t;
      const k = kdaReads.length ? [...kdaReads].sort((a, b) => a[0] - b[0]).at(-1)[1] : '-';
      onProgress(t / info.duration, `Scan ${fmt(t)} / ${fmt(info.duration)} · ${banners.length} banner · K=${k}`);
    }
  }
  await Promise.all(inflight);
  const byT = (a, b) => a[0] - b[0];
  return { duration: info.duration, kdaReads: kdaReads.sort(byT), banners: banners.sort(byT), results: results.sort(byT) };
}

/* ---------- komposisi 9:16 ---------- */
const OW = 1080, OH = 1920;

function srcRect(roi, info) {
  const [x, y, w, h] = roi || [0, 0, 1, 1];
  return [x * info.width, y * info.height, Math.max(2, w * info.width), Math.max(2, h * info.height)];
}

// object-fit: cover — ambil bahagian tengah sumber supaya penuh kotak destinasi.
function coverRect([sx, sy, sw, sh], dw, dh) {
  const s = Math.max(dw / sw, dh / sh);
  const cw = dw / s, ch = dh / s;
  return [sx + (sw - cw) / 2, sy + (sh - ch) / 2, cw, ch];
}

export function makeComposer(profile, info) {
  const canvas = new OffscreenCanvas(OW, OH);
  const ctx = canvas.getContext('2d');
  const bg = new OffscreenCanvas(54, 96);
  const bgx = bg.getContext('2d');
  const rois = profile.rois;
  const gp = srcRect(rois.gameplay, info);
  const fc = rois.facecam;
  const useStack = profile.layout === 'stack' && fc && fc[2] > 0.02 && fc[3] > 0.02;
  const top = Math.round(OH * (+profile.facecam_ratio || 0.38) / 2) * 2;

  // Fungsi lukis yang sama dipakai untuk pratonton (drawImage) dan video (sample.draw).
  return function compose(draw) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, OW, OH);
    if (useStack) {
      draw(ctx, ...coverRect(srcRect(fc, info), OW, top), 0, 0, OW, top);
      draw(ctx, ...coverRect(gp, OW, OH - top), 0, top, OW, OH - top);
    } else if (profile.layout === 'fill') {
      draw(ctx, ...coverRect(gp, OW, OH), 0, 0, OW, OH);
    } else {
      // fit: latar = gameplay dikecilkan & dibesarkan semula (blur murah), gameplay penuh di tengah
      draw(bgx, ...coverRect(gp, 54, 96), 0, 0, 54, 96);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bg, 0, 0, OW, OH);
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.fillRect(0, 0, OW, OH);
      const s = Math.min(OW / gp[2], OH / gp[3]);
      const dw = gp[2] * s, dh = gp[3] * s;
      draw(ctx, ...gp, (OW - dw) / 2, (OH - dh) / 2, dw, dh);
    }
    return canvas;
  };
}

/* ---------- format output ---------- */
let fmtCache = null;
export async function outputFormat() {
  if (fmtCache) return fmtCache;
  const opt = { width: OW, height: OH };
  if (await canEncodeVideo('avc', opt)) {
    const acodec = (await canEncodeAudio('aac')) ? 'aac' : ((await canEncodeAudio('opus')) ? 'opus' : null);
    fmtCache = { ext: 'mp4', mime: 'video/mp4', vcodec: 'avc', acodec, make: (o) => new Mp4OutputFormat(o) };
  } else if (await canEncodeVideo('vp9', opt)) {
    fmtCache = { ext: 'webm', mime: 'video/webm', vcodec: 'vp9', acodec: 'opus', make: () => new WebMOutputFormat() };
  } else {
    throw new Error('Browser ini tak dapat encode video. Guna Chrome atau Edge terbaru.');
  }
  return fmtCache;
}

/* ---------- tulis fail ---------- */
// sink.create(name) -> { target, done(): Promise<{name, url?, handle?, size}> }
export class FolderSink {
  constructor(dir) { this.dir = dir; }
  async sub(name) { return this.dir.getDirectoryHandle(name, { create: true }); }
  async create(folder, name) {
    const dir = folder ? await this.sub(folder) : this.dir;
    const handle = await dir.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    return {
      target: new StreamTarget(writable, { chunked: true }),
      done: async () => ({ name, folder, handle, size: (await handle.getFile()).size }),
    };
  }
  async text(folder, name, content) {
    const dir = folder ? await this.sub(folder) : this.dir;
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await w.write(content); await w.close();
  }
}

export class MemorySink {
  async create(folder, name, mime) {
    const target = new BufferTarget();
    return {
      target,
      done: async () => {
        const blob = new Blob([target.buffer], { type: mime });
        return { name, folder, url: URL.createObjectURL(blob), size: blob.size };
      },
    };
  }
  async text(folder, name, content) {
    return { name, folder, url: URL.createObjectURL(new Blob([content], { type: 'text/plain' })) };
  }
}

async function runConversion(conv, onProgress, signal) {
  if (!conv.isValid) {
    const why = conv.discardedTracks.map(d => d.reason).join(', ');
    throw new Error('Tak dapat potong video ini' + (why ? ` (${why})` : ''));
  }
  const abort = () => conv.cancel();
  signal?.addEventListener('abort', abort);
  conv.onProgress = onProgress;
  try { await conv.execute(); } catch (e) {
    if (signal?.aborted) throw new Cancelled();
    throw e;
  } finally { signal?.removeEventListener('abort', abort); }
}

/** Klip short 9:16. */
export async function cutShort(file, info, clip, profile, quality, sink, folder, name, onProgress, signal) {
  const f = await outputFormat();
  const out = await sink.create(folder, `${name}.${f.ext}`, f.mime);
  const output = new Output({ format: f.make({ fastStart: sink instanceof MemorySink ? 'in-memory' : false }), target: out.target });
  const compose = makeComposer(profile, info);
  const conv = await Conversion.init({
    input: openInput(file),
    output,
    trim: { start: clip.start, end: clip.end },
    video: {
      codec: f.vcodec,
      quality: quality === 'medium' ? QUALITY_MEDIUM : QUALITY_HIGH,
      processedWidth: OW,
      processedHeight: OH,
      process: (sample) => compose((ctx, ...a) => sample.draw(ctx, ...a)),
    },
    audio: f.acodec ? { codec: f.acodec } : { discard: true },
    showWarnings: false,
  });
  await runConversion(conv, onProgress, signal);
  return out.done();
}

/** Full game: salin stream terus (pantas, kualiti asal). */
export async function cutFull(file, info, start, end, sink, folder, name, onProgress, signal) {
  const mp4ok = ['avc', 'hevc', 'av1'].includes(info.codec);
  const fmt = mp4ok ? { ext: 'mp4', mime: 'video/mp4', make: () => new Mp4OutputFormat({ fastStart: sink instanceof MemorySink ? 'in-memory' : false }) }
    : { ext: 'webm', mime: 'video/webm', make: () => new WebMOutputFormat() };
  const out = await sink.create(folder, `${name}.${fmt.ext}`, fmt.mime);
  const conv = await Conversion.init({
    input: openInput(file), output: new Output({ format: fmt.make(), target: out.target }),
    trim: { start, end }, showWarnings: false,
  });
  await runConversion(conv, onProgress, signal);
  return out.done();
}

export function fmt(t) {
  t = Math.max(0, Math.floor(t || 0));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}
