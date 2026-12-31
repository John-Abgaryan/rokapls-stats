// Small shared UI pieces and formatting.

import { h } from './dom.js';
import { pictureFor } from './people.js';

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

/** Everything is in euros. */
export const money = (n) => {
  const value = Math.round(n * 100) / 100;
  const cents = Number.isInteger(value) ? 0 : 2;
  return `€${value.toLocaleString('en-US', { minimumFractionDigits: cents, maximumFractionDigits: cents })}`;
};

export function parseAmount(raw) {
  let s = String(raw).replace(/[\s€]/g, '');
  if (!s) return null;
  // Euros never have three decimals, so a separator before three digits groups thousands.
  if (/^\d{1,3}([.,]\d{3})+([.,]\d{1,2})?$/.test(s)) s = s.replace(/[.,](?=\d{3})/g, '');
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export const duration = (mins) => (mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`);

export const plural = (n, [one, many]) => `${n} ${n === 1 ? one : many}`;

/** An award's number, in words. */
export function awardValue({ kind, value, unit }) {
  if (kind === 'money') return money(value);
  if (kind === 'time') return `${duration(value)} out`;
  if (kind === 'late') return value ? `${duration(value)} behind on average` : 'Always right on time';
  return plural(value, unit);
}

/** A friend's picture, or their color if there is none. */
export function picture(friend, size = 'md') {
  const src = pictureFor(friend);
  return h('span', { class: `pic ${size}`, style: { '--c': friend?.color ?? '#444444' }, 'aria-hidden': 'true' }, src && h('img', { src, alt: '' }));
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

const ICONS = {
  close: 'M6 6L18 18M18 6L6 18',
  pause: 'M8.5 5V19M15.5 5V19',
  play: 'M8 5L19 12L8 19Z',
  replay: 'M4.5 12A7.5 7.5 0 1 0 7 6.4M6.5 2.5V7H11',
  menu: 'M4 6.5H20M4 12H20M4 17.5H20',
  back: 'M15 5L8 12L15 19',
  sound: 'M3 9H7L12 5V19L7 15H3ZM15.5 9.5Q17.500 12 15.5 14.5M18.5 7Q22 12 18.5 17',
  muted: 'M3 9H7L12 5V19L7 15H3ZM16 9.5L21 14.5M21 9.5L16 14.5',
};

/** A drawn icon in the current text color. Give the button around it an aria-label. */
export function icon(name) {
  const make = (tag, attrs) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  };
  const svg = make('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' });
  svg.append(make('path', { d: ICONS[name], fill: name === 'play' ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': name === 'pause' ? 3.6 : 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return svg;
}

export function sectionTitle(title, extra) {
  return h('div', { class: 'section-title' }, h('h2', null, title), extra);
}

export function pageTitle(title, note) {
  return h('header', { class: 'page-title' }, h('h1', null, title), note && h('p', null, note));
}

const SHARED_MESSAGES = {
  loading: ['Loading', 'Getting the latest stats.'],
  error: ['Could not load', 'Check your internet, then open this again.'],
};

/** Shown on a screen with nothing to list. Visitors get a message about the published stats. */
export function noData(ctx, title, text) {
  if (ctx.admin) return emptyState(title, text);
  return emptyState(...(SHARED_MESSAGES[ctx.shared] ?? ['Nothing shared yet', 'Check back after the next hangout.']));
}

export function emptyState(title, text) {
  return h('div', { class: 'empty' }, h('h3', null, title), h('p', null, text));
}
