import { h, openSheet, closeSheet, toast, confirmButton } from '../dom.js';
import { picture, pageTitle, sectionTitle, fmtTime, plural } from '../ui.js';
import { dayKey, randomColor } from '../store.js';
import { addFriendForm } from './home.js';
import { personFor } from '../people.js';

/** Opens GitHub's key form with the name, expiry and permission already filled in. */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const two = (n) => String(n).padStart(2, '0');

function select(label, placeholder, options, value) {
  const el = h('select', { class: 'field', 'aria-label': label }, h('option', { value: '' }, placeholder), options.map(([v, text]) => h('option', { value: v }, text)));
  el.value = value ?? '';
  return el;
}

const KEY_PAGE = 'https://github.com/settings/personal-access-tokens/new?name=RokaPls+Stats&description=Publishes+hangout+stats&expires_in=366&contents=write';

function editFriend(ctx, id) {
  const friend = ctx.store.friend(id);
  let color = friend.color;
  openSheet(() => {
    const name = h('input', { type: 'text', class: 'field', value: friend.name, maxlength: 30, required: true });
    const preview = picture(friend, 'lg');
    const [bornMonth, bornDay] = friend.birthday?.split('-') ?? [];
    const day = select('Birthday day', 'Day', Array.from({ length: 31 }, (_, i) => [two(i + 1), String(i + 1)]), bornDay);
    const month = select('Birthday month', 'Month', MONTHS.map((m, i) => [two(i + 1), m]), bornMonth);
    return [
      h('header', { class: 'sheet-head' }, preview, h('div', null, h('h2', null, `Edit ${friend.name}`))),
      h('form', {
        class: 'stack',
        onSubmit: (e) => {
          e.preventDefault();
          const birthday = day.value && month.value ? `${month.value}-${day.value}` : '';
          ctx.store.updateFriend(id, { name: name.value, color, birthday });
          closeSheet();
        },
      },
        h('label', { class: 'label' }, 'Name', name),
        h('div', { class: 'label' }, 'Birthday', h('div', { class: 'birthday-pick' }, day, month)),
        h('button', {
          type: 'button',
          class: 'btn outline shuffle',
          onClick: () => {
            color = randomColor(ctx.store.state.friends.map((f) => f.color).concat(color));
            preview.style.setProperty('--c', color);
          },
        }, 'New random color'),
        h('button', { type: 'submit', class: 'btn primary' }, 'Save')),
      confirmButton(`Remove ${friend.name}`, () => {
        ctx.store.removeFriend(id);
        closeSheet();
        toast('Removed. Past stats are kept.');
      }),
    ];
  });
}

async function exportBackup(ctx) {
  const { store } = ctx;
  const name = `rokapls-backup-${dayKey(Date.now())}.json`;
  const file = new File([store.exportData()], name, { type: 'application/json' });
  const done = () => {
    store.setSetting('lastBackupAt', Date.now());
    toast('Backup saved');
  };
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
    } else {
      const url = URL.createObjectURL(file);
      h('a', { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    done();
  } catch (err) {
    if (err.name !== 'AbortError') toast('Could not save the backup');
  }
}

function importBackup(ctx, file) {
  openSheet(() => [
    h('header', { class: 'sheet-head' }, h('div', null, h('h2', null, 'Restore backup?'), h('p', null, `Everything in the app gets replaced by “${file.name}”.`))),
    confirmButton('Replace my data', async () => {
      try {
        if (file.size > 5_000_000) throw new Error('That file is too big.');
        ctx.store.importData(await file.text());
        toast('Backup restored');
      } catch (err) {
        toast(err instanceof SyntaxError ? 'That file is not valid JSON.' : err.message);
      }
      closeSheet();
    }, 'btn primary'),
  ]);
}

const STATUS = {
  idle: 'Connected.',
  busy: 'Publishing…',
  offline: 'Could not reach GitHub. It will try again when you are online.',
  denied: 'GitHub rejected the key. Disconnect, then make a new one.',
  conflict: 'This phone and the online stats don’t match (another phone, Safari instead of the app icon, or cleared data). Which should stay?',
};

/** The saved places that are suggested while typing. */
function placesSection(ctx) {
  const { store } = ctx;
  const input = h('input', { type: 'text', class: 'field', placeholder: 'New place', maxlength: 40, autocapitalize: 'words', 'aria-label': 'New place' });
  const visits = (name) => store.state.hangouts.filter((x) => x.places.some((p) => p.toLowerCase() === name.toLowerCase())).length;
  return h('section', null,
    sectionTitle('Places'),
    h('div', { class: 'list' },
      store.state.places.map((place) => h('div', { class: 'item' },
        h('b', null, place),
        visits(place) > 0 && h('small', { class: 'muted' }, plural(visits(place), ['visit', 'visits'])),
        confirmButton('Remove', () => store.removePlace(place), 'link'))),
      h('form', {
        class: 'add-action add-place',
        onSubmit: (e) => {
          e.preventDefault();
          if (!input.value.trim()) return;
          if (store.state.places.some((p) => p.toLowerCase() === input.value.trim().toLowerCase())) return toast('Already saved');
          store.addPlace(input.value, { silent: false });
        },
      }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Add'))));
}

/** Connect this phone once, then every change is published for visitors. */
function shareSection(ctx) {
  const { publisher } = ctx;
  const body = h('div', { class: 'stack share' });

  const connectForm = () => {
    const input = h('input', { type: 'password', class: 'field', placeholder: 'Paste the key', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'GitHub key' });
    return [
      h('p', { class: 'muted' }, 'Visitors see nothing until you connect this phone. You do it once.'),
      h('ol', { class: 'steps' },
        h('li', null, h('a', { href: KEY_PAGE, target: '_blank', rel: 'noopener noreferrer' }, 'Open the GitHub key page')),
        h('li', null, 'Under Repository access choose “Only select repositories”, then pick rokapls-stats.'),
        h('li', null, 'Tap Generate token, copy it, and paste it below.')),
      h('form', {
        class: 'add-row connect',
        onSubmit: async (e) => {
          e.preventDefault();
          if (!input.value.trim()) return;
          await publisher.connect(input.value);
          if (publisher.state === 'live') toast('Connected. Visitors can see your stats.');
          if (publisher.state === 'denied') {
            publisher.disconnect();
            toast('GitHub rejected that key');
          }
        },
      }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Connect')),
      h('p', { class: 'muted small' }, 'Your stats go online scrambled with your passwords. That stops snooping, not a determined person.'),
    ];
  };

  const connected = () => {
    const { state, at } = publisher;
    const live = `Visitors are up to date${at ? `, published ${fmtTime(at)}` : ''}.`;
    return [
      h('p', { class: 'status', 'data-state': state }, state === 'live' ? live : STATUS[state]),
      state === 'conflict'
        ? [
          h('button', { type: 'button', class: 'btn outline use-online', onClick: () => publisher.useOnline() }, 'Use the online ones'),
          confirmButton('Keep this phone’s', () => publisher.keepMine(), 'btn primary keep-mine'),
        ]
        : h('button', { type: 'button', class: 'btn outline publish-now', onClick: () => publisher.publishNow() }, 'Publish now'),
      confirmButton('Disconnect', () => publisher.disconnect(), 'link disconnect'),
    ];
  };

  const draw = () => body.replaceChildren(...[publisher.connected ? connected() : connectForm()].flat(Infinity).filter(Boolean));
  draw();
  const stop = publisher.watch(() => (body.isConnected ? draw() : stop()));
  return h('section', null, sectionTitle('Share with visitors'), body);
}

export function renderCrew(ctx) {
  const { store } = ctx;
  const { settings, actions } = store.state;

  const actionLabel = h('input', { type: 'text', class: 'field', placeholder: 'e.g. Bought snacks', maxlength: 24, 'aria-label': 'New action name' });

  const picker = h('input', {
    type: 'file',
    accept: '.json,application/json',
    class: 'hidden',
    onChange: (e) => {
      const [file] = e.target.files;
      if (file) importBackup(ctx, file);
      e.target.value = '';
    },
  });

  return [
    pageTitle('Gang'),
    addFriendForm(ctx),
    h('div', { class: 'list' }, store.activeFriends().length
      ? store.activeFriends().map((f) => h('button', { type: 'button', class: 'item', onClick: () => editFriend(ctx, f.id) }, picture(f, 'sm'), h('b', null, f.name), personFor(f)?.admin && h('em', { class: 'admin-tag' }, 'Admin'), h('span', null, 'Edit')))
      : h('p', { class: 'muted' }, 'No friends yet.')),

    h('section', null,
      sectionTitle('Extra things to track'),
      h('div', { class: 'list' },
        actions.filter((a) => !a.archived).map((a) => h('div', { class: 'item' },
          h('b', null, a.label),
          confirmButton('Remove', () => store.removeAction(a.id), 'link'))),
        h('form', {
          class: 'add-action',
          onSubmit: (e) => {
            e.preventDefault();
            if (!actionLabel.value.trim()) return;
            if (!store.addAction(actionLabel.value)) toast('That one already exists');
          },
        }, actionLabel, h('button', { type: 'submit', class: 'btn primary' }, 'Add')))),

    placesSection(ctx),

    shareSection(ctx),

    h('section', { class: 'stack' },
      sectionTitle('Backup'),
      h('p', { class: 'muted' }, 'Save a copy to Files or iCloud now and then.'),
      h('p', null, `Last backup: ${settings.lastBackupAt ? new Date(settings.lastBackupAt).toLocaleDateString('en-GB') : 'never'}`),
      h('button', { type: 'button', class: 'btn primary', onClick: () => exportBackup(ctx) }, 'Save backup'),
      h('button', { type: 'button', class: 'btn outline', onClick: () => picker.click() }, 'Restore from backup'),
      picker),

    h('button', { type: 'button', class: 'btn outline wide lock-now', onClick: () => ctx.lock() }, 'Log out'),
  ];
}
