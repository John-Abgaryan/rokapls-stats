import { createStore } from './store.js';
import { h, toast } from './dom.js';
import { renderHome } from './views/home.js';
import { renderHistory } from './views/history.js';
import { renderStats } from './views/stats.js';
import { renderCrew } from './views/crew.js';

const TABS = [
  { id: 'home', label: 'Tonight', icon: '🎉', render: renderHome },
  { id: 'history', label: 'History', icon: '🗓️', render: renderHistory },
  { id: 'stats', label: 'Stats', icon: '📊', render: renderStats },
  { id: 'crew', label: 'Crew', icon: '🫂', render: renderCrew },
];

const main = document.getElementById('app');
const nav = document.getElementById('tabs');

const store = createStore(window.localStorage);
let tab = 'home';

const ctx = {
  store,
  go(next) {
    if (next === tab) return window.scrollTo({ top: 0, behavior: 'smooth' });
    tab = next;
    render(true);
    window.scrollTo(0, 0);
  },
  refresh: (animate = false) => render(animate),
  flash(friendId) {
    main.querySelector(`[data-friend="${CSS.escape(friendId)}"]`)?.classList.add('flash');
  },
};

function render(animate = false) {
  const current = TABS.find((t) => t.id === tab);
  const view = h('div', { class: `view${animate ? ' enter' : ''}` }, current.render(ctx));
  main.replaceChildren(view);
  nav.style.setProperty('--tab', TABS.indexOf(current));
  nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
}

nav.append(
  h('span', { class: 'indicator' }),
  ...TABS.map((t) => h('button', { type: 'button', 'data-tab': t.id, onClick: () => ctx.go(t.id) }, h('span', { class: 'icon' }, t.icon), h('span', null, t.label))),
);

store.subscribe(() => render(false));
store.onError(() => toast('Could not save. Storage may be full or blocked.'));
document.addEventListener('sheetclosed', () => render(false));

// "Tonight" changes at 6 am, so redraw when the app comes back to the foreground.
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && render(false));
window.addEventListener('storage', () => store.reload());

render(true);

navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
