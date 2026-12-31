import { h, toast } from '../dom.js';
import { picture, fmtDay, fmtTime, arrivalRanks, sectionTitle } from '../ui.js';
import { friendSheet, timeline, placeForm } from '../sheets.js';
import { dayKey } from '../store.js';
import { pictureFor } from '../people.js';
import { inboxBanner } from '../standin.js';
import { voiceSection } from '../voice.js';

let settingUp = false;
/** Used when the crew arrives by itself, so there is nothing left to set up. */
export const endSetup = () => (settingUp = false);

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent);
const isInstalled = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

export function addFriendForm(ctx) {
  const input = h('input', {
    type: 'text',
    class: 'field',
    placeholder: 'Όνομα φίλου',
    maxlength: 30,
    autocomplete: 'off',
    autocapitalize: 'words',
    enterkeyhint: 'done',
    'aria-label': 'Friend’s name',
  });
  return h('form', {
    class: 'add-row',
    onSubmit: (e) => {
      e.preventDefault();
      if (!input.value.trim()) return;
      if (!ctx.store.addFriend(input.value)) return toast('Υπάρχει ήδη στο Gang');
      // Keep the keyboard up for the next name.
      document.querySelector('.add-row input')?.focus();
    },
  }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Add'));
}

function banners(ctx) {
  const { store } = ctx;
  const out = [];
  if (store.loadFailed) {
    out.push(h('div', { class: 'banner' }, h('p', null, h('b', null, 'Τα δεδομένα δεν διαβάστηκαν. '), 'Κρατήθηκε αντίγραφο. Κάνε restore ένα backup από το Gang.')));
  }
  if (isIOS() && !isInstalled() && !sessionStorage.getItem('hint-off')) {
    out.push(h('div', { class: 'banner' },
      h('p', null, h('b', null, 'Εγκατάστησέ το πρώτα: '), 'πάτα Share και μετά “Add to Home Screen”. Το Safari και η εφαρμογή έχουν ξεχωριστά δεδομένα.'),
      h('button', {
        type: 'button',
        onClick: (e) => {
          sessionStorage.setItem('hint-off', '1');
          e.currentTarget.parentElement.remove();
        },
      }, 'Hide')));
  }
  if (['conflict', 'denied'].includes(ctx.publisher.state)) {
    out.push(h('button', { type: 'button', class: 'banner', onClick: () => ctx.go('crew') },
      h('p', null, h('b', null, 'Οι επισκέπτες δεν παίρνουν ενημερώσεις. '), 'Άνοιξε το Gang να το φτιάξεις.'),
      h('span', null, '›')));
  }
  const last = store.state.settings.lastBackupAt ?? 0;
  if (!ctx.publisher.connected && store.state.hangouts.length >= 3 && Date.now() - last > 14 * 86400000) {
    out.push(h('button', { type: 'button', class: 'banner', onClick: () => ctx.go('crew') },
      h('p', null, h('b', null, 'Κάνε backup τα stats. '), last ? 'Πέρασαν πάνω από δύο εβδομάδες.' : 'Υπάρχουν μόνο σε αυτό το κινητό.'),
      h('span', null, '›')));
  }
  return out;
}

export function renderHome(ctx) {
  const { store } = ctx;
  const friends = store.activeFriends();
  const header = h('header', { class: 'masthead' },
    h('h1', null, 'RokaPls ', h('em', null, 'Stats')),
    h('p', null, fmtDay(dayKey(Date.now()), { weekday: 'long', day: 'numeric', month: 'long' })));

  // Setup stays open until "Done", so the whole crew can be added in one go.
  const { standin } = ctx; // set when a friend is logging for the admin
  if (standin && !friends.length) return [header, h('p', { class: 'muted' }, 'Φόρτωση')];
  if (!friends.length) settingUp = true;
  if (settingUp && !standin) {
    return [
      header,
      banners(ctx),
      h('section', { class: 'setup' },
        h('h2', null, 'Πρόσθεσε την παρέα'),
        addFriendForm(ctx),
        friends.length > 0 && [
          h('ul', { class: 'roster' }, friends.map((f) => h('li', null, picture(f, 'sm'), h('span', null, f.name)))),
          h('button', {
            type: 'button',
            class: 'btn outline wide done-setup',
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

  const tile = (f, i) => {
    const mine = hangout?.events.filter((e) => e.friendId === f.id) ?? [];
    const arrived = mine.find((e) => e.type === 'arrived');
    const left = mine.find((e) => e.type === 'left');
    const tags = [...new Set(mine.filter((e) => e.type !== 'arrived' && e.type !== 'left').map((e) => store.action(e.type)?.label))];
    return h('button', {
      type: 'button',
      class: `friend${left ? ' gone' : arrived ? ' here' : ''}`,
      style: { '--c': f.color, '--i': i },
      'data-friend': f.id,
      onClick: () => friendSheet(ctx, f.id),
    },
      h('span', { class: `frame${pictureFor(f) ? ' photo' : ''}` },
        pictureFor(f) && h('img', { src: pictureFor(f), alt: '' }),
        tags.length > 0 && h('span', { class: 'tags' }, tags.slice(0, 3).map((t) => h('span', null, t))),
        left && h('span', { class: 'stamp' }, `Left ${fmtTime(left.at)}`),
        !left && arrived && [h('span', { class: 'order' }, ranks.get(f.id)), h('span', { class: 'at' }, fmtTime(arrived.at))]),
      h('span', { class: 'name' }, f.name),
    );
  };

  const hereNow = friends.filter((f) => ranks.has(f.id) && !hangout.events.some((e) => e.friendId === f.id && e.type === 'left')).length;

  return [
    header,
    !standin && [banners(ctx), inboxBanner(ctx)],
    hangout
      ? h('section', { class: 'live' },
        h('div', { class: 'live-head' },
          h('i'),
          h('b', null, 'Live'),
          h('span', null, `${hereNow} εδώ`),
          h('button', {
            type: 'button',
            class: 'end',
            onClick: () => {
              const undo = store.endHangout(hangout.id);
              toast('Η έξοδος έκλεισε και αποθηκεύτηκε', 'Undo', undo);
            },
          }, 'End')),
        placeForm(ctx, hangout))
      : null,
    h('div', { class: 'grid' }, friends.map(tile)),
    !standin && ctx.publisher.connected && voiceSection(ctx, dayKey(Date.now())),
    hangout?.events.length > 0 && [sectionTitle('Απόψε'), timeline(ctx, hangout)],
    standin && store.state.hangouts.some((x) => x.events.length) && h('button', { type: 'button', class: 'btn primary wide send-night', onClick: standin.send }, `Send to ${standin.adminName()}`),
  ];
}
