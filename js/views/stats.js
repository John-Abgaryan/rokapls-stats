import { h, openSheet, countUp } from '../dom.js';
import { avatar, money, duration, plural, emptyState, sectionTitle, WEEKDAYS } from '../ui.js';
import { computeStats, yearsWithData } from '../stats.js';
import { openWrapped } from './wrapped.js';

let year; // undefined = not chosen yet, null = all time
let metric = 'attended';

const METRICS = [
  { id: 'attended', label: 'Attended', get: (p) => p.attended },
  { id: 'firstIn', label: 'First', get: (p) => p.firstIn },
  { id: 'lastIn', label: 'Last', get: (p) => p.lastIn },
  { id: 'ideas', label: 'Ideas', get: (p) => p.ideas },
  { id: 'paid', label: 'Paid', get: (p) => p.paidTotal },
];

function friendStats(ctx, p, stats) {
  const currency = ctx.store.state.settings.currency;
  openSheet(() => {
    const cell = (value, label) => h('div', { class: 'cell' }, h('b', null, value), h('span', null, label));
    const custom = Object.entries(p.custom).map(([id, n]) => {
      const a = ctx.store.action(id);
      return cell(String(n), `${a?.emoji ?? '⭐'} ${a?.label ?? 'Other'}`);
    });
    return [
      h('header', { class: 'sheet-head' }, avatar(p, 'lg'), h('div', null, h('h2', null, p.name), h('p', { class: 'muted' }, `Showed up to ${Math.round(p.rate * 100)}% of hangouts`))),
      h('div', { class: 'awards-mini' }, stats.awards.filter((a) => a.ids.includes(p.id)).map((a) => h('span', { class: 'pill' }, `${a.emoji} ${a.title}`))),
      h('div', { class: 'cells' },
        cell(String(p.attended), 'Hangouts'),
        cell(String(p.ideas), '💡 Ideas'),
        cell(String(p.firstIn), '🐦 Arrived first'),
        cell(String(p.lastIn), '🐢 Arrived last'),
        cell(String(p.firstOut), '💨 Left first'),
        cell(String(p.lastOut), '🦉 Left last'),
        cell(String(p.payments), '💸 Times paid'),
        cell(money(p.paidTotal, currency), 'Total paid'),
        cell(p.avgLate === null ? '–' : `+${duration(p.avgLate)}`, 'Avg. after first'),
        cell(p.avgStay === null ? '–' : duration(p.avgStay), 'Avg. stay'),
        custom),
    ];
  });
}

export function renderStats(ctx) {
  const { store } = ctx;
  const years = yearsWithData(store.state);
  if (year === undefined) year = years[0] ?? null;
  if (year !== null && !years.includes(year)) year = years[0] ?? null;

  const header = h('header', { class: 'top' }, h('h1', null, 'Stats'));
  if (!years.length) return [header, emptyState('📊', 'No stats yet', 'Log your first hangout and the numbers appear here.')];

  const stats = computeStats(store.state, year);
  const currency = store.state.settings.currency;
  const label = year ?? 'All time';

  const yearChips = h('div', { class: 'chips' }, [...years, null].map((y) => h('button', {
    type: 'button',
    class: `chip${year === y ? ' on' : ''}`,
    onClick: () => {
      year = y;
      ctx.refresh(true);
    },
  }, y ?? 'All time')));

  const big = (value, text, format) => h('div', { class: 'card big-stat' }, countUp(h('b'), value, format), h('span', null, text));

  const board = h('div', { class: 'card board' });
  const drawBoard = () => {
    // Rank payments by money when amounts were entered, otherwise by how often.
    const byMoney = metric === 'paid' && stats.totalPaid > 0;
    const get = metric === 'paid' && !byMoney ? (p) => p.payments : METRICS.find((m) => m.id === metric).get;
    const sorted = [...stats.friends].sort((a, b) => get(b) - get(a) || a.name.localeCompare(b.name));
    const max = Math.max(1, ...sorted.map(get));
    const show = (p) => (byMoney ? money(get(p), currency) : String(get(p)));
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
        avatar(p, 'sm'),
        h('span', { class: 'rank-main' },
          h('span', { class: 'rank-top' }, h('b', null, p.name), h('span', null, show(p))),
          h('span', { class: 'bar' }, h('i', { style: { '--w': `${(get(p) / max) * 100}%` } }))))),
    );
  };
  drawBoard();

  return [
    header,
    yearChips,
    h('button', { type: 'button', class: 'wrapped-hero', onClick: () => openWrapped(ctx, stats, label) },
      h('span', null, h('b', null, `RokaPls Wrapped`), h('small', null, `${label} · tap to play`)),
      h('span', { class: 'play' }, '▶')),
    h('div', { class: 'big-grid' },
      big(stats.hangoutCount, stats.hangoutCount === 1 ? 'hangout' : 'hangouts'),
      big(stats.weekStreak, 'week streak (best)'),
      stats.totalPaid > 0 ? big(stats.totalPaid, 'paid in total', (n) => money(Math.round(n), currency)) : big(stats.paymentsCount, 'payments'),
      h('div', { class: 'card big-stat' }, h('b', { class: 'word' }, stats.topWeekday === null ? '–' : WEEKDAYS[stats.topWeekday]), h('span', null, 'favourite day'))),
    stats.topPlace && h('div', { class: 'card line' }, h('span', null, '📌 Favourite spot'), h('b', null, `${stats.topPlace.place} · ${stats.topPlace.count}×`)),
    stats.awards.length > 0 && [
      sectionTitle('Awards'),
      h('div', { class: 'awards' }, stats.awards.map((a, i) => {
        const winners = a.ids.map((id) => store.friend(id)).filter(Boolean);
        return h('div', { class: 'card award', style: { '--i': Math.min(i, 8) } },
          h('span', { class: 'award-emoji' }, a.emoji),
          h('small', null, a.title),
          h('b', null, winners.map((f) => f.name).join(' & ')),
          h('span', { class: 'muted small' }, a.unit ? plural(a.value, a.unit) : money(a.value, currency)));
      })),
    ],
    sectionTitle('Leaderboard', h('span', { class: 'muted small' }, 'tap for details')),
    board,
  ];
}
