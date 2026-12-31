// Story-style recap: tap to move, hold to pause.

import { h, countUp, reducedMotion } from '../dom.js';
import { picture, money, plural, WEEKDAYS } from '../ui.js';

const SLIDE_MS = 5000;

function buildSlides(ctx, stats, label) {
  const { store } = ctx;
  const currency = store.state.settings.currency;
  const slides = [];
  const add = (build) => slides.push(build);
  const kicker = (text) => h('p', { class: 'w-kicker' }, text);
  const title = (text) => h('h2', { class: `w-title${String(text).length > 9 ? ' long' : ''}` }, text);
  const note = (text) => h('p', { class: 'w-note' }, text);
  const huge = (value, format) => countUp(h('div', { class: 'w-huge' }), value, format, 1400);
  const people = (ids) => ids.map((id) => store.friend(id)).filter(Boolean);
  const faces = (list) => h('div', { class: `w-faces${list.length > 1 ? ' many' : ''}` }, list.map((f) => picture(f, 'poster')));

  add(() => [kicker(`RokaPls ${label}`), title('Wrapped'), note('Here is what you got up to.')]);
  add(() => [kicker('You hung out'), huge(stats.hangoutCount), note(stats.hangoutCount === 1 ? 'time' : 'times')]);
  if (stats.topWeekday !== null && stats.hangoutCount > 1) {
    add(() => [kicker('Your day was'), title(WEEKDAYS[stats.topWeekday]), stats.weekStreak > 1 && note(`Best streak: ${stats.weekStreak} weeks in a row`)]);
  }
  if (stats.topPlace) {
    add(() => [kicker('The spot'), title(stats.topPlace.place), note(plural(stats.topPlace.count, ['visit', 'visits']))]);
  }
  if (stats.totalPaid > 0) {
    add(() => [kicker('Money that left your pockets'), huge(stats.totalPaid, (n) => money(Math.round(n), '')), note(currency || 'in total')]);
  }
  stats.awards.forEach((a) => {
    add(() => {
      const winners = people(a.ids);
      return [kicker(a.title), faces(winners), title(winners.map((f) => f.name).join(' & ')), note(a.unit ? plural(a.value, a.unit) : money(a.value, currency))];
    });
  });
  if (stats.topDuo) {
    add(() => {
      const pair = people(stats.topDuo.ids);
      return [kicker('Inseparable'), faces(pair), title(pair.map((f) => f.name).join(' & ')), note(`Together ${stats.topDuo.count} times`)];
    });
  }
  add(() => [
    title('The list'),
    h('div', { class: 'w-summary' }, stats.awards.map((a) => h('div', null, h('span', null, a.title), h('b', null, people(a.ids).map((f) => f.name).join(' & '))))),
    note('Screenshot this and send it to the group.'),
  ]);
  return slides;
}

export function openWrapped(ctx, stats, label) {
  const slides = buildSlides(ctx, stats, label);
  let index = 0;
  let elapsed = 0;
  let last = null;
  let frame = 0;
  let held = false;
  let downAt = 0;

  const bars = h('div', { class: 'w-bars' }, slides.map(() => h('span', null, h('i'))));
  const stage = h('div', { class: 'w-stage' });
  const close = () => {
    cancelAnimationFrame(frame);
    root.classList.add('closing');
    setTimeout(() => root.remove(), 300);
    document.body.classList.remove('sheet-open');
  };
  const root = h('div', { class: 'wrapped', role: 'dialog', 'aria-label': 'Wrapped' },
    bars,
    h('button', { type: 'button', class: 'w-close', onClick: close }, 'Close'),
    stage);

  const show = (i) => {
    index = i;
    elapsed = 0;
    root.classList.toggle('pink', i % 2 === 1); // alternate black and pink
    stage.replaceChildren(h('div', { class: 'w-slide' }, slides[i]()));
    [...bars.children].forEach((bar, n) => bar.firstChild.style.setProperty('transform', `scaleX(${n < i ? 1 : 0})`));
  };

  const tick = (t) => {
    if (!root.isConnected) return;
    const lastSlide = index === slides.length - 1;
    if (last !== null && !held && !reducedMotion()) elapsed += t - last;
    last = t;
    bars.children[index].firstChild.style.setProperty('transform', `scaleX(${lastSlide ? 1 : Math.min(1, elapsed / SLIDE_MS)})`);
    if (elapsed >= SLIDE_MS && !lastSlide) show(index + 1);
    frame = requestAnimationFrame(tick);
  };

  root.addEventListener('pointerdown', () => {
    held = true;
    downAt = performance.now();
  });
  root.addEventListener('pointercancel', () => (held = false));
  root.addEventListener('pointerup', (e) => {
    held = false;
    if (e.target.closest('button') || performance.now() - downAt > 350) return;
    if (e.clientX < innerWidth * 0.3) show(Math.max(0, index - 1));
    else if (index < slides.length - 1) show(index + 1);
  });

  document.querySelector('.toast')?.remove();
  document.body.append(root);
  document.body.classList.add('sheet-open');
  show(0);
  frame = requestAnimationFrame(tick);
}
