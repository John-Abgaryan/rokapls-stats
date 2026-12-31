// The photo library shared by the Gallery and the Calendar: the list, uploading and the viewer.

import { h, toast, confirmButton } from './dom.js';
import { plural } from './ui.js';
import { shrink } from './shrink.js';
import { takenDay } from './exif.js';
import { dayKey } from './store.js';

export const library = { list: null, problem: null, progress: null, loadedAt: 0 };
const watchers = new Map();
let loading = null;

/** Calls `redraw` when the library changes, for as long as `element` stays on screen. */
export const watchPhotos = (element, redraw) => watchers.set(element, redraw);

function changed() {
  for (const [element, redraw] of watchers) {
    if (element.isConnected) redraw();
    else watchers.delete(element);
  }
}

export const photoDay = (photo) => photo.day ?? dayKey(photo.at);
export const photosOn = (day) => library.list?.photos.filter((p) => photoDay(p) === day) ?? [];
export const canChangePhotos = (ctx) => ctx.admin && ctx.publisher.connected;

export function loadPhotos(ctx, { force = false } = {}) {
  if (!force && Date.now() - library.loadedAt < 30000) return Promise.resolve();
  loading ??= ctx.gallery.list()
    .then((list) => {
      library.list = list;
      library.loadedAt = Date.now();
      library.problem = null;
    })
    .catch((error) => {
      library.problem = error.status === 401 ? 'Your password does not open the gallery. Log out and back in.' : 'Check your internet, then open this again.';
    })
    .finally(() => {
      loading = null;
      changed();
    });
  return loading;
}

/** `day` files every photo under that day; otherwise each goes to the day it was taken. */
async function add(ctx, files, day) {
  if (library.progress || !files.length) return;
  let added = 0;
  let failure = null;
  for (let i = 0; i < files.length; i += 1) {
    library.progress = `Adding ${i + 1} of ${files.length}. Keep the app open.`;
    changed();
    try {
      const filed = day ?? (await takenDay(files[i])) ?? dayKey(files[i].lastModified || Date.now());
      await ctx.gallery.upload({ ...(await shrink(files[i])), day: filed });
      added += 1;
    } catch (error) {
      failure = error.status || error.message === 'Could not read that photo' ? error.message : 'No connection';
      if (error.status === 401 || error.status === 403 || error.status === 507) break;
    }
  }
  library.progress = null;
  await loading; // a list requested before the last upload would be stale
  await loadPhotos(ctx, { force: true });
  toast(failure ? `Added ${added} of ${files.length}. ${failure}.` : `Added ${plural(added, ['photo', 'photos'])}`);
}

// One file input for the whole session, outside the screen: redrawing while the iPhone's
// photo picker is open must not throw away the selection.
let picker = null;
let pickedFor = null;
export function pickPhotos(ctx, day) {
  pickedFor = { ctx, day };
  if (!picker) {
    picker = h('input', {
      type: 'file',
      accept: 'image/*',
      multiple: true,
      class: 'hidden',
      onChange: () => {
        const files = [...picker.files];
        picker.value = '';
        add(pickedFor.ctx, files, pickedFor.day);
      },
    });
    document.body.append(picker);
  }
  picker.click();
}

export function openViewer(ctx, photos, start) {
  const { ticket, canEdit } = library.list;
  let index = start;

  const images = photos.map(() => h('img', { alt: 'Photo', crossorigin: 'anonymous' }));
  const strip = h('div', { class: 'viewer-strip' }, images.map((img) => h('figure', null, img)));
  const counter = h('span', null);
  const close = () => {
    root.remove();
    if (!document.querySelector('.backdrop:not(.closing)')) document.body.classList.remove('sheet-open');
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
      library.list.photos = library.list.photos.filter((p) => p.id !== id);
      close();
      changed();
      toast('Photo deleted');
      loadPhotos(ctx, { force: true });
    } catch (error) {
      toast(error.status ? error.message : 'No connection');
    }
  };

  // A new button per photo, so a half-confirmed delete never carries over to the next one.
  const foot = h('div', { class: 'viewer-foot' });
  const resetFoot = () => foot.replaceChildren(canEdit && canChangePhotos(ctx)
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

export function photoGrid(ctx, photos) {
  return h('div', { class: 'photos' }, photos.map((photo, i) =>
    h('button', { type: 'button', 'aria-label': `Photo ${i + 1}`, onClick: () => openViewer(ctx, photos, i) },
      h('img', { alt: '', loading: 'lazy', crossorigin: 'anonymous', src: ctx.gallery.src('thumb', photo.id, library.list.ticket) }))));
}
