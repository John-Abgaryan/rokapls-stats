import { createStore } from './store.js';
import { watchText } from './fit.js';
import { h, toast } from './dom.js';
import { requireUnlock } from './lock.js';
import { clearSession } from './auth.js';
import { createPublisher, loadShared } from './sync.js';
import { renderHome, endSetup } from './views/home.js';
import { setPeople, forgetPeople, importPeople } from './people.js';
import { renderHistory } from './views/history.js';
import { renderStats } from './views/stats.js';
import { renderCrew } from './views/crew.js';
import { renderGallery } from './views/gallery.js';
import { renderCalendar } from './views/calendar.js';
import { createGallery } from './gallery-api.js';
import { mountTabBar, mountBackground } from '../vendor/tabbar.js';

/** The bottom bar, the same for everyone. */
const PAGES = [
  { id: 'stats', label: 'Stats', render: renderStats },
  { id: 'history', label: 'History', render: renderHistory },
  { id: 'calendar', label: 'Calendar', render: renderCalendar },
  { id: 'gallery', label: 'Gallery', render: renderGallery },
];
/** The extra bar above it, for the admin only. */
const ADMIN_PAGES = [
  { id: 'home', label: 'Tonight', render: renderHome },
  { id: 'crew', label: 'Gang', render: renderCrew },
];

/** The last published stats a visitor saw, for opening without internet. */
const SHARED_CACHE = 'rokapls:shared';
const NOTHING = '{"version":1,"friends":[],"hangouts":[]}';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function start({ role, key, token }) {
  const admin = role === 'admin';
  const pages = admin ? [...ADMIN_PAGES, ...PAGES] : PAGES;
  const main = document.getElementById('app');
  // Visitors never write to this phone's own log.
  const store = createStore(admin ? window.localStorage : memoryStorage());
  const publisher = admin ? createPublisher({ store, key, storage: window.localStorage }) : null;
  const bars = [];
  let page = pages[0];
  let direction = null;

  const ctx = {
    store,
    admin,
    publisher,
    gallery: createGallery(token, { ownerKey: () => publisher?.token }),
    shared: 'loading', // visitors only: loading, ready, empty or error
    go(id) {
      const next = pages.find((p) => p.id === id);
      if (next === page) return window.scrollTo({ top: 0, behavior: 'smooth' });
      direction = pages.indexOf(next) > pages.indexOf(page) ? 'right' : 'left';
      page = next;
      render(true);
      highlight();
      window.scrollTo(0, 0);
    },
    refresh: (animate = false) => render(animate),
    lock() {
      clearSession(localStorage, sessionStorage);
      localStorage.removeItem(SHARED_CACHE);
      forgetPeople();
      location.reload();
    },
    flash(friendId) {
      main.querySelector(`[data-friend="${CSS.escape(friendId)}"]`)?.classList.add('flash');
    },
  };

  function render(animate = false) {
    const view = h('div', { class: `view${animate ? ' enter' : ''}`, 'data-dir': animate && direction },
      page.render(ctx),
      !admin && h('button', { type: 'button', class: 'link logout', onClick: () => ctx.lock() }, 'Log out'));
    main.replaceChildren(view);
  }

  function addBar(element, list, compact) {
    const bar = mountTabBar(element, {
      tabs: list.map(({ id, label }) => ({ id, label })),
      backdrop: document.getElementById('page'), // the glass shows the background too
      compact,
      onSelect: (index) => ctx.go(list[index].id),
    });
    bars.push({ bar, list });
  }

  // Only the bar that holds the current page shows a selection.
  const highlight = () => bars.forEach(({ bar, list }) => bar.setActive(list.indexOf(page)));

  document.body.classList.toggle('has-admin', admin);
  addBar(document.getElementById('tabs'), PAGES, false);
  if (admin) addBar(document.getElementById('admin-tabs'), ADMIN_PAGES, true);

  store.subscribe(() => render(false));
  store.onError(() => toast('Could not save. Storage may be full or blocked.'));
  document.addEventListener('sheetclosed', () => render(false));

  if (admin) {
    let warned = null;
    publisher.watch((state) => {
      if (state === 'live') warned = null;
      if ((state === 'conflict' || state === 'denied') && warned !== state) {
        warned = state;
        toast('Visitors are not getting updates. See Gang.');
      }
    });
    store.onChange(() => publisher.schedule());
    window.addEventListener('online', () => publisher.sync());
    window.addEventListener('storage', () => store.reload());
    // "Tonight" changes at 6 am, so redraw on return. Also send anything not yet published.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') render(false);
      publisher.sync();
    });
  }

  let shown = null;
  function show(text) {
    const first = ctx.shared === 'loading';
    ctx.shared = text === null ? 'empty' : 'ready';
    shown = text;
    store.importData(text ?? NOTHING); // redraws through subscribe
    if (first) render(true);
  }
  async function pull() {
    try {
      const text = await loadShared(key);
      if (text !== shown || ctx.shared !== 'ready') show(text);
      if (text === null) localStorage.removeItem(SHARED_CACHE);
      else localStorage.setItem(SHARED_CACHE, text);
    } catch {
      if (ctx.shared === 'ready') return;
      ctx.shared = 'error';
      render(false);
    }
  }

  render(true);
  highlight();

  async function loadCrew() {
    try {
      setPeople((await ctx.gallery.crew()).people);
    } catch {
      // Offline: the pictures saved on this device stay.
    }
    if (admin && importPeople(store)) endSetup();
    render(false);
  }

  if (admin) {
    // Publishing first: an empty phone takes the online stats before the crew is added.
    publisher.sync().then(loadCrew);
    navigator.storage?.persist?.().catch(() => {});
  } else {
    const cached = localStorage.getItem(SHARED_CACHE);
    try {
      if (cached) show(cached);
    } catch {
      localStorage.removeItem(SHARED_CACHE);
    }
    pull();
    loadCrew();
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && pull());
  }
}

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

mountBackground(document.getElementById('background'));
watchText();
requireUnlock().then(start);
