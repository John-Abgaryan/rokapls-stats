// The places the gang goes to, and suggestions while typing one.

export const STARTER_PLACES = ['Peponi', 'Carrefour', 'Latina', 'Stratopedo', 'Baristas'];

/** Trims, drops blanks and repeats (ignoring capitals). */
export function cleanPlaces(list) {
  const seen = new Set();
  return list.flatMap((item) => {
    const name = typeof item === 'string' ? item.trim().slice(0, 40) : '';
    if (!name || seen.has(name.toLowerCase())) return [];
    seen.add(name.toLowerCase());
    return [name];
  });
}

/** Saved places for what has been typed: ones starting with it first, then ones containing it. */
export function suggestPlaces(places, typed) {
  const query = typed.trim().toLowerCase();
  if (!query) return places.slice(0, 8);
  const starts = places.filter((p) => p.toLowerCase().startsWith(query));
  const contains = places.filter((p) => !starts.includes(p) && p.toLowerCase().includes(query));
  return [...starts, ...contains].filter((p) => p.toLowerCase() !== query).slice(0, 6);
}
