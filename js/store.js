// Data model and persistence. No DOM access here, so it can be tested in Node.

import { STARTER_PLACES, cleanPlaces } from './places.js';

export const KEY = 'rokapls:v1';
/** A "night out" lasts past midnight: anything before this hour belongs to the previous day. */
export const DAY_START_HOUR = 6;

export const BUILTIN_ACTIONS = [
  { id: 'arrived', label: 'Arrived', unique: true, attends: true },
  { id: 'left', label: 'Left', unique: true, attends: true },
  { id: 'paid', label: 'Paid', unique: false, attends: true },
  { id: 'idea', label: 'Their idea', unique: true, attends: false },
];

const STARTER_ACTIONS = [
  { id: 'drove', label: 'Drove', unique: true, attends: true, archived: false },
  { id: 'bailed', label: 'Bailed', unique: true, attends: false, archived: false },
];

function hslToHex(h, s, l) {
  const channel = (n) => {
    const k = (n + h / 30) % 12;
    const value = l / 100 - (s / 100) * Math.min(l / 100, 1 - l / 100) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

function hueOf(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** A random bright color (black text stays readable on it), apart from the ones in use and from the theme pink. */
export function randomColor(taken = [], random = Math.random) {
  const used = taken.map(hueOf);
  let best = 0;
  let bestGap = -1;
  for (let i = 0; i < 16; i += 1) {
    const hue = (12 + random() * 320) % 360; // skips 332–12, the theme pink
    const gap = Math.min(360, ...used.map((u) => Math.min(Math.abs(u - hue), 360 - Math.abs(u - hue))));
    if (gap > bestGap) [best, bestGap] = [hue, gap];
  }
  return hslToHex(best, 72 + random() * 20, 63 + random() * 8);
}

export function dayKey(ts) {
  const d = new Date(ts);
  d.setHours(d.getHours() - DAY_START_HOUR);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Turns "HH:MM" on a hangout day into a timestamp (early hours roll to the next calendar day). */
export function timeOnDay(day, hhmm) {
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d + (hh < DAY_START_HOUR ? 1 : 0), hh, mm).getTime();
}

export function uid() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function emptyState() {
  return {
    version: 1,
    friends: [],
    actions: STARTER_ACTIONS.map((a) => ({ ...a })),
    hangouts: [],
    places: [...STARTER_PLACES],
    settings: { lastBackupAt: null },
  };
}

// ---------- validation (used for both stored and imported data) ----------

const isId = (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const isBirthday = (v) => typeof v === 'string' && /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v);

export function sanitize(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.friends) || !Array.isArray(data.hangouts)) {
    throw new Error('Αυτό δεν είναι αρχείο backup του RokaPls.');
  }
  const base = emptyState();
  return {
    version: 1,
    friends: list(data.friends)
      .filter((f) => isId(f.id) && text(f.name, 30))
      .map((f) => ({
        id: f.id,
        name: text(f.name, 30),
        color: /^#[0-9a-f]{6}$/i.test(f.color) ? f.color : randomColor(),
        archived: f.archived === true,
        ...(isBirthday(f.birthday) ? { birthday: f.birthday } : {}),
        ...(isId(f.avatar) ? { avatar: f.avatar } : {}),
      })),
    actions: (Array.isArray(data.actions) ? list(data.actions) : base.actions)
      .filter((a) => isId(a.id) && text(a.label, 24) && !BUILTIN_ACTIONS.some((b) => b.id === a.id))
      .map((a) => ({
        id: a.id,
        label: text(a.label, 24),
        unique: a.unique === true,
        attends: a.attends === true,
        archived: a.archived === true,
      })),
    hangouts: list(data.hangouts)
      .filter((h) => isId(h.id) && /^\d{4}-\d{2}-\d{2}$/.test(h.day))
      .map((h) => ({
        id: h.id,
        day: h.day,
        // older data had a single "place"
        places: cleanPlaces(Array.isArray(h.places) ? h.places : [h.place]).slice(0, 8),
        createdAt: isNum(h.createdAt) ? h.createdAt : 0,
        endedAt: isNum(h.endedAt) ? h.endedAt : null,
        events: list(h.events)
          .filter((e) => isId(e.id) && isId(e.friendId) && isId(e.type) && isNum(e.at))
          .map((e) => ({
            id: e.id,
            friendId: e.friendId,
            type: e.type,
            at: e.at,
            ...(isNum(e.amount) && e.amount >= 0 ? { amount: e.amount } : {}),
          })),
      })),
    // Data saved before places existed gets the starter ones plus wherever the gang has been.
    places: cleanPlaces(Array.isArray(data.places) ? data.places : [...STARTER_PLACES, ...list(data.hangouts).flatMap((h) => (Array.isArray(h.places) ? h.places : [h.place]))]),
    settings: {
      lastBackupAt: isNum(data.settings?.lastBackupAt) ? data.settings.lastBackupAt : null,
    },
  };
}

// ---------- store ----------

export function createStore(storage, now = () => Date.now()) {
  const listeners = new Set();
  const changeListeners = new Set();
  let onError = () => {};
  let loadFailed = false;
  let state = load();

  function load() {
    const raw = storage.getItem(KEY);
    if (!raw) return emptyState();
    try {
      return sanitize(JSON.parse(raw));
    } catch {
      // Keep the unreadable data around instead of silently overwriting it.
      storage.setItem(`${KEY}:corrupt`, raw);
      loadFailed = true;
      return emptyState();
    }
  }

  function commit({ silent = false } = {}) {
    try {
      storage.setItem(KEY, JSON.stringify(state));
    } catch (err) {
      onError(err);
    }
    if (!silent) listeners.forEach((fn) => fn());
    changeListeners.forEach((fn) => fn());
  }

  const hangout = (id) => state.hangouts.find((h) => h.id === id);
  const friend = (id) => state.friends.find((f) => f.id === id);
  const actions = () => [...BUILTIN_ACTIONS, ...state.actions];
  const action = (id) => actions().find((a) => a.id === id);

  function activeHangout() {
    const today = dayKey(now());
    return [...state.hangouts]
      .sort((a, b) => b.createdAt - a.createdAt)
      .find((h) => !h.endedAt && h.day === today);
  }

  /** Remembers a place and returns it as saved (so "peponi" becomes "Peponi"). */
  function addPlace(name, { silent = true } = {}) {
    const [clean] = cleanPlaces([name]);
    if (!clean) return null;
    const existing = state.places.find((p) => p.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;
    state.places.push(clean);
    commit({ silent });
    return clean;
  }

  function makeHangout(day, places = [], ended = false) {
    const h = { id: uid(), day, places, createdAt: now(), endedAt: ended ? now() : null, events: [] };
    state.hangouts.push(h);
    return h;
  }

  return {
    get state() {
      return state;
    },
    get loadFailed() {
      return loadFailed;
    },
    subscribe: (fn) => listeners.add(fn),
    /** Every saved change, including ones that do not redraw the screen. */
    onChange: (fn) => changeListeners.add(fn),
    onError: (fn) => (onError = fn),
    reload() {
      state = load();
      listeners.forEach((fn) => fn());
    },

    addPlace,
    removePlace(name) {
      state.places = state.places.filter((p) => p !== name);
      commit();
    },

    hangout,
    friend,
    action,
    actions,
    activeHangout,
    activeFriends: () => state.friends.filter((f) => !f.archived),

    addFriend(name) {
      const clean = name.trim().slice(0, 30);
      if (!clean) return null;
      const existing = state.friends.find((f) => f.name.toLowerCase() === clean.toLowerCase());
      if (existing) {
        if (!existing.archived) return null;
        existing.archived = false;
        commit();
        return existing;
      }
      const f = { id: uid(), name: clean, color: randomColor(state.friends.map((x) => x.color)), archived: false };
      state.friends.push(f);
      commit();
      return f;
    },

    updateFriend(id, changes) {
      const f = friend(id);
      if (!f) return;
      if (changes.name?.trim()) f.name = changes.name.trim().slice(0, 30);
      if (changes.color) f.color = changes.color;
      if (isId(changes.avatar)) f.avatar = changes.avatar;
      if (isBirthday(changes.birthday)) f.birthday = changes.birthday;
      else if (changes.birthday === '') delete f.birthday;
      commit();
    },

    /** Friends with history are hidden (stats stay intact); others are deleted. */
    removeFriend(id) {
      const used = state.hangouts.some((h) => h.events.some((e) => e.friendId === id));
      if (used) friend(id).archived = true;
      else state.friends = state.friends.filter((f) => f.id !== id);
      commit();
    },

    addAction(label) {
      const clean = label.trim().slice(0, 24);
      if (!clean || actions().some((a) => !a.archived && a.label.toLowerCase() === clean.toLowerCase())) return null;
      const a = { id: uid(), label: clean, unique: false, attends: false, archived: false };
      state.actions.push(a);
      commit();
      return a;
    },

    removeAction(id) {
      const used = state.hangouts.some((h) => h.events.some((e) => e.type === id));
      if (used) state.actions.find((a) => a.id === id).archived = true;
      else state.actions = state.actions.filter((a) => a.id !== id);
      commit();
    },

    /**
     * Logs something a friend did. Uses the given hangout, else tonight's, else starts one.
     * Returns { duplicate: true } if a once-per-hangout action is already logged.
     */
    logEvent({ friendId, type, at = now(), amount, hangoutId }) {
      let h = hangoutId ? hangout(hangoutId) : activeHangout();
      const created = !h;
      if (h && action(type)?.unique) {
        const found = h.events.find((e) => e.friendId === friendId && e.type === type);
        if (found) return { duplicate: true, hangout: h, event: found };
      }
      if (!h) h = makeHangout(dayKey(at));
      const event = { id: uid(), friendId, type, at, ...(isNum(amount) && amount >= 0 ? { amount } : {}) };
      h.events.push(event);
      commit();
      return {
        hangout: h,
        event,
        undo: () => {
          h = hangout(h.id);
          if (!h) return;
          h.events = h.events.filter((e) => e.id !== event.id);
          if (created && !h.events.length) state.hangouts = state.hangouts.filter((x) => x.id !== h.id);
          commit();
        },
      };
    },

    updateEvent(hangoutId, eventId, { at, amount }) {
      const event = hangout(hangoutId)?.events.find((e) => e.id === eventId);
      if (!event) return;
      if (isNum(at)) event.at = at;
      if (amount === null) delete event.amount;
      else if (isNum(amount) && amount >= 0) event.amount = amount;
      commit();
    },

    deleteEvent(hangoutId, eventId) {
      const h = hangout(hangoutId);
      const event = h?.events.find((e) => e.id === eventId);
      if (!event) return () => {};
      h.events = h.events.filter((e) => e.id !== eventId);
      commit();
      return () => {
        const target = hangout(hangoutId);
        if (!target || target.events.some((e) => e.id === eventId)) return;
        target.events.push(event);
        commit();
      };
    },

    /**
     * Adds a night logged on a stand-in's phone and returns the hangout it went into, or null if
     * nothing in it could be used. Anything already here is not doubled.
     */
    mergeNight(night) {
      const events = night.events.filter((e) => friend(e.friendId));
      if (!events.length) return null;
      // It joins a hangout only if that one was still going when the stand-in started. One that
      // had already ended is a different outing, even on the same day.
      const began = Math.min(...events.map((e) => e.at));
      let h = hangout(night.id) ?? state.hangouts.find((x) => x.day === night.day && (!x.endedAt || x.endedAt >= began));
      if (!h) {
        h = { ...night, events: [], endedAt: night.endedAt ?? (night.day === dayKey(now()) ? null : now()) };
        state.hangouts.push(h);
      }
      for (const e of events) {
        const once = action(e.type)?.unique;
        if (!h.events.some((x) => x.id === e.id || (once && x.friendId === e.friendId && x.type === e.type))) h.events.push(e);
      }
      h.places = cleanPlaces([...h.places, ...night.places.map((name) => addPlace(name))]).slice(0, 8); // saved spelling
      commit();
      return h;
    },
    createHangout(day, places = []) {
      // A hangout added for another day is history, not "live".
      const names = cleanPlaces([places].flat()).slice(0, 8).map((name) => addPlace(name));
      const h = makeHangout(day, names, day !== dayKey(now()));
      commit();
      return h;
    },

    /** Saved while choosing, so it doesn't re-render the screen under the user's finger. */
    setPlaces(id, places) {
      const h = hangout(id);
      if (!h) return;
      h.places = cleanPlaces(places).slice(0, 8);
      commit({ silent: true });
    },

    endHangout(id) {
      const h = hangout(id);
      if (!h) return () => {};
      h.endedAt = now();
      h.places.forEach((name) => addPlace(name));
      commit();
      return () => {
        const target = hangout(id);
        if (target) target.endedAt = null;
        commit();
      };
    },

    deleteHangout(id) {
      const h = hangout(id);
      if (!h) return () => {};
      state.hangouts = state.hangouts.filter((x) => x.id !== id);
      commit();
      return () => {
        if (!hangout(id)) state.hangouts.push(h);
        commit();
      };
    },

    setSetting(key, value) {
      state.settings[key] = value;
      commit();
    },

    exportData: () => JSON.stringify(state, null, 2),

    importData(json) {
      const next = sanitize(JSON.parse(json));
      storage.setItem(`${KEY}:before-import`, JSON.stringify(state));
      state = next;
      commit();
    },
  };
}
