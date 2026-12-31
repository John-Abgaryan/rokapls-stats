import test from 'node:test';
import assert from 'node:assert/strict';
import { setPeople, personFor, importPeople } from '../js/people.js';
import { createStore, sanitize } from '../js/store.js';

function memory() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
}
const picture = 'data:image/jpeg;base64,AAAA';

test('the crew is added once, matched by name, admin first', () => {
  const storage = memory();
  const store = createStore(storage);
  const old = store.addFriend('alex');
  setPeople([{ key: 'p1', name: 'Alex', picture }, { key: 'p2', name: 'Johnny', picture, admin: true }, { key: 'p3', name: 'x', picture: 'http://evil/x.png' }], memory());
  assert.equal(importPeople(store, storage), 2);
  assert.deepEqual(store.state.friends.map((f) => f.name), ['alex', 'Johnny']);
  assert.equal(store.friend(old.id).avatar, 'p1');
  store.removeFriend(store.state.friends[1].id);
  assert.equal(importPeople(store, storage), 0);
  assert.deepEqual(store.state.friends.map((f) => f.name), ['alex']);
  store.updateFriend(old.id, { name: 'Alexander' });
  assert.equal(personFor(store.friend(old.id)).name, 'Alex');
  assert.equal(sanitize(JSON.parse(store.exportData())).friends[0].avatar, 'p1');
  assert.equal(personFor({ name: 'x' }), null);
});
