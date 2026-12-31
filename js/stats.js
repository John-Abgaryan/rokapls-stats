// Pure functions that turn the raw log into stats and awards.

import { BUILTIN_ACTIONS } from './store.js';

const minute = (ts) => Math.floor(ts / 60000);
const DAY_MS = 86400000;

/** Day key to a whole-day number, independent of time zone and daylight saving. */
function dayNumber(day) {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

/**
 * Who was first and last for an event type. Needs two or more people at different
 * times, otherwise nobody gets credit.
 * Arrivals count in the exact order they were tapped (matching the 1st/2nd/3rd on screen).
 * Departures within the same minute count as leaving together.
 */
export function firstAndLast(hangout, type) {
  const events = hangout.events.filter((e) => e.type === type);
  if (events.length < 2) return { first: [], last: [] };
  const when = type === 'arrived' ? (e) => e.at : (e) => minute(e.at);
  const times = events.map(when);
  const min = Math.min(...times);
  const max = Math.max(...times);
  if (min === max) return { first: [], last: [] };
  return {
    first: events.filter((e) => when(e) === min).map((e) => e.friendId),
    last: events.filter((e) => when(e) === max).map((e) => e.friendId),
  };
}

export function yearsWithData(state) {
  const years = new Set(state.hangouts.filter((h) => h.events.length).map((h) => Number(h.day.slice(0, 4))));
  return [...years].sort((a, b) => b - a);
}

/** Longest run of consecutive weeks (Monday-based) with at least one hangout. */
function weekStreak(days) {
  // Day 0 (1970-01-01) was a Thursday, so +3 aligns weeks to Monday.
  const weeks = [...new Set(days.map((d) => Math.floor((dayNumber(d) + 3) / 7)))].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  weeks.forEach((w, i) => {
    run = i && w === weeks[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

export function computeStats(state, year = null) {
  const hangouts = state.hangouts.filter((h) => h.events.length && (year == null || h.day.startsWith(`${year}-`)));
  const actions = [...BUILTIN_ACTIONS, ...state.actions];
  const attends = new Set(actions.filter((a) => a.attends).map((a) => a.id));

  const people = new Map(
    state.friends.map((f) => [
      f.id,
      {
        ...f,
        attended: 0, firstIn: 0, lastIn: 0, firstOut: 0, lastOut: 0,
        ideas: 0, payments: 0, paidTotal: 0,
        lateSum: 0, lateCount: 0, staySum: 0, stayCount: 0,
        custom: {},
      },
    ]),
  );

  const weekdays = Array(7).fill(0);
  const places = new Map();
  const duos = new Map();
  let totalPaid = 0;
  let paymentsCount = 0;

  for (const h of hangouts) {
    const [y, m, d] = h.day.split('-').map(Number);
    weekdays[new Date(y, m - 1, d).getDay()] += 1;

    if (h.place) {
      const key = h.place.toLowerCase();
      const entry = places.get(key) ?? { place: h.place, count: 0 };
      entry.count += 1;
      places.set(key, entry);
    }

    const present = new Set();
    const arrivals = new Map();
    for (const e of h.events) {
      const p = people.get(e.friendId);
      if (!p) continue;
      if (attends.has(e.type)) present.add(e.friendId);
      if (e.type === 'arrived') arrivals.set(e.friendId, e.at);
      else if (e.type === 'idea') p.ideas += 1;
      else if (e.type === 'paid') {
        p.payments += 1;
        p.paidTotal += e.amount ?? 0;
        paymentsCount += 1;
        totalPaid += e.amount ?? 0;
      } else if (e.type !== 'left') {
        p.custom[e.type] = (p.custom[e.type] ?? 0) + 1;
      }
    }

    const inOrder = firstAndLast(h, 'arrived');
    const outOrder = firstAndLast(h, 'left');
    inOrder.first.forEach((id) => people.get(id) && (people.get(id).firstIn += 1));
    inOrder.last.forEach((id) => people.get(id) && (people.get(id).lastIn += 1));
    outOrder.first.forEach((id) => people.get(id) && (people.get(id).firstOut += 1));
    outOrder.last.forEach((id) => people.get(id) && (people.get(id).lastOut += 1));

    if (arrivals.size >= 2) {
      const start = Math.min(...arrivals.values());
      for (const [id, at] of arrivals) {
        const p = people.get(id);
        p.lateSum += (at - start) / 60000;
        p.lateCount += 1;
      }
    }

    for (const e of h.events) {
      if (e.type !== 'left') continue;
      const p = people.get(e.friendId);
      const at = arrivals.get(e.friendId);
      if (p && at !== undefined && e.at > at) {
        p.staySum += (e.at - at) / 60000;
        p.stayCount += 1;
      }
    }

    present.forEach((id) => (people.get(id).attended += 1));
    const ids = [...present].sort();
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const key = `${ids[i]}|${ids[j]}`;
        duos.set(key, (duos.get(key) ?? 0) + 1);
      }
    }
  }

  const friends = [...people.values()]
    .map((p) => ({
      ...p,
      rate: hangouts.length ? p.attended / hangouts.length : 0,
      avgLate: p.lateCount ? Math.round(p.lateSum / p.lateCount) : null,
      avgStay: p.stayCount ? Math.round(p.staySum / p.stayCount) : null,
    }))
    .filter((p) => !p.archived || p.attended || p.ideas || Object.keys(p.custom).length);

  let topDuo = null;
  for (const [key, count] of duos) {
    if (count > (topDuo?.count ?? 1)) topDuo = { ids: key.split('|'), count };
  }

  const bestWeekday = Math.max(...weekdays);

  return {
    hangoutCount: hangouts.length,
    totalPaid,
    paymentsCount,
    topWeekday: bestWeekday ? weekdays.indexOf(bestWeekday) : null,
    weekStreak: weekStreak(hangouts.map((h) => h.day)),
    topPlace: [...places.values()].sort((a, b) => b.count - a.count)[0] ?? null,
    topDuo,
    friends,
    awards: awards(friends, totalPaid > 0),
  };
}

const AWARDS = [
  { key: 'attended', emoji: '🏆', title: 'Always There', unit: ['hangout', 'hangouts'], get: (p) => p.attended },
  { key: 'firstIn', emoji: '🐦', title: 'Early Bird', unit: ['time first', 'times first'], get: (p) => p.firstIn },
  { key: 'lastIn', emoji: '🐢', title: 'Fashionably Late', unit: ['time last', 'times last'], get: (p) => p.lastIn },
  { key: 'ideas', emoji: '🧠', title: 'The Mastermind', unit: ['idea', 'ideas'], get: (p) => p.ideas },
  { key: 'bank', emoji: '💳', title: 'The Bank', unit: ['payment', 'payments'], get: (p) => p.payments },
  { key: 'lastOut', emoji: '🦉', title: 'Night Owl', unit: ['time last out', 'times last out'], get: (p) => p.lastOut },
  { key: 'firstOut', emoji: '💨', title: 'Irish Goodbye', unit: ['early exit', 'early exits'], get: (p) => p.firstOut },
  { key: 'drove', emoji: '🚗', title: 'The Driver', unit: ['ride', 'rides'], get: (p) => p.custom.drove ?? 0 },
  { key: 'bailed', emoji: '🙈', title: 'The Flake', unit: ['bail', 'bails'], get: (p) => p.custom.bailed ?? 0 },
];

function awards(friends, hasAmounts) {
  return AWARDS.flatMap((award) => {
    const byMoney = award.key === 'bank' && hasAmounts;
    const get = byMoney ? (p) => p.paidTotal : award.get;
    const best = Math.max(0, ...friends.map(get));
    if (!best) return [];
    return [{
      key: award.key,
      emoji: award.emoji,
      title: award.title,
      unit: byMoney ? null : award.unit,
      value: best,
      ids: friends.filter((p) => get(p) === best).map((p) => p.id),
    }];
  });
}
