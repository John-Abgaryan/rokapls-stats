// Pure functions that turn the raw log into stats and awards.

import { BUILTIN_ACTIONS, DAY_START_HOUR } from './store.js';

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

/** The months ("YYYY-MM") with at least one hangout, oldest first. */
export function monthsWithData(state) {
  return [...new Set(state.hangouts.filter((h) => h.events.length).map((h) => h.day.slice(0, 7)))].sort();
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
        biggestBill: 0, run: 0, streak: 0, afterMidnight: 0, weeknights: 0, visited: new Set(),
        custom: {},
      },
    ]),
  );

  const weekdays = Array(7).fill(0);
  const places = new Map();
  const duos = new Map();
  let totalPaid = 0;
  let paymentsCount = 0;
  let totalMinutes = 0;
  let longest = null; // longest night out
  let turnout = null; // most people in one night
  let bill = null; // biggest single payment
  let latest = null; // latest anyone went home

  const ordered = [...hangouts].sort((a, b) => a.day.localeCompare(b.day) || a.createdAt - b.createdAt);
  for (const h of ordered) {
    const [y, m, d] = h.day.split('-').map(Number);
    weekdays[new Date(y, m - 1, d).getDay()] += 1;

    for (const place of h.places) {
      const key = place.toLowerCase();
      const entry = places.get(key) ?? { place, count: 0 };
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
        p.biggestBill = Math.max(p.biggestBill, e.amount ?? 0);
        if (e.amount > (bill?.amount ?? 0)) bill = { amount: e.amount, friendId: e.friendId, day: h.day };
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

    let lastLeft = 0;
    for (const e of h.events) {
      if (e.type !== 'left') continue;
      const p = people.get(e.friendId);
      if (p) {
        const clock = new Date(e.at);
        if (clock.getHours() < DAY_START_HOUR) p.afterMidnight += 1;
        // Minutes since the night began, so 02:00 counts as later than 23:00.
        const night = (clock.getHours() * 60 + clock.getMinutes() - DAY_START_HOUR * 60 + 1440) % 1440;
        if (night > (latest?.night ?? -1)) latest = { night, at: e.at, friendId: e.friendId, day: h.day };
        lastLeft = Math.max(lastLeft, e.at);
      }
      const at = arrivals.get(e.friendId);
      if (p && at !== undefined && e.at > at) {
        p.staySum += (e.at - at) / 60000;
        p.stayCount += 1;
      }
    }

    const minutes = arrivals.size && lastLeft ? Math.round((lastLeft - Math.min(...arrivals.values())) / 60000) : 0;
    if (minutes > 0 && minutes < 1440) {
      totalMinutes += minutes;
      if (minutes > (longest?.minutes ?? 0)) longest = { day: h.day, minutes, places: h.places };
    }
    const weeknight = [1, 2, 3, 4].includes(new Date(y, m - 1, d).getDay());
    for (const p of people.values()) {
      p.run = present.has(p.id) ? p.run + 1 : 0;
      p.streak = Math.max(p.streak, p.run);
    }
    present.forEach((id) => {
      const p = people.get(id);
      p.attended += 1;
      if (weeknight) p.weeknights += 1;
      h.places.forEach((place) => p.visited.add(place.toLowerCase()));
    });

    const ids = [...present].sort();
    if (ids.length > (turnout?.ids.length ?? 0)) turnout = { day: h.day, ids, places: h.places };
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
      missed: hangouts.length - p.attended,
      spots: p.visited.size,
      avgLate: p.lateCount ? Math.round(p.lateSum / p.lateCount) : null,
      avgStay: p.stayCount ? Math.round(p.staySum / p.stayCount) : null,
    }))
    .filter((p) => !p.archived || p.attended || p.ideas || Object.keys(p.custom).length);

  // Pairs who were out together at least twice, closest first.
  const pairs = [...duos]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => ({ ids: key.split('|'), count }));
  const rankedPlaces = [...places.values()].sort((a, b) => b.count - a.count);

  const bestWeekday = Math.max(...weekdays);

  return {
    hangoutCount: hangouts.length,
    totalPaid,
    paymentsCount,
    topWeekday: bestWeekday ? weekdays.indexOf(bestWeekday) : null,
    weekStreak: weekStreak(hangouts.map((h) => h.day)),
    topPlace: rankedPlaces[0] ?? null,
    topDuo: pairs[0] ?? null,
    places: rankedPlaces,
    duos: pairs.slice(0, 3),
    days: ordered.map((h) => h.day),
    weekdays,
    totalMinutes,
    longest,
    turnout,
    bill,
    latest,
    friends,
    awards: awards(friends, totalPaid > 0),
  };
}

// `low` means the smallest number wins, `contested` needs two people with different numbers,
// `min` is the least that earns it. `get` returns null for someone who is not in the running.
const AWARDS = [
  { key: 'attended', title: 'Always There', about: 'Ήρθε στις περισσότερες εξόδους', unit: ['έξοδος', 'έξοδοι'], get: (p) => p.attended },
  { key: 'firstIn', title: 'Early Bird', about: 'Έφτασε πρώτος τις πιο πολλές φορές', unit: ['φορά πρώτος', 'φορές πρώτος'], get: (p) => p.firstIn },
  { key: 'lastIn', title: 'Fashionably Late', about: 'Έφτασε τελευταίος τις πιο πολλές φορές', unit: ['φορά τελευταίος', 'φορές τελευταίος'], get: (p) => p.lastIn },
  { key: 'punctual', title: 'Clockwork', about: 'Φτάνει σχεδόν μαζί με τον πρώτο', kind: 'late', low: true, contested: true, get: (p) => (p.lateCount > 1 ? p.avgLate : null) },
  { key: 'slowpoke', title: 'Slowpoke', about: 'Τους έχει όλους να περιμένουν', kind: 'late', contested: true, get: (p) => (p.lateCount > 1 ? p.avgLate : null) },
  { key: 'ideas', title: 'The Mastermind', about: 'Είχε τις περισσότερες ιδέες', unit: ['ιδέα', 'ιδέες'], get: (p) => p.ideas },
  { key: 'bank', title: 'The Bank', about: 'Πλήρωσε τα περισσότερα', unit: ['πληρωμή', 'πληρωμές'], get: (p) => p.payments },
  { key: 'bigbill', title: 'Big Spender', about: 'Πλήρωσε τον μεγαλύτερο λογαριασμό', kind: 'money', get: (p) => p.biggestBill },
  { key: 'streak', title: 'On A Roll', about: 'Το μεγαλύτερο σερί χωρίς απουσία', unit: ['στη σειρά', 'στη σειρά'], min: 3, get: (p) => p.streak },
  { key: 'marathon', title: 'The Marathon', about: 'Έμεινε έξω τις περισσότερες ώρες', kind: 'time', get: (p) => Math.round(p.staySum) },
  { key: 'lastOut', title: 'Night Owl', about: 'Έφυγε τελευταίος τις πιο πολλές φορές', unit: ['φορά τελευταίος', 'φορές τελευταίος'], get: (p) => p.lastOut },
  { key: 'vampire', title: 'Vampire', about: 'Έξω μετά τα μεσάνυχτα πιο συχνά', unit: ['ξενύχτι', 'ξενύχτια'], get: (p) => p.afterMidnight },
  { key: 'firstOut', title: 'Irish Goodbye', about: 'Έφυγε πρώτος τις πιο πολλές φορές', unit: ['φορά έφυγε πρώτος', 'φορές έφυγε πρώτος'], get: (p) => p.firstOut },
  { key: 'explorer', title: 'The Explorer', about: 'Πήγε στα περισσότερα στέκια', unit: ['στέκι', 'στέκια'], min: 2, get: (p) => p.spots },
  { key: 'weeknight', title: 'School Night', about: 'Έξω πιο πολύ Δευτέρα με Πέμπτη', unit: ['καθημερινή', 'καθημερινές'], min: 2, get: (p) => p.weeknights },
  { key: 'drove', title: 'The Driver', about: 'Οδήγησε τις πιο πολλές φορές', unit: ['φορά οδηγός', 'φορές οδηγός'], get: (p) => p.custom.drove ?? 0 },
  { key: 'bailed', title: 'The Flake', about: 'Έστησε τους άλλους πιο πολύ', unit: ['στήσιμο', 'στησίματα'], get: (p) => p.custom.bailed ?? 0 },
  { key: 'ghost', title: 'The Ghost', about: 'Έλειψε από τις περισσότερες εξόδους', unit: ['απουσία', 'απουσίες'], min: 2, get: (p) => (p.archived ? null : p.missed) },
];

function awards(friends, hasAmounts) {
  return AWARDS.flatMap((award) => {
    const byMoney = award.key === 'bank' && hasAmounts;
    const get = byMoney ? (p) => p.paidTotal : award.get;
    const scored = friends.map((p) => [p.id, get(p)]).filter(([, value]) => value !== null);
    if (!scored.length) return [];
    const values = scored.map(([, value]) => value);
    const low = Math.min(...values);
    const high = Math.max(...values);
    if (award.contested && low === high) return [];
    const best = award.low ? low : high;
    if (!award.low && best < (award.min ?? 1) && !byMoney) return [];
    if (byMoney && !best) return [];
    return [{
      key: award.key,
      title: award.title,
      about: award.about,
      kind: byMoney ? 'money' : award.kind ?? 'count',
      unit: award.unit,
      value: best,
      ids: scored.filter(([, value]) => value === best).map(([id]) => id),
    }];
  });
}
