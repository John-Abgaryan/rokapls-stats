// Talks to the gallery server (worker/gallery.js).

export const GALLERY_URL = 'https://rokapls-gallery.rokapls.workers.dev';

/** `ownerKey` returns the GitHub key on the owner's phone; changes are refused without it. */
export function createGallery(token, { url = GALLERY_URL, fetch = (...args) => globalThis.fetch(...args), ownerKey = () => null } = {}) {
  async function call(path, options = {}) {
    const headers = { Authorization: `Bearer ${token}`, ...options.headers };
    const key = options.method && ownerKey();
    if (key) headers['X-Owner-Key'] = key;
    const response = await fetch(url + path, { ...options, headers, cache: 'no-store' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error || `Ο server απάντησε ${response.status}`), { status: response.status });
    return body;
  }
  return {
    list: () => call('/photos'),
    crew: () => call('/crew'),
    voices: () => call('/voices'),
    uploadVoice({ key, day, at, seconds, type, bytes }) {
      const form = new FormData();
      form.append('id', key);
      form.append('day', day);
      form.append('at', at);
      form.append('seconds', seconds);
      form.append('file', new Blob([bytes], { type }), 'note');
      return call('/voices', { method: 'POST', body: form });
    },
    removeVoice: (id) => call(`/voices/${id}`, { method: 'DELETE' }),
    voiceSrc: (id, ticket) => `${url}/voice/${id}?t=${ticket}`,
    standin: (code) => call('/standin', code ? { headers: { 'X-Standin-Code': code } } : {}),
    startStandin: (pass) => call('/standin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pass) }),
    endStandin: () => call('/standin', { method: 'DELETE' }),
    discardNight: () => call('/standin/night', { method: 'DELETE' }),
    sendNight: (code, hangouts) => call('/standin/night', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Standin-Code': code }, body: JSON.stringify({ hangouts }) }),
    async music() {
      const response = await fetch(`${url}/music`, { headers: { Authorization: `Bearer ${token}` }, cache: 'default' });
      if (!response.ok) throw new Error(`Server answered ${response.status}`);
      return response.blob();
    },
    upload({ full, thumb, width, height, day }) {
      const form = new FormData();
      form.append('full', full, 'full.jpg');
      form.append('thumb', thumb, 'thumb.jpg');
      form.append('width', width);
      form.append('height', height);
      if (day) form.append('day', day);
      return call('/photos', { method: 'POST', body: form });
    },
    remove: (id) => call(`/photos/${id}`, { method: 'DELETE' }),
    src: (kind, id, ticket) => `${url}/${kind}/${id}?t=${ticket}`,
  };
}
