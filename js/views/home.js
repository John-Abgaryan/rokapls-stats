import { h, toast } from '../dom.js';
import { avatar, fmtDay, fmtTime, ordinal, arrivalRanks, sectionTitle } from '../ui.js';
import { friendSheet, timeline, placeForm } from '../sheets.js';
import { dayKey } from '../store.js';

let settingUp = false;

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent);
const isInstalled = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

export function addFriendForm(ctx, cls = '') {
  const input = h('input', {
    type: 'text',
    class: 'field',
    placeholder: 'Friend’s name',
    maxlength: 30,
    autocomplete: 'off',
    autocapitalize: 'words',
    enterkeyhint: 'done',
    'aria-label': 'Friend’s name',
  });
  return h('form', {
    class: `add-row ${cls}`,
    onSubmit: (e) => {
      e.preventDefault();
      if (!input.value.trim()) return;
      if (!ctx.store.addFriend(input.value)) return toast('Already in the crew');
      // Keep the keyboard up for the next name.
      document.querySelector(`.add-row input`)?.focus();
    },
  }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Add'));
}

function banners(ctx) {
  const { store } = ctx;
  const out = [];
  if (store.loadFailed) {
    out.push(h('div', { class: 'banner warn' }, h('b', null, 'Saved data could not be read.'), ' A copy was kept. Restore a backup from the Crew tab.'));
  }
  if (isIOS() && !isInstalled() && !sessionStorage.getItem('hint-off')) {
    out.push(h('div', { class: 'banner' },
      h('div', null, h('b', null, 'Install it first: '), 'tap Share, then “Add to Home Screen”. Safari and the installed app keep separate data.'),
      h('button', {
        type: 'button',
        class: 'x',
        'aria-label': 'Dismiss',
        onClick: (e) => {
          sessionStorage.setItem('hint-off', '1');
          e.currentTarget.parentElement.remove();
        },
      }, '✕')));
  }
  const last = store.state.settings.lastBackupAt ?? 0;
  if (store.state.hangouts.length >= 3 && Date.now() - last > 14 * 86400000) {
    out.push(h('button', { type: 'button', class: 'banner tap', onClick: () => ctx.go('crew') },
      h('div', null, h('b', null, 'Back up your stats. '), last ? 'It has been over two weeks.' : 'They only live on this phone.'),
      h('span', null, '›')));
  }
  return out;
}

export function renderHome(ctx) {
  const { store } = ctx;
  const friends = store.activeFriends();
  const header = h('header', { class: 'top' },
    h('h1', { class: 'brand' }, 'RokaPls ', h('span', null, 'Stats')),
    h('p', { class: 'muted' }, fmtDay(dayKey(Date.now()), { weekday: 'long', day: 'numeric', month: 'long' })));

  // Setup stays open until "Done", so the whole crew can be added in one go.
  if (!friends.length) settingUp = true;
  if (settingUp) {
    return [
      header,
      banners(ctx),
      h('section', { class: 'card onboard' },
        h('div', { class: 'empty-emoji' }, '🫂'),
        h('h2', null, 'Who’s in the crew?'),
        h('p', { class: 'muted' }, 'Add your friends once. After that it’s two taps to log anything. Add yourself too.'),
        addFriendForm(ctx),
        friends.length > 0 && [
          h('div', { class: 'crew-preview' }, friends.map((f) => h('span', { class: 'mini' }, avatar(f, 'md'), h('span', null, f.name)))),
          h('button', {
            type: 'button',
            class: 'btn primary wide done-setup',
            onClick: () => {
              settingUp = false;
              ctx.refresh(true);
            },
          }, `Done, that’s ${friends.length}`),
        ]),
    ];
  }

  const hangout = store.activeHangout();
  const ranks = hangout ? arrivalRanks(hangout) : new Map();
  const has = (id, type) => hangout?.events.some((e) => e.friendId === id && e.type === type);

  const tile = (f, i) => {
    const rank = ranks.get(f.id);
    const left = hangout?.events.find((e) => e.friendId === f.id && e.type === 'left');
    const arrived = hangout?.events.find((e) => e.friendId === f.id && e.type === 'arrived');
    const status = left ? `Left ${fmtTime(left.at)}` : arrived ? `${ordinal(rank)} · ${fmtTime(arrived.at)}` : '';
    const badges = store.actions()
      .filter((a) => a.id !== 'arrived' && a.id !== 'left' && has(f.id, a.id))
      .map((a) => a.emoji)
      .join('');
    return h('button', {
      type: 'button',
      class: `friend${arrived && !left ? ' here' : ''}${left ? ' gone' : ''}`,
      style: { '--c': f.color, '--i': i },
      'data-friend': f.id,
      onClick: () => friendSheet(ctx, f.id),
    },
      badges && h('span', { class: 'badges' }, badges),
      avatar(f, 'xl'),
      h('span', { class: 'name' }, f.name),
      h('span', { class: 'status' }, status || ' '),
    );
  };

  const hereNow = friends.filter((f) => has(f.id, 'arrived') && !has(f.id, 'left')).length;

  return [
    header,
    banners(ctx),
    hangout
      ? h('section', { class: 'card live' },
        h('div', { class: 'live-head' },
          h('span', { class: 'pulse' }),
          h('b', null, 'Hangout on'),
          h('span', { class: 'muted' }, `${hereNow} here`),
          h('button', {
            type: 'button',
            class: 'btn small ghost',
            onClick: () => {
              const undo = store.endHangout(hangout.id);
              toast('Hangout ended and saved', 'Undo', undo);
            },
          }, 'End')),
        placeForm(ctx, hangout))
      : h('p', { class: 'hint' }, 'Tap a friend to log. The first tap starts tonight’s hangout.'),
    h('div', { class: 'grid' }, friends.map(tile)),
    hangout?.events.length > 0 && [sectionTitle('Tonight'), timeline(ctx, hangout)],
  ];
}
