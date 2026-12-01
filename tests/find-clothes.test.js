import { test, assert, assertEqual } from './harness.js';
import { findClothes } from '../js/clothing.js';
import { startRisk, endRisk, crashedLastTime, isPickerOff, setPickerOff } from '../js/crash-guard.js';

const SIZE = 100;

function canvas(fill = '#24344F') {
  const c = document.createElement('canvas');
  c.width = SIZE;
  c.height = SIZE;
  const ctx = c.getContext('2d');
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, SIZE, SIZE);
  return c;
}

function personLabels() {
  const labels = new Uint8Array(SIZE * SIZE);
  const paint = (x, y, w, h, v) => {
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) labels[r * SIZE + c] = v;
  };
  paint(45, 5, 10, 10, 11);
  paint(30, 15, 40, 40, 4);
  paint(35, 55, 30, 20, 6);
  return labels;
}

const segmentWith = (labels, calls = []) => async () => {
  calls.push('segment');
  return { labels, width: SIZE, height: SIZE };
};

test('findClothes turns each piece into a trimmed PNG', async () => {
  const result = await findClothes(canvas(), { segment: segmentWith(personLabels()), remove: async (c) => c });
  assert(result.hasPerson);
  assertEqual(result.pieces.map((p) => p.type), ['top', 'pants']);
  const top = await createImageBitmap(result.pieces[0].blob);
  assertEqual(result.pieces[0].blob.type, 'image/png');
  assert(top.width >= 40 && top.width <= 47 && top.height >= 40 && top.height <= 47, `top was ${top.width}x${top.height}`);
  assertEqual(result.pieces[0].colour.family, 'navy');
});

test('findClothes skips the background remover when no one is in the photo', async () => {
  let removed = false;
  const result = await findClothes(canvas(), {
    segment: segmentWith(new Uint8Array(SIZE * SIZE).fill(4)),
    remove: async (c) => { removed = true; return c; },
  });
  assertEqual(result, { hasPerson: false, pieces: [] });
  assert(!removed, 'background remover ran');
});

test('findClothes still works when the background remover fails', async () => {
  const result = await findClothes(canvas(), {
    segment: segmentWith(personLabels()),
    remove: async () => { throw new Error('out of memory'); },
  });
  assertEqual(result.pieces.map((p) => p.type), ['top', 'pants']);
});

test('the clothing finder runs before the background remover', async () => {
  const calls = [];
  await findClothes(canvas(), {
    segment: segmentWith(personLabels(), calls),
    remove: async (c) => { calls.push('remove'); return c; },
  });
  assertEqual(calls, ['segment', 'remove']);
});

test('a crash marker left set is reported once', () => {
  startRisk('picker');
  assert(crashedLastTime('picker'));
  assert(!crashedLastTime('picker'));
  startRisk('picker');
  endRisk('picker');
  assert(!crashedLastTime('picker'));
});

test('the clothing finder can be turned off and on', () => {
  setPickerOff(true);
  assert(isPickerOff());
  setPickerOff(false);
  assert(!isPickerOff());
});

test('the clothing finder downloads are cached for offline use', async () => {
  const source = await (await fetch('../sw.js')).text();
  for (const host of ['cdn.jsdelivr.net', 'huggingface.co', 'hf.co']) {
    assert(source.includes(`'${host}'`), `${host} is not cached`);
  }
  assert(/endsWith\('\.' \+/.test(source), 'subdomains are not matched');
});

test('a download the cache refuses still reaches the app', async () => {
  const source = await (await fetch('../sw.js')).text();
  assert(/response\.status === 200/.test(source), 'partial responses are cached');
  assert(/try \{\s*await cache\.put/.test(source), 'a failed cache write breaks the download');
});
