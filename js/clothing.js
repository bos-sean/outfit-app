import { dominantColour, encodePng, removeBackground, removeHaze, trimToContent } from './cutout.js';
import { segmentClothes } from './clothing-model.js';

// Labels from the Xenova/segformer_b2_clothes model that the app turns into items.
export const LABEL_TYPES = { 1: 'headwear', 4: 'top', 5: 'skirt', 6: 'pants', 9: 'shoes', 10: 'shoes' };

const PERSON_LABELS = [11, 12, 13, 14, 15];
const SKIN_LABELS = [2, ...PERSON_LABELS];
const PIECE_ORDER = ['top', 'pants', 'skirt', 'shoes', 'headwear'];
const MIN_PERSON_FRACTION = 0.01;
const MIN_PIECE_FRACTION = 0.015;
const WIDEN_PIXELS = 3;
const SOFTEN_PIXELS = 3;

// The largest connected area of anything that isn't background: the person in the photo.
function mainPerson(labels, width, height) {
  const seen = new Uint8Array(labels.length);
  let best = null;
  const stack = [];
  for (let start = 0; start < labels.length; start++) {
    if (seen[start] || !labels[start]) continue;
    const region = [];
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const at = stack.pop();
      region.push(at);
      const x = at % width;
      const neighbours = [x > 0 ? at - 1 : -1, x < width - 1 ? at + 1 : -1, at - width, at + width];
      for (const next of neighbours) {
        if (next < 0 || next >= labels.length || seen[next] || !labels[next]) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
    if (!best || region.length > best.length) best = region;
  }
  return best ?? [];
}

export function labelsToPieces(labels, width, height) {
  const total = width * height;
  const personArea = labels.reduce((sum, label) => sum + (PERSON_LABELS.includes(label) ? 1 : 0), 0);
  if (personArea < total * MIN_PERSON_FRACTION) return { hasPerson: false, pieces: [] };

  const masks = {};
  for (const at of mainPerson(labels, width, height)) {
    const type = LABEL_TYPES[labels[at]];
    if (!type) continue;
    masks[type] ??= { type, mask: new Uint8Array(total), area: 0 };
    masks[type].mask[at] = 1;
    masks[type].area++;
  }
  const pieces = PIECE_ORDER.map((type) => masks[type]).filter((piece) => piece && piece.area >= total * MIN_PIECE_FRACTION);
  const skin = Uint8Array.from(labels, (label) => (SKIN_LABELS.includes(label) ? 1 : 0));
  return { hasPerson: true, pieces, skin };
}

function scaleMask(mask, maskWidth, maskHeight, width, height) {
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = Math.min(maskHeight - 1, Math.floor((y * maskHeight) / height)) * maskWidth;
    for (let x = 0; x < width; x++) {
      out[y * width + x] = mask[row + Math.min(maskWidth - 1, Math.floor((x * maskWidth) / width))];
    }
  }
  return out;
}

// Runs along rows or columns. "combine" picks max for widening and mean for softening.
function slide(values, width, height, radius, horizontal, combine) {
  const out = new Float32Array(values.length);
  const lines = horizontal ? height : width;
  const length = horizontal ? width : height;
  const at = horizontal ? (line, i) => line * width + i : (line, i) => i * width + line;
  for (let line = 0; line < lines; line++) {
    for (let i = 0; i < length; i++) {
      let result = 0;
      for (let j = Math.max(0, i - radius); j <= Math.min(length - 1, i + radius); j++) {
        const v = values[at(line, j)];
        result = combine === 'max' ? Math.max(result, v) : result + v;
      }
      out[at(line, i)] = combine === 'max' ? result : result / (radius * 2 + 1);
    }
  }
  return out;
}

// Skin, when given, is never kept, so a softened edge can't spread onto hands or arms.
export function composePiece(person, mask, maskWidth, maskHeight, skin = null) {
  const { width, height } = person;
  let m = scaleMask(mask, maskWidth, maskHeight, width, height);
  m = slide(slide(m, width, height, WIDEN_PIXELS, true, 'max'), width, height, WIDEN_PIXELS, false, 'max');
  m = slide(slide(m, width, height, SOFTEN_PIXELS, true, 'mean'), width, height, SOFTEN_PIXELS, false, 'mean');
  if (skin) {
    const skinScaled = scaleMask(skin, maskWidth, maskHeight, width, height);
    for (let i = 0; i < m.length; i++) if (skinScaled[i]) m[i] = 0;
  }

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(person, 0, 0);
  const image = ctx.getImageData(0, 0, width, height);
  for (let i = 0; i < m.length; i++) image.data[i * 4 + 3] = Math.round(image.data[i * 4 + 3] * m[i]);
  ctx.putImageData(image, 0, 0);
  return out;
}

// Finds each clothing item worn in the photo and cuts it out. The clothing finder runs first,
// then the background remover gives the person's crisp outline.
export async function findClothes(canvas, { onProgress = () => {}, segment = segmentClothes, remove = removeBackground } = {}) {
  const { labels, width, height } = await segment(canvas, onProgress);
  const { hasPerson, pieces, skin } = labelsToPieces(labels, width, height);
  if (!hasPerson || !pieces.length) return { hasPerson, pieces: [] };

  let person = canvas;
  try {
    person = await remove(canvas, onProgress);
  } catch {
    // Without the background remover the clothing finder's outline is used on its own.
  }
  const found = [];
  for (const piece of pieces) {
    const cut = composePiece(person, piece.mask, width, height, skin);
    removeHaze(cut);
    const trimmed = trimToContent(cut);
    if (trimmed) found.push({ type: piece.type, blob: await encodePng(trimmed), colour: dominantColour(trimmed) });
  }
  return { hasPerson, pieces: found };
}
