import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, dayKey, timeOnDay, randomColor, KEY } from '../js/store.js';
import { checkPassword, isUnlocked, unlock, lock } from '../js/auth.js';
import { computeStats } from '../js/stats.js';

function memory() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

const at = (h, m = 0, day = 14) => new Date(2026, 2, day, h, m).getTime();

function setup(now = at(20)) {
  const storage = memory();
  let clock = now;
  const store = createStore(storage, () => clock);
  const [a, b, c] = ['Ani', 'Bob', 'Cat'].map((n) => store.addFriend(n));
  return { store, storage, a, b, c, setClock: (t) => (clock = t) };
}

test('a night out past midnight stays on the same day', () => {
  assert.equal(dayKey(at(1, 30, 15)), '2026-03-14');
  assert.equal(dayKey(at(6, 0, 15)), '2026-03-15');
  assert.equal(timeOnDay('2026-03-14', '01:30'), at(1, 30, 15));
  assert.equal(timeOnDay('2026-03-14', '21:00'), at(21));
});

test('the first log starts a hangout and later logs join it', () => {
  const { store, a, b, setClock } = setup();
  store.logEvent({ friendId: a.id, type: 'arrived', at: at(20) });
  setClock(at(1, 0, 15));
  store.logEvent({ friendId: b.id, type: 'arrived', at: at(1, 0, 15) });
  assert.equal(store.state.hangouts.length, 1);
  setClock(at(19, 0, 15));
  assert.equal(store.activeHangout(), undefined);
});

test('once-only actions are not duplicated, payments can repeat', () => {
  const { store, a } = setup();
  store.logEvent({ friendId: a.id, type: 'arrived' });
  assert.equal(store.logEvent({ friendId: a.id, type: 'arrived' }).duplicate, true);
  store.logEvent({ friendId: a.id, type: 'paid', amount: 10 });
  store.logEvent({ friendId: a.id, type: 'paid', amount: 5 });
  assert.equal(store.state.hangouts[0].events.length, 3);
});

test('undoing the only entry removes the hangout it created', () => {
  const { store, a } = setup();
  store.logEvent({ friendId: a.id, type: 'arrived' }).undo();
  assert.equal(store.state.hangouts.length, 0);
});

test('ending a hangout makes the next log start a new one', () => {
  const { store, a } = setup();
  const first = store.logEvent({ friendId: a.id, type: 'arrived' }).hangout;
  store.endHangout(first.id);
  store.logEvent({ friendId: a.id, type: 'arrived' });
  assert.equal(store.state.hangouts.length, 2);
});

test('stats: order, money, ideas, awards', () => {
  const { store, a, b, c } = setup();
  store.logEvent({ friendId: a.id, type: 'arrived', at: at(19) });
  store.logEvent({ friendId: b.id, type: 'arrived', at: at(19, 20) });
  store.logEvent({ friendId: c.id, type: 'arrived', at: at(19, 40) });
  store.logEvent({ friendId: c.id, type: 'left', at: at(22) });
  store.logEvent({ friendId: a.id, type: 'left', at: at(23) });
  store.logEvent({ friendId: b.id, type: 'idea' });
  store.logEvent({ friendId: b.id, type: 'paid', amount: 40 });

  const stats = computeStats(store.state, 2026);
  const by = Object.fromEntries(stats.friends.map((f) => [f.name, f]));
  assert.equal(stats.hangoutCount, 1);
  assert.equal(by.Ani.firstIn, 1);
  assert.equal(by.Cat.lastIn, 1);
  assert.equal(by.Cat.firstOut, 1);
  assert.equal(by.Ani.lastOut, 1);
  assert.equal(by.Bob.ideas, 1);
  assert.equal(by.Bob.paidTotal, 40);
  assert.equal(by.Cat.avgLate, 40);
  assert.equal(by.Ani.avgStay, 240);
  assert.deepEqual(stats.awards.find((x) => x.key === 'bank').ids, [b.id]);
  assert.equal(computeStats(store.state, 2025).hangoutCount, 0);
});

test('a single arrival wins neither first nor last', () => {
  const { store, a } = setup();
  store.logEvent({ friendId: a.id, type: 'arrived' });
  const [ani] = computeStats(store.state).friends;
  assert.equal(ani.firstIn + ani.lastIn, 0);
});

test('arrivals count in tap order, departures in the same minute are a tie', () => {
  const { store, a, b } = setup();
  store.logEvent({ friendId: a.id, type: 'arrived', at: at(20) });
  store.logEvent({ friendId: b.id, type: 'arrived', at: at(20) + 3000 });
  store.logEvent({ friendId: a.id, type: 'left', at: at(23) });
  store.logEvent({ friendId: b.id, type: 'left', at: at(23) + 3000 });
  const by = Object.fromEntries(computeStats(store.state).friends.map((f) => [f.name, f]));
  assert.equal(by.Ani.firstIn, 1);
  assert.equal(by.Bob.lastIn, 1);
  assert.equal(by.Ani.firstOut + by.Bob.lastOut, 0);
});

test('removing a friend with history keeps their stats', () => {
  const { store, a, b } = setup();
  store.logEvent({ friendId: a.id, type: 'arrived' });
  store.removeFriend(a.id);
  store.removeFriend(b.id);
  assert.deepEqual(store.activeFriends().map((f) => f.name), ['Cat']);
  assert.ok(computeStats(store.state).friends.some((f) => f.name === 'Ani'));
  assert.equal(store.friend(b.id), undefined);
});

test('data survives a reload and a backup round trip', () => {
  const { store, storage, a } = setup();
  store.logEvent({ friendId: a.id, type: 'paid', amount: 7 });
  assert.equal(createStore(storage).state.hangouts[0].events[0].amount, 7);
  const other = createStore(memory());
  other.importData(store.exportData());
  assert.deepEqual(other.state, store.state);
});

test('bad imports are rejected and corrupt storage is preserved', () => {
  const { store } = setup();
  assert.throws(() => store.importData('{"hello":1}'));
  assert.equal(store.state.friends.length, 3);
  const storage = memory();
  storage.setItem(KEY, '{nope');
  const broken = createStore(storage);
  assert.equal(broken.loadFailed, true);
  assert.equal(storage.getItem(`${KEY}:corrupt`), '{nope');
});

test('each friend gets their own random color, and backups with emoji still load', () => {
  const { store } = setup();
  const colors = store.state.friends.map((f) => f.color);
  assert.equal(new Set(colors).size, 3);
  colors.forEach((c) => assert.match(c, /^#[0-9a-f]{6}$/));
  assert.match(randomColor(colors), /^#[0-9a-f]{6}$/);
  const old = JSON.parse(store.exportData());
  old.friends[0].emoji = 'x';
  old.actions[0].emoji = 'y';
  store.importData(JSON.stringify(old));
  assert.equal('emoji' in store.state.friends[0], false);
  assert.equal('emoji' in store.state.actions[0], false);
  assert.equal(store.state.friends[0].color, colors[0]);
});

test('a wrong password is rejected; remember me decides what survives a restart', async () => {
  assert.equal(await checkPassword('nope'), false);
  assert.equal(await checkPassword(''), false);
  const local = memory();
  const session = memory();
  assert.equal(isUnlocked(local, session), false);
  unlock(local, session, false);
  assert.equal(isUnlocked(local, session), true);
  assert.equal(isUnlocked(local, memory()), false);
  unlock(local, session, true);
  assert.equal(isUnlocked(local, memory()), true);
  lock(local, session);
  assert.equal(isUnlocked(local, session), false);
});
