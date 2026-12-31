import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, dayKey, timeOnDay, randomColor, KEY } from '../js/store.js';
import { sealKey, openVault, seal, unseal, readSession, saveSession, clearSession, toBase64, fromBase64, SESSION_KEY } from '../js/auth.js';
import { createPublisher, loadShared, snapshot } from '../js/sync.js';
import { money, parseAmount } from '../js/ui.js';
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

const dataKey = toBase64(new Uint8Array(32).fill(7));

/** Enough of GitHub's contents API: one file, sha checks, key checks. */
function fakeGitHub() {
  const hub = { file: null, version: 0, puts: 0, loseNextReply: false, down: false, limited: false };
  const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body, arrayBuffer: async () => fromBase64(body).buffer });
  hub.fetch = async (url, options = {}) => {
    if (hub.down) throw new TypeError('offline');
    const auth = options.headers?.Authorization;
    if (auth && auth !== 'Bearer good' && auth !== 'Bearer readonly') return reply(401, {});
    if (url.startsWith('https://raw.')) return hub.file ? reply(200, hub.file.content) : reply(404, {});
    if (options.method === 'PUT') {
      if (auth !== 'Bearer good') return reply(403, {});
      const body = JSON.parse(options.body);
      if (hub.file && body.sha !== hub.file.sha) return reply(body.sha ? 409 : 422, {});
      hub.file = { sha: 'v' + ++hub.version, content: body.content };
      hub.puts += 1;
      if (hub.loseNextReply) { hub.loseNextReply = false; throw new TypeError('closed'); }
      return reply(200, { content: { sha: hub.file.sha } });
    }
    if (hub.limited && !auth) return reply(403, {});
    return hub.file ? reply(200, hub.file) : reply(404, {});
  };
  return hub;
}

function phone(hub, friends = ['Ani', 'Bob']) {
  const storage = memory();
  const store = createStore(storage);
  friends.forEach((n) => store.addFriend(n));
  const publisher = createPublisher({ store, key: dataKey, storage, fetch: hub.fetch, delay: 0 });
  return { store, storage, publisher };
}
const online = async (hub) => JSON.parse(await loadShared(dataKey, { fetch: hub.fetch }));
const names = (data) => data.friends.map((f) => f.name);

test('money is shown and typed as euros', () => {
  assert.equal(money(12500), '€12,500');
  assert.equal(money(12.5), '€12.50');
  for (const [typed, value] of [['12,50', 12.5], ['12.5', 12.5], ['1,250', 1250], ['1.250', 1250], ['1.250,50', 1250.5], ['€ 40', 40]]) {
    assert.equal(parseAmount(typed), value, typed);
  }
  assert.equal(parseAmount('abc'), null);
  assert.equal('currency' in setup().store.state.settings, false);
});

test('each password gives its own role and the same data key; wrong ones get nothing', async () => {
  const raw = new Uint8Array(32).fill(9);
  const vault = { admin: await sealKey('boss-pw', raw), visitor: await sealKey('guest-pw', raw) };
  const admin = await openVault('boss-pw', vault);
  const visitor = await openVault('guest-pw', vault);
  assert.equal(admin.role, 'admin');
  assert.equal(visitor.role, 'visitor');
  assert.equal(admin.key, visitor.key);
  assert.equal(await openVault('nope', vault), null);
  assert.equal(await openVault('', vault), null);
  assert.equal(await unseal(await seal('hello', admin.key), visitor.key), 'hello');
});

test('remember me decides whether the unlock survives a restart', () => {
  const local = memory();
  const session = memory();
  assert.equal(readSession(local, session), null);
  saveSession(local, session, { role: 'visitor', key: 'k', token: 't' }, false);
  assert.equal(readSession(local, session).role, 'visitor');
  assert.equal(readSession(local, memory()), null);
  saveSession(local, session, { role: 'admin', key: 'k', token: 't' }, true);
  assert.equal(readSession(local, memory()).role, 'admin');
  clearSession(local, session);
  assert.equal(readSession(local, session), null);
  local.setItem(SESSION_KEY, 'old-style-value');
  assert.equal(readSession(local, session), null);
});

test('connecting publishes a scrambled file that visitors can read', async () => {
  const hub = fakeGitHub();
  const { store, publisher } = phone(hub);
  await publisher.sync();
  assert.equal(hub.puts, 0, 'nothing leaves the phone before connecting');
  await publisher.connect('good');
  assert.equal(publisher.state, 'live');
  assert.deepEqual(names(await online(hub)), ['Ani', 'Bob']);
  assert.equal(Buffer.from(hub.file.content, 'base64').includes('Ani'), false);
  store.addFriend('Cat');
  await publisher.sync();
  await publisher.sync();
  assert.equal(hub.puts, 2, 'unchanged data is not sent again');
  assert.deepEqual(names(await online(hub)), ['Ani', 'Bob', 'Cat']);
  hub.limited = true;
  assert.deepEqual(names(await online(hub)), ['Ani', 'Bob', 'Cat'], 'falls back when the API refuses');
});

test('bad keys and keys without write access are refused', async () => {
  for (const token of ['wrong', 'readonly']) {
    const hub = fakeGitHub();
    const { publisher } = phone(hub);
    await publisher.connect(token);
    assert.equal(publisher.state, 'denied', token);
    assert.equal(hub.file, null);
  }
});

test('a new or wiped phone takes the online stats and never overwrites them with nothing', async () => {
  const hub = fakeGitHub();
  await phone(hub).publisher.connect('good');
  const fresh = phone(hub, []);
  await fresh.publisher.connect('good');
  assert.deepEqual(names(fresh.store.state), ['Ani', 'Bob']);
  assert.equal(hub.puts, 1);
  fresh.store.importData(JSON.stringify({ version: 1, friends: [], hangouts: [] }));
  await fresh.publisher.sync();
  assert.equal(fresh.publisher.state, 'conflict');
  assert.equal(hub.puts, 1);
  await fresh.publisher.useOnline();
  assert.deepEqual(names(fresh.store.state), ['Ani', 'Bob']);
});

test('two phones with different data ask before overwriting', async () => {
  const hub = fakeGitHub();
  const a = phone(hub);
  await a.publisher.connect('good');
  const b = phone(hub, ['Zed']);
  await b.publisher.connect('good');
  assert.equal(b.publisher.state, 'conflict');
  assert.deepEqual(names(await online(hub)), ['Ani', 'Bob']);
  await b.publisher.keepMine();
  assert.deepEqual(names(await online(hub)), ['Zed']);
  a.store.addFriend('Cat');
  await a.publisher.sync();
  assert.equal(a.publisher.state, 'conflict');
  assert.deepEqual(names(await online(hub)), ['Zed']);
});

test('a reply lost because the app closed is not treated as a conflict', async () => {
  const hub = fakeGitHub();
  for (const firstEver of [true, false]) {
    hub.file = null;
    const { store, publisher } = phone(hub);
    if (!firstEver) await publisher.connect('good');
    hub.loseNextReply = true;
    if (firstEver) await publisher.connect('good');
    else {
      store.addFriend('Cat');
      await publisher.sync();
    }
    assert.equal(publisher.state, 'offline');
    store.addFriend('Dan');
    await publisher.sync();
    assert.equal(publisher.state, 'live', 'first ever: ' + firstEver);
    assert.equal((await online(hub)).friends.length, store.state.friends.length);
  }
});

test('offline changes are sent once the connection is back', async () => {
  const hub = fakeGitHub();
  const { store, publisher } = phone(hub);
  await publisher.connect('good');
  hub.down = true;
  store.addFriend('Cat');
  await publisher.sync();
  assert.equal(publisher.state, 'offline');
  hub.down = false;
  await publisher.sync();
  assert.equal(publisher.state, 'live');
  assert.equal(snapshot(await online(hub)), snapshot(store.state));
});
