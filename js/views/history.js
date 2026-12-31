import { h, openSheet, toast } from '../dom.js';
import { avatar, fmtDay, emptyState, plural } from '../ui.js';
import { hangoutSheet } from '../sheets.js';
import { firstAndLast } from '../stats.js';
import { dayKey } from '../store.js';

function addPastSheet(ctx) {
  openSheet(() => {
    const today = dayKey(Date.now());
    const date = h('input', { type: 'date', class: 'field', max: today, value: today, required: true });
    const place = h('input', { type: 'text', class: 'field', maxlength: 40, placeholder: 'Optional' });
    return [
      h('header', { class: 'sheet-head' }, h('div', null, h('h2', null, 'Add a past hangout'), h('p', { class: 'muted' }, 'For the ones you forgot to log.'))),
      h('form', {
        class: 'stack',
        onSubmit: (e) => {
          e.preventDefault();
          if (!date.value) return;
          if (date.value > today) return toast('That date is in the future');
          const created = ctx.store.createHangout(date.value, place.value);
          hangoutSheet(ctx, created.id);
        },
      },
        h('label', { class: 'label' }, 'Date', date),
        h('label', { class: 'label' }, 'Place', place),
        h('button', { type: 'submit', class: 'btn primary' }, 'Create')),
    ];
  });
}

export function renderHistory(ctx) {
  const { store } = ctx;
  const hangouts = [...store.state.hangouts].sort((a, b) => b.day.localeCompare(a.day) || b.createdAt - a.createdAt);

  const card = (hangout, i) => {
    const ids = [...new Set(hangout.events.map((e) => e.friendId))];
    const names = (list) => list.map((id) => store.friend(id)?.name).filter(Boolean).join(', ');
    const ideas = names(hangout.events.filter((e) => e.type === 'idea').map((e) => e.friendId));
    const order = firstAndLast(hangout, 'arrived');
    return h('button', { type: 'button', class: 'card hangout', style: { '--i': Math.min(i, 10) }, onClick: () => hangoutSheet(ctx, hangout.id) },
      h('div', { class: 'date' }, h('b', null, hangout.day.slice(8).replace(/^0/, '')), h('span', null, fmtDay(hangout.day, { weekday: 'short' }))),
      h('div', { class: 'info' },
        h('b', null, hangout.place || 'Hangout'),
        h('div', { class: 'stack-avatars' }, ids.slice(0, 7).map((id) => avatar(store.friend(id), 'xs')), ids.length > 7 && h('span', { class: 'muted small' }, `+${ids.length - 7}`)),
        ideas && h('span', { class: 'muted small' }, `💡 ${ideas}`),
        order.first.length > 0 && h('span', { class: 'muted small' }, `🐦 ${names(order.first)}  ·  🐢 ${names(order.last)}`),
        !hangout.events.length && h('span', { class: 'muted small' }, 'Nothing logged yet')),
      h('span', { class: 'chev' }, '›'));
  };

  const months = new Map();
  for (const hangout of hangouts) {
    const key = fmtDay(hangout.day, { month: 'long', year: 'numeric' });
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(hangout);
  }

  let i = 0;
  return [
    h('header', { class: 'top' }, h('h1', null, 'History'), h('p', { class: 'muted' }, plural(hangouts.length, ['hangout', 'hangouts']))),
    store.activeFriends().length > 0 && h('button', { type: 'button', class: 'btn ghost wide', onClick: () => addPastSheet(ctx) }, '+ Add past hangout'),
    hangouts.length
      ? [...months].map(([month, list]) => [h('div', { class: 'section-title' }, h('h2', null, month)), list.map((x) => card(x, i++))])
      : emptyState('🗓️', 'No hangouts yet', 'Log something on the home tab and it shows up here.'),
  ];
}
