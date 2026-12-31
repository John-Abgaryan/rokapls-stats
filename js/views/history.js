import { h, openSheet, toast } from '../dom.js';
import { picture, fmtDay, noData, pageTitle, sectionTitle, plural } from '../ui.js';
import { hangoutSheet, placeField } from '../sheets.js';
import { firstAndLast } from '../stats.js';
import { dayKey } from '../store.js';

function addPastSheet(ctx) {
  openSheet(() => {
    const today = dayKey(Date.now());
    const date = h('input', { type: 'date', class: 'field', max: today, value: today, required: true });
    const [place, suggestions] = placeField(ctx, { class: 'field', placeholder: 'Optional' });
    return [
      h('header', { class: 'sheet-head' }, h('div', null, h('h2', null, 'Past hangout'), h('p', null, 'For the ones you forgot to log.'))),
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
        suggestions,
        h('button', { type: 'submit', class: 'btn primary' }, 'Create')),
    ];
  });
}

export function renderHistory(ctx) {
  const { store } = ctx;
  const hangouts = [...store.state.hangouts].sort((a, b) => b.day.localeCompare(a.day) || b.createdAt - a.createdAt);

  const card = (hangout, i) => {
    const ids = [...new Set(hangout.events.map((e) => e.friendId))];
    const names = (list) => [...new Set(list)].map((id) => store.friend(id)?.name).filter(Boolean).join(', ');
    const ideas = names(hangout.events.filter((e) => e.type === 'idea').map((e) => e.friendId));
    const order = firstAndLast(hangout, 'arrived');
    return h('button', { type: 'button', class: 'hangout', style: { '--i': Math.min(i, 10) }, onClick: () => hangoutSheet(ctx, hangout.id) },
      h('span', { class: 'date' }, h('b', null, hangout.day.slice(8).replace(/^0/, '')), h('small', null, fmtDay(hangout.day, { weekday: 'short' }))),
      h('span', { class: 'info' },
        h('b', null, hangout.place || 'Hangout'),
        ids.length
          ? h('span', { class: 'dots' }, ids.map((id) => picture(store.friend(id), 'dot')))
          : h('span', { class: 'muted' }, 'Nothing logged yet'),
        ids.length > 0 && h('span', { class: 'muted' }, names(ids)),
        ideas && h('span', null, h('em', null, 'Idea '), ideas),
        order.first.length > 0 && h('span', null, h('em', null, 'First '), names(order.first), h('em', null, ' Last '), names(order.last))));
  };

  const months = new Map();
  for (const hangout of hangouts) {
    const key = fmtDay(hangout.day, { month: 'long', year: 'numeric' });
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(hangout);
  }

  let i = 0;
  return [
    pageTitle('History', plural(hangouts.length, ['hangout', 'hangouts'])),
    ctx.admin && store.activeFriends().length > 0 && h('button', { type: 'button', class: 'btn outline wide add-past', onClick: () => addPastSheet(ctx) }, 'Add past hangout'),
    hangouts.length
      ? [...months].map(([month, list]) => h('section', null, sectionTitle(month), list.map((x) => card(x, i++))))
      : noData(ctx, 'No hangouts yet', 'Log something on the first tab and it shows up here.'),
  ];
}
