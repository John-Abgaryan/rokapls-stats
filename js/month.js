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

// Wrapped is only open around the turn of a month: its last days and the first days after it.
export const WRAP_DAYS_BEFORE = 3;
export const WRAP_DAYS_AFTER = 3;

const monthLength = (year, month) => new Date(year, month, 0).getDate();

/** The month ("YYYY-MM") whose Wrapped is open on this day, or null. December also opens the year. */
export function openWrapMonth(day) {
  const [year, month, date] = day.split('-').map(Number);
  if (date > monthLength(year, month) - WRAP_DAYS_BEFORE) return day.slice(0, 7);
  return date <= WRAP_DAYS_AFTER ? shiftMonth(day.slice(0, 7), -1) : null;
}

/** While Wrapped is closed: the day it next opens. */
export function nextWrapOpening(day) {
  const [year, month] = day.split('-').map(Number);
  return `${day.slice(0, 7)}-${pad(monthLength(year, month) - WRAP_DAYS_BEFORE + 1)}`;
}

// Spelled out: some browsers give "Δεκεμβρίου" (of December) where the month's own name is wanted.
const MONTH_NAMES = ['Ιανουάριος', 'Φεβρουάριος', 'Μάρτιος', 'Απρίλιος', 'Μάιος', 'Ιούνιος', 'Ιούλιος', 'Αύγουστος', 'Σεπτέμβριος', 'Οκτώβριος', 'Νοέμβριος', 'Δεκέμβριος'];
export const monthName = (key) => MONTH_NAMES[Number(key.slice(5, 7)) - 1];
