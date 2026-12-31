// Voice notes for a day. The admin records them; everyone with the password can listen.
// A recording is saved on the phone first and uploaded after, so bad signal never loses one.
import { h, toast, confirmButton } from './dom.js';
import { icon, fmtTime, sectionTitle } from './ui.js';
import { dayKey, uid } from './store.js';
import { canChangePhotos } from './photos.js';

const MAX_SECONDS = 120;

export const voices = { notes: [], pending: [], ticket: null, loadedAt: 0 };
const watchers = new Map();
let loading = null;
let uploading = null;
let recording = null;
let player = null; // { id, audio }

/** Calls `redraw` when the notes change, for as long as `element` stays on screen. */
export const watchVoices = (element, redraw) => watchers.set(element, redraw);

function changed() {
  for (const [element, redraw] of watchers) {
    if (element.isConnected) redraw();
    else watchers.delete(element);
  }
}

export const voiceDays = () => new Set([...voices.notes, ...voices.pending].map((n) => n.day));
export const length = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

// ---------- the phone's own copy, until it is uploaded ----------

function database(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('rokapls-voice', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('pending', { keyPath: 'key' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const transaction = open.result.transaction('pending', mode);
      const request = run(transaction.objectStore('pending'));
      transaction.oncomplete = () => {
        open.result.close();
        resolve(request.result);
      };
      transaction.onerror = () => reject(transaction.error);
    };
  });
}

/** Picks up recordings that did not get uploaded last time. */
export async function restoreVoices(ctx) {
  try {
    const saved = await database('readonly', (store) => store.getAll());
    voices.pending = [...saved, ...voices.pending.filter((n) => !saved.some((s) => s.key === n.key))];
  } catch {
    // No storage for recordings: they upload straight away or stay until the app closes.
  }
  changed();
  return syncVoices(ctx);
}

// ---------- the server ----------

export function loadVoices(ctx, { force = false } = {}) {
  if (!force && Date.now() - voices.loadedAt < 30000) return Promise.resolve();
  loading ??= ctx.gallery.voices()
    .then(({ notes, ticket }) => {
      voices.notes = notes;
      voices.ticket = ticket;
      voices.loadedAt = Date.now();
      changed();
    })
    .catch(() => {})
    .finally(() => (loading = null));
  return loading;
}

/** Uploads what is waiting, oldest first. Stops at the first failure and tries again later. */
export function syncVoices(ctx) {
  if (!canChangePhotos(ctx) || !voices.pending.length) return Promise.resolve();
  uploading ??= (async () => {
    let sent = 0;
    for (const note of [...voices.pending]) {
      try {
        await ctx.gallery.uploadVoice(note);
      } catch (error) {
        if (error.status) toast(error.message);
        break;
      }
      sent += 1;
      await database('readwrite', (store) => store.delete(note.key)).catch(() => {});
      await loadVoices(ctx, { force: true }); // listed from the server before it leaves the phone
      voices.pending = voices.pending.filter((n) => n.key !== note.key);
      changed();
    }
    return sent;
  })().finally(() => (uploading = null));
  return uploading;
}

// ---------- recording ----------

export function stopRecording() {
  if (recording && recording.recorder.state !== 'inactive') recording.recorder.stop();
}

async function startRecording(ctx, day) {
  if (recording) return;
  stopPlaying();
  recording = { recorder: { state: 'inactive' } }; // taken, while the phone asks for the microphone
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    recording = null;
    toast('Δεν δόθηκε άδεια για το μικρόφωνο');
    return;
  }
  // iPhones record mp4, which everything can play.
  const type = ['audio/mp4', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 64000 });
  const chunks = [];
  const started = Date.now();
  const seconds = () => Math.round((Date.now() - started) / 1000);
  const clock = h('span', null, length(0));
  const pill = h('button', { type: 'button', class: 'recording-pill', onClick: stopRecording }, h('i'), clock, h('b', null, 'Stop'));
  const timer = setInterval(() => {
    clock.textContent = length(seconds());
    if (seconds() >= MAX_SECONDS) stopRecording();
  }, 250);
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = async () => {
    clearInterval(timer);
    pill.remove();
    stream.getTracks().forEach((track) => track.stop());
    recording = null;
    const blob = new Blob(chunks, { type: recorder.mimeType || type });
    if (!blob.size || seconds() < 1) return toast('Πολύ μικρό, δεν κρατήθηκε');
    const note = { key: uid(), day, at: started, seconds: Math.min(seconds(), MAX_SECONDS), type: blob.type.split(';')[0], bytes: await blob.arrayBuffer() };
    voices.pending.push(note);
    await database('readwrite', (store) => store.put(note)).catch(() => {});
    changed();
    const sent = await syncVoices(ctx);
    toast(sent ? 'Το φωνητικό αποθηκεύτηκε' : 'Κρατήθηκε στο κινητό. Θα ανέβει όταν έχεις σήμα.');
  };
  recording = { recorder };
  recorder.start();
  document.body.append(pill);
}

// ---------- listening ----------

function stopPlaying() {
  if (!player) return;
  player.audio.pause();
  player = null;
  changed();
}

function toggle(ctx, note) {
  const id = note.key ?? note.id;
  if (player?.id === id) return stopPlaying();
  player?.audio.pause();
  const audio = new Audio(note.key ? URL.createObjectURL(new Blob([note.bytes], { type: note.type })) : ctx.gallery.voiceSrc(note.id, voices.ticket));
  player = { id, audio };
  audio.onended = stopPlaying;
  audio.play().catch(() => {
    toast('Δεν παίζει. Δοκίμασε ξανά.');
    stopPlaying();
  });
  changed();
}

if (typeof document !== 'undefined') {
  document.addEventListener('sheetclosed', stopPlaying);
  // A locked phone would cut the microphone off, so keep what was said up to then.
  document.addEventListener('visibilitychange', () => document.hidden && stopRecording());
}

// ---------- on screen ----------

/** A day's notes, with a record button for the admin. Empty when there is nothing to show. */
export function voiceSection(ctx, day) {
  const root = h('div', { class: 'voices' });
  const canRecord = canChangePhotos(ctx) && day <= dayKey(Date.now()) && !!window.MediaRecorder;
  const remove = async (note) => {
    try {
      if (note.key) {
        await database('readwrite', (store) => store.delete(note.key)).catch(() => {});
        voices.pending = voices.pending.filter((n) => n.key !== note.key);
      } else {
        await ctx.gallery.removeVoice(note.id);
        voices.notes = voices.notes.filter((n) => n.id !== note.id);
      }
      stopPlaying();
      changed();
      toast('Το φωνητικό διαγράφηκε');
    } catch (error) {
      toast(error.status ? error.message : 'Δεν υπάρχει σύνδεση');
    }
  };
  const row = (note) => {
    const playing = player?.id === (note.key ?? note.id);
    return h('div', { class: 'voice' },
      h('button', { type: 'button', class: 'voice-play', 'aria-label': playing ? 'Pause' : 'Play', onClick: () => toggle(ctx, note) }, icon(playing ? 'pause' : 'play')),
      h('span', { class: 'voice-info' },
        h('b', null, length(note.seconds)),
        h('small', null, note.key ? `${fmtTime(note.at)} · περιμένει σήμα` : fmtTime(note.at))),
      canChangePhotos(ctx) && confirmButton('Delete', () => remove(note), 'link'));
  };
  const draw = () => {
    const uploaded = new Set(voices.notes.map((n) => n.id));
    const notes = [...voices.notes, ...voices.pending.filter((n) => !uploaded.has(n.key))]
      .filter((n) => n.day === day)
      .sort((a, b) => a.at - b.at);
    root.replaceChildren(...[
      (notes.length > 0 || canRecord) && sectionTitle('Φωνητικά'),
      ...notes.map(row),
      canRecord && h('button', { type: 'button', class: 'btn outline record', onClick: () => startRecording(ctx, day) }, icon('mic'), 'Record'),
    ].filter(Boolean));
  };
  draw();
  watchVoices(root, draw);
  loadVoices(ctx);
  return root;
}
