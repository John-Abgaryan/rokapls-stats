// A made-up month, for looking at Wrapped outside the few days it is open. Nothing is saved.
import { dayKey, timeOnDay } from '../store.js';
import { shiftMonth, monthName } from '../month.js';
import { STARTER_PLACES } from '../places.js';

const STAND_INS = ['Alex', 'Blanto', 'Giorgos', 'Kwstas', 'Panos', 'Sterg'];
const COLORS = ['#6fd3ff', '#ffd166', '#9ef08a', '#c9a0ff', '#ff9f68', '#7ef0d0'];

export function demoWrapped(friends, today = dayKey(Date.now())) {
  const real = friends.filter((f) => !f.archived);
  const crew = real.length > 2 ? real : STAND_INS.map((name, i) => ({ id: `demo${i}`, name, color: COLORS[i], archived: false }));
  const month = today.slice(0, 7);
  let seed = 7;
  const pick = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const clock = (minutes) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

  const night = (day) => {
    let id = 0;
    const events = [];
    const log = (friend, type, time, amount) => events.push({ id: `e${day}-${(id += 1)}`, friendId: friend.id, type, at: timeOnDay(day, time), ...(amount ? { amount } : {}) });
    const out = crew.filter(() => pick(10) < 7);
    const present = out.length > 1 ? out : crew.slice(0, 2);
    present.forEach((f, i) => {
      const arrived = 20 * 60 + 30 + i * 4 + pick(45);
      log(f, 'arrived', clock(arrived));
      log(f, 'left', clock(arrived + 100 + pick(200)));
    });
    log(present[pick(present.length)], 'idea', '20:00');
    log(present[pick(present.length)], 'paid', '23:00', 12 + pick(60));
    if (pick(3)) log(present[pick(present.length)], 'drove', '21:00');
    if (!pick(4)) log(crew[pick(crew.length)], 'bailed', '21:00');
    return { id: `h${day}`, day, places: [STARTER_PLACES[pick(3)], ...(pick(3) ? [] : [STARTER_PLACES[3 + pick(2)]])], createdAt: timeOnDay(day, '20:00'), endedAt: null, events };
  };

  const days = (key, numbers) => numbers.map((n) => `${key}-${String(n).padStart(2, '0')}`);
  const hangouts = [...days(shiftMonth(month, -1), [6, 13, 20, 27]), ...days(month, [2, 4, 5, 11, 12, 18, 19, 23, 26])].map(night);
  // Somebody has a birthday, so that slide can be seen too.
  const state = { friends: crew.map((f, i) => (i === 1 ? { ...f, birthday: `${month.slice(5)}-14` } : f)), actions: [], hangouts };
  return { state, period: month, label: monthName(month) };
}
