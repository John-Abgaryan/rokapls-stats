// Bottom sheets: log something for a friend, edit an entry, view a hangout.

import { h, openSheet, closeSheet, toast, burst, confirmButton } from './dom.js';
import { avatar, fmtTime, fmtDay, money, parseAmount, ordinal, arrivalRanks, sectionTitle } from './ui.js';
import { dayKey, timeOnDay } from './store.js';

const timeValue = (ts) => fmtTime(ts);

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
    ? timeValue(given.events.length ? Math.max(...given.events.map((e) => e.at)) : timeOnDay(given.day, '20:00'))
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

    const log = (action, amount, origin) => {
      const result = store.logEvent({ friendId, type: action.id, at: chosenTime(), amount, hangoutId });
      if (result.duplicate) {
        eventSheet(ctx, result.hangout.id, result.event.id, back);
        return;
      }
      if (back) back();
      else closeSheet();
      ctx.flash(friendId); // after closing, because closing redraws the screen
      if (origin) burst(origin.x, origin.y, action.emoji);
      const place = action.id === 'arrived' ? arrivalRanks(result.hangout).get(friendId) : null;
      toast(`${action.emoji} ${friend.name} · ${action.label}${place ? ` (${ordinal(place)})` : ''}`, 'Undo', () => {
        result.undo();
        back?.();
      });
    };

    const point = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };

    const header = h('header', { class: 'sheet-head' },
      avatar(friend, 'lg'),
      h('div', null,
        h('h2', null, friend.name),
        h('p', { class: 'muted' },
          past ? fmtDay(given.day) : rank ? `Arrived ${ordinal(rank)} tonight` : hangout ? 'Not marked as arrived yet' : 'Logging starts a new hangout')),
    );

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

    const times = h('div', { class: 'times' },
      !past && [chip('Now', 0), chip('−5m', 5), chip('−15m', 15), chip('−30m', 30)],
      past && h('span', { class: 'muted' }, 'Time'),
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
          toast('That amount is not a number');
          return;
        }
        log(store.action('paid'), amount ?? undefined, point(e.submitter ?? input));
      };
      const form = h('form', { class: 'pay', onSubmit: save },
        h('label', { class: 'muted' }, `How much did ${friend.name} pay?${store.state.settings.currency ? ` (${store.state.settings.currency})` : ''}`),
        input,
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn ghost', onClick: () => { payMode = false; sheet.refresh(); } }, 'Back'),
          h('button', { type: 'submit', class: 'btn primary' }, 'Save'),
        ),
        h('p', { class: 'muted small' }, 'Leave it empty to just count that they paid.'),
      );
      return [header, times, form];
    }

    const tiles = store.actions().filter((a) => !a.archived).map((action, i) => {
      const done = action.unique ? mine(action.id) : null;
      const paidByMe = action.id === 'paid' ? hangout?.events.filter((e) => e.friendId === friendId && e.type === 'paid') ?? [] : [];
      const sum = paidByMe.reduce((s, e) => s + (e.amount ?? 0), 0);
      return h('button', {
        type: 'button',
        class: `action ${action.id}${done ? ' done' : ''}`,
        style: { '--i': i },
        onClick: (e) => {
          if (done) return eventSheet(ctx, hangout.id, done.id, back);
          if (action.id === 'paid') {
            payMode = true;
            sheet.refresh();
            // iOS only opens the keyboard when focus happens inside the tap handler.
            return sheet.el.querySelector('.field.big')?.focus();
          }
          return log(action, undefined, point(e.currentTarget));
        },
      },
        h('span', { class: 'action-emoji' }, action.emoji),
        h('span', { class: 'action-label' }, action.label),
        done && h('span', { class: 'action-note' }, `✓ ${fmtTime(done.at)} · edit`),
        paidByMe.length > 0 && h('span', { class: 'action-note' }, `✓ ${sum ? money(sum, store.state.settings.currency) : `×${paidByMe.length}`}`),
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
    if (!event) return h('p', null, 'This entry no longer exists.');
    const friend = store.friend(event.friendId);
    const action = store.action(event.type);
    const time = h('input', { type: 'time', class: 'field', value: fmtTime(event.at), required: true });
    const amount = event.type === 'paid'
      ? h('input', { type: 'text', inputmode: 'decimal', class: 'field', value: event.amount ?? '', placeholder: 'No amount', maxlength: 12 })
      : null;
    const done = () => (back ? back() : closeSheet());

    return [
      h('header', { class: 'sheet-head' },
        avatar(friend, 'lg'),
        h('div', null, h('h2', null, friend?.name ?? 'Unknown'), h('p', { class: 'muted' }, `${action?.emoji ?? ''} ${action?.label ?? event.type}`))),
      h('form', {
        class: 'stack',
        onSubmit: (e) => {
          e.preventDefault();
          const value = amount ? parseAmount(amount.value) : undefined;
          if (amount && amount.value.trim() && value === null) return toast('That amount is not a number');
          store.updateEvent(hangoutId, eventId, { at: time.value ? timeOnDay(hangout.day, time.value) : undefined, amount: value });
          done();
        },
      },
        h('label', { class: 'label' }, 'Time', time),
        amount && h('label', { class: 'label' }, 'Amount', amount),
        h('button', { type: 'submit', class: 'btn primary' }, 'Save'),
      ),
      h('button', {
        type: 'button',
        class: 'btn danger',
        onClick: () => {
          const undo = store.deleteEvent(hangoutId, eventId);
          done();
          toast('Entry removed', 'Undo', undo);
        },
      }, 'Remove entry'),
    ];
  });
}

export function timeline(ctx, hangout, back) {
  const { store } = ctx;
  const ranks = arrivalRanks(hangout);
  const currency = store.state.settings.currency;
  return h('ol', { class: 'timeline' },
    [...hangout.events].sort((a, b) => b.at - a.at).map((e, i) => {
      const friend = store.friend(e.friendId);
      const action = store.action(e.type);
      return h('li', { style: { '--i': Math.min(i, 8) } },
        h('button', { type: 'button', onClick: () => eventSheet(ctx, hangout.id, e.id, back) },
          h('time', null, fmtTime(e.at)),
          avatar(friend, 'sm'),
          h('span', { class: 'what' }, h('b', null, friend?.name ?? 'Unknown'), ` ${action?.emoji ?? ''} ${action?.label ?? e.type}`),
          e.type === 'arrived' && h('span', { class: 'tag' }, ordinal(ranks.get(e.friendId))),
          e.amount !== undefined && h('span', { class: 'tag' }, money(e.amount, currency)),
        ));
    }));
}

export function placeForm(ctx, hangout) {
  const places = [...new Set(ctx.store.state.hangouts.map((x) => x.place).filter(Boolean))].slice(-12);
  return h('div', { class: 'place' },
    h('span', { 'aria-hidden': 'true' }, '📌'),
    h('input', {
      type: 'text',
      class: 'bare',
      placeholder: 'Add a place…',
      maxlength: 40,
      value: hangout.place,
      list: 'places',
      enterkeyhint: 'done',
      'aria-label': 'Place',
      onInput: (e) => ctx.store.setPlace(hangout.id, e.target.value),
      onKeydown: (e) => e.key === 'Enter' && e.target.blur(),
    }),
    h('datalist', { id: 'places' }, places.map((p) => h('option', { value: p }))),
  );
}

/** Full view of one hangout from History. */
export function hangoutSheet(ctx, hangoutId) {
  const { store } = ctx;
  openSheet(() => {
    const hangout = store.hangout(hangoutId);
    if (!hangout) return h('p', null, 'This hangout no longer exists.');
    const reopen = () => hangoutSheet(ctx, hangoutId);
    return [
      h('header', { class: 'sheet-head' }, h('div', null, h('h2', null, fmtDay(hangout.day, { weekday: 'long', day: 'numeric', month: 'long' })), h('p', { class: 'muted' }, hangout.day.slice(0, 4)))),
      placeForm(ctx, hangout),
      sectionTitle('Add for'),
      h('div', { class: 'strip' }, store.activeFriends().map((f) => h('button', { type: 'button', class: 'mini', onClick: () => friendSheet(ctx, f.id, hangoutId, reopen) }, avatar(f, 'md'), h('span', null, f.name)))),
      hangout.events.length ? [sectionTitle('Timeline'), timeline(ctx, hangout, reopen)] : h('p', { class: 'muted center' }, 'Nothing logged yet. Tap a friend above.'),
      confirmButton('Delete hangout', () => {
        const undo = store.deleteHangout(hangoutId);
        closeSheet();
        toast('Hangout deleted', 'Undo', undo);
      }),
    ];
  });
}
