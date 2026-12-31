import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { LIMIT_BYTES } from '../worker/gallery.js';
import { createGallery } from '../js/gallery-api.js';
import { sealKey, openVault, rotateVault, galleryToken, toBase64 } from '../js/auth.js';

/** The parts of an R2 bucket the Worker uses. */
function fakeBucket() {
  const files = new Map();
  let version = 0;
  return {
    files,
    async get(key) {
      const file = files.get(key);
      return file ? { ...file, json: async () => JSON.parse(file.body), arrayBuffer: () => new Response(file.body).arrayBuffer() } : null;
    },
    async put(key, body, { onlyIf } = {}) {
      const old = files.get(key);
      if (onlyIf instanceof Headers && old) return null;
      if (onlyIf?.etagMatches && old?.etag !== onlyIf.etagMatches) return null;
      files.set(key, { body, etag: `v${++version}` });
      return { etag: `v${version}` };
    },
    async delete(keys) {
      [keys].flat().forEach((k) => files.delete(k));
    },
  };
}

// GitHub says who a key belongs to; only the owner's may push.
const github = async (url, { headers }) => Response.json({ permissions: { push: headers.Authorization === 'Bearer owner' } });
const server = () => ({ BUCKET: fakeBucket(), VIEW_TOKEN: 'view', ADMIN_TOKEN: 'admin', SIGNING_KEY: 'sign', GITHUB_FETCH: github });
const client = (env, token, ownerKey = 'owner') => createGallery(token, { url: 'https://gallery.test', ownerKey: () => ownerKey, fetch: (url, options) => worker.fetch(new Request(url, options), env) });
const jpeg = (size = 100) => new Blob([new Uint8Array([0xff, 0xd8, 0xff]), new Uint8Array(size)], { type: 'image/jpeg' });
const photo = () => ({ full: jpeg(1000), thumb: jpeg(), width: 1600, height: 1200 });
const open = (env, url) => worker.fetch(new Request(url), env);
const refused = (status) => (error) => error.status === status;

test('admin uploads, friends can look but not change, strangers get nothing', async () => {
  const env = server();
  const admin = client(env, 'admin');
  const friend = client(env, 'view');
  await assert.rejects(client(env, 'guess').list(), refused(401));
  await assert.rejects(client(env, '').upload(photo()), refused(401));
  await assert.rejects(friend.upload(photo()), refused(403));
  // guessing the admin password is not enough without the owner's GitHub key
  for (const key of [null, 'someone-else']) {
    await assert.rejects(client(env, 'admin', key).upload(photo()), refused(403));
    await assert.rejects(client(env, 'admin', key).remove('00000000-0000-0000-0000-000000000000'), refused(403));
  }
  assert.equal(env.BUCKET.files.size, 0);

  const { photo: first } = await admin.upload(photo());
  const { photo: second } = await admin.upload(photo());
  const list = await friend.list();
  assert.deepEqual(list.photos.map((p) => p.id), [second.id, first.id]);
  assert.equal(list.canEdit, false);
  assert.equal(list.used, 2 * (1003 + 103));

  const image = await open(env, friend.src('thumb', first.id, list.ticket));
  assert.equal(image.status, 200);
  assert.equal((await image.arrayBuffer()).byteLength, 103);
  for (const ticket of ['', 'x.y', `${list.ticket}0`, `1.${list.ticket.split('.')[1]}`]) {
    assert.equal((await open(env, friend.src('full', first.id, ticket))).status, 401, ticket);
  }

  await assert.rejects(friend.remove(first.id), refused(403));
  await admin.remove(first.id);
  assert.equal((await friend.list()).photos.length, 1);
  assert.equal(env.BUCKET.files.has(`full/${first.id}.jpg`), false);
});

test('only small JPEGs are accepted and the gallery stops at its limit', async () => {
  const env = server();
  const admin = client(env, 'admin');
  await assert.rejects(admin.upload({ ...photo(), full: new Blob(['<svg>']) }), refused(400));
  await assert.rejects(admin.upload({ ...photo(), full: jpeg(1.6e6) }), refused(400));
  await env.BUCKET.put('index.json', JSON.stringify({ photos: [{ id: 'x', bytes: LIMIT_BYTES }] }));
  await assert.rejects(admin.upload(photo()), refused(507));
  assert.equal([...env.BUCKET.files.keys()].join(), 'index.json');
});

test('a photo keeps the day it belongs to', async () => {
  const env = server();
  const admin = client(env, 'admin');
  assert.equal((await admin.upload({ ...photo(), day: '2026-10-10' })).photo.day, '2026-10-10');
  assert.equal('day' in (await admin.upload({ ...photo(), day: '<b>' })).photo, false);
});

test('only the real site may call the server from a browser', async () => {
  const from = async (origin) => (await worker.fetch(new Request('https://gallery.test/photos', { headers: { Origin: origin } }), server())).headers.get('Access-Control-Allow-Origin');
  assert.equal(await from('https://john-abgaryan.github.io'), 'https://john-abgaryan.github.io');
  assert.equal(await from('https://evil.example'), null);
});

test('changing passwords keeps the stats key and needs the current admin password', async () => {
  const key = new Uint8Array(32).fill(5);
  const vault = { admin: await sealKey('old-admin', key), visitor: await sealKey('pals', key) };
  assert.equal(await rotateVault(vault, 'pals', 'a new long password'), null);
  const next = await rotateVault(vault, 'old-admin', 'a new long password');
  assert.equal(await openVault('old-admin', next), null);
  assert.deepEqual(await openVault('a new long password', next), { role: 'admin', key: toBase64(key) });
  assert.equal((await openVault('pals', next)).role, 'visitor');
  assert.equal(await galleryToken('pals'), await galleryToken('pals'));
  assert.notEqual(await galleryToken('pals'), await galleryToken('pals2'));
});

test('the Wrapped song is only for people with a password', async () => {
  const env = server();
  await assert.rejects(client(env, 'view').music(), /404/);
  await env.BUCKET.put('music/wrapped.mp3', 'la la');
  assert.equal(await (await client(env, 'view').music()).text(), 'la la');
  await assert.rejects(client(env, 'guess').music(), /401/);
});

test('a stand-in can only hand a night to the admin, with that night’s code', async () => {
  const env = server();
  const admin = client(env, 'admin');
  const friend = client(env, 'view', null);
  const pass = { name: 'Alex', day: '2026-12-31', expires: Date.now() + 3600e3 };
  assert.deepEqual(await friend.standin(), { active: false, pass: null });
  await assert.rejects(client(env, 'admin', null).startStandin(pass), refused(403));
  await assert.rejects(friend.startStandin(pass), refused(403));
  const { code } = (await admin.startStandin(pass)).pass;
  assert.match(code, /^[A-Z2-9]{6}$/);
  assert.equal((await friend.standin('NOPE00')).pass, null);
  assert.equal((await friend.standin(code.toLowerCase())).pass.name, 'Alex');
  await assert.rejects(friend.sendNight('NOPE00', [{}]), refused(403));
  await assert.rejects(friend.sendNight(code, []), refused(400));
  await friend.sendNight(code, [{ id: 'h1' }]);
  assert.deepEqual((await admin.standin()).night.hangouts, [{ id: 'h1' }]);
  await assert.rejects(friend.discardNight(), refused(403));
  await admin.discardNight();
  assert.equal((await admin.standin()).night, null);
  await admin.endStandin();
  await assert.rejects(friend.sendNight(code, [{ id: 'h1' }]), refused(403));
  // an old code is dead
  await env.BUCKET.put('standin.json', JSON.stringify({ pass: { ...pass, code, expires: Date.now() - 1 }, night: null }));
  assert.equal((await friend.standin(code)).pass, null);
});

test('voice notes: only the owner records, everyone with a password listens, in pieces too', async () => {
  const env = server();
  const admin = client(env, 'admin');
  const friend = client(env, 'view', null);
  const bytes = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 1, 2, 3, 4]).buffer;
  const note = { key: '11111111-1111-1111-1111-111111111111', day: '2026-12-31', at: 1000, seconds: 7, type: 'audio/mp4', bytes };
  await assert.rejects(friend.uploadVoice(note), refused(403));
  await assert.rejects(client(env, 'admin', 'someone-else').uploadVoice(note), refused(403));
  await assert.rejects(admin.uploadVoice({ ...note, bytes: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer }), refused(400));
  await admin.uploadVoice(note);
  await admin.uploadVoice(note); // a retry is not doubled
  const { notes, ticket } = await friend.voices();
  assert.deepEqual(notes.map((n) => [n.day, n.seconds, n.type]), [['2026-12-31', 7, 'audio/mp4']]);
  const whole = await open(env, admin.voiceSrc(note.key, ticket));
  assert.equal((await whole.arrayBuffer()).byteLength, 12);
  const part = await worker.fetch(new Request(admin.voiceSrc(note.key, ticket), { headers: { Range: 'bytes=4-7' } }), env);
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('Content-Range'), 'bytes 4-7/12');
  assert.equal(await part.text(), 'ftyp');
  assert.equal((await open(env, admin.voiceSrc(note.key, 'nonsense'))).status, 401);
  await assert.rejects(friend.removeVoice(note.key), refused(403));
  await admin.removeVoice(note.key);
  assert.deepEqual((await friend.voices()).notes, []);
});
