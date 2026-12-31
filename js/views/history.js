import { h, openSheet, toast } from '../dom.js';
import { picture, fmtDay, noData, pageTitle, sectionTitle, plural, icon } from '../ui.js';
import { hangoutSheet, spotTags } from '../sheets.js';
import { tagInput } from '../tag-input.js';
import { searchHangouts, plain } from '../search.js';
import { voiceDays, loadVoices, watchVoices } from '../voice.js';
import { firstAndLast } from '../stats.js';
import { dayKey } from '../store.js';
import { monthName } from '../month.js';

function addPastSheet(ctx) {
  openSheet(() => {
    const today = dayKey(Date.now());
    const date = h('input', { type: 'date', class: 'field', max: today, value: today, required: true });
    const spots = spotTags(ctx, { placeholder: 'Προαιρετικό' });
    return [
      h('header', { class: 'sheet-head' }, h('div', null, h('h2', null, 'Παλιά έξοδος'))),
      h('form', {
        class: 'stack',
        onSubmit: (e) => {
          e.preventDefault();
          if (!date.value) return;
          if (date.value > today) return toast('Αυτή η ημερομηνία είναι στο μέλλον');
          spots.commit();
          const created = ctx.store.createHangout(date.value, spots.tags().map((t) => t.label));
          hangoutSheet(ctx, created.id);
        },
      },
        h('label', { class: 'label' }, 'Ημερομηνία', date),
        h('div', { class: 'label' }, 'Στέκια', spots.box),
        spots.list,
        h('button', { type: 'submit', class: 'btn primary' }, 'Create')),
    ];
  });
}

let filters = []; // the search stays while moving between tabs
let typed = '';

/** What can be picked in the search box: friends, spots and things people did. */
function searchOptions(ctx, hangouts) {
  const { store } = ctx;
  const used = new Set(hangouts.flatMap((x) => x.events.map((e) => e.friendId)));
  const members = store.state.friends.filter((f) => used.has(f.id))
    .map((f) => ({ key: `member:${f.id}`, kind: 'member', id: f.id, label: f.name, icon: () => picture(f, 'dot') }));
  const spots = [...new Map(hangouts.flatMap((x) => x.places).map((p) => [p.toLowerCase(), p])).values()]
    .map((p) => ({ key: `spot:${p.toLowerCase()}`, kind: 'spot', label: p }));
  const done = new Set(hangouts.flatMap((x) => x.events.map((e) => e.type)));
  const actions = store.actions().filter((a) => done.has(a.id) && a.id !== 'arrived' && a.id !== 'left')
    .map((a) => ({ key: `action:${a.id}`, kind: 'action', id: a.id, label: a.label }));
  const days = voiceDays();
  const voice = hangouts.some((x) => days.has(x.day))
    ? [{ key: 'voice', kind: 'voice', label: 'Φωνητικό', words: 'φωνητικά voice note', icon: () => icon('mic') }]
    : [];

  return [...voice, ...members, ...spots, ...actions];
}

export function renderHistory(ctx) {
  const { store } = ctx;
  const hangouts = [...store.state.hangouts].sort((a, b) => b.day.localeCompare(a.day) || b.createdAt - a.createdAt);

  let spoken = voiceDays(); // days with a voice note

  const card = (hangout, i) => {
    const ids = [...new Set(hangout.events.map((e) => e.friendId))];
    const names = (list) => [...new Set(list)].map((id) => store.friend(id)?.name).filter(Boolean).join(', ');
    const ideas = names(hangout.events.filter((e) => e.type === 'idea').map((e) => e.friendId));
    const order = firstAndLast(hangout, 'arrived');
    return h('button', { type: 'button', class: 'hangout', style: { '--i': Math.min(i, 10) }, onClick: () => hangoutSheet(ctx, hangout.id) },
      h('span', { class: 'date' }, h('b', null, hangout.day.slice(8).replace(/^0/, '')), h('small', null, fmtDay(hangout.day, { weekday: 'short' }))),
      h('span', { class: 'info' },
        h('b', null, hangout.places.join(' + ') || 'Έξοδος'),
        ids.length
          ? h('span', { class: 'dots' }, ids.map((id) => picture(store.friend(id), 'dot')))
          : h('span', { class: 'muted' }, 'Τίποτα ακόμα'),
        ids.length > 0 && h('span', { class: 'muted' }, names(ids)),
        spoken.has(hangout.day) && h('span', { class: 'has-voice' }, icon('mic'), 'Φωνητικό'),
        ideas && h('span', null, h('em', null, 'Ιδέα '), ideas),
        order.first.length > 0 && h('span', null, h('em', null, 'Πρώτος '), names(order.first), h('em', null, ' Τελευταίος '), names(order.last))));
  };

  const results = h('div', { class: 'results' });
  const showResults = () => {
    spoken = voiceDays();
    const found = searchHangouts(hangouts, typed ? [...filters, { kind: 'text', label: typed }] : filters, {
      friendName: (id) => store.friend(id)?.name ?? '',
      actionLabel: (id) => store.action(id)?.label ?? '',
      hasVoice: (x) => spoken.has(x.day),
    });
    const months = new Map();
    for (const hangout of found) {
      const key = `${monthName(hangout.day.slice(0, 7))} ${hangout.day.slice(0, 4)}`;
      if (!months.has(key)) months.set(key, []);
      months.get(key).push(hangout);
    }
    let i = 0;
    const searching = filters.length > 0 || typed;
    results.replaceChildren(...[
      searching && h('p', { class: 'muted' }, found.length ? plural(found.length, ['αποτέλεσμα', 'αποτελέσματα']) : 'Δεν βρέθηκε τίποτα.'),
      [...months].map(([month, list]) => h('section', null, sectionTitle(month), list.map((x) => card(x, i++)))),
    ].flat().filter(Boolean));
  };

  const options = () => searchOptions(ctx, hangouts); // voice notes can arrive after the screen is drawn
  typed = '';
  const search = tagInput({
    tags: filters.filter((f) => f.kind === 'text' || f.kind === 'voice' || options().some((o) => o.key === f.key)),
    placeholder: 'Ψάξε: όνομα, στέκι, paid…',
    label: 'Search hangouts',
    options: (query, chosen) => options()
      .filter((o) => !chosen.some((t) => t.key === o.key) && plain(`${o.label} ${o.words ?? ''}`).includes(plain(query)))
      .slice(0, 20),
    toTag: (text) => options().find((o) => plain(o.label) === plain(text)) ?? { key: `text:${text.toLowerCase()}`, kind: 'text', label: text },
    onChange: (tags) => {
      filters = tags;
      showResults();
    },
    onType: (text) => {
      typed = text;
      showResults();
    },
  });
  filters = search.tags();
  showResults();

  const daysNow = () => [...voiceDays()].sort().join();
  let drawn = daysNow();
  watchVoices(results, () => {
    if (daysNow() === drawn) return; // nothing new, so don't redraw under the user
    drawn = daysNow();
    showResults();
  });
  loadVoices(ctx);

  return [
    pageTitle('History', plural(hangouts.length, ['έξοδος', 'έξοδοι'])),
    hangouts.length > 0 && h('div', { class: 'search' }, search.box, search.list),
    ctx.admin && store.activeFriends().length > 0 && h('button', { type: 'button', class: 'btn outline wide add-past', onClick: () => addPastSheet(ctx) }, 'Add past hangout'),
    hangouts.length ? results : noData(ctx, 'Καμία έξοδος ακόμα'),
  ];
}
