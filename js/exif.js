// Reads when a JPEG photo was taken (the camera's EXIF note), so it lands on the right day.

import { dayKey } from './store.js';

export function takenAt(buffer) {
  try {
    const view = new DataView(buffer);
    if (view.getUint16(0) !== 0xffd8) return null;
    for (let at = 2; at + 10 < view.byteLength; at += 2 + view.getUint16(at + 2)) {
      const marker = view.getUint16(at);
      if (marker === 0xffda || marker >> 8 !== 0xff) return null;
      if (marker === 0xffe1 && view.getUint32(at + 4) === 0x45786966) return readDate(view, at + 10);
    }
  } catch {
    // A cut-off or unusual file: treat it as having no date.
  }
  return null;
}

function readDate(view, tiff) {
  const little = view.getUint16(tiff) === 0x4949;
  const u16 = (at) => view.getUint16(at, little);
  const u32 = (at) => view.getUint32(at, little);
  const find = (directory, tag) => {
    for (let i = 0; i < u16(directory); i += 1) {
      const entry = directory + 2 + i * 12;
      if (u16(entry) === tag) return entry;
    }
    return null;
  };
  const details = find(tiff + u32(tiff + 4), 0x8769);
  const entry = details && find(tiff + u32(details + 8), 0x9003); // DateTimeOriginal
  if (!entry) return null;
  const start = tiff + u32(entry + 8);
  const text = String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + start, 19));
  const m = text.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/);
  if (!m || m[1] === '0000') return null;
  return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime();
}

export async function takenDay(file) {
  const at = takenAt(await file.slice(0, 256 * 1024).arrayBuffer());
  return at ? dayKey(at) : null;
}
