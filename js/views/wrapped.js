// Story-style recap: tap to move, hold to pause.
import { h, countUp, reducedMotion } from '../dom.js';
import { picture, money, duration, plural, awardValue, fmtDay, fmtTime, icon, WEEKDAYS } from '../ui.js';
import { computeStats } from '../stats.js';
import { monthGrid, shiftMonth, monthName } from '../month.js';
import { library, photoDay } from '../photos.js';
import { createSong } from '../music.js';
import { shape, confetti } from './wrapped-art.js';

const SLIDE_MS = 6000;
const WIPES = ['circle', 'up', 'diamond', 'side'];
/** Awards with a slide of their own, then the rest in groups of four or fewer. */
const HEADLINERS = ['attended', 'ideas', 'bank'];
const CHAPTERS = [
  { title: 'On time?', theme: 'black', keys: ['firstIn', 'lastIn', 'punctual', 'slowpoke'] },
  { title: 'After dark', theme: 'plum', keys: ['lastOut', 'vampire', 'marathon', 'firstOut'] },
  { title: 'Side quests', theme: 'pink', keys: ['streak', 'bigbill', 'explorer', 'weeknight'] },
  { title: 'Heroes and flakes', theme: 'wine', keys: ['drove', 'bailed', 'ghost'] },
];

const kicker = (text) => h('p', { class: 'w-kicker' }, text);
const title = (text) => h('h2', { class: `w-title${String(text).length > 8 ? ' long' : ''}` }, text);
const note = (text) => h('p', { class: 'w-note' }, text);
const huge = (value, format) => countUp(h('div', { class: 'w-huge' }), value, format, 1500);
/** Content that is scaled down if the phone is too short for it. */
const fitted = (cls, ...children) => h('div', { class: 'w-fit' }, h('div', { class: cls }, ...children));
const delay = (seconds) => ({ '--d': `${seconds.toFixed(2)}s` });
const names = (list) => list.map((f) => f.name).join(' & ');
/** A long list of tied winners reads better as a count. `crew` is how many were in the running. */
const who = (list, crew) => (list.length < 4 ? names(list) : list.length >= crew ? 'Everyone' : `${list.length} way tie`);

function buildSlides({ ctx, state, period, label, replay }) {
  const stats = computeStats(state, period);
  const monthly = typeof period === 'string';
  const before = monthly ? shiftMonth(period, -1) : period - 1;
  const previous = computeStats(state, before);
  const person = (id) => state.friends.find((f) => f.id === id);
  const people = (ids) => ids.map(person).filter(Boolean);
  const active = stats.friends.filter((p) => p.attended).sort((a, b) => b.attended - a.attended);
  const slides = [];
  const add = (theme, build, extra) => slides.push({ theme, build, ...extra });

  // ---- opening ----
  add('plum', () => {
    const crew = active.slice(0, 9);
    const orbit = h('div', { class: 'w-orbit' },
      shape('burst', '21%', '21%', '58%', { motion: 'spin' }),
      h('b', { class: 'w-center' }, monthly ? label.slice(0, 3) : label),
      crew.map((p, i) => {
        const angle = (i / crew.length) * Math.PI * 2 - Math.PI / 2;
        return h('span', { class: 'w-orb', style: { left: `${50 + 39 * Math.cos(angle)}%`, top: `${50 + 39 * Math.sin(angle)}%`, ...delay(0.3 + i * 0.09) } }, picture(p, 'w-face'));
      }));
    return {
      art: [shape('squiggle', '-4%', '0', '28%'), shape('spark', '82%', '4%', '14%', { tone: 'ink', motion: 'pulse' }), shape('dots', '78%', '80%', '20%', { tone: 'soft' }), fitted('w-centered', orbit)],
      copy: [kicker(`RokaPls ${label}`), title('Wrapped'), note('Here is what you got up to.')],
    };
  });

  // ---- how often ----
  add('pink', () => {
    const count = stats.hangoutCount;
    const diff = count - previous.hangoutCount;
    const beforeName = monthly ? monthName(before) : String(before);
    const compare = !previous.hangoutCount ? '' : diff === 0 ? ` Same as ${beforeName}.` : ` ${Math.abs(diff)} ${diff > 0 ? 'more' : 'fewer'} than ${beforeName}.`;
    let picturePart;
    if (monthly) {
      const [year, month] = period.split('-').map(Number);
      const out = new Set(stats.days);
      picturePart = fitted('w-cal', monthGrid(year, month - 1).map((day, i) =>
        h('span', { class: !day ? 'blank' : out.has(day) ? 'on' : '', style: delay(0.2 + i * 0.022) })));
    } else {
      const months = Array(12).fill(0);
      stats.days.forEach((day) => (months[Number(day.slice(5, 7)) - 1] += 1));
      picturePart = chart(months, ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']);
    }
    return {
      art: [shape('rings', '76%', '-6%', '30%', { tone: 'soft', motion: 'pulse' }), shape('half', '-8%', '82%', '30%'), picturePart],
      copy: [kicker('You hung out'), huge(count), note(`${count === 1 ? 'time' : 'times'}.${compare}`)],
    };
  });

  // ---- time together ----
  if (stats.totalMinutes >= 60) {
    add('black', () => {
      const { longest, latest } = stats;
      const lines = [`Longest night: ${duration(longest.minutes)} on ${fmtDay(longest.day, { day: 'numeric', month: 'long' })}${longest.places[0] ? ` at ${longest.places[0]}` : ''}.`];
      if (latest) lines.push(`Latest home: ${person(latest.friendId)?.name} at ${fmtTime(latest.at)}.`);
      const clock = h('div', { class: 'w-clock' }, h('i', { class: 'hour' }), h('i', { class: 'minute' }), Array.from({ length: 12 }, (_, i) => h('span', { style: { '--a': `${i * 30}deg` } })));
      return {
        art: [shape('burst', '68%', '-4%', '36%', { motion: 'spin' }), shape('zigzag', '-6%', '84%', '34%'), shape('spark', '6%', '6%', '16%', { tone: 'ink', motion: 'pulse' }), fitted('w-centered', clock)],
        copy: [kicker('Time spent together'), huge(stats.totalMinutes / 60, (n) => `${Math.round(n)}h`), note(lines.join(' '))],
      };
    });
  }

  // ---- favourite day ----
  if (stats.topWeekday !== null && stats.hangoutCount > 1) {
    add('wine', () => {
      const order = [1, 2, 3, 4, 5, 6, 0];
      return {
        art: [shape('flower', '78%', '-8%', '28%', { motion: 'spin' }), shape('checker', '-10%', '-6%', '24%', { tone: 'soft' }), chart(order.map((d) => stats.weekdays[d]), order.map((d) => WEEKDAYS[d].slice(0, 2)), order.indexOf(stats.topWeekday))],
        copy: [kicker('Your day was'), title(WEEKDAYS[stats.topWeekday]), stats.weekStreak > 1 && note(`Best streak: ${stats.weekStreak} weeks in a row.`)],
      };
    });
  }

  // ---- spots ----
  if (stats.topPlace) {
    add('cream', () => ({
      art: [
        shape('squiggle', '66%', '-4%', '36%'), shape('triangle', '-6%', '80%', '24%', { motion: 'spin' }),
        fitted('w-ranks', stats.places.slice(0, 3).map((p, i) => h('div', { style: delay(0.25 + i * 0.18) },
          h('b', null, String(i + 1)), h('span', { 'data-fit': true }, p.place), h('small', null, plural(p.count, ['visit', 'visits']))))),
      ],
      copy: [kicker('The spot'), title(stats.topPlace.place), note(`${plural(stats.places.length, ['place', 'different places'])} in total.`)],
    }));
  }

  // ---- money ----
  if (stats.totalPaid > 0) {
    add('pink', () => {
      const coins = [[6, 8, 84], [62, 2, 62], [36, 30, 124], [78, 40, 74], [10, 56, 58], [52, 68, 92], [82, 78, 46]];
      const top = stats.bill && person(stats.bill.friendId);
      return {
        art: coins.map(([x, y, size], i) => h('span', { class: 'w-coin', style: { left: `${x}%`, top: `${y}%`, '--s': `${size}px`, ...delay(0.15 + i * 0.12) } }, '\u20ac')),
        copy: [
          kicker('Money that left your pockets'),
          huge(stats.totalPaid, (n) => money(n === stats.totalPaid ? n : Math.round(n))),
          note(`${money(Math.round(stats.totalPaid / stats.hangoutCount))} a night on average.${top ? ` Biggest bill: ${money(stats.bill.amount)}, paid by ${top.name}.` : ''}`),
        ],
      };
    });
  }

  // ---- photos ----
  const photos = (library.list?.photos ?? []).filter((p) => photoDay(p).startsWith(`${period}-`));
  if (photos.length) {
    add('black', () => {
      const pick = photos.filter((_, i) => i % Math.ceil(photos.length / 6) === 0).slice(0, 6);
      return {
        art: [shape('star', '82%', '-6%', '22%', { motion: 'spin' }), shape('rings', '-10%', '76%', '30%', { tone: 'soft' }),
          fitted(`w-photos${pick.length === 1 ? ' one' : ''}`, pick.map((p, i) => h('span', { style: { '--r': `${[-5, 4, 3, -4, -3, 5][i]}deg`, ...delay(0.2 + i * 0.16) } },
            h('img', { alt: '', crossorigin: 'anonymous', src: ctx.gallery.src('thumb', p.id, library.list.ticket) }))))],
        copy: [kicker('There is proof'), huge(photos.length), note(photos.length === 1 ? 'photo in the gallery.' : 'photos in the gallery.')],
      };
    });
  }

  // ---- biggest turnout ----
  if (stats.turnout?.ids.length > 2) {
    add('plum', () => {
      const crowd = people(stats.turnout.ids);
      const place = stats.turnout.places[0];
      return {
        art: [shape('burst', '-12%', '-10%', '34%', { tone: 'soft', motion: 'spin' }), shape('zigzag', '68%', '86%', '34%'),
          fitted(`w-cluster${crowd.length > 6 ? ' many' : ''}`, crowd.map((f, i) => h('span', { style: delay(0.2 + i * 0.1) }, picture(f, 'w-face'))))],
        copy: [kicker('Biggest turnout'), title(`${crowd.length} of you`), note(`${fmtDay(stats.turnout.day, { weekday: 'long', day: 'numeric', month: 'long' })}${place ? ` at ${place}` : ''}.`)],
      };
    });
  }

  // ---- headline awards, one slide each ----
  const award = (key) => stats.awards.find((a) => a.key === key);
  const decor = {
    attended: ['pink', () => [shape('spark', '2%', '4%', '18%', { tone: 'ink', motion: 'pulse' }), shape('squiggle', '70%', '80%', '34%')]],
    ideas: ['wine', () => [shape('flower', '-6%', '-4%', '26%', { motion: 'spin' }), shape('spark', '80%', '74%', '20%', { motion: 'pulse' })]],
    bank: ['cream', () => [shape('dots', '-4%', '74%', '26%', { tone: 'soft' }), shape('half', '74%', '0', '30%')]],
  };
  HEADLINERS.map(award).filter(Boolean).forEach((a) => {
    const [theme, shapes] = decor[a.key];
    add(theme, () => {
      const winners = people(a.ids);
      return {
        art: [...shapes(), fitted(`w-hero${winners.length > 1 ? ' many' : ''}`,
          shape('burst', 'calc(50% - 44vw)', 'calc(50% - 44vw)', '88vw', { tone: 'soft', motion: 'spin' }),
          winners.map((f, i) => picture(f, 'w-face')))],
        copy: [kicker(a.about), title(a.title), h('p', { class: 'w-names', 'data-fit': true }, who(winners, active.length)), note(winners.length < 4 ? awardValue(a) : `${awardValue(a)}. ${names(winners)}.`)],
        party: true,
      };
    });
  });

  // ---- the other awards, as cards ----
  CHAPTERS.forEach((chapter) => {
    const list = chapter.keys.map(award).filter(Boolean);
    if (!list.length) return;
    add(chapter.theme, () => ({
      art: [shape('spark', '86%', '-3%', '16%', { motion: 'pulse' }), shape('rings', '-12%', '88%', '26%', { tone: 'soft' }),
        fitted('w-cards', list.map((a, i) => {
          const winners = people(a.ids);
          const wide = list.length === 1 || (list.length % 2 === 1 && i === list.length - 1);
          return h('div', { class: `w-card${wide ? ' wide' : ''}`, style: delay(0.2 + i * 0.35) },
            h('div', { class: 'w-stack' }, winners.slice(0, 3).map((f) => picture(f, 'w-face')), winners.length > 3 && h('i', null, `+${winners.length - 3}`)),
            h('small', null, a.title),
            h('b', { 'data-fit': true }, who(winners, active.length)),
            h('span', null, awardValue(a)));
        }))],
      copy: [kicker('Awards'), title(chapter.title)],
    }), { ms: 8000 });
  });

  // ---- closest pair ----
  if (stats.topDuo) {
    add('wine', () => {
      const pair = people(stats.topDuo.ids);
      const others = stats.duos.slice(1).map((d) => `${names(people(d.ids))} (${d.count})`);
      return {
        art: [shape('spark', '4%', '6%', '16%', { tone: 'ink', motion: 'pulse' }), shape('heart', '80%', '6%', '16%', { motion: 'pulse', delay: 0.7 }), shape('rings', '-8%', '74%', '30%', { tone: 'soft' }),
          fitted('w-duo', shape('heart', 'calc(50% - 42vw)', 'calc(50% - 40vw)', '84vw', { tone: 'soft', motion: 'pulse' }), pair.map((f) => picture(f, 'w-face')))],
        copy: [kicker('Inseparable'), h('h2', { class: 'w-title long', 'data-fit': true }, names(pair)), note(`Out together ${stats.topDuo.count} times.${others.length ? ` Next: ${others.join(', ')}.` : ''}`)],
        party: true,
      };
    });
  }

  // ---- podium ----
  if (active.length > 2) {
    add('black', () => ({
      art: [shape('star', '-6%', '0', '22%', { motion: 'spin' }), shape('star', '82%', '10%', '18%', { motion: 'spin', delay: 0.3 }),
        fitted('w-podium', [1, 0, 2].map((rank) => {
          const p = active[rank];
          return h('div', { class: `p${rank + 1}`, style: delay([1.1, 0.7, 0.3][rank]) },
            picture(p, 'w-face'), h('b', { 'data-fit': true }, p.name), h('small', null, plural(p.attended, ['night', 'nights'])), h('i', null, String(rank + 1)));
        }))],
      copy: [kicker('Who showed up most'), title('Podium')],
      party: true,
    }));
  }

  // ---- birthdays ----
  const cakes = monthly ? state.friends.filter((f) => !f.archived && f.birthday?.startsWith(period.slice(5))) : [];
  if (cakes.length) {
    add('pink', () => ({
      art: [shape('flower', '-8%', '0', '26%', { motion: 'spin' }), shape('flower', '80%', '76%', '24%', { motion: 'spin' }),
        fitted(`w-cluster${cakes.length === 1 ? ' one' : ''}`, cakes.map((f, i) => h('span', { style: delay(0.2 + i * 0.15) }, picture(f, 'w-face'))))],
      copy: [kicker('Birthday of the month'), h('h2', { class: 'w-title long', 'data-fit': true }, names(cakes)), note('One more year older. Someone owes a round.')],
      party: true,
    }));
  }

  // ---- your own card ----
  if (active.length) {
    add('plum', () => {
      const art = h('div', { class: 'w-own' });
      const list = () => art.replaceChildren(fitted('w-pick', active.map((p, i) =>
        h('button', { type: 'button', style: delay(0.15 + i * 0.07), onClick: () => card(p) }, picture(p, 'w-face'), h('b', { 'data-fit': true }, p.name)))));
      const card = (p) => {
        const won = stats.awards.filter((a) => a.ids.includes(p.id)).map((a) => a.title);
        const cell = (value, text) => h('div', null, h('b', null, value), h('span', null, text));
        art.replaceChildren(fitted('w-me',
          picture(p, 'w-face'),
          h('h3', { 'data-fit': true }, p.name),
          h('div', { class: 'w-chips' }, (won.length ? won : ['The Wildcard']).map((t) => h('span', null, t))),
          h('div', { class: 'w-grid' },
            cell(`${Math.round(p.rate * 100)}%`, 'showed up'),
            cell(String(p.attended), 'nights'),
            cell(String(p.ideas), 'ideas'),
            cell(String(p.firstIn), 'first in'),
            cell(String(p.lastOut), 'last out'),
            cell(money(p.paidTotal), 'paid')),
          h('button', { type: 'button', class: 'w-back', 'aria-label': 'Someone else', onClick: list }, icon('back'))));
        squeeze(art);
      };
      list();
      return { art: [art], copy: [kicker('Tap your face'), title('Your card')] };
    }, { hold: true });
  }

  // ---- everything on one screen ----
  add('black', () => ({
    art: [fitted('w-poster',
      h('div', { class: 'w-head' }, h('small', null, `RokaPls ${label}`), h('h3', null, 'Wrapped')),
      h('div', { class: 'w-totals' },
        h('div', null, h('b', null, String(stats.hangoutCount)), h('span', null, 'hangouts')),
        h('div', null, h('b', null, stats.totalMinutes ? `${Math.round(stats.totalMinutes / 60)}h` : String(active.length)), h('span', null, stats.totalMinutes ? 'together' : 'people')),
        h('div', null, h('b', { 'data-fit': true }, money(Math.round(stats.totalPaid))), h('span', null, 'spent'))),
      h('div', { class: 'w-list' }, stats.awards.map((a) => h('div', null, h('span', null, a.title), h('b', { 'data-fit': true }, who(people(a.ids), active.length))))),
      stats.topPlace && h('p', { class: 'w-spot' }, h('span', null, 'Spot'), h('b', { 'data-fit': true }, stats.topPlace.place)))],
    copy: [h('div', { class: 'w-end' }, note('Screenshot this for the group.'), h('button', { type: 'button', class: 'w-back', 'aria-label': 'Play again', onClick: replay }, icon('replay')))],
    party: true,
  }), { hold: true });

  return slides;
}

function chart(values, labels, top = values.indexOf(Math.max(...values))) {
  const max = Math.max(1, ...values);
  return fitted('w-chart', values.map((value, i) => h('div', { class: i === top ? 'top' : '' },
    h('b', null, value ? String(value) : ''),
    h('i', { style: { '--h': String(value / max), ...delay(0.2 + i * 0.07) } }),
    h('span', null, labels[i]))));
}

/** Scales down anything too tall for its space, so nothing is ever cut off. */
function squeeze(root) {
  root.querySelectorAll('.w-fit').forEach((box) => {
    const inner = box.firstElementChild;
    const space = box.closest('.w-art').clientHeight;
    inner.style.removeProperty('transform');
    if (inner.offsetHeight > space) inner.style.setProperty('transform', `scale(${space / inner.offsetHeight})`);
  });
}

/** `period` is a month ("YYYY-MM") or a year (number). */
export function openWrapped(ctx, { state, period, label }) {
  let index = 0;
  let elapsed = 0;
  let last = null;
  let frame = 0;
  let held = false;
  let paused = false;
  let downAt = 0;
  const slides = buildSlides({ ctx, state, period, label, replay: () => {
    setPaused(false);
    song.restart();
    show(0);
  } });
  const song = createSong(ctx); // opened by a tap, so it may start right away
  const bars = h('div', { class: 'w-bars' }, slides.map(() => h('span', null, h('i'))));
  const layers = h('div', { class: 'w-layers' });
  const onVisibility = () => (document.hidden ? song.pause() : !paused && song.play());
  const close = () => {
    cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange', onVisibility);
    song.stop();
    document.body.classList.remove('sheet-open', 'wrapped-open');
    root.classList.add('closing');
    setTimeout(() => root.remove(), 300);
  };
  const pause = h('button', { type: 'button', class: 'w-pause', 'aria-label': 'Pause', onClick: () => setPaused(!paused) }, icon('pause'));
  function setPaused(value) {
    paused = value;
    if (paused) song.pause();
    else song.play();
    pause.replaceChildren(icon(paused ? 'play' : 'pause'));
    pause.setAttribute('aria-label', paused ? 'Play' : 'Pause');
  }
  const mute = h('button', {
    type: 'button',
    class: 'w-mute',
    'aria-label': 'Mute',
    onClick: () => {
      const muted = song.toggleMute();
      mute.replaceChildren(icon(muted ? 'muted' : 'sound'));
      mute.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
    },
  }, icon('sound'));
  const root = h('div', { class: 'wrapped', role: 'dialog', 'aria-label': 'Wrapped' },
    layers,
    h('div', { class: 'w-chrome' }, bars, h('div', { class: 'w-controls' }, mute, pause, h('button', { type: 'button', class: 'w-close', 'aria-label': 'Close', onClick: close }, icon('close')))));

  function show(i) {
    index = i;
    elapsed = 0;
    const slide = slides[i];
    const old = [...layers.children];
    const art = h('div', { class: 'w-art' });
    const copy = h('div', { class: 'w-copy' });
    const layer = h('div', { class: `w-layer t-${slide.theme}${old.length ? ` in-${WIPES[i % WIPES.length]}` : ''}` }, h('div', { class: 'w-body' }, art, copy));
    layers.append(layer);
    const parts = slide.build();
    art.append(...parts.art.filter(Boolean));
    copy.append(...parts.copy.filter(Boolean));
    if (parts.party) layer.append(confetti());
    squeeze(layer);
    root.className = `wrapped t-${slide.theme}`; // the progress bars take the slide's colors
    setTimeout(() => old.forEach((o) => o.remove()), 650);
    [...bars.children].forEach((bar, n) => bar.firstChild.style.setProperty('transform', `scaleX(${n < i ? 1 : 0})`));
  }

  const tick = (t) => {
    if (!root.isConnected) return;
    const slide = slides[index];
    const ms = slide.ms ?? SLIDE_MS;
    const stays = slide.hold || index === slides.length - 1;
    if (last !== null && !held && !paused && !reducedMotion()) elapsed += t - last;
    last = t;
    bars.children[index].firstChild.style.setProperty('transform', `scaleX(${stays ? 1 : Math.min(1, elapsed / ms)})`);
    if (!stays && elapsed >= ms) show(index + 1);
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
    if (!paused) song.play();
    if (e.clientX < innerWidth * 0.3) show(Math.max(0, index - 1));
    else if (index < slides.length - 1) show(index + 1);
  });

  document.addEventListener('visibilitychange', onVisibility);
  document.querySelector('.toast')?.remove();
  document.body.append(root);
  document.body.classList.add('sheet-open', 'wrapped-open');
  show(0);
  frame = requestAnimationFrame(tick);
}
