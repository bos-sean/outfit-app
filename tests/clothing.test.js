import { test, assert, assertEqual } from './harness.js';
import { labelsToPieces, composePiece } from '../js/clothing.js';

const SIZE = 100;
const FACE = 11;
const LEFT_ARM = 14;
const RIGHT_ARM = 15;
const TOP = 4;
const PANTS = 6;
const LEFT_SHOE = 9;
const RIGHT_SHOE = 10;

function blank() {
  return new Uint8Array(SIZE * SIZE);
}

function paint(labels, x, y, w, h, value) {
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) labels[row * SIZE + col] = value;
  }
}

// Face at the top, arms beside a 40 by 40 top, pants underneath.
function person() {
  const labels = blank();
  paint(labels, 45, 5, 10, 10, FACE);
  paint(labels, 25, 20, 5, 30, LEFT_ARM);
  paint(labels, 70, 20, 5, 30, RIGHT_ARM);
  paint(labels, 30, 15, 40, 40, TOP);
  paint(labels, 35, 55, 30, 20, PANTS);
  return labels;
}

const types = (result) => result.pieces.map((p) => p.type);

test('pieces come only from the main person', () => {
  const labels = person();
  paint(labels, 82, 82, 15, 15, TOP);
  const result = labelsToPieces(labels, SIZE, SIZE);
  assert(result.hasPerson);
  assertEqual(types(result), ['top', 'pants']);
  assertEqual(result.pieces[0].area, 1600);
});

test('a jacket split down the middle stays one piece', () => {
  const labels = blank();
  paint(labels, 45, 5, 10, 10, FACE);
  paint(labels, 30, 15, 18, 40, TOP);
  paint(labels, 52, 15, 18, 40, TOP);
  const result = labelsToPieces(labels, SIZE, SIZE);
  assertEqual(types(result), ['top']);
  assertEqual(result.pieces[0].area, 1440);
});

test('left and right shoes become one shoes piece', () => {
  const labels = person();
  paint(labels, 35, 75, 12, 8, LEFT_SHOE);
  paint(labels, 53, 75, 12, 8, RIGHT_SHOE);
  const result = labelsToPieces(labels, SIZE, SIZE);
  assertEqual(types(result), ['top', 'pants', 'shoes']);
  assertEqual(result.pieces[2].area, 192);
});

test('pieces under 1.5% of the photo are left out', () => {
  const small = blank();
  paint(small, 45, 5, 10, 10, FACE);
  paint(small, 45, 15, 10, 10, TOP);
  assertEqual(types(labelsToPieces(small, SIZE, SIZE)), []);
  const big = blank();
  paint(big, 45, 5, 10, 10, FACE);
  paint(big, 45, 15, 10, 20, TOP);
  assertEqual(types(labelsToPieces(big, SIZE, SIZE)), ['top']);
});

test('arms alone count as a person, as in a shop photo without a face', () => {
  const labels = blank();
  paint(labels, 25, 20, 5, 30, LEFT_ARM);
  paint(labels, 70, 20, 5, 30, RIGHT_ARM);
  paint(labels, 30, 15, 40, 40, TOP);
  assert(labelsToPieces(labels, SIZE, SIZE).hasPerson);
});

test('clothes with no one in the photo are not a person', () => {
  const labels = blank();
  paint(labels, 30, 15, 40, 40, TOP);
  assertEqual(labelsToPieces(labels, SIZE, SIZE), { hasPerson: false, pieces: [] });
});

test('clothes on a rail beside the person are not offered', () => {
  const labels = person();
  paint(labels, 0, 75, 20, 20, TOP);
  const result = labelsToPieces(labels, SIZE, SIZE);
  assertEqual(result.pieces[0].area, 1600);
});

function opaque(width, height, transparentFromX = width) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#24344F';
  ctx.fillRect(0, 0, transparentFromX, height);
  return c;
}

const alphaAt = (c, x, y) => c.getContext('2d').getImageData(x, y, 1, 1).data[3];

function leftHalfMask() {
  const mask = new Uint8Array(50 * 50);
  for (let y = 0; y < 50; y++) for (let x = 0; x < 25; x++) mask[y * 50 + x] = 1;
  return mask;
}

test('composePiece keeps the masked part with a soft edge', () => {
  const out = composePiece(opaque(200, 200), leftHalfMask(), 50, 50);
  assertEqual([out.width, out.height], [200, 200]);
  assertEqual(alphaAt(out, 20, 100), 255);
  assertEqual(alphaAt(out, 96, 100), 255);
  assertEqual(alphaAt(out, 190, 100), 0);
  assertEqual(alphaAt(out, 110, 100), 0);
  const edge = alphaAt(out, 103, 100);
  assert(edge > 0 && edge < 255, `edge alpha was ${edge}`);
});

test('composePiece stays clear where the person cut-out is clear', () => {
  const full = new Uint8Array(50 * 50).fill(1);
  const out = composePiece(opaque(200, 200, 100), full, 50, 50);
  assertEqual(alphaAt(out, 50, 100), 255);
  assertEqual(alphaAt(out, 150, 100), 0);
});

test('composePiece never spreads its soft edge into skin', () => {
  const skin = new Uint8Array(50 * 50);
  for (let y = 0; y < 50; y++) for (let x = 25; x < 50; x++) skin[y * 50 + x] = 1;
  const out = composePiece(opaque(200, 200), leftHalfMask(), 50, 50, skin);
  assertEqual(alphaAt(out, 96, 100), 255);
  assertEqual(alphaAt(out, 101, 100), 0);
  assertEqual(alphaAt(out, 103, 100), 0);
});

test('pieces carry the skin next to them so their edges stay off it', () => {
  const labels = person();
  const result = labelsToPieces(labels, SIZE, SIZE);
  assertEqual(result.skin[40 * SIZE + 26], 1);
  assertEqual(result.skin[30 * SIZE + 40], 0);
});
