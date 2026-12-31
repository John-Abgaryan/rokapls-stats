// Makes a photo small before it leaves the phone. Redrawing it also drops the hidden
// details a camera stores in the file, such as where it was taken.

const FULL_EDGE = 1600;
const THUMB_EDGE = 420;

const toJpeg = (canvas, quality) => new Promise((resolve, reject) =>
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Δεν διαβάστηκε η φωτογραφία'))), 'image/jpeg', quality));

function draw(image, [sx, sy, sw, sh], width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, sx, sy, sw, sh, 0, 0, width, height);
  return canvas;
}

async function encode(canvas, quality) {
  const blob = await toJpeg(canvas, quality);
  canvas.width = canvas.height = 0; // iOS holds on to canvas memory otherwise
  return blob;
}

export async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw new Error('Δεν διαβάστηκε η φωτογραφία');
    });
    const { naturalWidth: w, naturalHeight: h } = image;
    const scale = Math.min(1, FULL_EDGE / Math.max(w, h));
    const width = Math.round(w * scale);
    const height = Math.round(h * scale);

    const canvas = draw(image, [0, 0, w, h], width, height);
    let full = await toJpeg(canvas, 0.82);
    if (full.size > 1.4e6) full = await toJpeg(canvas, 0.6);
    canvas.width = canvas.height = 0;

    const side = Math.min(w, h);
    const small = Math.min(THUMB_EDGE, side);
    const thumb = await encode(draw(image, [(w - side) / 2, (h - side) / 2, side, side], small, small), 0.72);
    return { full, thumb, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
