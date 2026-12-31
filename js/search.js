// Finding hangouts by tags. Every tag has to match.

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const GREEK_DAYS = ['Κυριακή', 'Δευτέρα', 'Τρίτη', 'Τετάρτη', 'Πέμπτη', 'Παρασκευή', 'Σάββατο'];
const GREEK_MONTHS = ['Ιανουάριος Ιανουαρίου', 'Φεβρουάριος Φεβρουαρίου', 'Μάρτιος Μαρτίου', 'Απρίλιος Απριλίου', 'Μάιος Μαΐου', 'Ιούνιος Ιουνίου', 'Ιούλιος Ιουλίου', 'Αύγουστος Αυγούστου', 'Σεπτέμβριος Σεπτεμβρίου', 'Οκτώβριος Οκτωβρίου', 'Νοέμβριος Νοεμβρίου', 'Δεκέμβριος Δεκεμβρίου'];

/** Lower case and without accents, so Greek is found however it is typed. */
export const plain = (text) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Everything about a hangout that free text can find. */
function words(hangout, friendName, actionLabel, spoken) {
  const [year, month, day] = hangout.day.split('-').map(Number);
  const weekday = new Date(year, month - 1, day).getDay();
  return plain([
    ...(spoken ? ['φωνητικό φωνητικά voice note'] : []),
    ...hangout.places,
    ...hangout.events.map((e) => friendName(e.friendId)),
    ...hangout.events.map((e) => actionLabel(e.type)),
    `${WEEKDAYS[weekday]} ${day} ${MONTHS[month - 1]} ${year}`,
    `${GREEK_DAYS[weekday]} ${day} ${GREEK_MONTHS[month - 1]} ${year}`,
  ].join(' | '));
}

/**
 * filters: [{ kind: 'member' | 'action', id } | { kind: 'spot' | 'text', label } | { kind: 'voice' }]
 * With both members and an action chosen, one of those members has to have done it.
 */
export function searchHangouts(hangouts, filters, { friendName, actionLabel, hasVoice = () => false }) {
  const members = filters.filter((f) => f.kind === 'member').map((f) => f.id);
  return hangouts.filter((hangout) => filters.every((filter) => {
    if (filter.kind === 'voice') return hasVoice(hangout);
    if (filter.kind === 'member') return hangout.events.some((e) => e.friendId === filter.id);
    if (filter.kind === 'spot') return hangout.places.some((p) => p.toLowerCase() === filter.label.toLowerCase());
    if (filter.kind === 'action') {
      return hangout.events.some((e) => e.type === filter.id && (!members.length || members.includes(e.friendId)));
    }
    return words(hangout, friendName, actionLabel, hasVoice(hangout)).includes(plain(filter.label));
  }));
}
