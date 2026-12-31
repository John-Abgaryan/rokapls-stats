// The crew's pictures. They live on the gallery server, behind the password, never in the
// public code. A copy is kept on the device so they show without internet.

const CACHE = 'rokapls:people';
const IMPORTED = 'rokapls:people-imported';

function read(key, storage = globalThis.localStorage) {
  try {
    return JSON.parse(storage.getItem(key)) ?? [];
  } catch {
    return [];
  }
}

const valid = (p) => /^[\w-]{1,64}$/.test(p?.key) && typeof p.name === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(p.picture);

let people = read(CACHE).filter(valid);

export function setPeople(list, storage = globalThis.localStorage) {
  people = (Array.isArray(list) ? list : []).filter(valid);
  try {
    storage.setItem(CACHE, JSON.stringify(people));
  } catch {
    // Storage is full: the pictures still show until the app closes.
  }
}

export function forgetPeople(storage = globalThis.localStorage) {
  people = [];
  storage.removeItem(CACHE);
}

export function personFor(friend) {
  if (!friend) return null;
  return people.find((p) => p.key === friend.avatar)
    ?? people.find((p) => p.name.toLowerCase() === friend.name?.toLowerCase())
    ?? null;
}

export const pictureFor = (friend) => personFor(friend)?.picture ?? null;

/** Adds the listed crew to the admin's log, once each, so someone removed later stays removed. */
export function importPeople(store, storage = globalThis.localStorage) {
  const done = new Set(read(IMPORTED, storage));
  let imported = 0;
  for (const person of [...people].sort((a, b) => Number(!!b.admin) - Number(!!a.admin))) {
    if (done.has(person.key)) continue;
    const friend = store.state.friends.find((f) => f.name.toLowerCase() === person.name.toLowerCase()) ?? store.addFriend(person.name);
    if (friend) {
      store.updateFriend(friend.id, { avatar: person.key });
      imported += 1;
    }
    done.add(person.key);
  }
  storage.setItem(IMPORTED, JSON.stringify([...done]));
  return imported;
}
