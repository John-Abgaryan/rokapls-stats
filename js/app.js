import { createStore } from './store.js';
import { h, toast } from './dom.js';
import { requireUnlock } from './lock.js';
import { clearSession } from './auth.js';
import { createPublisher, loadShared } from './sync.js';
import { renderHome } from './views/home.js';
import { renderHistory } from './views/history.js';
import { renderStats } from './views/stats.js';
import { renderCrew } from './views/crew.js';
import { renderGallery } from './views/gallery.js';
import { createGallery } from './gallery-api.js';
import { mountTabBar } from '../vendor/tabbar.js';

const HISTORY = { id: 'history', label: 'History', render: renderHistory };
const STATS = { id: 'stats', label: 'Stats', render: renderStats };
const GALLERY = { id: 'gallery', label: 'Gallery', render: renderGallery };
const ADMIN_TABS = [{ id: 'home', label: 'Tonight', render: renderHome }, HISTORY, STATS, GALLERY, { id: 'crew', label: 'Crew', render: renderCrew }];
const VISITOR_TABS = [STATS, HISTORY, GALLERY];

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
  const tabs = admin ? ADMIN_TABS : VISITOR_TABS;
  const main = document.getElementById('app');
  const nav = document.getElementById('tabs');
  // Visitors never write to this phone's own log.
  const store = createStore(admin ? window.localStorage : memoryStorage());
  const publisher = admin ? createPublisher({ store, key, storage: window.localStorage }) : null;
  let tab = 0;
  let direction = null;

  const ctx = {
    store,
    admin,
    publisher,
    gallery: createGallery(token, { ownerKey: () => publisher?.token }),
    shared: 'loading', // visitors only: loading, ready, empty or error
    go(id) {
      const next = tabs.findIndex((t) => t.id === id);
      if (next === tab) return window.scrollTo({ top: 0, behavior: 'smooth' });
      direction = next > tab ? 'right' : 'left';
      tab = next;
      render(true);
      bar.setActive(tab);
      window.scrollTo(0, 0);
    },
    refresh: (animate = false) => render(animate),
    lock() {
      clearSession(localStorage, sessionStorage);
      localStorage.removeItem(SHARED_CACHE);
      location.reload();
    },
    flash(friendId) {
      main.querySelector(`[data-friend="${CSS.escape(friendId)}"]`)?.classList.add('flash');
    },
  };

  function render(animate = false) {
    const view = h('div', { class: `view${animate ? ' enter' : ''}`, 'data-dir': animate && direction },
      tabs[tab].render(ctx),
      !admin && h('button', { type: 'button', class: 'link logout', onClick: () => ctx.lock() }, 'Log out'));
    main.replaceChildren(view);
  }

  nav.style.maxWidth = `${Math.min(tabs.length * 104, 532)}px`;
  const bar = mountTabBar(nav, {
    tabs: tabs.map(({ id, label }) => ({ id, label })),
    backdrop: main,
    onSelect: (index) => ctx.go(tabs[index].id),
  });

  store.subscribe(() => render(false));
  store.onError(() => toast('Could not save. Storage may be full or blocked.'));
  document.addEventListener('sheetclosed', () => render(false));

  if (admin) {
    let warned = null;
    publisher.watch((state) => {
      if (state === 'live') warned = null;
      if ((state === 'conflict' || state === 'denied') && warned !== state) {
        warned = state;
        toast('Visitors are not getting updates. See Crew.');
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
  bar.setActive(tab);

  if (admin) {
    publisher.sync();
    navigator.storage?.persist?.().catch(() => {});
  } else {
    const cached = localStorage.getItem(SHARED_CACHE);
    try {
      if (cached) show(cached);
    } catch {
      localStorage.removeItem(SHARED_CACHE);
    }
    pull();
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && pull());
  }
}

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

requireUnlock().then(start);
