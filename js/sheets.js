// Bottom sheets: log something for a friend, edit an entry, view a hangout.

import { h, openSheet, closeSheet, toast, confirmButton } from './dom.js';
import { picture, fmtTime, fmtDay, money, parseAmount, ordinal, plural, arrivalRanks, sectionTitle } from './ui.js';
import { dayKey, timeOnDay } from './store.js';
import { suggestPlaces } from './places.js';
import { tagInput } from './tag-input.js';
import { voiceSection } from './voice.js';

const sheetHead = (friend, title, note) =>
  h('header', { class: 'sheet-head' },
    friend && picture(friend, 'lg'),
    h('div', null, h('h2', null, title), note && h('p', null, note)));

/**
 * The main flow: tap a friend, tap what happened.
 * With no hangoutId it logs to tonight's hangout.
 */
export function friendSheet(ctx, friendId, hangoutId, back) {
  const { store } = ctx;
  const given = hangoutId ? store.hangout(hangoutId) : null;
  // "Past" hangouts have no meaningful "now", so the time is picked directly.
  const past = !!given && !(given.day === dayKey(Date.now()) && !given.endedAt);
  let offset = 0; // minutes ago, or null when a custom time is chosen
  let custom = past
    ? fmtTime(given.events.length ? Math.max(...given.events.map((e) => e.at)) : timeOnDay(given.day, '20:00'))
    : '';
  if (past) offset = null;
  let payMode = false;

  openSheet((sheet) => {
    const friend = store.friend(friendId);
    const hangout = hangoutId ? store.hangout(hangoutId) : store.activeHangout();
    const mine = (type) => hangout?.events.find((e) => e.friendId === friendId && e.type === type);
    const rank = hangout ? arrivalRanks(hangout).get(friendId) : null;

    const chosenTime = () => {
      if (offset !== null) return Date.now() - offset * 60000;
      return timeOnDay(hangout?.day ?? dayKey(Date.now()), custom || fmtTime(Date.now()));
    };

    const log = (action, amount) => {
      const result = store.logEvent({ friendId, type: action.id, at: chosenTime(), amount, hangoutId });
      if (result.duplicate) {
        eventSheet(ctx, result.hangout.id, result.event.id, back);
        return;
      }
      if (back) back();
      else closeSheet();
      ctx.flash(friendId); // after closing, because closing redraws the screen
      const place = action.id === 'arrived' ? arrivalRanks(result.hangout).get(friendId) : null;
      toast(`${friend.name} · ${action.label}${place ? ` (${ordinal(place)})` : ''}`, 'Undo', () => {
        result.undo();
        back?.();
      });
    };

    const header = sheetHead(friend, friend.name,
      past ? fmtDay(given.day) : rank ? `Ήρθε ${ordinal(rank)} απόψε` : hangout ? 'Δεν έχει έρθει ακόμα' : null);

    const chip = (label, value) => h('button', {
      type: 'button',
      class: `chip${offset === value ? ' on' : ''}`,
      onClick: () => {
        offset = value;
        sheet.refresh();
      },
    }, label);

    const timeInput = h('input', {
      type: 'time',
      class: `time${offset === null ? ' on' : ''}`,
      'aria-label': 'Exact time',
      value: offset === null ? custom : fmtTime(chosenTime()),
      onInput: (e) => {
        custom = e.target.value;
        offset = null;
        e.target.classList.add('on');
        e.target.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.remove('on'));
      },
    });

    const times = h('div', { class: `times${past ? ' past' : ''}` },
      !past && [chip('Now', 0), chip('−5m', 5), chip('−15m', 15), chip('−30m', 30)],
      past && h('span', null, 'Ώρα'),
      timeInput,
    );

    if (payMode) {
      const input = h('input', {
        type: 'text',
        inputmode: 'decimal',
        class: 'field big',
        placeholder: '0',
        'aria-label': 'Amount paid',
        maxlength: 12,
      });
      const save = (e) => {
        e.preventDefault();
        const amount = parseAmount(input.value);
        if (input.value.trim() && amount === null) {
          toast('Αυτό το ποσό δεν είναι αριθμός');
          return;
        }
        log(store.action('paid'), amount ?? undefined);
      };
      const form = h('form', { class: 'pay', onSubmit: save },
        h('label', null, `Πόσα πλήρωσε ${friend.name}; (€)`),
        input,
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn ghost', onClick: () => { payMode = false; sheet.refresh(); } }, 'Back'),
          h('button', { type: 'submit', class: 'btn primary' }, 'Save'),
        ),
      );
      return [header, times, form];
    }

    const tiles = store.actions().filter((a) => !a.archived).map((action, i) => {
      const done = action.unique ? mine(action.id) : null;
      const payments = action.id === 'paid' ? hangout?.events.filter((e) => e.friendId === friendId && e.type === 'paid') ?? [] : [];
      const sum = payments.reduce((s, e) => s + (e.amount ?? 0), 0);
      const note = done
        ? `Καταγράφηκε ${fmtTime(done.at)}, πάτα για αλλαγή`
        : payments.length
          ? `${sum ? money(sum) : plural(payments.length, ['φορά', 'φορές'])} ως τώρα`
          : null;
      return h('button', {
        type: 'button',
        class: `action ${action.id}${done ? ' done' : ''}`,
        style: { '--i': i },
        onClick: () => {
          if (done) return eventSheet(ctx, hangout.id, done.id, back);
          if (action.id === 'paid') {
            payMode = true;
            sheet.refresh();
            // iOS only opens the keyboard when focus happens inside the tap handler.
            return sheet.el.querySelector('.field.big')?.focus();
          }
          return log(action);
        },
      },
        h('span', { class: 'action-label' }, action.label),
        note && h('span', { class: 'action-note' }, note),
      );
    });

    return [header, times, h('div', { class: 'actions' }, tiles)];
  });
}

export function eventSheet(ctx, hangoutId, eventId, back) {
  const { store } = ctx;
  openSheet(() => {
    const hangout = store.hangout(hangoutId);
    const event = hangout?.events.find((e) => e.id === eventId);
    if (!event) return h('p', null, 'Αυτή η καταχώρηση δεν υπάρχει πια.');
    const friend = store.friend(event.friendId);
    const time = h('input', { type: 'time', class: 'field', value: fmtTime(event.at), required: true });
    const amount = event.type === 'paid'
      ? h('input', { type: 'text', inputmode: 'decimal', class: 'field', value: event.amount ?? '', placeholder: 'Χωρίς ποσό', maxlength: 12 })
      : null;
    const done = () => (back ? back() : closeSheet());

    return [
      sheetHead(friend, friend?.name ?? 'Άγνωστος', store.action(event.type)?.label ?? event.type),
      h('form', {
        class: 'stack',
        onSubmit: (e) => {
          e.preventDefault();
          const value = amount ? parseAmount(amount.value) : undefined;
          if (amount && amount.value.trim() && value === null) return toast('Αυτό το ποσό δεν είναι αριθμός');
          store.updateEvent(hangoutId, eventId, { at: time.value ? timeOnDay(hangout.day, time.value) : undefined, amount: value });
          done();
        },
      },
        h('label', { class: 'label' }, 'Ώρα', time),
        amount && h('label', { class: 'label' }, 'Ποσό (€)', amount),
        h('button', { type: 'submit', class: 'btn primary' }, 'Save'),
      ),
      h('button', {
        type: 'button',
        class: 'btn danger',
        onClick: () => {
          const undo = store.deleteEvent(hangoutId, eventId);
          done();
          toast('Η καταχώρηση αφαιρέθηκε', 'Undo', undo);
        },
      }, 'Remove entry'),
    ];
  });
}

export function timeline(ctx, hangout, back) {
  const { store } = ctx;
  const ranks = arrivalRanks(hangout);
  return h('ol', { class: 'timeline' },
    [...hangout.events].sort((a, b) => b.at - a.at).map((e, i) => {
      const friend = store.friend(e.friendId);
      const label = store.action(e.type)?.label ?? e.type;
      const extra = e.type === 'arrived' ? ordinal(ranks.get(e.friendId)) : e.amount !== undefined ? money(e.amount) : '';
      const cells = [
        h('time', null, fmtTime(e.at)),
        picture(friend, 'dot'),
        h('span', { class: 'who' }, friend?.name ?? 'Άγνωστος'),
        h('span', { class: 'what' }, label, extra && h('b', null, extra)),
      ];
      return h('li', { style: { '--i': Math.min(i, 8) } }, ctx.admin
        ? h('button', { type: 'button', class: 'entry', onClick: () => eventSheet(ctx, hangout.id, e.id, back) }, cells)
        : h('div', { class: 'entry' }, cells));
    }));
}

/** Spots as tags, suggesting saved places and remembering new ones. */
export function spotTags(ctx, { places = [], onChange = () => {}, placeholder }) {
  const tag = (name) => ({ key: name.toLowerCase(), label: name });
  return tagInput({
    tags: places.map(tag),
    placeholder,
    label: 'Spot',
    options: (typed, chosen) => suggestPlaces(ctx.store.state.places.filter((p) => !chosen.some((t) => t.key === p.toLowerCase())), typed).map(tag),
    toTag: (typed) => tag(ctx.store.addPlace(typed)),
    onChange: (tags) => onChange(tags.map((t) => t.label)),
  });
}

export function placeForm(ctx, hangout) {
  const spots = spotTags(ctx, { places: hangout.places, placeholder: 'Πού είστε;', onChange: (places) => ctx.store.setPlaces(hangout.id, places) });
  return h('div', { class: 'place' },
    h('span', { 'aria-hidden': 'true' }, 'Στέκι'),
    spots.box,
    spots.list);
}

/** Full view of one hangout from History. */
export function hangoutSheet(ctx, hangoutId) {
  const { store } = ctx;
  openSheet(() => {
    const hangout = store.hangout(hangoutId);
    if (!hangout) return h('p', null, 'Αυτή η έξοδος δεν υπάρχει πια.');
    const reopen = () => hangoutSheet(ctx, hangoutId);
    const heading = sheetHead(null, fmtDay(hangout.day, { weekday: 'long', day: 'numeric', month: 'long' }), hangout.day.slice(0, 4));
    if (!ctx.admin) {
      return [
        heading,
        hangout.places.length > 0 && h('p', { class: 'spot-line' }, h('span', null, 'Στέκι'), h('b', null, hangout.places.join(', '))),
        hangout.events.length
          ? [sectionTitle('Timeline'), timeline(ctx, hangout)]
          : h('p', { class: 'muted' }, 'Δεν καταγράφηκε τίποτα.'),
        voiceSection(ctx, hangout.day),
      ];
    }
    return [
      heading,
      placeForm(ctx, hangout),
      sectionTitle('Πρόσθεσε σε'),
      h('div', { class: 'strip' }, store.activeFriends().map((f) =>
        h('button', { type: 'button', class: 'mini', onClick: () => friendSheet(ctx, f.id, hangoutId, reopen) }, picture(f, 'md'), h('span', null, f.name)))),
      hangout.events.length
        ? [sectionTitle('Timeline'), timeline(ctx, hangout, reopen)]
        : h('p', { class: 'muted' }, 'Τίποτα ακόμα.'),
      voiceSection(ctx, hangout.day),
      confirmButton('Delete hangout', () => {
        const undo = store.deleteHangout(hangoutId);
        closeSheet();
        toast('Η έξοδος διαγράφηκε', 'Undo', undo);
      }),
    ];
  });
}
