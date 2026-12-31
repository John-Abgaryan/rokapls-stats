import { h, openSheet } from '../dom.js';
import { pageTitle, sectionTitle, picture, fmtDay, money, plural } from '../ui.js';
import { timeline, hangoutSheet } from '../sheets.js';
import { computeStats, firstAndLast } from '../stats.js';
import { dayKey } from '../store.js';
import { monthGrid, shiftMonth, birthdaysOn, monthName } from '../month.js';
import { voiceSection, voiceDays, loadVoices, watchVoices } from '../voice.js';
import { library, loadPhotos, watchPhotos, photosOn, photoDay, photoGrid, pickPhotos, canChangePhotos } from '../photos.js';

let shown = null; // the month on screen, "YYYY-MM"

/** Everything about one day. */
function daySheet(ctx, day) {
  const sheet = openSheet(() => dayContent(ctx, day, () => daySheet(ctx, day)));
  watchPhotos(sheet.el, () => sheet.refresh());
}

function dayContent(ctx, day, reopen) {
  const { store } = ctx;
  const today = dayKey(Date.now());
  const hangouts = store.state.hangouts.filter((x) => x.day === day).sort((a, b) => a.createdAt - b.createdAt);
  const photos = photosOn(day);
  const canAdd = canChangePhotos(ctx) && day <= today;
  const names = (ids) => [...new Set(ids)].map((id) => store.friend(id)?.name).filter(Boolean).join(', ');
  const fact = (label, value) => (value ? h('p', { class: 'spot-line' }, h('span', null, label), h('b', null, value)) : null);

  return [
    h('header', { class: 'sheet-head' }, h('div', null, h('h2', null, fmtDay(day, { weekday: 'long', day: 'numeric', month: 'long' })), h('p', null, day.slice(0, 4)))),
    birthdaysOn(store.state.friends, day).map((f) => h('p', { class: 'birthday' }, picture(f, 'sm'), `Γενέθλια: ${f.name}`)),
    hangouts.map((hangout) => {
      const order = firstAndLast(hangout, 'arrived');
      const paid = hangout.events.reduce((sum, e) => sum + (e.type === 'paid' ? e.amount ?? 0 : 0), 0);
      return h('section', { class: 'stack' },
        sectionTitle(hangout.places.join(' + ') || 'Έξοδος'),
        fact('Ιδέα', names(hangout.events.filter((e) => e.type === 'idea').map((e) => e.friendId))),
        fact('Πρώτος', names(order.first)),
        fact('Τελευταίος', names(order.last)),
        fact('Πληρώθηκαν', paid > 0 ? money(paid) : ''),
        hangout.events.length ? timeline(ctx, hangout, reopen) : h('p', { class: 'muted' }, 'Δεν καταγράφηκε τίποτα.'),
        ctx.admin && h('button', { type: 'button', class: 'btn outline edit-hangout', onClick: () => hangoutSheet(ctx, hangout.id) }, 'Edit hangout'));
    }),
    !hangouts.length && h('p', { class: 'muted' }, day > today ? 'Δεν ήρθε ακόμα.' : 'Καμία έξοδος αυτή τη μέρα.'),
    !hangouts.length && ctx.admin && day <= today && h('button', {
      type: 'button',
      class: 'btn outline add-day',
      onClick: () => hangoutSheet(ctx, store.createHangout(day, '').id),
    }, 'Add a hangout on this day'),
    voiceSection(ctx, day),
    (photos.length > 0 || canAdd) && sectionTitle('Φωτογραφίες'),
    photos.length > 0 && photoGrid(ctx, photos),
    canAdd && h('button', { type: 'button', class: 'btn primary', disabled: !!library.progress, onClick: () => pickPhotos(ctx, day) }, library.progress ? 'Uploading' : 'Add photos to this day'),
    canAdd && library.progress && h('p', { class: 'progress' }, library.progress),
  ];
}

export function renderCalendar(ctx) {
  const root = h('div', { class: 'calendar' });
  const today = dayKey(Date.now());
  shown ??= today.slice(0, 7);
  let direction = null;

  const move = (to) => {
    if (to === shown) return;
    direction = to > shown ? 'right' : 'left';
    shown = to;
    draw();
  };

  const draw = () => {
    const { state } = ctx.store;
    const [year, month] = shown.split('-').map(Number);
    const hangouts = state.hangouts.filter((x) => x.day.startsWith(shown));
    const came = new Map(); // day -> who was there
    for (const hangout of hangouts) {
      const set = came.get(hangout.day) ?? new Set();
      hangout.events.forEach((e) => set.add(e.friendId));
      came.set(hangout.day, set);
    }
    // The white dot: something was kept from that day, a photo or a voice note.
    const withPhotos = new Set([...(library.list?.photos ?? []).map(photoDay), ...voiceDays()]);

    const cell = (day) => {
      if (!day) return h('span', null);
      const who = came.get(day);
      const born = birthdaysOn(state.friends, day);
      return h('button', {
        type: 'button',
        class: ['day', who && 'on', day === today && 'today', day > today && 'future'].filter(Boolean).join(' '),
        'data-day': day,
        'aria-label': fmtDay(day),
        onClick: () => daySheet(ctx, day),
      },
        h('b', null, String(Number(day.slice(8)))),
        who && h('span', { class: 'who' }, [...who].slice(0, 3).map((id) => picture(ctx.store.friend(id), 'dot'))),
        born.length > 0 && h('span', { class: 'faces' }, born.slice(0, 2).map((f) => picture(f, 'face'))),
        withPhotos.has(day) && h('i', null));
    };

    const grid = h('div', { class: `month${direction ? ' enter' : ''}`, 'data-dir': direction }, monthGrid(year, month - 1).map(cell));
    direction = null;
    let start = null;
    grid.addEventListener('touchstart', (e) => (start = e.touches[0]), { passive: true });
    grid.addEventListener('touchend', (e) => {
      if (!start) return;
      const dx = e.changedTouches[0].clientX - start.clientX;
      const dy = e.changedTouches[0].clientY - start.clientY;
      start = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) move(shiftMonth(shown, dx < 0 ? 1 : -1));
    });

    const stats = computeStats({ ...state, hangouts });
    const [most, second] = [...stats.friends].sort((a, b) => b.attended - a.attended);
    const birthdays = state.friends
      .filter((f) => !f.archived && f.birthday?.startsWith(shown.slice(5)))
      .sort((a, b) => a.birthday.localeCompare(b.birthday));
    const line = (label, value) => h('p', { class: 'spot-line' }, h('span', null, label), h('b', null, value));
    const arrow = (label, text, by) => h('button', { type: 'button', class: 'btn outline', 'aria-label': label, onClick: () => move(shiftMonth(shown, by)) }, text);

    root.replaceChildren(...[
      pageTitle(monthName(shown), String(year)),
      h('div', { class: 'month-nav' }, arrow('Previous month', '‹', -1), h('button', { type: 'button', class: 'btn outline', onClick: () => move(today.slice(0, 7)) }, 'Today'), arrow('Next month', '›', 1)),
      h('div', { class: 'weekdays', 'aria-hidden': 'true' }, ['Δευ', 'Τρι', 'Τετ', 'Πεμ', 'Παρ', 'Σαβ', 'Κυρ'].map((d) => h('span', null, d))),
      grid,
      h('section', { class: 'stack' },
        sectionTitle('Αυτόν τον μήνα'),
        line('Έξοδοι', stats.hangoutCount ? plural(stats.hangoutCount, ['φορά', 'φορές']) : 'Καμία'),
        stats.totalPaid > 0 && line('Ξοδεύτηκαν', money(stats.totalPaid)),
        most?.attended > 0 && most.attended > (second?.attended ?? 0) && line('Πιο συχνά', most.name),
        birthdays.map((f) => line('Γενέθλια', `${f.name} · ${Number(f.birthday.slice(3))}`))),
    ]);
  };

  draw();
  watchPhotos(root, draw);
  watchVoices(root, draw);
  loadPhotos(ctx);
  loadVoices(ctx);
  return [root];
}
