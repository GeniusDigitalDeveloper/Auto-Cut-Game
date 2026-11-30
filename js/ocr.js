// OCR dalam browser (Tesseract.js, offline selepas muat kali pertama).
// Beberapa worker berjalan serentak supaya scan rakaman panjang lebih laju.
import Tesseract from 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.esm.min.js';

const { createScheduler, createWorker, PSM } = Tesseract;

const WHITELIST = {
  kda: '0123456789/',
  banner: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ',
  result: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ',
};

let pools = null;

async function makePool(kind, n) {
  const scheduler = createScheduler();
  await Promise.all(Array.from({ length: n }, async () => {
    const w = await createWorker('eng', 1);
    await w.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_LINE,
      tessedit_char_whitelist: WHITELIST[kind],
    });
    scheduler.addWorker(w);
  }));
  return scheduler;
}

export async function initOcr(onStatus) {
  if (pools) return pools;
  const cores = navigator.hardwareConcurrency || 4;
  const bannerWorkers = Math.max(1, Math.min(4, Math.floor(cores / 2)));
  onStatus?.('Memuatkan enjin OCR (sekali sahaja)...');
  const [kda, banner, result] = await Promise.all([
    makePool('kda', 1), makePool('banner', bannerWorkers), makePool('result', 1),
  ]);
  pools = { kda, banner, result };
  return pools;
}

export async function terminateOcr() {
  if (!pools) return;
  await Promise.all(Object.values(pools).map(s => s.terminate()));
  pools = null;
}

// Potong kawasan ROI (pecahan 0..1) dan sediakan untuk OCR: besarkan, kelabu,
// teks gelap atas latar cerah, kontras penuh, padding di tepi.
export function prepCrop(src, roi, targetH = 72) {
  const W = src.width, H = src.height;
  const [x, y, w, h] = roi;
  const sx = Math.max(0, Math.round(x * W)), sy = Math.max(0, Math.round(y * H));
  const sw = Math.min(W - sx, Math.round(w * W)), sh = Math.min(H - sy, Math.round(h * H));
  if (sw < 4 || sh < 4) return null;
  const scale = Math.min(targetH / sh, 1400 / sw);
  const cw = Math.max(1, Math.round(sw * scale)), ch = Math.max(1, Math.round(sh * scale));
  const pad = 16;
  const c = new OffscreenCanvas(cw + pad * 2, ch + pad * 2);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, sx, sy, sw, sh, pad, pad, cw, ch);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const CW = c.width;
  const inside = (i) => {
    const px = i % CW, py = (i / CW) | 0;
    return px >= pad && px < pad + cw && py >= pad && py < pad + ch;
  };
  let min = 255, max = 0, sum = 0, cnt = 0;
  const n = d.length / 4;
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    g[i] = v;
    if (inside(i)) { sum += v; cnt++; if (v < min) min = v; if (v > max) max = v; }
  }
  // Kawasan rata (tiada teks langsung): langkau OCR, jimat masa.
  if (max - min < 40) return null;
  // Teks permainan biasanya cerah atas latar gelap -> terbalikkan supaya teks gelap atas putih.
  const invert = sum / Math.max(1, cnt) < 128;
  const span = Math.max(1, max - min);
  for (let i = 0; i < n; i++) {
    let v = 255; // padding = latar putih supaya teks tak rapat ke tepi
    if (inside(i)) {
      v = ((g[i] - min) * 255) / span;
      if (invert) v = 255 - v;
    }
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Tanda tangan kecil (16x8 kelabu) untuk kesan perubahan kawasan.
export function signature(src, roi) {
  const W = src.width, H = src.height;
  const [x, y, w, h] = roi;
  if (w <= 0 || h <= 0) return null;
  const c = new OffscreenCanvas(24, 8);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, x * W, y * H, w * W, h * H, 0, 0, 24, 8);
  const d = ctx.getImageData(0, 0, 24, 8).data;
  const out = new Uint8Array(24 * 8);
  for (let i = 0; i < out.length; i++) out[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3;
  return out;
}

export function changed(a, b) {
  if (!a || !b) return true;
  let big = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 30) big++;
  return big / a.length > 0.02;
}

export async function recognize(kind, canvas) {
  if (!canvas || !pools) return '';
  const { data } = await pools[kind].addJob('recognize', canvas);
  return (data.text || '').trim();
}
