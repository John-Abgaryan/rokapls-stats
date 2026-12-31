import { h } from '../dom.js';
import { pageTitle, emptyState, plural } from '../ui.js';
import { library, loadPhotos, watchPhotos, photoGrid, pickPhotos, canChangePhotos } from '../photos.js';

const size = (bytes) => (bytes < 1e9 ? `${Math.ceil(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

export function renderGallery(ctx) {
  const root = h('div', { class: 'gallery' });
  const draw = () => {
    const { list, problem, progress } = library;
    const count = list?.photos.length;
    const parts = [
      pageTitle('Gallery', count === undefined ? null : plural(count, ['φωτογραφία', 'φωτογραφίες'])),
      ctx.admin && !ctx.publisher.connected && h('div', { class: 'stack' },
        h('p', { class: 'muted' }, 'Για να προσθέσεις ή να σβήσεις φωτογραφίες, σύνδεσε πρώτα το GitHub key.'),
        h('button', { type: 'button', class: 'btn outline', onClick: () => ctx.go('crew') }, 'Go to Gang')),
      canChangePhotos(ctx) && h('div', { class: 'stack' },
        h('button', { type: 'button', class: 'btn primary add-photos', disabled: !!progress, onClick: () => pickPhotos(ctx) }, progress ? 'Uploading' : 'Add photos'),
        progress && h('p', { class: 'progress' }, progress),
        list && h('p', { class: 'muted small' }, `Χρησιμοποιούνται ${size(list.used)} από ${size(list.limit)}`)),
    ];
    if (!list) parts.push(problem ? emptyState('Δεν φόρτωσε', problem) : emptyState('Φόρτωση'));
    else if (!count) parts.push(emptyState('Καμία φωτογραφία ακόμα'));
    else parts.push(photoGrid(ctx, list.photos));
    root.replaceChildren(...parts.filter(Boolean));
  };
  draw();
  watchPhotos(root, draw);
  loadPhotos(ctx);
  return [root];
}
