import { familyFromHex } from './colour.js';

const LIBRARY_URL = 'https://esm.sh/@imgly/background-removal@1.7.0';
const SOLID_ALPHA = 128;
const SPECK_FRACTION = 0.01;

export class CutoutError extends Error {
  constructor(code, message = code) {
    super(message);
    this.name = 'CutoutError';
    this.code = code;
  }
}

function pixels(canvas) {
  return canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height).data;
}

function canvasFrom(source, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(source, 0, 0, width, height);
  return canvas;
}

function encodePng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode image'))), 'image/png');
  });
}

// Decoded through an image element because Safari's createImageBitmap can lose a photo's rotation.
export async function loadImage(file) {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return image;
  } catch (e) {
    throw new CutoutError('unreadable', e.message);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function resizeToLimit(source, limit = 1000) {
  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  const ratio = Math.min(1, limit / Math.max(width, height));
  return canvasFrom(source, Math.round(width * ratio), Math.round(height * ratio));
}

export function hasTransparency(canvas) {
  const data = pixels(canvas);
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < SOLID_ALPHA) clear++;
  }
  return clear >= (data.length / 4) * 0.02;
}

// Returns null when nothing in the image is visible.
export function trimToContent(canvas) {
  const data = pixels(canvas);
  const { width, height } = canvas;
  const columns = new Array(width).fill(0);
  const rows = new Array(height).fill(0);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] >= SOLID_ALPHA) {
        columns[x]++;
        rows[y]++;
      }
    }
  }
  const [left, right] = contentRange(columns, height);
  const [top, bottom] = contentRange(rows, width);
  if (right < 0) return null;
  const out = document.createElement('canvas');
  out.width = right - left + 1;
  out.height = bottom - top + 1;
  out.getContext('2d').drawImage(canvas, -left, -top);
  return out;
}

// Background removal leaves stray specks, so a line only counts once enough of it is solid.
function contentRange(counts, lineLength) {
  const minimum = Math.max(2, Math.floor(lineLength * SPECK_FRACTION));
  const solid = counts.findIndex((count) => count >= minimum);
  if (solid >= 0) return [solid, counts.findLastIndex((count) => count >= minimum)];
  return [counts.findIndex((count) => count > 0), counts.findLastIndex((count) => count > 0)];
}

export function dominantColour(canvas) {
  const data = pixels(canvas);
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < SOLID_ALPHA) continue;
    const key = (data[i] >> 3) << 10 | (data[i + 1] >> 3) << 5 | data[i + 2] >> 3;
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    bucket.count++;
    bucket.r += data[i];
    bucket.g += data[i + 1];
    bucket.b += data[i + 2];
    buckets.set(key, bucket);
  }
  let best = { count: 1, r: 128, g: 128, b: 128 };
  for (const bucket of buckets.values()) {
    if (bucket.count > best.count) best = bucket;
  }
  const hex = '#' + [best.r, best.g, best.b]
    .map((total) => Math.round(total / best.count).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return { hex, family: familyFromHex(hex) };
}

export async function removeBackground(canvas, onProgress = () => {}) {
  const library = await import(LIBRARY_URL);
  const result = await library.removeBackground(await encodePng(canvas), {
    model: 'isnet_quint8',
    device: 'cpu',
    output: { format: 'image/png' },
    progress: onProgress,
  });
  const bitmap = await createImageBitmap(result);
  return canvasFrom(bitmap, bitmap.width, bitmap.height);
}

export async function makeCutout(file, onProgress = () => {}, remove = removeBackground) {
  const bitmap = await loadImage(file);
  let canvas = resizeToLimit(bitmap);
  if (!hasTransparency(canvas)) {
    try {
      canvas = await remove(canvas, onProgress);
    } catch (e) {
      throw new CutoutError('removal-failed', e.message);
    }
  }
  const trimmed = trimToContent(canvas);
  if (!trimmed) throw new CutoutError('removal-failed', 'Nothing left after removing the background');
  return { blob: await encodePng(trimmed), colour: dominantColour(trimmed) };
}
