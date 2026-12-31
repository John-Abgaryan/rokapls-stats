// Lock screen logic. This keeps casual visitors out; it is not real security,
// because a static site's code can be read and bypassed by anyone technical.

// SHA-256 of "rokapls:<password>". To change the password, replace this hash.
export const PASS_HASH = '5719653a8147528afe3ec85ade3e4f800cc85216b4e1594ea56391b63400cdd1';
export const UNLOCK_KEY = 'rokapls:unlock';

export async function hashPassword(input) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`rokapls:${input}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const checkPassword = async (input) => (await hashPassword(input)) === PASS_HASH;

export const isUnlocked = (local, session) =>
  local.getItem(UNLOCK_KEY) === PASS_HASH || session.getItem(UNLOCK_KEY) === PASS_HASH;

/** "Remember me" survives closing the app; otherwise the unlock lasts for this visit only. */
export function unlock(local, session, remember) {
  if (remember) local.setItem(UNLOCK_KEY, PASS_HASH);
  else local.removeItem(UNLOCK_KEY);
  session.setItem(UNLOCK_KEY, PASS_HASH);
}

export function lock(local, session) {
  local.removeItem(UNLOCK_KEY);
  session.removeItem(UNLOCK_KEY);
}
