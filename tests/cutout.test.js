import { test, assert, assertEqual, assertRejects } from './harness.js';
import { resizeToLimit, hasTransparency, trimToContent, dominantColour, makeCutout, loadImage, CutoutError } from '../js/cutout.js';

function canvas(width, height, draw = () => {}) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  draw(c.getContext('2d'));
  return c;
}

const fill = (colour, x, y, w, h) => (ctx) => {
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w, h);
};

const toPng = (c) => new Promise((resolve) => c.toBlob(resolve, 'image/png'));

test('landscape photos shrink to 1000 pixels wide', () => {
  const out = resizeToLimit(canvas(4000, 3000));
  assertEqual([out.width, out.height], [1000, 750]);
});

test('portrait photos shrink to 1000 pixels tall', () => {
  const out = resizeToLimit(canvas(3000, 4000));
  assertEqual([out.width, out.height], [750, 1000]);
});

test('small images keep their size', () => {
  const out = resizeToLimit(canvas(300, 200));
  assertEqual([out.width, out.height], [300, 200]);
});

test('hasTransparency sees a transparent half', () => {
  assert(hasTransparency(canvas(100, 100, fill('#FF0000', 0, 0, 50, 100))));
});

test('hasTransparency is false for opaque images', () => {
  assert(!hasTransparency(canvas(100, 100, fill('#FF0000', 0, 0, 100, 100))));
});

test('trimToContent crops to the visible block', () => {
  const out = trimToContent(canvas(200, 200, fill('#000000', 30, 40, 50, 80)));
  assertEqual([out.width, out.height], [50, 80]);
});

test('trimToContent ignores stray specks left by background removal', () => {
  const out = trimToContent(canvas(400, 400, (ctx) => {
    fill('#000000', 100, 120, 200, 160)(ctx);
    fill('#000000', 2, 3, 1, 1)(ctx);
    fill('#000000', 396, 395, 2, 2)(ctx);
  }));
  assertEqual([out.width, out.height], [200, 160]);
});

test('trimToContent keeps a very small item', () => {
  const out = trimToContent(canvas(400, 400, fill('#000000', 10, 10, 1, 1)));
  assertEqual([out.width, out.height], [1, 1]);
});

test('dominantColour ignores transparent pixels', () => {
  const colour = dominantColour(canvas(100, 100, fill('#C0392B', 0, 0, 20, 20)));
  assertEqual(colour.family, 'red');
});

test('makeCutout skips removal for transparent images', async () => {
  const file = await toPng(canvas(200, 200, fill('#27AE60', 50, 50, 100, 100)));
  let called = false;
  const result = await makeCutout(file, () => {}, async (c) => { called = true; return c; });
  assert(!called, 'removal was called');
  assertEqual(result.blob.type, 'image/png');
  assertEqual(result.colour.family, 'green');
  const bitmap = await createImageBitmap(result.blob);
  assertEqual([bitmap.width, bitmap.height], [100, 100]);
});

test('makeCutout removes the background of opaque images', async () => {
  const file = await toPng(canvas(100, 100, fill('#FFFFFF', 0, 0, 100, 100)));
  const result = await makeCutout(file, () => {}, async () => canvas(100, 100, fill('#3366CC', 0, 0, 40, 40)));
  assertEqual(result.colour.family, 'blue');
});

test('unreadable files give a clear error', async () => {
  await assertRejects(() => makeCutout(new Blob(['not an image'])), (e) => {
    assert(e instanceof CutoutError);
    assertEqual(e.code, 'unreadable');
  });
});

test('failed removal gives a clear error', async () => {
  const file = await toPng(canvas(50, 50, fill('#FFFFFF', 0, 0, 50, 50)));
  await assertRejects(() => makeCutout(file, () => {}, async () => { throw new Error('out of memory'); }), (e) => {
    assert(e instanceof CutoutError);
    assertEqual(e.code, 'removal-failed');
  });
});

test('removal that leaves nothing visible counts as failed', async () => {
  const file = await toPng(canvas(50, 50, fill('#FFFFFF', 0, 0, 50, 50)));
  await assertRejects(() => makeCutout(file, () => {}, async () => canvas(50, 50)), (e) => {
    assertEqual(e.code, 'removal-failed');
  });
});

test('loadImage reads a real image', async () => {
  const bitmap = await loadImage(await toPng(canvas(10, 20)));
  assertEqual([bitmap.width, bitmap.height], [10, 20]);
});
