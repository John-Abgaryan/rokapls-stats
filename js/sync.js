// Shares the admin's stats with visitors through one scrambled file on the repo's "data" branch.
// Reading it is open. Writing needs a GitHub key that only the admin's phone holds.

import { seal, unseal, toBase64, fromBase64 } from './auth.js';

const REPO = 'John-Abgaryan/rokapls-stats';
const BRANCH = 'data';
const FILE = 'stats.bin';
const API = `https://api.github.com/repos/${REPO}/contents/${FILE}`;
const RAW = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${FILE}`;
export const PUBLISH_KEY = 'rokapls:publish';

/** What visitors get: the log, without this phone's own settings. */
export const snapshot = ({ friends, actions, hangouts, places }) => JSON.stringify({ version: 1, friends, actions, hangouts, places });

const isEmpty = (state) => !state.friends.length && !state.hangouts.length;
const httpError = (status) => Object.assign(new Error(`GitHub answered ${status}`), { status });
const headers = (token, accept = 'application/vnd.github+json') => ({
  Accept: accept,
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
});
const digest = async (text) => toBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));

/** The published file as { sha, text }, or null if nothing has been published. */
export async function readPublished(key, { token, fetch = globalThis.fetch } = {}) {
  const get = async (accept) => {
    const response = await fetch(`${API}?ref=${BRANCH}`, { cache: 'no-store', headers: headers(token, accept) });
    if (!response.ok && response.status !== 404) throw httpError(response.status);
    return response;
  };
  const response = await get();
  if (response.status === 404) return null;
  const file = await response.json();
  // Over 1 MB the content is not included, so ask for the bytes.
  const bytes = file.content
    ? fromBase64(file.content.replace(/\s/g, ''))
    : new Uint8Array(await (await get('application/vnd.github.raw+json')).arrayBuffer());
  return { sha: file.sha, text: await unseal(bytes, key) };
}

/** For visitors. Falls back to GitHub's CDN copy (a few minutes old) if the API refuses. */
export async function loadShared(key, { fetch = globalThis.fetch } = {}) {
  try {
    return (await readPublished(key, { fetch }))?.text ?? null;
  } catch {
    const response = await fetch(RAW, { cache: 'no-cache' });
    if (response.status === 404) return null;
    if (!response.ok) throw httpError(response.status);
    return unseal(new Uint8Array(await response.arrayBuffer()), key);
  }
}

/**
 * For the admin. State is one of:
 * off, idle, busy, live, offline, denied (bad key), conflict (changed elsewhere).
 */
export function createPublisher({ store, key, storage, fetch = globalThis.fetch, delay = 1500 }) {
  const listeners = new Set();
  let meta = readMeta();
  let state = meta.token ? 'idle' : 'off';
  let timer;
  let running = null;
  let again = false;

  function readMeta() {
    try {
      return JSON.parse(storage.getItem(PUBLISH_KEY)) ?? {};
    } catch {
      return {};
    }
  }
  const saveMeta = () => storage.setItem(PUBLISH_KEY, JSON.stringify(meta));
  const set = (next) => {
    state = next;
    listeners.forEach((fn) => fn(next));
  };
  const fail = (error) => set([401, 403, 404].includes(error.status) ? 'denied' : 'offline');
  const read = () => readPublished(key, { token: meta.token, fetch });
  const record = async (sha, text) => {
    meta = { ...meta, sha, published: await digest(text), at: Date.now() };
    saveMeta();
  };
  const adopt = async (remote) => {
    store.importData(remote.text);
    await record(remote.sha, snapshot(store.state));
  };

  async function publish() {
    const text = snapshot(store.state);
    const wanted = await digest(text);
    if (wanted === meta.published) return set('live');
    set('busy');

    // Look online first if this phone has never published, or has nothing in it.
    const empty = isEmpty(store.state);
    if (!meta.sha || empty) {
      const remote = await read();
      if (remote) {
        const online = await digest(remote.text);
        if (online === wanted) {
          await record(remote.sha, text);
          return set('live');
        }
        if (empty && !meta.sha) {
          await adopt(remote); // a new or wiped phone takes the online stats
          return set('live');
        }
        // Never write over other stats, or with nothing, without asking.
        if (empty || !meta.sent?.includes(online)) return set('conflict');
        meta.sha = remote.sha;
      }
    }

    meta.sent = [...(meta.sent ?? []), wanted].slice(-5);
    saveMeta();
    const response = await fetch(API, {
      method: 'PUT',
      headers: { ...headers(meta.token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Update stats', branch: BRANCH, content: toBase64(await seal(text, key)), ...(meta.sha ? { sha: meta.sha } : {}) }),
    });
    if (response.status === 409 || response.status === 422) {
      // Often our own earlier upload whose answer never arrived (app closed mid-send).
      const remote = await read();
      if (remote && remote.sha !== meta.sha && meta.sent.includes(await digest(remote.text))) {
        meta.sha = remote.sha;
        saveMeta();
        again = true;
        return undefined;
      }
      return set('conflict');
    }
    if (!response.ok) throw httpError(response.status);
    await record((await response.json()).content.sha, text);
    return set('live');
  }

  /** One request at a time. Changes made meanwhile are sent right after. */
  function sync() {
    if (!meta.token || state === 'conflict') return Promise.resolve();
    again = true;
    running ??= (async () => {
      while (again && state !== 'conflict') {
        again = false;
        try {
          await publish();
        } catch (error) {
          fail(error);
        }
      }
      running = null;
    })();
    return running;
  }

  const disconnect = () => {
    meta = {};
    storage.removeItem(PUBLISH_KEY);
    set('off');
  };

  return {
    get state() {
      return state;
    },
    get connected() {
      return !!meta.token;
    },
    get token() {
      return meta.token ?? null;
    },
    get at() {
      return meta.at ?? null;
    },
    watch(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    sync,
    schedule() {
      if (!meta.token) return;
      clearTimeout(timer);
      timer = setTimeout(sync, delay);
    },
    connect(token) {
      meta = { token: token.trim() };
      saveMeta();
      state = 'idle';
      return sync();
    },
    disconnect,
    /** Sends again even if nothing changed. */
    publishNow() {
      meta.published = null;
      return sync();
    },
    async useOnline() {
      try {
        const remote = await read();
        if (remote) await adopt(remote);
        set('live');
      } catch (error) {
        fail(error);
      }
    },
    async keepMine() {
      try {
        const remote = await read();
        meta = { ...meta, sha: remote?.sha, published: null };
        saveMeta();
        set('idle');
        await sync();
      } catch (error) {
        fail(error);
      }
    },
  };
}
