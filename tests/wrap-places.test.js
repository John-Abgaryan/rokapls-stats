import test from 'node:test';
import assert from 'node:assert/strict';
import { openWrapMonth, nextWrapOpening } from '../js/month.js';
import { suggestPlaces, STARTER_PLACES } from '../js/places.js';
import { createStore, sanitize } from '../js/store.js';
import { computeStats } from '../js/stats.js';

function memory() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
}

test('Wrapped opens for the last 3 days of a month and the first 3 after it', () => {
  const open = {
    '2026-12-28': null, '2026-12-29': '2026-12', '2026-12-31': '2026-12', '2027-01-03': '2026-12', '2027-01-04': null,
    '2027-02-25': null, '2027-02-26': '2027-02', '2027-03-02': '2027-02', '2026-11-27': null, '2026-11-28': '2026-11',
  };
  for (const [day, month] of Object.entries(open)) assert.equal(openWrapMonth(day), month, day);
  assert.equal(nextWrapOpening('2027-01-10'), '2027-01-29');
  assert.equal(nextWrapOpening('2027-02-10'), '2027-02-26');
});

test('a month can be wrapped on its own', () => {
  const store = createStore(memory());
  const ani = store.addFriend('Ani');
  for (const day of ['2026-11-30', '2026-12-05', '2026-12-31']) {
    store.logEvent({ friendId: ani.id, type: 'arrived', hangoutId: store.createHangout(day, '').id });
  }
  assert.equal(computeStats(store.state, '2026-12').hangoutCount, 2);
  assert.equal(computeStats(store.state, 2026).hangoutCount, 3);
});

test('places start with the usual spots, are remembered once and stay removed', () => {
  const storage = memory();
  const store = createStore(storage);
  assert.deepEqual(store.state.places, STARTER_PLACES);
  assert.equal(store.addPlace('  peponi '), 'Peponi');
  assert.equal(store.addPlace('Cinema'), 'Cinema');
  assert.equal(store.addPlace('   '), null);
  store.removePlace('Latina');
  assert.deepEqual(createStore(storage).state.places, ['Peponi', 'Carrefour', 'Stratopedo', 'Baristas', 'Cinema']);
});

test('older data gets the starter places plus where the gang has been', () => {
  const old = { version: 1, friends: [], hangouts: [{ id: 'h1', day: '2026-12-01', place: 'Cascade', events: [] }, { id: 'h2', day: '2026-12-02', place: 'latina', events: [] }] };
  assert.deepEqual(sanitize(old).places, [...STARTER_PLACES, 'Cascade']);
});

test('suggestions follow what is typed', () => {
  assert.deepEqual(suggestPlaces(STARTER_PLACES, 'p'), ['Peponi', 'Stratopedo']);
  assert.deepEqual(suggestPlaces(STARTER_PLACES, 'BAR'), ['Baristas']);
  assert.deepEqual(suggestPlaces(STARTER_PLACES, 'Latina'), []);
  assert.equal(suggestPlaces(STARTER_PLACES, '').length, 5);
});
