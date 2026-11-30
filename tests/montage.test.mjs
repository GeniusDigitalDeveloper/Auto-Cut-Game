import test from 'node:test';
import assert from 'node:assert/strict';
// montage.js import mediabunny dari CDN; uji logik tulen melalui salinan fungsi yang dieksport
// dengan memuatkan fail sebagai teks dan memotong import luar.
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../docs/js/montage.js', import.meta.url), 'utf8')
  .replace(/^import[\s\S]*?;\n/gm, '');
const mod = await import('data:text/javascript;base64,' + Buffer.from(src + '\nexport { buildSegments as _b };').toString('base64'));
const { buildSegments, planTimeline } = mod;

test('bahagian montage: gabung yang bertindih, ikut masa', () => {
  const clips = [
    { killTimes: [50], label: 'SOLO KILL', game: 1 },
    { killTimes: [10, 12], label: 'DOUBLE KILL', game: 1 },
    { killTimes: [54], label: 'SAVAGE', game: 1 },
  ];
  const segs = buildSegments(clips, { pre: 4, post: 2 }, 100);
  assert.equal(segs.length, 2);
  assert.deepEqual([segs[0].start, segs[0].end], [6, 14]);
  assert.deepEqual([segs[1].start, segs[1].end], [46, 56]); // 46-52 dan 50-56 digabung
  assert.deepEqual(segs[1].labels.map(l => l.label), ['SOLO KILL', 'SAVAGE']);
});

test('garis masa: intro, kill, outro dan kaunter', () => {
  const segs = buildSegments([{ killTimes: [10], label: 'SAVAGE' }, { killTimes: [30, 31], label: 'DOUBLE KILL' }], { pre: 4, post: 2 });
  const tl = planTimeline(segs, { intro: true, outro: true });
  assert.deepEqual(tl.items.map(i => i.type), ['intro', 'clip', 'clip', 'outro']);
  assert.equal(tl.totalKills, 3);
  assert.equal(tl.items[1].kills[0].at, 2.2 + 4);       // kill pertama 4 s selepas intro
  assert.deepEqual(tl.items[2].kills.map(k => k.no), [2, 3]);
  assert.equal(tl.total, +(2.2 + 6 + 7 + 2.6).toFixed(3));
  const noIntro = planTimeline(segs, { intro: false, outro: false });
  assert.equal(noIntro.items[0].outStart, 0);
});

test('bahagian di luar tempoh video dibuang, bukan rosak', () => {
  const segs = buildSegments([{ killTimes: [10], label: 'A' }, { killTimes: [200], label: 'B' }], { pre: 4, post: 2 }, 120);
  assert.deepEqual(segs.map(s => s.labels[0].label), ['A']);
});
