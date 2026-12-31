// Two passwords open the app: one for visitors (read only) and one for the admin.
// Each one unlocks the same data key, which scrambles the published stats.
// This keeps casual people out, but it is not strong security: the code is public
// and the passwords are short. Changing what visitors see additionally needs the
// GitHub key, which only the admin's phone holds (see sync.js).

export const SESSION_KEY = 'rokapls:unlock';
const ITERATIONS = 200000;

// Made with tools/make-keys.mjs
export const VAULT = {
  "admin": {
    "salt": "Rrmtdcuj2w0NkOzT8gUJXQ==",
    "iv": "hGwTtENnd0lGAPi2",
    "data": "sA4sZQsV2R7AoJxuBI3I+j5kYJ0Nd8C+FhsuhiLH6qcwOgPuJpEFhKysr0icAIeC"
  },
  "visitor": {
    "salt": "1LbHFVLwKn0wJOaX92W1HQ==",
    "iv": "Dg6q7/+osBFEhwMD",
    "data": "d1hS6GGpMZHGfAsP3h0lG+5mA1DwEUb5RK+u1OOAuLTITrVczJ1cgRdZPDWI8Mz+"
  }
};

export const toBase64 = (bytes) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};
export const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function passwordKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Locks the data key with a password. */
export async function sealKey(password, rawKey) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await passwordKey(password, salt), rawKey);
  return { salt: toBase64(salt), iv: toBase64(iv), data: toBase64(new Uint8Array(data)) };
}

/** Returns { role, key } for a right password, otherwise null. */
export async function openVault(password, vault = VAULT) {
  for (const [role, box] of Object.entries(vault)) {
    try {
      const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(box.iv) }, await passwordKey(password, fromBase64(box.salt)), fromBase64(box.data));
      return { role, key: toBase64(new Uint8Array(raw)) };
    } catch {
      // Not this role's password.
    }
  }
  return null;
}

/** What the gallery server checks. Unlike VAULT, nothing derived this way is public. */
export async function galleryToken(password) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const salt = new TextEncoder().encode('rokapls:gallery:v1');
  return toBase64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, base, 256)));
}

/** A vault for new passwords with the same data key, so published stats stay readable. */
export async function rotateVault(vault, currentAdmin, newAdmin, newVisitor = null) {
  const opened = await openVault(currentAdmin, vault);
  if (opened?.role !== 'admin') return null;
  const key = fromBase64(opened.key);
  return { admin: await sealKey(newAdmin, key), visitor: newVisitor ? await sealKey(newVisitor, key) : vault.visitor };
}

const dataKey = (key) => crypto.subtle.importKey('raw', fromBase64(key), 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function seal(text, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await dataKey(key), new TextEncoder().encode(text));
  const out = new Uint8Array(12 + data.byteLength);
  out.set(iv);
  out.set(new Uint8Array(data), 12);
  return out;
}

export async function unseal(bytes, key) {
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, await dataKey(key), bytes.subarray(12));
  return new TextDecoder().decode(data);
}

export function readSession(local, session) {
  for (const storage of [session, local]) {
    try {
      const value = JSON.parse(storage.getItem(SESSION_KEY));
      if ((value?.role === 'admin' || value?.role === 'visitor') && typeof value.key === 'string' && typeof value.token === 'string') return value;
    } catch {
      // Ignore unreadable values and ask for the password again.
    }
  }
  return null;
}

/** "Remember me" survives closing the app; otherwise the unlock lasts for this visit only. */
export function saveSession(local, session, value, remember) {
  if (remember) local.setItem(SESSION_KEY, JSON.stringify(value));
  else local.removeItem(SESSION_KEY);
  session.setItem(SESSION_KEY, JSON.stringify(value));
}

export function clearSession(local, session) {
  local.removeItem(SESSION_KEY);
  session.removeItem(SESSION_KEY);
}
