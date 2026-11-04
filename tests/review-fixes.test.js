import { test, assert, assertEqual, assertRejects } from './harness.js';
import { item } from './helpers.js';
import { loadImage, resizeToLimit, CutoutError } from '../js/cutout.js';
import { deliverBackup, parseBackup } from '../js/backup.js';
import { openDb, saveItem, getItems, replaceAll, write } from '../js/db.js';
import { createState, loadSaved, setContext, setItems } from '../js/outfit-state.js';
import { getState, setState, showScreen } from '../js/shell.js';
import '../js/screens/outfit.js';
import '../js/screens/add-item.js';
import '../js/screens/saved.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const screen = () => document.getElementById('screen');
const findButton = (text) => [...screen().querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const fresh = () => openDb(`outfit-test-${Date.now()}-${Math.random()}`);
const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function canvasBlob(width, height, type, colour = '#3366CC') {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, width, height);
  return new Promise((resolve) => c.toBlob(resolve, type));
}

// Adds an EXIF block saying "rotate 90 degrees", as iPhone portrait photos do.
async function rotatedJpeg(width, height) {
  const jpeg = new Uint8Array(await (await canvasBlob(width, height, 'image/jpeg')).arrayBuffer());
  const app1 = new Uint8Array([
    0xFF, 0xE1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    0x4D, 0x4D, 0x00, 0x2A, 0x00, 0x00, 0x00, 0x08,
    0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
  ]);
  return new Blob([jpeg.slice(0, 2), app1, jpeg.slice(2)], { type: 'image/jpeg' });
}

function choose(file) {
  const input = screen().querySelector('input[type=file]');
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change'));
}

test('photos are decoded as images so iPhone rotation is respected', async () => {
  const image = await loadImage(await rotatedJpeg(40, 20));
  assert(image instanceof HTMLImageElement, 'expected an image element');
  const out = resizeToLimit(image);
  assertEqual([out.width, out.height], [20, 40]);
});

test('share is called in the same tap as the button press', () => {
  const calls = [];
  const nav = { canShare: () => true, share: (data) => { calls.push(data); return Promise.resolve(); } };
  const file = new File(['x'], 'b.json');
  deliverBackup(file, { nav, download: () => {} });
  assertEqual(calls.length, 1);
});

test('a refused share falls back to a download', async () => {
  const downloads = [];
  const refused = new DOMException('no', 'NotAllowedError');
  await deliverBackup(new File(['x'], 'b.json'), { nav: { canShare: () => true, share: () => Promise.reject(refused) }, download: (f) => downloads.push(f) });
  assertEqual(downloads.length, 1);
});

test('cancelling the share sheet does not download', async () => {
  const downloads = [];
  const aborted = new DOMException('no', 'AbortError');
  await deliverBackup(new File(['x'], 'b.json'), { nav: { canShare: () => true, share: () => Promise.reject(aborted) }, download: (f) => downloads.push(f) });
  assertEqual(downloads.length, 0);
});

test('backing up is two steps: prepare, then save', async () => {
  await fresh();
  setState(createState([]));
  showScreen('saved');
  await wait(100);
  findButton('Back up').click();
  await wait(200);
  assert(findButton('Save backup'), 'no Save backup button');
});

test('the Saved screen links to the source code', async () => {
  await fresh();
  setState(createState([]));
  showScreen('saved');
  await wait(100);
  assert(screen().querySelector('a[href="https://github.com/bos-sean/outfit-app"]'), 'no source code link');
});

test('opening the Outfit screen keeps the current occasion and weather', () => {
  localStorage.setItem('outfit-context', JSON.stringify({ occasion: 'school', weather: 'warm' }));
  setState(setContext(createState([]), { occasion: 'dressy', weather: 'cold' }));
  showScreen('outfit');
  assertEqual([getState().occasion, getState().weather], ['dressy', 'cold']);
  localStorage.removeItem('outfit-context');
});

test('leaving during a cut-out leaves the other screen alone', async () => {
  setState(createState([]));
  showScreen('add-item', { cutout: async () => { await wait(50); return { blob: new Blob(['x']), colour: { hex: '#FFFFFF', family: 'white' } }; } });
  choose(new File(['x'], 'p.png', { type: 'image/png' }));
  showScreen('outfit');
  await wait(150);
  assert(!screen().querySelector('h1'), 'the add item form took over');
});

test('cut-outs can be cancelled', async () => {
  setState(createState([]));
  showScreen('add-item', { cutout: async () => { await wait(50); return { blob: new Blob(['x']), colour: { hex: '#FFFFFF', family: 'white' } }; } });
  choose(new File(['x'], 'p.png', { type: 'image/png' }));
  findButton('Cancel').click();
  await wait(150);
  assert(findButton('Cancel') && !screen().querySelector('select'), 'the form appeared after cancelling');
});

test('a crash during removal is explained on the next visit', () => {
  localStorage.setItem('outfit-removal-started', '1');
  setState(createState([]));
  showScreen('add-item');
  assert(/press and hold/.test(screen().querySelector('.error')?.textContent ?? ''), 'no fallback message');
  assertEqual(localStorage.getItem('outfit-removal-started'), null);
});

test('the crash marker is cleared after a normal cut-out', async () => {
  setState(createState([]));
  showScreen('add-item', { cutout: async () => ({ blob: new Blob(['x']), colour: { hex: '#FFFFFF', family: 'white' } }) });
  choose(new File(['x'], 'p.png', { type: 'image/png' }));
  assertEqual(localStorage.getItem('outfit-removal-started'), '1');
  await wait(50);
  assertEqual(localStorage.getItem('outfit-removal-started'), null);
});

test('a failed removal keeps the photo with Try again', async () => {
  setState(createState([]));
  let calls = 0;
  const seen = [];
  showScreen('add-item', {
    cutout: async (file) => {
      calls++;
      seen.push(file.name);
      throw new CutoutError('removal-failed');
    },
  });
  choose(new File(['x'], 'kept.png', { type: 'image/png' }));
  await wait(30);
  assert(/press and hold/.test(screen().querySelector('.error')?.textContent ?? ''), 'no fallback message');
  findButton('Try again').click();
  await wait(30);
  assertEqual(calls, 2);
  assertEqual(seen, ['kept.png', 'kept.png']);
});

test('a closed database connection reopens by itself', async () => {
  const db = await fresh();
  db.close();
  await saveItem(item({ id: 'after-close' }));
  assertEqual((await getItems()).map((i) => i.id), ['after-close']);
});

test('a request that fails reports its real error', async () => {
  await fresh();
  const it = item({ id: 'dup' });
  await assertRejects(() => write(['items'], (tx) => {
    tx.objectStore('items').add(it);
    tx.objectStore('items').add(it);
  }), (e) => assertEqual(e?.name, 'ConstraintError'));
});

test('a replace that fails midway keeps the old wardrobe', async () => {
  await fresh();
  await saveItem(item({ id: 'safe' }));
  await assertRejects(() => replaceAll({ items: [{ noId: true }], outfits: [] }));
  assertEqual((await getItems()).map((i) => i.id), ['safe']);
});

function backupOf(itemOverrides = {}, outfits = []) {
  const good = {
    id: 'a', type: 'top', image: PNG_1PX, backImage: null, colour: { hex: '#FFFFFF', family: 'white' }, dressiness: 2,
    weather: ['mild'], patterned: false, placement: { x: 1, y: 2, scale: 3 }, createdAt: 0,
  };
  return JSON.stringify({ app: 'outfit-app', version: 1, items: [{ ...good, ...itemOverrides }], outfits });
}

const partlyValid = {
  'an undecodable image': backupOf({ image: 'data:image/png;base64,AAAA' }),
  'a bad colour value': backupOf({ colour: { hex: 'zzz', family: 'white' } }),
  'an unknown colour family': backupOf({ colour: { hex: '#FFFFFF', family: 'banana' } }),
  'unknown weather': backupOf({ weather: ['hot'] }),
  'an unknown outfit occasion': backupOf({}, [{ id: 'o', slots: {}, occasion: 'party', weather: 'mild' }]),
  'unknown outfit weather': backupOf({}, [{ id: 'o', slots: {}, occasion: 'school', weather: 'hot' }]),
};

for (const [name, text] of Object.entries(partlyValid)) {
  test(`parseBackup rejects ${name}`, async () => {
    await assertRejects(() => parseBackup(text));
  });
}

test('parseBackup accepts a backup with a real image', async () => {
  const { items } = await parseBackup(backupOf());
  assertEqual(items[0].id, 'a');
});

test('an item changed to another type leaves its old slot', () => {
  const top = item({ id: 'x', type: 'top' });
  const state = createState([top]);
  const next = setItems(state, [{ ...top, type: 'jacket' }]);
  assertEqual(next.outfit.top, null);
});

test('a saved outfit ignores items that changed type', () => {
  const jacket = item({ id: 'x', type: 'jacket' });
  const next = loadSaved(createState([jacket]), { id: 'o', slots: { top: 'x' }, capBackwards: false, occasion: 'school', weather: 'mild' });
  assertEqual(next.outfit.top, null);
});

test('messages never block the buttons under them', async () => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '../styles.css';
  const loaded = new Promise((resolve) => { link.onload = resolve; });
  document.head.append(link);
  await loaded;
  assertEqual(getComputedStyle(document.getElementById('toast')).pointerEvents, 'none');
  link.remove();
});

test('updates fetch fresh files instead of the browser cache', async () => {
  const source = await (await fetch('../sw.js')).text();
  assert(/cache: 'reload'/.test(source), 'precache can pick up stale files');
});

test('the background remover finishes caching before the worker can stop', async () => {
  const source = await (await fetch('../sw.js')).text();
  assert(/await cache\.put\(/.test(source), 'cache.put is not awaited');
});
