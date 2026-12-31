import test from 'node:test';
import assert from 'node:assert/strict';
import { monthGrid, shiftMonth, birthdaysOn } from '../js/month.js';
import { takenAt } from '../js/exif.js';
import { createStore, sanitize } from '../js/store.js';

/** The smallest JPEG start that carries a "taken on" date. */
function jpegTaken(text) {
  const tiff = new DataView(new ArrayBuffer(64));
  tiff.setUint16(0, 0x4949);
  tiff.setUint16(2, 42, true);
  tiff.setUint32(4, 8, true);
  const entry = (at, tag, type, count, value) => {
    tiff.setUint16(at, 1, true);
    tiff.setUint16(at + 2, tag, true);
    tiff.setUint16(at + 4, type, true);
    tiff.setUint32(at + 6, count, true);
    tiff.setUint32(at + 10, value, true);
  };
  entry(8, 0x8769, 4, 1, 26);
  entry(26, 0x9003, 2, 20, 44);
  [...text].forEach((c, i) => tiff.setUint8(44 + i, c.charCodeAt(0)));
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 72, 0x45, 0x78, 0x69, 0x66, 0, 0, ...new Uint8Array(tiff.buffer), 0xff, 0xda]).buffer;
}

test('reads when a photo was taken, and shrugs off files without it', () => {
  assert.equal(takenAt(jpegTaken('2026:10:10 21:30:00')), new Date(2026, 9, 10, 21, 30).getTime());
  assert.equal(takenAt(jpegTaken('2026:10:10 21:30:00').slice(0, 40)), null);
  assert.equal(takenAt(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 0, 0, 0, 0, 0, 0, 0]).buffer), null);
  assert.equal(takenAt(new Uint8Array([1, 2, 3]).buffer), null);
});

test('month grid starts weeks on Monday', () => {
  const cells = monthGrid(2026, 11); // December 2026 begins on a Tuesday
  assert.equal(cells.length % 7, 0);
  assert.deepEqual(cells.slice(0, 2), [null, '2026-12-01']);
  assert.equal(cells.filter(Boolean).length, 31);
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
});

test('birthdays are saved, validated and found by day', () => {
  const map = new Map();
  const store = createStore({ getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) });
  const ani = store.addFriend('Ani');
  assert.equal('birthday' in store.state.friends[0], false);
  store.updateFriend(ani.id, { birthday: '03-14' });
  assert.equal(birthdaysOn(store.state.friends, '2027-03-14').length, 1);
  assert.equal(sanitize(JSON.parse(store.exportData())).friends[0].birthday, '03-14');
  store.updateFriend(ani.id, { birthday: '99-99' });
  assert.equal(store.state.friends[0].birthday, '03-14');
  store.updateFriend(ani.id, { birthday: '' });
  assert.equal('birthday' in store.state.friends[0], false);
});
