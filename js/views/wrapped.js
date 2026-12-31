// Story-style recap: tap to move, hold to pause.

import { h, countUp, burst, reducedMotion } from '../dom.js';
import { avatar, money, plural, WEEKDAYS } from '../ui.js';

const SLIDE_MS = 5000;

function buildSlides(ctx, stats, label) {
  const { store } = ctx;
  const currency = store.state.settings.currency;
  const slides = [];
  const add = (hue, build) => slides.push({ hue, build });
  const big = (value, format) => countUp(h('div', { class: 'w-huge' }), value, format, 1400);
  const people = (ids) => ids.map((id) => store.friend(id)).filter(Boolean);
  const faces = (list) => h('div', { class: 'w-faces' }, list.map((f) => avatar(f, list.length > 2 ? 'xl' : 'xxl')));

  add(265, () => [h('div', { class: 'w-emoji' }, '🎁'), h('h2', null, 'RokaPls Wrapped'), h('p', null, `${label}. Let’s see what you lot got up to.`)]);
  add(215, () => [h('p', null, 'You hung out'), big(stats.hangoutCount), h('p', null, stats.hangoutCount === 1 ? 'time' : 'times')]);
  if (stats.topWeekday !== null && stats.hangoutCount > 1) {
    add(165, () => [h('div', { class: 'w-emoji' }, '📅'), h('p', null, 'Your day was'), h('h2', null, WEEKDAYS[stats.topWeekday]), stats.weekStreak > 1 && h('p', null, `Best streak: ${stats.weekStreak} weeks in a row`)]);
  }
  if (stats.topPlace) {
    add(20, () => [h('div', { class: 'w-emoji' }, '📌'), h('p', null, 'The spot'), h('h2', null, stats.topPlace.place), h('p', null, plural(stats.topPlace.count, ['visit', 'visits']))]);
  }
  if (stats.totalPaid > 0) {
    add(130, () => [h('div', { class: 'w-emoji' }, '💸'), h('p', null, 'Money that left your pockets'), big(stats.totalPaid, (n) => money(Math.round(n), currency))]);
  }
  stats.awards.forEach((a, i) => {
    add((300 + i * 47) % 360, () => {
      const winners = people(a.ids);
      return [
        h('p', null, `${a.emoji} ${a.title}`),
        faces(winners),
        h('h2', null, winners.map((f) => f.name).join(' & ')),
        h('p', null, a.unit ? plural(a.value, a.unit) : money(a.value, currency)),
      ];
    });
  });
  if (stats.topDuo) {
    add(340, () => {
      const pair = people(stats.topDuo.ids);
      return [h('p', null, '👯 Inseparable'), faces(pair), h('h2', null, pair.map((f) => f.name).join(' & ')), h('p', null, `Together ${stats.topDuo.count} times`)];
    });
  }
  add(265, () => [
    h('h2', null, 'That’s a wrap'),
    h('div', { class: 'w-summary' }, stats.awards.map((a) => h('div', null, h('span', null, `${a.emoji} ${a.title}`), h('b', null, people(a.ids).map((f) => f.name).join(' & '))))),
    h('p', null, 'Screenshot this and send it to the group.'),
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
    h('button', { type: 'button', class: 'w-close', 'aria-label': 'Close', onClick: close }, '✕'),
    stage);

  const show = (i) => {
    index = i;
    elapsed = 0;
    const slide = slides[i];
    root.style.setProperty('--hue', slide.hue);
    stage.replaceChildren(h('div', { class: 'w-slide' }, slide.build()));
    [...bars.children].forEach((bar, n) => bar.firstChild.style.setProperty('transform', `scaleX(${n < i ? 1 : 0})`));
    if (i === slides.length - 1) {
      ['🎉', '✨', '🥳'].forEach((emoji, n) => setTimeout(() => root.isConnected && burst(innerWidth * (0.2 + n * 0.3), innerHeight * 0.3, emoji, 12), n * 220));
    }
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
