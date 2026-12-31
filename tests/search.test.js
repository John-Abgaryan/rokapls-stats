import test from 'node:test';
import assert from 'node:assert/strict';
import { searchHangouts } from '../js/search.js';
import { createStore, sanitize } from '../js/store.js';
import { computeStats } from '../js/stats.js';

function memory() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
}

test('a hangout can have several spots, and old single places carry over', () => {
  const store = createStore(memory());
  const ani = store.addFriend('Ani');
  const hangout = store.createHangout('2026-12-05', ['peponi', 'Cinema', 'PEPONI']);
  assert.deepEqual(hangout.places, ['Peponi', 'Cinema']);
  store.logEvent({ friendId: ani.id, type: 'arrived', hangoutId: hangout.id });
  store.setPlaces(hangout.id, ['Latina', 'Baristas']);
  assert.deepEqual(store.hangout(hangout.id).places, ['Latina', 'Baristas']);
  assert.equal(computeStats(store.state).topPlace.count, 1);
  const old = sanitize({ version: 1, friends: [], hangouts: [{ id: 'h', day: '2026-12-01', place: 'Cascade', events: [] }, { id: 'i', day: '2026-12-02', place: '', events: [] }] });
  assert.deepEqual(old.hangouts.map((h) => h.places), [['Cascade'], []]);
});

test('search matches every tag', () => {
  const store = createStore(memory());
  const [ani, bob] = ['Ani', 'Bob'].map((n) => store.addFriend(n));
  const one = store.createHangout('2026-12-05', ['Peponi', 'Latina']);
  const two = store.createHangout('2026-11-02', ['Baristas']);
  for (const [friendId, type, hangoutId] of [[ani.id, 'arrived', one.id], [bob.id, 'paid', one.id], [ani.id, 'paid', two.id]]) {
    store.logEvent({ friendId, type, hangoutId });
  }
  const names = { friendName: (id) => store.friend(id)?.name, actionLabel: (id) => store.action(id)?.label };
  const find = (...filters) => searchHangouts(store.state.hangouts, filters, names).map((h) => h.day);
  const member = (f) => ({ kind: 'member', id: f.id });
  const paid = { kind: 'action', id: 'paid' };
  assert.deepEqual(find(), ['2026-12-05', '2026-11-02']);
  assert.deepEqual(find(member(ani)), ['2026-12-05', '2026-11-02']);
  assert.deepEqual(find(member(ani), member(bob)), ['2026-12-05']);
  assert.deepEqual(find(member(ani), paid), ['2026-11-02'], 'paid means paid by the chosen person');
  assert.deepEqual(find(paid), ['2026-12-05', '2026-11-02']);
  assert.deepEqual(find({ kind: 'spot', label: 'latina' }), ['2026-12-05']);
  assert.deepEqual(find({ kind: 'text', label: 'novem' }), ['2026-11-02']);
  assert.deepEqual(find({ kind: 'text', label: 'saturday' }), ['2026-12-05']);
  // Greek too, with or without accents
  assert.deepEqual(find({ kind: 'text', label: 'Σάββατο' }), ['2026-12-05']);
  assert.deepEqual(find({ kind: 'text', label: 'σαββατο' }), ['2026-12-05']);
  assert.deepEqual(find({ kind: 'text', label: 'νοεμβρ' }), ['2026-11-02']);

  // days with a voice note
  const spoken = { ...names, hasVoice: (h) => h.day === '2026-11-02' };
  for (const filter of [{ kind: 'voice' }, { kind: 'text', label: 'φωνητικο' }, { kind: 'text', label: 'voice' }]) {
    assert.deepEqual(searchHangouts(store.state.hangouts, [filter], spoken).map((h) => h.day), ['2026-11-02']);
  }
  assert.deepEqual(find({ kind: 'voice' }), []);
  assert.deepEqual(find({ kind: 'text', label: 'nothing' }), []);
});
