import { h, openSheet, closeSheet, toast, confirmButton } from '../dom.js';
import { picture, pageTitle, sectionTitle, fmtTime, plural } from '../ui.js';
import { dayKey, randomColor } from '../store.js';
import { addFriendForm } from './home.js';
import { personFor } from '../people.js';
import { standinSection } from '../standin.js';

/** Opens GitHub's key form with the name, expiry and permission already filled in. */
const MONTHS = ['Ιανουάριος', 'Φεβρουάριος', 'Μάρτιος', 'Απρίλιος', 'Μάιος', 'Ιούνιος', 'Ιούλιος', 'Αύγουστος', 'Σεπτέμβριος', 'Οκτώβριος', 'Νοέμβριος', 'Δεκέμβριος'];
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
    const day = select('Birthday day', 'Μέρα', Array.from({ length: 31 }, (_, i) => [two(i + 1), String(i + 1)]), bornDay);
    const month = select('Birthday month', 'Μήνας', MONTHS.map((m, i) => [two(i + 1), m]), bornMonth);
    return [
      h('header', { class: 'sheet-head' }, preview, h('div', null, h('h2', null, `Αλλαγή: ${friend.name}`))),
      h('form', {
        class: 'stack',
        onSubmit: (e) => {
          e.preventDefault();
          const birthday = day.value && month.value ? `${month.value}-${day.value}` : '';
          ctx.store.updateFriend(id, { name: name.value, color, birthday });
          closeSheet();
        },
      },
        h('label', { class: 'label' }, 'Όνομα', name),
        h('div', { class: 'label' }, 'Γενέθλια', h('div', { class: 'birthday-pick' }, day, month)),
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
        toast('Αφαιρέθηκε. Τα παλιά stats μένουν.');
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
    toast('Το backup αποθηκεύτηκε');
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
    if (err.name !== 'AbortError') toast('Δεν αποθηκεύτηκε το backup');
  }
}

function importBackup(ctx, file) {
  openSheet(() => [
    h('header', { class: 'sheet-head' }, h('div', null, h('h2', null, 'Restore backup;'), h('p', null, `Όλα στην εφαρμογή θα αντικατασταθούν από το “${file.name}”.`))),
    confirmButton('Replace my data', async () => {
      try {
        if (file.size > 5_000_000) throw new Error('Το αρχείο είναι πολύ μεγάλο.');
        ctx.store.importData(await file.text());
        toast('Το backup επανήλθε');
      } catch (err) {
        toast(err instanceof SyntaxError ? 'Το αρχείο δεν είναι έγκυρο JSON.' : err.message);
      }
      closeSheet();
    }, 'btn primary'),
  ]);
}

const STATUS = {
  idle: 'Συνδεδεμένο.',
  busy: 'Γίνεται publish…',
  offline: 'Δεν συνδέθηκε στο GitHub. Θα ξαναδοκιμάσει όταν έχεις ίντερνετ.',
  denied: 'Το GitHub απέρριψε το key. Κάνε Disconnect και φτιάξε καινούργιο.',
  conflict: 'Αυτό το κινητό και τα online stats δεν ταιριάζουν (άλλο κινητό, Safari αντί για το εικονίδιο της εφαρμογής ή σβησμένα δεδομένα). Ποια να μείνουν;',
};

/** The saved places that are suggested while typing. */
function placesSection(ctx) {
  const { store } = ctx;
  const input = h('input', { type: 'text', class: 'field', placeholder: 'Νέο στέκι', maxlength: 40, autocapitalize: 'words', 'aria-label': 'New place' });
  const visits = (name) => store.state.hangouts.filter((x) => x.places.some((p) => p.toLowerCase() === name.toLowerCase())).length;
  return h('section', null,
    sectionTitle('Στέκια'),
    h('div', { class: 'list' },
      store.state.places.map((place) => h('div', { class: 'item' },
        h('b', null, place),
        visits(place) > 0 && h('small', { class: 'muted' }, plural(visits(place), ['φορά', 'φορές'])),
        confirmButton('Remove', () => store.removePlace(place), 'link'))),
      h('form', {
        class: 'add-action add-place',
        onSubmit: (e) => {
          e.preventDefault();
          if (!input.value.trim()) return;
          if (store.state.places.some((p) => p.toLowerCase() === input.value.trim().toLowerCase())) return toast('Υπάρχει ήδη');
          store.addPlace(input.value, { silent: false });
        },
      }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Add'))));
}

/** Connect this phone once, then every change is published for visitors. */
function shareSection(ctx) {
  const { publisher } = ctx;
  const body = h('div', { class: 'stack share' });

  const connectForm = () => {
    const input = h('input', { type: 'password', class: 'field', placeholder: 'Κόλλησε το key', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'GitHub key' });
    return [
      h('ol', { class: 'steps' },
        h('li', null, h('a', { href: KEY_PAGE, target: '_blank', rel: 'noopener noreferrer' }, 'Άνοιξε τη σελίδα του GitHub key')),
        h('li', null, 'Στο Repository access διάλεξε “Only select repositories” και μετά το rokapls-stats.'),
        h('li', null, 'Πάτα Generate token, αντίγραψέ το και κόλλησέ το από κάτω.')),
      h('form', {
        class: 'add-row connect',
        onSubmit: async (e) => {
          e.preventDefault();
          if (!input.value.trim()) return;
          await publisher.connect(input.value);
          if (publisher.state === 'live') toast('Συνδέθηκε. Οι επισκέπτες βλέπουν τα stats σου.');
          if (publisher.state === 'denied') {
            publisher.disconnect();
            toast('Το GitHub απέρριψε το key');
          }
        },
      }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Connect')),
    ];
  };

  const connected = () => {
    const { state, at } = publisher;
    const live = `Οι επισκέπτες είναι ενημερωμένοι${at ? `, publish στις ${fmtTime(at)}` : ''}.`;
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
  return h('section', null, sectionTitle('Για τους επισκέπτες'), body);
}

export function renderCrew(ctx) {
  const { store } = ctx;
  const { settings, actions } = store.state;

  const actionLabel = h('input', { type: 'text', class: 'field', placeholder: 'π.χ. Έφερε σνακ', maxlength: 24, 'aria-label': 'New action name' });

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
    standinSection(ctx),
    addFriendForm(ctx),
    h('div', { class: 'list' }, store.activeFriends().length
      ? store.activeFriends().map((f) => h('button', { type: 'button', class: 'item', onClick: () => editFriend(ctx, f.id) }, picture(f, 'sm'), h('b', null, f.name), personFor(f)?.admin && h('em', { class: 'admin-tag' }, 'Admin'), h('span', null, 'Edit')))
      : h('p', { class: 'muted' }, 'Κανένας φίλος ακόμα.')),

    h('section', null,
      sectionTitle('Έξτρα καταγραφές'),
      h('div', { class: 'list' },
        actions.filter((a) => !a.archived).map((a) => h('div', { class: 'item' },
          h('b', null, a.label),
          confirmButton('Remove', () => store.removeAction(a.id), 'link'))),
        h('form', {
          class: 'add-action',
          onSubmit: (e) => {
            e.preventDefault();
            if (!actionLabel.value.trim()) return;
            if (!store.addAction(actionLabel.value)) toast('Υπάρχει ήδη');
          },
        }, actionLabel, h('button', { type: 'submit', class: 'btn primary' }, 'Add')))),

    placesSection(ctx),

    shareSection(ctx),

    h('section', { class: 'stack' },
      sectionTitle('Backup'),
      h('p', null, `Τελευταίο backup: ${settings.lastBackupAt ? new Date(settings.lastBackupAt).toLocaleDateString('el-GR') : 'ποτέ'}`),
      h('button', { type: 'button', class: 'btn primary', onClick: () => exportBackup(ctx) }, 'Save backup'),
      h('button', { type: 'button', class: 'btn outline', onClick: () => picker.click() }, 'Restore from backup'),
      picker),

    h('button', { type: 'button', class: 'btn outline wide lock-now', onClick: () => ctx.lock() }, 'Log out'),
  ];
}
