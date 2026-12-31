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
const REPO = 'John-Abgaryan/rokapls-stats';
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
  if (Number(request.headers.get('Content-Length')) > MAX_PHOTO_BYTES + MAX_THUMB_BYTES + 5000) return json({ error: 'Photo is too big' }, 413);
  const form = await request.formData();
  const full = await readJpeg(form.get('full'), MAX_PHOTO_BYTES);
  const thumb = await readJpeg(form.get('thumb'), MAX_THUMB_BYTES);
  if (!full || !thumb) return json({ error: 'Not a photo this app made' }, 400);

  const bytes = full.length + thumb.length;
  const { data } = await readIndex(env);
  if (usedBytes(data.photos) + bytes > LIMIT_BYTES) return json({ error: 'The gallery is full' }, 507);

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

async function route(request, env, url) {
  const image = url.pathname.match(/^\/(full|thumb)\/([0-9a-f-]{36})$/);
  if (image && request.method === 'GET') {
    if (!(await validTicket(env, url.searchParams.get('t')))) return json({ error: 'Link expired' }, 401);
    const object = await env.BUCKET.get(`${image[1]}/${image[2]}.jpg`);
    if (!object) return json({ error: 'No such photo' }, 404);
    return new Response(object.body, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
  }

  const role = await roleOf(request, env);
  if (!role) return json({ error: 'Wrong password' }, 401);

  // The crew's names and pictures, put there by tools/upload-crew.mjs.
  if (url.pathname === '/crew' && request.method === 'GET') {
    const object = await env.BUCKET.get('crew.json');
    return object ? new Response(object.body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }) : json({ people: [] });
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
  if (role !== 'admin') return json({ error: 'Only the admin can change the gallery' }, 403);
  if (!(await isOwner(request, env))) return json({ error: 'Connect your GitHub key in Gang first' }, 403);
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
        headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Owner-Key', 'Access-Control-Max-Age': '86400' },
      });
    }
    let response;
    try {
      response = await route(request, env, new URL(request.url));
    } catch (error) {
      console.error(error);
      response = json({ error: 'Something went wrong' }, 500);
    }
    for (const [name, value] of Object.entries(cors)) response.headers.set(name, value);
    return response;
  },
};
