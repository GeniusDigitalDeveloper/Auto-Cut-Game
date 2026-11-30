import test from 'node:test';
import assert from 'node:assert/strict';
import { AP_DEFAULTS, fill, nextSlot, parseSlots, planPosts } from '../docs/js/schedule.js';

test('templat tajuk', () => {
  assert.equal(fill('{LABEL}?! Game {GAME} | ML', { label: 'SAVAGE', game: 2 }), 'SAVAGE?! Game 2 | ML');
  assert.equal(fill('{Label} {RESULT}', { label: 'DOUBLE KILL', result: '' }), 'Double Kill');
});

test('slot masa', () => {
  assert.deepEqual(parseSlots('19:00, 9.30 12:00 bad 19:00'), ['09:30', '12:00', '19:00']);
});

test('slot seterusnya ikut hari, masa semak dan kapasiti', () => {
  const now = new Date(2026, 10, 30, 18, 50).getTime(); // Isnin 18:50
  const cfg = { ...AP_DEFAULTS, slots: '12:00, 19:00', review: 30, perSlot: 1 };
  const t1 = nextSlot(now, cfg, []);
  // 19:00 hari ini terlalu awal (perlu 30 min semak) -> esok 12:00
  assert.equal(new Date(t1).toString(), new Date(2026, 11, 1, 12, 0).toString());
  const t2 = nextSlot(now, cfg, [t1]);
  assert.equal(new Date(t2).toString(), new Date(2026, 11, 1, 19, 0).toString());
  const onlySun = { ...cfg, days: [true, false, false, false, false, false, false] };
  assert.equal(new Date(nextSlot(now, onlySun, [])).getDay(), 0);
});

test('rancang post: short ke YouTube+TikTok, full ke YouTube sahaja', () => {
  const now = new Date(2026, 10, 30, 8, 0).getTime();
  const outs = [
    { type: 'short', label: 'SAVAGE', game: 1, name: 'a.mp4', path: 'C:/a.mp4' },
    { type: 'full', label: 'Game 1', game: 1, kills: 12, result: 'VICTORY', name: 'b.mp4', path: 'C:/b.mp4' },
  ];
  const items = planPosts(outs, { ...AP_DEFAULTS, review: 0 }, now, []);
  assert.deepEqual(items.map(i => `${i.platform}:${i.kind}`), ['youtube:short', 'tiktok:short', 'youtube:full']);
  assert.equal(items[0].title, 'SAVAGE?! Game 1 | Mobile Legends #shorts');
  assert.equal(items[2].title, 'Full Game 1: 12 Kill VICTORY | Mobile Legends');
  // dua video YouTube tak bertembung dalam slot yang sama
  assert.notEqual(items[0].due, items[2].due);
  const priv = planPosts(outs.slice(0, 1), { ...AP_DEFAULTS, mode: 'private' }, now, []);
  assert.equal(priv[0].visibility, 'PRIVATE');
  assert.equal(priv[1].status, 'review');
});
