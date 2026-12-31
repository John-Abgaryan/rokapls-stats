// Calendar arithmetic. No DOM, so it can be tested.

const pad = (n) => String(n).padStart(2, '0');

/** The day keys of a month (0-11), in weeks starting Monday, with null for the blank cells. */
export function monthGrid(year, month) {
  const blank = (new Date(year, month, 1).getDay() + 6) % 7;
  const length = new Date(year, month + 1, 0).getDate();
  const cells = [...Array(blank).fill(null), ...Array.from({ length }, (_, i) => `${year}-${pad(month + 1)}-${pad(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  return cells;
}

/** "2026-12" moved by a number of months. */
export function shiftMonth(key, by) {
  const [year, month] = key.split('-').map(Number);
  const date = new Date(year, month - 1 + by, 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

export const birthdaysOn = (friends, day) => friends.filter((f) => !f.archived && f.birthday === day.slice(5));
