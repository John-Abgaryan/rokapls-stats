// The stand-in: a friend who logs the night when the admin can't go. The admin picks them and gets
// a code that works for one night. The friend logs on their own phone and sends the night over,
// and nothing is added until the admin accepts it.
import { h, openSheet, closeSheet, toast, confirmButton } from './dom.js';
import { picture, fmtDay, fmtTime, sectionTitle } from './ui.js';
import { createStore, sanitize, dayKey } from './store.js';
import { personFor } from './people.js';
import { timeline, hangoutSheet } from './sheets.js';

/** The code stops working at noon after the night, so there is time to send it in the morning. */
export function standinExpiry(now = Date.now()) {
  const [y, m, d] = dayKey(now).split('-').map(Number);
  return new Date(y, m - 1, d + 1, 12).getTime();
}

const until = (expires) => `${new Date(expires).toLocaleDateString('el-GR', { weekday: 'long' })} ${fmtTime(expires)}`;

// ---------- the admin's phone ----------

export const inbox = { pass: null, night: null };

/** Asks the server who the stand-in is and whether a night has arrived. */
export async function checkInbox(ctx) {
  try {
    const { pass, night } = await ctx.gallery.standin();
    inbox.pass = pass;
    inbox.night = night;
  } catch {
    // Offline: what was last seen stays.
  }
}

function cleanNight(raw) {
  try {
    return sanitize({ version: 1, friends: [], hangouts: [raw] }).hangouts[0] ?? null;
  } catch {
    return null;
  }
}

function reviewSheet(ctx) {
  const nights = (inbox.night?.hangouts ?? []).map(cleanNight).filter(Boolean);
  const { name } = inbox.pass;
  const finish = async (call, message) => {
    try {
      await call();
      await checkInbox(ctx);
      closeSheet();
      toast(message);
      ctx.refresh();
      return true;
    } catch (error) {
      toast(error.status ? error.message : 'Δεν υπάρχει σύνδεση');
      return false;
    }
  };
  const accept = async () => {
    let added = [];
    const done = await finish(async () => {
      added = nights.map((night) => ctx.store.mergeNight(night)).filter(Boolean);
      // Keep it on the server rather than lose it.
      if (!added.length) throw Object.assign(new Error('Κανείς από αυτούς δεν είναι στο Gang, οπότε δεν μπήκε'), { status: 400 });
      await ctx.gallery.endStandin();
    }, 'Μπήκε στα stats σου');
    if (done) hangoutSheet(ctx, added.at(-1).id); // show where it went
  };
  openSheet(() => [
    h('header', { class: 'sheet-head' }, h('div', null, h('h2', null, `Βραδιά: ${name}`))),
    nights.map((night) => [
      sectionTitle([fmtDay(night.day, { weekday: 'short', day: 'numeric', month: 'short' }), night.places.join(' + ')].filter(Boolean).join(' · ')),
      timeline({ ...ctx, admin: false }, night),
    ]),
    h('button', {
      type: 'button',
      class: 'btn primary accept-night',
      onClick: accept,
    }, 'Accept'),
    confirmButton('Discard', () => finish(() => ctx.gallery.discardNight(), 'Απορρίφθηκε')),
  ]);
}

export function inboxBanner(ctx) {
  if (!inbox.night || !inbox.pass) return null;
  return h('button', { type: 'button', class: 'banner inbox', onClick: () => reviewSheet(ctx) },
    h('p', null, h('b', null, `${inbox.pass.name}: έστειλε βραδιά. `), 'Πάτα να τη δεις.'),
    h('span', null, '›'));
}

async function share(pass) {
  const text = `Είσαι το RokaPls stand-in. Άνοιξε το ${location.origin}${location.pathname}, πάτα "I'm the stand-in" και γράψε ${pass.code}`;
  try {
    if (navigator.share) return await navigator.share({ text });
    await navigator.clipboard.writeText(text);
    toast('Αντιγράφηκε');
  } catch (error) {
    if (error.name !== 'AbortError') toast('Δεν στάλθηκε. Πες του τον κωδικό.');
  }
}

/** The Gang page section where the admin picks the stand-in. */
export function standinSection(ctx) {
  const body = h('div', { class: 'stack' });
  const change = async (call) => {
    try {
      await call();
      await checkInbox(ctx);
    } catch (error) {
      toast(error.status ? error.message : 'Δεν υπάρχει σύνδεση');
    }
    draw();
  };
  const draw = () => {
    const { pass } = inbox;
    let parts;
    if (!ctx.publisher.connected) parts = [h('p', { class: 'muted' }, 'Σύνδεσε πρώτα το GitHub key.')];
    else if (pass) {
      parts = [
        h('p', null, h('b', null, pass.name), ` μέχρι ${until(pass.expires)}`),
        h('div', { class: 'code' }, pass.code),
        inboxBanner(ctx),
        h('button', { type: 'button', class: 'btn primary share-code', onClick: () => share(pass) }, 'Send them the code'),
        confirmButton('Cancel stand-in', () => change(() => ctx.gallery.endStandin()), 'link'),
      ];
    } else {
      parts = [h('div', { class: 'strip pick-standin' }, ctx.store.activeFriends().filter((f) => !personFor(f)?.admin).map((f) =>
        h('button', {
          type: 'button',
          class: 'mini',
          onClick: () => change(() => ctx.gallery.startStandin({ name: f.name, day: dayKey(Date.now()), expires: standinExpiry() })),
        }, picture(f, 'md'), h('span', null, f.name))))];
    }
    body.replaceChildren(...parts.filter(Boolean));
  };
  draw();
  checkInbox(ctx).then(draw);
  return h('section', null, sectionTitle('Stand-in για απόψε'), body);
}

// ---------- the friend's phone ----------

const SESSION = 'rokapls:standin';

/** `onChange` is called whenever stand-in mode starts, ends or becomes available. */
export function standinMode(ctx, { onChange, storage = window.localStorage }) {
  // Kept apart from everything else, and saved, so closing the app mid-night loses nothing.
  const draft = createStore({
    getItem: (key) => storage.getItem(`${SESSION}:${key}`),
    setItem: (key, value) => storage.setItem(`${SESSION}:${key}`, value),
  });
  let session = null;
  try {
    session = JSON.parse(storage.getItem(SESSION));
  } catch {
    // An unreadable session is the same as none.
  }
  if (session && !(session.expires > Date.now())) session = null;
  let available = false;

  const adminName = () => ctx.store.state.friends.find((f) => personFor(f)?.admin)?.name ?? 'admin';
  const save = (value) => {
    session = value;
    if (value) storage.setItem(SESSION, JSON.stringify(value));
    else storage.removeItem(SESSION);
  };

  /** Gives the night's log the current crew, places and actions from the published stats. */
  function seed() {
    const published = ctx.store.state;
    if (!session || !published.friends.length) return;
    draft.importData(JSON.stringify({
      version: 1,
      friends: published.friends,
      actions: published.actions,
      places: [...published.places, ...draft.state.places],
      hangouts: draft.state.hangouts.filter((x) => x.day >= session.day), // older nights were already dealt with
    }));
  }

  async function check() {
    if (session && !(session.expires > Date.now())) save(null);
    try {
      const reply = await ctx.gallery.standin(session?.code);
      available = reply.active;
      if (session) save(reply.pass ? { ...session, ...reply.pass } : null);
    } catch {
      // Offline: carry on logging.
    }
    onChange();
  }

  async function send() {
    const nights = draft.state.hangouts.filter((x) => x.events.length).slice(-3);
    try {
      await ctx.gallery.sendNight(session.code, nights);
      toast(`Στάλθηκε στον ${adminName()}`);
    } catch (error) {
      toast(error.status ? error.message : 'Δεν υπάρχει σύνδεση. Δοκίμασε ξανά.');
      if (error.status === 403) check();
    }
  }

  function enter() {
    openSheet(() => {
      const input = h('input', { type: 'text', class: 'field big', placeholder: 'CODE', maxlength: 6, autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Stand-in code' });
      return [
        h('header', { class: 'sheet-head' }, h('div', null, h('h2', null, 'Stand-in'))),
        h('form', {
          class: 'stack',
          onSubmit: async (e) => {
            e.preventDefault();
            const code = input.value.trim().toUpperCase();
            if (!code) return;
            try {
              const reply = await ctx.gallery.standin(code);
              if (!reply.pass) return toast('Λάθος κωδικός');
              save({ code, ...reply.pass });
              seed();
              closeSheet();
              onChange();
              ctx.go('home');
            } catch {
              toast('Δεν υπάρχει σύνδεση');
            }
          },
        }, input, h('button', { type: 'submit', class: 'btn primary' }, 'Start')),
      ];
    });
  }

  return {
    draft,
    seed,
    check,
    send,
    enter,
    adminName,
    get active() {
      return !!session;
    },
    get available() {
      return available;
    },
  };
}
