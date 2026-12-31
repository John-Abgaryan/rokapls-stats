import { h, openSheet, closeSheet, toast, confirmButton } from '../dom.js';
import { picture, pageTitle, sectionTitle } from '../ui.js';
import { dayKey, randomColor } from '../store.js';
import { addFriendForm } from './home.js';

const CURRENCIES = ['', '֏', '€', '$', '£', '₽'];

function editFriend(ctx, id) {
  const friend = ctx.store.friend(id);
  let color = friend.color;
  openSheet(() => {
    const name = h('input', { type: 'text', class: 'field', value: friend.name, maxlength: 30, required: true });
    const preview = picture(friend, 'lg');
    return [
      h('header', { class: 'sheet-head' }, preview, h('div', null, h('h2', null, `Edit ${friend.name}`))),
      h('form', {
        class: 'stack',
        onSubmit: (e) => {
          e.preventDefault();
          ctx.store.updateFriend(id, { name: name.value, color });
          closeSheet();
        },
      },
        h('label', { class: 'label' }, 'Name', name),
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
    pageTitle('Crew'),
    addFriendForm(ctx),
    h('div', { class: 'list' }, store.activeFriends().length
      ? store.activeFriends().map((f) => h('button', { type: 'button', class: 'item', onClick: () => editFriend(ctx, f.id) }, picture(f, 'sm'), h('b', null, f.name), h('span', null, 'Edit')))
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

    h('section', null,
      sectionTitle('Money'),
      h('div', { class: 'segmented currency' }, CURRENCIES.map((c) => h('button', {
        type: 'button',
        class: settings.currency === c ? 'on' : '',
        onClick: () => store.setSetting('currency', c),
      }, c || 'None')))),

    h('section', { class: 'stack' },
      sectionTitle('Backup'),
      h('p', { class: 'muted' }, 'Your data is stored on this phone only. Save a backup to Files or iCloud now and then.'),
      h('p', null, `Last backup: ${settings.lastBackupAt ? new Date(settings.lastBackupAt).toLocaleDateString('en-GB') : 'never'}`),
      h('button', { type: 'button', class: 'btn primary', onClick: () => exportBackup(ctx) }, 'Save backup'),
      h('button', { type: 'button', class: 'btn outline', onClick: () => picker.click() }, 'Restore from backup'),
      picker),

    h('section', { class: 'stack' },
      sectionTitle('App'),
      h('button', { type: 'button', class: 'btn outline lock-now', onClick: () => ctx.lock() }, 'Lock the app'),
      confirmButton('Erase everything', () => {
        store.eraseAll();
        toast('All data erased');
      }, 'btn danger')),
  ];
}
