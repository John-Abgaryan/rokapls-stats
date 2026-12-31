import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, timeOnDay } from '../js/store.js';
import { computeStats } from '../js/stats.js';
import { demoWrapped } from '../js/views/wrapped-demo.js';

function memory() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
}

test('Wrapped awards and highlights', () => {
  const store = createStore(memory());
  const [ani, bo, cy] = ['Ani', 'Bo', 'Cy'].map((name) => store.addFriend(name));
  const night = (day, place, people) => {
    const { id } = store.createHangout(day, place);
    for (const [friend, from, to] of people) {
      store.logEvent({ friendId: friend.id, type: 'arrived', hangoutId: id, at: timeOnDay(day, from) });
      store.logEvent({ friendId: friend.id, type: 'left', hangoutId: id, at: timeOnDay(day, to) });
    }
    return id;
  };
  // Monday to Wednesday. Cy only comes once.
  const first = night('2026-12-07', 'Peponi', [[ani, '21:00', '23:00'], [bo, '21:30', '01:00']]);
  night('2026-12-08', 'Latina', [[ani, '21:00', '22:00'], [bo, '21:10', '22:30']]);
  night('2026-12-09', 'Peponi', [[ani, '20:00', '23:30'], [bo, '20:20', '23:00'], [cy, '21:00', '22:00']]);
  store.logEvent({ friendId: bo.id, type: 'paid', hangoutId: first, amount: 40 });

  const stats = computeStats(store.state, '2026-12');
  const won = Object.fromEntries(stats.awards.map((a) => [a.key, [a.value, a.ids]]));
  assert.deepEqual(won.punctual, [0, [ani.id]]);
  assert.deepEqual(won.slowpoke, [20, [bo.id]]); // Cy came once, too few to judge
  assert.deepEqual(won.streak, [3, [ani.id, bo.id]]);
  assert.deepEqual(won.vampire, [1, [bo.id]]);
  assert.deepEqual(won.bigbill, [40, [bo.id]]);
  assert.deepEqual(won.ghost, [2, [cy.id]]);
  assert.deepEqual(won.explorer, [2, [ani.id, bo.id]]);
  assert.deepEqual(won.weeknight, [3, [ani.id, bo.id]]);
  assert.equal(stats.totalMinutes, 240 + 90 + 210);
  assert.equal(stats.longest.day, '2026-12-07');
  assert.equal(stats.turnout.ids.length, 3);
  assert.equal(stats.latest.friendId, bo.id);
  assert.equal(stats.bill.amount, 40);
  assert.deepEqual(stats.places.map((p) => [p.place, p.count]), [['Peponi', 2], ['Latina', 1]]);
});

test('the preview month has enough in it to show every kind of slide', () => {
  const { state, period } = demoWrapped([], '2026-12-31');
  assert.equal(period, '2026-12');
  const stats = computeStats(state, period);
  assert.equal(stats.hangoutCount, 9);
  assert.ok(stats.awards.length >= 12, `only ${stats.awards.length} awards`);
  assert.ok(stats.topDuo && stats.topPlace && stats.totalPaid && stats.totalMinutes);
  assert.ok(computeStats(state, '2026-11').hangoutCount > 0);
});

test('a stand-in’s night is added without doubling anything', () => {
  const store = createStore(memory());
  const ani = store.addFriend('Ani');
  const mine = store.createHangout('2026-12-07', 'Peponi');
  store.logEvent({ friendId: ani.id, type: 'arrived', hangoutId: mine.id, at: 1000 });
  const event = (id, friendId, type, at, extra) => ({ id, friendId, type, at, ...extra });
  const night = { id: 'theirs', day: '2026-12-07', places: ['latina'], createdAt: 1, endedAt: null, events: [
    event('e1', ani.id, 'arrived', 2000), event('e2', ani.id, 'paid', 3000, { amount: 5 }), event('e3', 'nobody', 'arrived', 1),
  ] };
  assert.equal(store.mergeNight(night).id, mine.id);
  assert.equal(store.mergeNight(night).id, mine.id);
  assert.equal(store.state.hangouts.length, 1);
  assert.deepEqual(store.state.hangouts[0].events.map((e) => e.type), ['arrived', 'paid']);
  assert.deepEqual(store.state.hangouts[0].places, ['Peponi', 'Latina']);
});

test('a stand-in’s night stays separate from a hangout that had already ended', () => {
  let clock = timeOnDay('2026-12-07', '13:00');
  const store = createStore(memory(), () => clock);
  const ani = store.addFriend('Ani');
  const lunch = store.createHangout('2026-12-07');
  store.logEvent({ friendId: ani.id, type: 'arrived', hangoutId: lunch.id, at: clock });
  clock = timeOnDay('2026-12-07', '15:00');
  store.endHangout(lunch.id);
  const at = timeOnDay('2026-12-07', '22:00');
  const added = store.mergeNight({ id: 'theirs', day: '2026-12-07', places: [], createdAt: at, endedAt: null, events: [{ id: 'e1', friendId: ani.id, type: 'arrived', at }] });
  assert.notEqual(added.id, lunch.id);
  assert.equal(store.state.hangouts.length, 2);
  assert.equal(store.state.hangouts[0].events.length, 1);
});
