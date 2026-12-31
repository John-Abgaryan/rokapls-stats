// Finding hangouts by tags. Every tag has to match.

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** Everything about a hangout that free text can find. */
function words(hangout, friendName, actionLabel) {
  const [year, month, day] = hangout.day.split('-').map(Number);
  return [
    ...hangout.places,
    ...hangout.events.map((e) => friendName(e.friendId)),
    ...hangout.events.map((e) => actionLabel(e.type)),
    `${WEEKDAYS[new Date(year, month - 1, day).getDay()]} ${day} ${MONTHS[month - 1]} ${year}`,
  ].join(' | ').toLowerCase();
}

/**
 * filters: [{ kind: 'member' | 'action', id } | { kind: 'spot' | 'text', label }]
 * With both members and an action chosen, one of those members has to have done it.
 */
export function searchHangouts(hangouts, filters, { friendName, actionLabel }) {
  const members = filters.filter((f) => f.kind === 'member').map((f) => f.id);
  return hangouts.filter((hangout) => filters.every((filter) => {
    if (filter.kind === 'member') return hangout.events.some((e) => e.friendId === filter.id);
    if (filter.kind === 'spot') return hangout.places.some((p) => p.toLowerCase() === filter.label.toLowerCase());
    if (filter.kind === 'action') {
      return hangout.events.some((e) => e.type === filter.id && (!members.length || members.includes(e.friendId)));
    }
    return words(hangout, friendName, actionLabel).includes(filter.label.toLowerCase());
  }));
}
