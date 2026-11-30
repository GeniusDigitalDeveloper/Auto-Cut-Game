// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClips, buildGames, killsFromKda, matchAnnouncement, matchResult, parseKills, recordingStart, stamp,
} from '../docs/js/events.js';

const CLIP = {
  types: Object.fromEntries(['solo', 'double', 'triple', 'maniac', 'savage', 'best'].map(k => [k, true])),
  pre_seconds: 8, post_seconds: 3, min_length: 4, max_length: 60, merge_gap: 6,
};
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);

test('padanan OCR tahan typo', () => {
  assert.equal(matchAnnouncement('SAVAGGE'), 'SAVAGE');
  assert.equal(matchAnnouncement('DOUBLE KILL'), 'DOUBLE KILL');
  assert.equal(matchAnnouncement('TRIPLEKIL'), 'TRIPLE KILL');
  assert.equal(matchAnnouncement('Shut Down'), 'SHUT DOWN');
  assert.equal(matchAnnouncement('GOLD'), null);
  assert.equal(matchResult('VICTORY'), 'VICTORY');
  assert.equal(matchResult('DEFEATT'), 'DEFEAT');
  assert.equal(parseKills('5/2/7'), 5);
  assert.equal(parseKills('ab'), null);
  assert.equal(parseKills('12'), null);        // skor pasukan, bukan K/D/A
  assert.equal(parseKills('05:32'), null);     // jam game
  assert.equal(parseKills('3 1 5'), 3);        // K D A tanpa garis miring
});

test('K/D/A: buang salah baca dan kesan reset', () => {
  const reads = [[0, 0], [1, 0], [5, 1], [6, 1], [7, 7], [8, 1], [9, 3], [10, 3], [20, 0], [21, 0]];
  const { kills, resets } = killsFromKda(reads);
  assert.deepEqual(kills, [5, 9, 9]);
  assert.deepEqual(resets, [20]);
});

test('game dan klip: kill saya sahaja', () => {
  let reads = range(5, 10).map(t => [t, 0]).concat([[10, 1], [11, 1], [25, 2], [25.5, 2], [26, 3], [27, 3], [40, 3], [55, 3]]);
  reads = reads.concat(range(75, 80).map(t => [t, 0]), [[90, 1], [91, 1], [100, 1]]);
  const scan = {
    duration: 120, kdaReads: reads,
    banners: [[10.5, 'FIRST BLOOD'], [26.5, 'DOUBLE KILL'], [35, 'MANIAC'], [90.5, 'SHUT DOWN']],
    results: [[60, 'VICTORY'], [63, 'VICTORY'], [110, 'DEFEAT']],
  };
  const { games, kdaOk } = buildGames(scan);
  assert.ok(kdaOk);
  assert.deepEqual(games.map(g => g.kills.length), [3, 1]);
  assert.deepEqual(games.map(g => g.result), ['VICTORY', 'DEFEAT']);
  const clips = buildClips(games, CLIP, 120);
  assert.deepEqual(clips.map(c => c.label), ['FIRST BLOOD', 'DOUBLE KILL', 'SHUT DOWN']); // MANIAC kawan diabaikan
  assert.equal(clips[1].start, 25 - 8);
  assert.equal(clips[1].end, 26 + 3);
});

test('tapis jenis klip', () => {
  const scan = { duration: 60, kdaReads: range(0, 5).map(t => [t, 0]).concat([[10, 1], [11, 1], [30, 2], [31, 2]]), banners: [[30.5, 'SAVAGE']], results: [] };
  const { games } = buildGames(scan);
  const cfg = { ...CLIP, types: { ...CLIP.types, solo: false } };
  assert.deepEqual(buildClips(games, cfg, 60).map(c => c.label), ['SAVAGE']);
});

test('masa rakaman dari nama fail OBS', () => {
  const d = recordingStart('2026-11-09 19-06-43.mkv', 0, 100);
  assert.equal(stamp(d, 65), '2026-11-09 19-07-48');
});

test('K/D/A tak terbaca: tiada kill dikira (jangan ambil kill hero lain)', () => {
  const { games, kdaOk } = buildGames({ duration: 60, kdaReads: [], banners: [[10, 'DOUBLE KILL'], [30, 'SAVAGE']], results: [] });
  assert.equal(kdaOk, false);
  assert.equal(games.reduce((n, g) => n + g.kills.length, 0), 0);
});
