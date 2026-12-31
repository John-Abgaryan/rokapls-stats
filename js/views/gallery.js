import { h, toast, confirmButton } from '../dom.js';
import { pageTitle, emptyState, plural } from '../ui.js';
import { shrink } from '../shrink.js';

let cache = null; // the last list from the server
let cachedAt = 0;
let problem = null;
let progress = null; // text while photos are uploading
let loading = null;
let target = null; // the gallery element currently on screen

const size = (bytes) => (bytes < 1e9 ? `${Math.ceil(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

function load(ctx) {
  loading ??= ctx.gallery.list()
    .then((list) => {
      cache = list;
      cachedAt = Date.now();
      problem = null;
    })
    .catch((error) => {
      problem = error.status === 401 ? 'Your password does not open the gallery. Log out and back in.' : 'Check your internet, then open this again.';
    })
    .finally(() => {
      loading = null;
      draw(ctx);
    });
  return loading;
}

async function add(ctx, files) {
  if (progress || !files.length) return;
  let added = 0;
  let failure = null;
  for (let i = 0; i < files.length; i += 1) {
    progress = `Adding ${i + 1} of ${files.length}. Keep the app open.`;
    draw(ctx);
    try {
      await ctx.gallery.upload(await shrink(files[i]));
      added += 1;
    } catch (error) {
      failure = error.status ? error.message : error.message === 'Could not read that photo' ? error.message : 'No connection';
      if (error.status === 401 || error.status === 403 || error.status === 507) break;
    }
  }
  progress = null;
  await loading; // a list requested before the last upload would be stale
  await load(ctx);
  toast(failure ? `Added ${added} of ${files.length}. ${failure}.` : `Added ${plural(added, ['photo', 'photos'])}`);
}

function openViewer(ctx, start) {
  const photos = [...cache.photos];
  const { ticket } = cache;
  const canEdit = cache.canEdit && ctx.publisher?.connected;
  let index = start;

  const images = photos.map(() => h('img', { alt: 'Photo', crossorigin: 'anonymous' }));
  const strip = h('div', { class: 'viewer-strip' }, images.map((img) => h('figure', null, img)));
  const counter = h('span', null);
  const close = () => {
    root.remove();
    document.body.classList.remove('sheet-open');
  };

  // Only the photo on screen and its neighbours are downloaded.
  const show = (i) => {
    index = Math.max(0, Math.min(photos.length - 1, i));
    for (let n = index - 1; n <= index + 1; n += 1) {
      if (images[n] && !images[n].src) images[n].src = ctx.gallery.src('full', photos[n].id, ticket);
    }
    counter.textContent = `${index + 1} / ${photos.length}`;
  };

  const remove = async () => {
    const { id } = photos[index];
    try {
      await ctx.gallery.remove(id);
      cache.photos = cache.photos.filter((p) => p.id !== id);
      close();
      draw(ctx);
      toast('Photo deleted');
      load(ctx);
    } catch (error) {
      toast(error.status ? error.message : 'No connection');
    }
  };

  // A new button per photo, so a half-confirmed delete never carries over to the next one.
  const foot = h('div', { class: 'viewer-foot' });
  const resetFoot = () => foot.replaceChildren(canEdit
    ? confirmButton('Delete photo', remove)
    : h('p', { class: 'muted small' }, 'Hold the photo to save it.'));

  const root = h('div', { class: 'viewer', role: 'dialog', 'aria-label': 'Photo' },
    h('div', { class: 'viewer-bar' }, counter, h('button', { type: 'button', class: 'viewer-close', onClick: close }, 'Close')),
    strip,
    foot);

  strip.addEventListener('scroll', () => {
    const i = Math.round(strip.scrollLeft / strip.clientWidth);
    if (i === index) return;
    show(i);
    resetFoot();
  }, { passive: true });

  document.body.append(root);
  document.body.classList.add('sheet-open');
  strip.scrollLeft = start * strip.clientWidth;
  show(start);
  resetFoot();
}

// One file input for the whole session, outside the screen: redrawing while the iPhone's
// photo picker is open must not throw away the selection.
let picker = null;
function pickPhotos(ctx) {
  if (!picker) {
    picker = h('input', {
      type: 'file',
      accept: 'image/*',
      multiple: true,
      class: 'hidden',
      onChange: () => {
        const files = [...picker.files];
        picker.value = '';
        add(ctx, files);
      },
    });
    document.body.append(picker);
  }
  picker.click();
}

function draw(ctx) {
  if (!target) return;
  const count = cache?.photos.length;

  const parts = [
    pageTitle('Gallery', count === undefined ? null : plural(count, ['photo', 'photos'])),
    ctx.admin && !ctx.publisher.connected && h('div', { class: 'stack' },
      h('p', { class: 'muted' }, 'To add or delete photos, connect your GitHub key first.'),
      h('button', { type: 'button', class: 'btn outline', onClick: () => ctx.go('crew') }, 'Go to Crew')),
    ctx.admin && ctx.publisher.connected && h('div', { class: 'stack' },
      h('button', { type: 'button', class: 'btn primary add-photos', disabled: !!progress, onClick: () => pickPhotos(ctx) }, progress ? 'Uploading' : 'Add photos'),
      progress && h('p', { class: 'progress' }, progress),
      cache && h('p', { class: 'muted small' }, `${size(cache.used)} of ${size(cache.limit)} used`)),
  ];

  if (!cache) parts.push(problem ? emptyState('Could not load', problem) : emptyState('Loading', 'Getting the photos.'));
  else if (!count) parts.push(emptyState('No photos yet', ctx.admin ? 'Add the first ones.' : 'Check back later.'));
  else {
    parts.push(h('div', { class: 'photos' }, cache.photos.map((photo, i) =>
      h('button', { type: 'button', 'aria-label': `Photo ${i + 1}`, onClick: () => openViewer(ctx, i) },
        h('img', { alt: '', loading: 'lazy', crossorigin: 'anonymous', src: ctx.gallery.src('thumb', photo.id, cache.ticket) })))));
  }
  target.replaceChildren(...parts.filter(Boolean));
}

export function renderGallery(ctx) {
  target = h('div', { class: 'gallery' });
  draw(ctx);
  if (Date.now() - cachedAt > 30000) load(ctx);
  return [target];
}
