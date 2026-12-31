// RokaPls gallery API. The photos sit in a private R2 bucket that only this Worker can reach.
//
// Secrets (set with `wrangler secret put`):
//   VIEW_TOKEN   derived from the friends' password: may look
//   ADMIN_TOKEN  derived from the admin password: may also upload and delete
//   SIGNING_KEY  random, signs the short-lived image links
//
// Uploading and deleting also need the owner's GitHub key (X-Owner-Key), because the passwords
// are short and easy to guess. The key is only used to ask GitHub who it belongs to.
//
// Cost: viewing only reads from R2 (10 million free reads a month, more than the free Worker
// plan can even make), and only the owner can write. Storage is capped below the free 10 GB.

export const LIMIT_BYTES = 9e9;
const MAX_PHOTO_BYTES = 1.5e6;
const MAX_THUMB_BYTES = 2e5;
const ORIGINS = ['https://john-abgaryan.github.io'];
const INDEX = 'index.json';
const VOICES = 'voices.json';
const MAX_VOICE_BYTES = 4e6; // two minutes, with room to spare
const REPO = 'John-Abgaryan/rokapls-stats';
// The stand-in's one-night code, and the night they sent, waiting for the admin.
const STANDIN = 'standin.json';
const MAX_NIGHT_BYTES = 40000;
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // none that look alike
const DAY = 86400;

const encoder = new TextEncoder();
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const objectKeys = (id) => [`full/${id}.jpg`, `thumb/${id}.jpg`];

async function sameSecret(a, b) {
  const [x, y] = await Promise.all([a, b].map(async (v) => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(v)))));
  return x.reduce((diff, byte, i) => diff | (byte ^ y[i]), 0) === 0;
}

async function roleOf(request, env) {
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (!token) return null;
  if (env.ADMIN_TOKEN && (await sameSecret(token, env.ADMIN_TOKEN))) return 'admin';
  if (env.VIEW_TOKEN && (await sameSecret(token, env.VIEW_TOKEN))) return 'viewer';
  return null;
}

/** True only for a key belonging to someone who can write to the project on GitHub. */
async function isOwner(request, env) {
  const key = request.headers.get('X-Owner-Key');
  if (!key) return false;
  const response = await (env.GITHUB_FETCH ?? fetch)(`https://api.github.com/repos/${REPO}`, {
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github+json', 'User-Agent': 'rokapls-gallery' },
  });
  return response.ok && (await response.json()).permissions?.push === true;
}

// Image tags cannot send a password, so links carry a signed expiry date instead.
// It changes once a day, so the phone can keep images cached meanwhile.
async function sign(env, expires) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(`${env.SIGNING_KEY}|${env.VIEW_TOKEN}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(String(expires))));
  return [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const makeTicket = async (env) => {
  const expires = (Math.floor(Date.now() / 1000 / DAY) + 2) * DAY;
  return `${expires}.${await sign(env, expires)}`;
};

async function validTicket(env, ticket) {
  const [expires, mac] = String(ticket).split('.');
  return Number(expires) > Date.now() / 1000 && !!mac && (await sameSecret(mac, await sign(env, Number(expires))));
}

async function readIndex(env) {
  const object = await env.BUCKET.get(INDEX);
  return object ? { etag: object.etag, data: await object.json() } : { etag: null, data: { photos: [] } };
}

/** Rewrites the photo list, retrying if another upload changed it in between. */
async function updateIndex(env, change) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { etag, data } = await readIndex(env);
    const next = { photos: change(data.photos) };
    const saved = await env.BUCKET.put(INDEX, JSON.stringify(next), {
      onlyIf: etag ? { etagMatches: etag } : new Headers({ 'If-None-Match': '*' }),
    });
    if (saved) return next;
  }
  throw new Error('The photo list kept changing');
}

const usedBytes = (photos) => photos.reduce((sum, p) => sum + p.bytes, 0);

async function readJpeg(file, max) {
  if (!file || typeof file === 'string' || file.size > max) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? bytes : null;
}

async function upload(request, env) {
  if (Number(request.headers.get('Content-Length')) > MAX_PHOTO_BYTES + MAX_THUMB_BYTES + 5000) return json({ error: 'Η φωτογραφία είναι πολύ μεγάλη' }, 413);
  const form = await request.formData();
  const full = await readJpeg(form.get('full'), MAX_PHOTO_BYTES);
  const thumb = await readJpeg(form.get('thumb'), MAX_THUMB_BYTES);
  if (!full || !thumb) return json({ error: 'Δεν είναι φωτογραφία της εφαρμογής' }, 400);

  const bytes = full.length + thumb.length;
  const { data } = await readIndex(env);
  if (usedBytes(data.photos) + bytes > LIMIT_BYTES) return json({ error: 'Το gallery γέμισε' }, 507);

  const side = (name) => Math.min(10000, Math.max(1, Math.round(Number(form.get(name))) || 1));
  const day = String(form.get('day'));
  const photo = { id: crypto.randomUUID(), at: Date.now(), w: side('width'), h: side('height'), bytes };
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) photo.day = day;
  const keys = objectKeys(photo.id);
  const type = { httpMetadata: { contentType: 'image/jpeg' } };
  try {
    await env.BUCKET.put(keys[0], full, type);
    await env.BUCKET.put(keys[1], thumb, type);
    await updateIndex(env, (photos) => [photo, ...photos]);
  } catch (error) {
    await env.BUCKET.delete(keys);
    throw error;
  }
  return json({ photo });
}

async function readStandin(env) {
  const object = await env.BUCKET.get(STANDIN);
  const saved = object ? await object.json() : null;
  return saved && saved.pass.expires > Date.now() ? saved : null;
}

const saveStandin = (env, pass, night) => env.BUCKET.put(STANDIN, JSON.stringify({ pass, night }));

async function standin(request, env, url, role) {
  const current = await readStandin(env);
  const code = (request.headers.get('X-Standin-Code') || '').toUpperCase();
  const isStandin = !!current && !!code && (await sameSecret(code, current.pass.code));

  if (url.pathname === '/standin' && request.method === 'GET') {
    if (role === 'admin') return json({ pass: current?.pass ?? null, night: current?.night ?? null });
    const { name, day, expires } = current?.pass ?? {};
    return json({ active: !!current, pass: isStandin ? { name, day, expires } : null });
  }

  // The stand-in may only hand a night over. It changes nothing until the admin accepts it.
  if (url.pathname === '/standin/night' && request.method === 'POST') {
    if (!isStandin) return json({ error: 'Ο κωδικός δεν ισχύει πια' }, 403);
    const text = await request.text();
    if (text.length > MAX_NIGHT_BYTES) return json({ error: 'Πάρα πολλά για να σταλούν' }, 413);
    let hangouts = null;
    try {
      ({ hangouts } = JSON.parse(text));
    } catch {
      // refused below
    }
    if (!Array.isArray(hangouts) || !hangouts.length || hangouts.length > 3) return json({ error: 'Δεν υπάρχει κάτι να σταλεί' }, 400);
    await saveStandin(env, current.pass, { at: Date.now(), hangouts });
    return json({ ok: true });
  }

  if (role !== 'admin') return json({ error: 'Μόνο ο admin μπορεί' }, 403);
  if (!(await isOwner(request, env))) return json({ error: 'Σύνδεσε πρώτα το GitHub key στο Gang' }, 403);
  if (url.pathname === '/standin/night' && request.method === 'DELETE') {
    if (current) await saveStandin(env, current.pass, null);
    return json({ ok: true });
  }
  if (url.pathname === '/standin' && request.method === 'DELETE') {
    await env.BUCKET.delete(STANDIN);
    return json({ ok: true });
  }
  if (url.pathname === '/standin' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const name = String(body.name ?? '').slice(0, 30);
    const day = String(body.day ?? '');
    const expires = Math.min(Number(body.expires) || 0, Date.now() + 2 * DAY * 1000);
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(day) || expires <= Date.now()) return json({ error: 'Διάλεξε φίλο για απόψε' }, 400);
    const letters = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => CODE_LETTERS[b % CODE_LETTERS.length]);
    const pass = { name, day, expires, code: letters.join('') };
    await saveStandin(env, pass, null);
    return json({ pass });
  }
  return json({ error: 'Not found' }, 404);
}

async function readVoices(env) {
  const object = await env.BUCKET.get(VOICES);
  return object ? { etag: object.etag, notes: (await object.json()).notes } : { etag: null, notes: [] };
}

/** Rewrites the list of voice notes, retrying if it changed in between. */
async function updateVoices(env, change) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { etag, notes } = await readVoices(env);
    const saved = await env.BUCKET.put(VOICES, JSON.stringify({ notes: change(notes) }), {
      onlyIf: etag ? { etagMatches: etag } : new Headers({ 'If-None-Match': '*' }),
    });
    if (saved) return;
  }
  throw new Error('The voice list kept changing');
}

// iPhones play sound in pieces and refuse a server that cannot send just a part.
function audio(request, bytes, type) {
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') || '');
  if (!range || (!range[1] && !range[2])) return new Response(bytes, { headers: { ...headers, 'Content-Length': String(bytes.length) } });
  const start = range[1] ? Number(range[1]) : Math.max(0, bytes.length - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
  if (start > end) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${bytes.length}` } });
  return new Response(bytes.subarray(start, end + 1), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${bytes.length}` } });
}

async function uploadVoice(request, env) {
  if (Number(request.headers.get('Content-Length')) > MAX_VOICE_BYTES + 5000) return json({ error: 'Το φωνητικό είναι πολύ μεγάλο' }, 413);
  const form = await request.formData();
  const file = form.get('file');
  const id = String(form.get('id'));
  const day = String(form.get('day'));
  if (!file || typeof file === 'string' || file.size > MAX_VOICE_BYTES || !/^[0-9a-f-]{36}$/.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return json({ error: 'Δεν είναι φωνητικό της εφαρμογής' }, 400);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mp4 = String.fromCharCode(...bytes.subarray(4, 8)) === 'ftyp';
  const webm = bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  if (!mp4 && !webm) return json({ error: 'Δεν είναι φωνητικό της εφαρμογής' }, 400);
  const { notes } = await readVoices(env);
  if (notes.some((n) => n.id === id)) return json({ ok: true }); // sent twice after a lost reply
  const { data } = await readIndex(env);
  if (usedBytes(data.photos) + usedBytes(notes) + bytes.length > LIMIT_BYTES) return json({ error: 'Το gallery γέμισε' }, 507);
  const note = {
    id,
    day,
    at: Number(form.get('at')) || Date.now(),
    seconds: Math.min(600, Math.max(1, Math.round(Number(form.get('seconds'))) || 1)),
    type: mp4 ? 'audio/mp4' : 'audio/webm',
    bytes: bytes.length,
  };
  await env.BUCKET.put(`voice/${id}`, bytes, { httpMetadata: { contentType: note.type } });
  await updateVoices(env, (all) => [...all.filter((n) => n.id !== id), note]);
  return json({ ok: true });
}

async function route(request, env, url) {
  const image = url.pathname.match(/^\/(full|thumb)\/([0-9a-f-]{36})$/);
  if (image && request.method === 'GET') {
    if (!(await validTicket(env, url.searchParams.get('t')))) return json({ error: 'Ο σύνδεσμος έληξε' }, 401);
    const object = await env.BUCKET.get(`${image[1]}/${image[2]}.jpg`);
    if (!object) return json({ error: 'Δεν υπάρχει η φωτογραφία' }, 404);
    return new Response(object.body, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
  }

  const voice = url.pathname.match(/^\/voice\/([0-9a-f-]{36})$/);
  if (voice && request.method === 'GET') {
    if (!(await validTicket(env, url.searchParams.get('t')))) return json({ error: 'Ο σύνδεσμος έληξε' }, 401);
    const note = (await readVoices(env)).notes.find((n) => n.id === voice[1]);
    const object = note && (await env.BUCKET.get(`voice/${note.id}`));
    if (!object) return json({ error: 'Δεν υπάρχει το φωνητικό' }, 404);
    return audio(request, new Uint8Array(await object.arrayBuffer()), note.type);
  }

  const role = await roleOf(request, env);
  if (!role) return json({ error: 'Λάθος κωδικός' }, 401);

  // The crew's names and pictures, put there by tools/upload-crew.mjs.
  if (url.pathname === '/crew' && request.method === 'GET') {
    const object = await env.BUCKET.get('crew.json');
    return object ? new Response(object.body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }) : json({ people: [] });
  }

  if (url.pathname === '/standin' || url.pathname === '/standin/night') return standin(request, env, url, role);

  if (url.pathname === '/voices' && request.method === 'GET') {
    return json({ notes: (await readVoices(env)).notes, ticket: await makeTicket(env) });
  }
  const oneVoice = url.pathname.match(/^\/voices\/([0-9a-f-]{36})$/);
  if ((url.pathname === '/voices' && request.method === 'POST') || (oneVoice && request.method === 'DELETE')) {
    if (role !== 'admin') return json({ error: 'Μόνο ο admin γράφει φωνητικά' }, 403);
    if (!(await isOwner(request, env))) return json({ error: 'Σύνδεσε πρώτα το GitHub key στο Gang' }, 403);
    if (request.method === 'POST') return uploadVoice(request, env);
    await updateVoices(env, (notes) => notes.filter((n) => n.id !== oneVoice[1]));
    await env.BUCKET.delete(`voice/${oneVoice[1]}`);
    return json({ ok: true });
  }

  // The Wrapped song, uploaded with `wrangler r2 object put`. It stays out of the public repository.
  if (url.pathname === '/music' && request.method === 'GET') {
    const object = await env.BUCKET.get('music/wrapped.mp3');
    if (!object) return json({ error: 'No song' }, 404);
    return new Response(object.body, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
  }

  if (url.pathname === '/photos' && request.method === 'GET') {
    const { data } = await readIndex(env);
    return json({ photos: data.photos, used: usedBytes(data.photos), limit: LIMIT_BYTES, canEdit: role === 'admin', ticket: await makeTicket(env) });
  }

  const one = url.pathname.match(/^\/photos\/([0-9a-f-]{36})$/);
  const writing = (url.pathname === '/photos' && request.method === 'POST') || (one && request.method === 'DELETE');
  if (!writing) return json({ error: 'Not found' }, 404);
  if (role !== 'admin') return json({ error: 'Μόνο ο admin αλλάζει το gallery' }, 403);
  if (!(await isOwner(request, env))) return json({ error: 'Σύνδεσε πρώτα το GitHub key στο Gang' }, 403);
  if (request.method === 'POST') return upload(request, env);

  await updateIndex(env, (photos) => photos.filter((p) => p.id !== one[1]));
  await env.BUCKET.delete(objectKeys(one[1]));
  return json({ ok: true });
}

function corsHeaders(request) {
  const origin = request.headers.get('Origin');
  return ORIGINS.includes(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : { Vary: 'Origin' };
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request);
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Owner-Key, X-Standin-Code', 'Access-Control-Max-Age': '86400' },
      });
    }
    let response;
    try {
      response = await route(request, env, new URL(request.url));
    } catch (error) {
      console.error(error);
      response = json({ error: 'Κάτι πήγε στραβά' }, 500);
    }
    for (const [name, value] of Object.entries(cors)) response.headers.set(name, value);
    return response;
  },
};
