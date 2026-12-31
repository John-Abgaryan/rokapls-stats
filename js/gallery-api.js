// Talks to the gallery server (worker/gallery.js).

export const GALLERY_URL = 'https://rokapls-gallery.rokapls.workers.dev';

export function createGallery(token, { url = GALLERY_URL, fetch = (...args) => globalThis.fetch(...args) } = {}) {
  async function call(path, options = {}) {
    const response = await fetch(url + path, { ...options, headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error || `Server answered ${response.status}`), { status: response.status });
    return body;
  }
  return {
    list: () => call('/photos'),
    upload({ full, thumb, width, height }) {
      const form = new FormData();
      form.append('full', full, 'full.jpg');
      form.append('thumb', thumb, 'thumb.jpg');
      form.append('width', width);
      form.append('height', height);
      return call('/photos', { method: 'POST', body: form });
    },
    remove: (id) => call(`/photos/${id}`, { method: 'DELETE' }),
    src: (kind, id, ticket) => `${url}/${kind}/${id}?t=${ticket}`,
  };
}
