import { h, openSheet, countUp } from '../dom.js';
import { picture, money, duration, awardValue, noData, pageTitle, sectionTitle, fmtDay, icon, WEEKDAYS } from '../ui.js';
import { openWrapMonth, nextWrapOpening, monthName } from '../month.js';
import { dayKey } from '../store.js';
import { computeStats, yearsWithData, monthsWithData } from '../stats.js';
import { personFor } from '../people.js';
import { openWrapped } from './wrapped.js';
import { demoWrapped } from './wrapped-demo.js';
import { loadPhotos } from '../photos.js';
import { loadMusic } from '../music.js';

let mode = 'month'; // 'month', 'year' or 'all'
const chosen = { month: null, year: null };
let metric = 'attended';

const METRICS = [
  { id: 'attended', label: 'Attended', get: (p) => p.attended },
  { id: 'firstIn', label: 'First', get: (p) => p.firstIn },
  { id: 'lastIn', label: 'Last', get: (p) => p.lastIn },
  { id: 'ideas', label: 'Ideas', get: (p) => p.ideas },
  { id: 'paid', label: 'Paid', get: (p) => p.paidTotal },
];

function friendStats(ctx, p, stats) {
  openSheet(() => {
    const cell = (value, label) => h('div', { class: 'number' }, h('b', null, value), h('span', null, label));
    const custom = Object.entries(p.custom).map(([id, n]) => cell(String(n), ctx.store.action(id)?.label ?? 'Other'));
    const titles = stats.awards.filter((a) => a.ids.includes(p.id)).map((a) => a.title);
    return [
      h('header', { class: 'sheet-head' }, picture(p, 'lg'), h('div', null, h('h2', null, p.name), h('p', null, `${personFor(p)?.admin ? 'Admin. ' : ''}Showed up to ${Math.round(p.rate * 100)}% of hangouts`))),
      titles.length > 0 && h('p', { class: 'titles' }, titles.join(' / ')),
      h('div', { class: 'numbers small-numbers' },
        cell(String(p.attended), 'Hangouts'),
        cell(String(p.ideas), 'Ideas'),
        cell(String(p.firstIn), 'Arrived first'),
        cell(String(p.lastIn), 'Arrived last'),
        cell(String(p.firstOut), 'Left first'),
        cell(String(p.lastOut), 'Left last'),
        cell(String(p.payments), 'Times paid'),
        cell(money(p.paidTotal), 'Total paid'),
        cell(p.avgLate === null ? '–' : `+${duration(p.avgLate)}`, 'Avg. after first'),
        cell(p.avgStay === null ? '–' : duration(p.avgStay), 'Avg. stay'),
        custom),
    ];
  });
}

/** Add ?preview to the address to look at Wrapped on any day, filled with made-up numbers. */
function previewButton(ctx) {
  if (!new URLSearchParams(location.search).has('preview')) return null;
  loadMusic(ctx);
  return h('button', {
    type: 'button',
    class: 'btn outline wide',
    onClick: () => openWrapped(ctx, demoWrapped(ctx.store.state.friends)),
  }, 'Preview Wrapped');
}

/** The Wrapped cards that can be played today, or a note on when the next one opens. */
function wrappedCards(ctx) {
  const today = dayKey(Date.now());
  const month = openWrapMonth(today);
  const closed = (text) => h('div', { class: 'wrapped-locked' }, h('b', null, 'Wrapped'), h('p', null, text));
  if (!month) {
    const opens = nextWrapOpening(today);
    return closed(`Locked. ${monthName(opens.slice(0, 7))}’s opens on ${fmtDay(opens, { day: 'numeric', month: 'long' })}.`);
  }
  const periods = [[month, monthName(month)]];
  if (month.endsWith('-12')) periods.push([Number(month.slice(0, 4)), month.slice(0, 4)]);
  const cards = periods.flatMap(([period, label]) => {
    const stats = computeStats(ctx.store.state, period);
    if (!stats.hangoutCount) return [];
    return [h('button', { type: 'button', class: 'wrapped-hero', onClick: () => openWrapped(ctx, { state: ctx.store.state, period, label }) },
      h('small', null, `RokaPls ${label}`),
      h('b', null, 'Wrapped'),
      h('span', { role: 'img', 'aria-label': 'Play' }, icon('play')))];
  });
  if (cards.length) {
    loadPhotos(ctx); // so the photo slide and the song are ready when Play is tapped
    loadMusic(ctx);
  }
  return cards.length ? h('div', { class: 'stack' }, cards) : closed(`Nothing to wrap for ${monthName(month)} yet.`);
}

/** How many awards show on the page itself. The rest are behind "Show all". */
const AWARDS_SHOWN = 4;

const awardList = (store, awards) => h('div', { class: 'awards' }, awards.map((a, i) => {
  const winners = a.ids.map((id) => store.friend(id)).filter(Boolean);
  return h('div', { class: 'award', style: { '--i': Math.min(i, 8) } },
    h('small', null, a.title),
    h('div', { class: 'winners' }, winners.map((f) => h('span', null, picture(f, 'sm'), h('b', null, f.name)))),
    h('span', { class: 'value' }, awardValue(a)));
}));

function allAwards(ctx, awards, period) {
  openSheet((sheet) => [
    h('header', { class: 'sheet-head' },
      h('div', { class: 'grow' }, h('h2', null, 'All awards'), h('p', null, period)),
      h('button', { type: 'button', class: 'sheet-close', 'aria-label': 'Close', onClick: () => sheet.close() }, icon('close'))),
    awardList(ctx.store, awards),
  ]);
}

const MODES = [['month', 'Month'], ['year', 'Year'], ['all', 'All time']];

/** Month, Year or All time, with arrows to step through the ones that have hangouts. */
function periodPicker(ctx, list, label) {
  const at = list.indexOf(chosen[mode]);
  const arrow = (name, text, to) => h('button', {
    type: 'button',
    class: 'btn outline',
    'aria-label': text,
    disabled: to < 0 || to >= list.length,
    onClick: () => {
      chosen[mode] = list[to];
      ctx.refresh(false);
    },
  }, icon(name));
  return h('div', { class: 'period' },
    h('div', { class: 'segmented' }, MODES.map(([id, text]) => h('button', {
      type: 'button',
      class: mode === id ? 'on' : '',
      onClick: () => {
        mode = id;
        ctx.refresh(true);
      },
    }, text))),
    mode !== 'all' && h('div', { class: 'month-nav' },
      arrow('back', `Previous ${mode}`, at - 1),
      h('h2', { class: 'period-name' }, label),
      arrow('forward', `Next ${mode}`, at + 1)));
}

export function renderStats(ctx) {
  const { store } = ctx;
  const years = yearsWithData(store.state);
  const header = pageTitle('Stats');
  if (!years.length) return [header, previewButton(ctx), noData(ctx, 'No stats yet', 'Log your first hangout and the numbers appear here.')];

  // Oldest first, so the left arrow goes back in time. Starts on the newest.
  const list = mode === 'month' ? monthsWithData(store.state) : mode === 'year' ? [...years].reverse() : [];
  if (list.length && !list.includes(chosen[mode])) chosen[mode] = list[list.length - 1];
  const period = mode === 'all' ? null : chosen[mode];
  const label = mode === 'month' ? `${monthName(period)} ${period.slice(0, 4)}` : String(period ?? 'All time');
  const stats = computeStats(store.state, period);
  const number = (value, text, format) => h('div', { class: 'number' }, countUp(h('b'), value, format), h('span', null, text));

  const board = h('div', { class: 'board' });
  const drawBoard = () => {
    // Rank payments by money when amounts were entered, otherwise by how often.
    const byMoney = metric === 'paid' && stats.totalPaid > 0;
    const get = metric === 'paid' && !byMoney ? (p) => p.payments : METRICS.find((m) => m.id === metric).get;
    const sorted = [...stats.friends].sort((a, b) => get(b) - get(a) || a.name.localeCompare(b.name));
    const max = Math.max(1, ...sorted.map(get));
    const show = (p) => (byMoney ? money(get(p)) : String(get(p)));
    board.replaceChildren(
      h('div', { class: 'segmented' }, METRICS.map((m) => h('button', {
        type: 'button',
        class: m.id === metric ? 'on' : '',
        onClick: () => {
          metric = m.id;
          drawBoard();
        },
      }, m.label))),
      ...sorted.map((p, i) => h('button', { type: 'button', class: 'rank', style: { '--c': p.color, '--i': i }, onClick: () => friendStats(ctx, p, stats) },
        h('span', { class: 'pos' }, String(i + 1).padStart(2, '0')),
        picture(p, 'sm'),
        h('span', { class: 'rank-main' },
          h('span', { class: 'rank-top' }, h('b', null, p.name), h('span', null, show(p))),
          h('span', { class: 'bar' }, h('i', { style: { '--w': `${(get(p) / max) * 100}%` } }))))),
    );
  };
  drawBoard();

  return [
    header,
    periodPicker(ctx, list, label),
    h('div', { class: 'numbers' },
      number(stats.hangoutCount, stats.hangoutCount === 1 ? 'hangout' : 'hangouts'),
      number(stats.weekStreak, 'week streak (best)'),
      stats.totalPaid > 0 ? number(stats.totalPaid, 'paid in total', (n) => money(n === stats.totalPaid ? n : Math.round(n))) : number(stats.paymentsCount, 'payments'),
      h('div', { class: 'number' }, h('b', null, stats.topWeekday === null ? '–' : WEEKDAYS[stats.topWeekday].slice(0, 3)), h('span', null, 'favourite day'))),
    stats.topPlace && h('p', { class: 'spot-line' }, h('span', null, 'Favourite spot'), h('b', null, `${stats.topPlace.place} · ${stats.topPlace.count}×`)),
    previewButton(ctx),
    wrappedCards(ctx),
    stats.awards.length > 0 && h('section', { class: 'block' },
      sectionTitle('Awards'),
      awardList(store, stats.awards.slice(0, AWARDS_SHOWN)),
      stats.awards.length > AWARDS_SHOWN && h('button', { type: 'button', class: 'btn outline wide show-all', onClick: () => allAwards(ctx, stats.awards, label) }, 'Show all')),
    h('section', { class: 'block' }, sectionTitle('Leaderboard', h('span', null, 'tap for details')), board),
  ];
}
