import { createStore } from './store.js';
import { h, toast } from './dom.js';
import { requireUnlock } from './lock.js';
import { lock } from './auth.js';
import { renderHome } from './views/home.js';
import { renderHistory } from './views/history.js';
import { renderStats } from './views/stats.js';
import { renderCrew } from './views/crew.js';
import { mountTabBar } from '../vendor/tabbar.js';

const TABS = [
  { id: 'home', label: 'Tonight', render: renderHome },
  { id: 'history', label: 'History', render: renderHistory },
  { id: 'stats', label: 'Stats', render: renderStats },
  { id: 'crew', label: 'Crew', render: renderCrew },
];

function start() {
  const main = document.getElementById('app');
  const store = createStore(window.localStorage);
  let tab = 0;
  let direction = null;

  const ctx = {
    store,
    go(id) {
      const next = TABS.findIndex((t) => t.id === id);
      if (next === tab) return window.scrollTo({ top: 0, behavior: 'smooth' });
      direction = next > tab ? 'right' : 'left';
      tab = next;
      render(true);
      bar.setActive(tab);
      window.scrollTo(0, 0);
    },
    refresh: (animate = false) => render(animate),
    lock() {
      lock(localStorage, sessionStorage);
      location.reload();
    },
    flash(friendId) {
      main.querySelector(`[data-friend="${CSS.escape(friendId)}"]`)?.classList.add('flash');
    },
  };

  function render(animate = false) {
    const view = h('div', { class: `view${animate ? ' enter' : ''}`, 'data-dir': animate && direction }, TABS[tab].render(ctx));
    main.replaceChildren(view);
  }

  const bar = mountTabBar(document.getElementById('tabs'), {
    tabs: TABS.map(({ id, label }) => ({ id, label })),
    backdrop: main,
    onSelect: (index) => ctx.go(TABS[index].id),
  });

  store.subscribe(() => render(false));
  store.onError(() => toast('Could not save. Storage may be full or blocked.'));
  document.addEventListener('sheetclosed', () => render(false));

  // "Tonight" changes at 6 am, so redraw when the app comes back to the foreground.
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && render(false));
  window.addEventListener('storage', () => store.reload());

  render(true);
  bar.setActive(tab);
  navigator.storage?.persist?.().catch(() => {});
}

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

requireUnlock().then(start);
