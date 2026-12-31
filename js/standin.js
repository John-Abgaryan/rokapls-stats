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

const until = (expires) => `${new Date(expires).toLocaleDateString('en-GB', { weekday: 'long' })} ${fmtTime(expires)}`;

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
      toast(error.status ? error.message : 'No connection');
      return false;
    }
  };
  const accept = async () => {
    let added = [];
    const done = await finish(async () => {
      added = nights.map((night) => ctx.store.mergeNight(night)).filter(Boolean);
      // Keep it on the server rather than lose it.
      if (!added.length) throw Object.assign(new Error('Nobody in it is in your crew, so it was not added'), { status: 400 });
      await ctx.gallery.endStandin();
    }, 'Added to your stats');
    if (done) hangoutSheet(ctx, added.at(-1).id); // show where it went
  };
  openSheet(() => [
    h('header', { class: 'sheet-head' }, h('div', null, h('h2', null, `${name}’s night`))),
    nights.map((night) => [
      sectionTitle([fmtDay(night.day, { weekday: 'short', day: 'numeric', month: 'short' }), night.places.join(' + ')].filter(Boolean).join(' · ')),
      timeline({ ...ctx, admin: false }, night),
    ]),
    h('button', {
      type: 'button',
      class: 'btn primary accept-night',
      onClick: accept,
    }, 'Accept'),
    confirmButton('Discard', () => finish(() => ctx.gallery.discardNight(), 'Discarded')),
  ]);
}

export function inboxBanner(ctx) {
  if (!inbox.night || !inbox.pass) return null;
  return h('button', { type: 'button', class: 'banner inbox', onClick: () => reviewSheet(ctx) },
    h('p', null, h('b', null, `${inbox.pass.name} sent a night. `), 'Tap to check it.'),
    h('span', null, '›'));
}

async function share(pass) {
  const text = `You're the RokaPls stand-in. Open ${location.origin}${location.pathname}, tap "I'm the stand-in" and enter ${pass.code}`;
  try {
    if (navigator.share) return await navigator.share({ text });
    await navigator.clipboard.writeText(text);
    toast('Copied');
  } catch (error) {
    if (error.name !== 'AbortError') toast('Could not share. Read them the code.');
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
      toast(error.status ? error.message : 'No connection');
    }
    draw();
  };
  const draw = () => {
    const { pass } = inbox;
    let parts;
    if (!ctx.publisher.connected) parts = [h('p', { class: 'muted' }, 'Connect your GitHub key first.')];
    else if (pass) {
      parts = [
        h('p', null, h('b', null, pass.name), ` until ${until(pass.expires)}`),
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
  return h('section', null, sectionTitle('Stand-in for tonight'), body);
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

  const adminName = () => ctx.store.state.friends.find((f) => personFor(f)?.admin)?.name ?? 'the admin';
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
      toast(`Sent to ${adminName()}`);
    } catch (error) {
      toast(error.status ? error.message : 'No connection. Try again.');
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
              if (!reply.pass) return toast('Wrong code');
              save({ code, ...reply.pass });
              seed();
              closeSheet();
              onChange();
              ctx.go('home');
            } catch {
              toast('No connection');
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
