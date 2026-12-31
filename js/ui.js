// Small shared UI pieces and formatting.

import { h } from './dom.js';

export const fmtTime = (ts) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export function fmtDay(day, opts = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', opts);
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function ordinal(n) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}

export const money = (n, currency) => {
  const value = Math.round(n * 100) / 100;
  const s = value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return currency ? `${s} ${currency}` : s;
};

export function parseAmount(raw) {
  let s = String(raw).replace(/\s/g, '');
  if (!s) return null;
  s = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export const duration = (mins) => (mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`);

export const plural = (n, [one, many]) => `${n} ${n === 1 ? one : many}`;

/** A friend's picture. A plain color for now; real images can replace this later. */
export function picture(friend, size = 'md') {
  return h('span', { class: `pic ${size}`, style: { '--c': friend?.color ?? '#444444' }, 'aria-hidden': 'true' });
}

/** 1-based position of each friend in the arrival order of a hangout. */
export function arrivalRanks(hangout) {
  const ranks = new Map();
  hangout.events
    .filter((e) => e.type === 'arrived')
    .sort((a, b) => a.at - b.at)
    .forEach((e, i) => ranks.set(e.friendId, i + 1));
  return ranks;
}

export function sectionTitle(title, extra) {
  return h('div', { class: 'section-title' }, h('h2', null, title), extra);
}

export function pageTitle(title, note) {
  return h('header', { class: 'page-title' }, h('h1', null, title), note && h('p', null, note));
}

export function emptyState(title, text) {
  return h('div', { class: 'empty' }, h('h3', null, title), h('p', null, text));
}
