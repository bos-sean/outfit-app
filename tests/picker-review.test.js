import { test, assert, assertEqual } from './harness.js';
import { item } from './helpers.js';
import { runExclusive } from '../js/model-gate.js';
import { startRisk, endRisk, crashedLastTime, setPickerOff } from '../js/crash-guard.js';
import { openDb, getItems } from '../js/db.js';
import { createState } from '../js/outfit-state.js';
import { setState, showScreen } from '../js/shell.js';
import { defaultPlacement } from '../js/mannequin.js';
import { CutoutError } from '../js/cutout.js';
import '../js/screens/add-item.js';

const wait = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));
const screen = () => document.getElementById('screen');
const findButton = (label) => [...screen().querySelectorAll('button')].find((b) => b.textContent.trim() === label);
const labelled = (label) => [...screen().querySelectorAll('label')].find((l) => l.textContent.trim() === label);

async function feed(file, label = null) {
  const host = label ? labelled(label) : screen();
  const input = host.querySelector('input[type=file]');
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change'));
  await wait(100);
}

function opaquePhoto() {
  const c = document.createElement('canvas');
  c.width = 60;
  c.height = 60;
  c.getContext('2d').fillRect(0, 0, 60, 60);
  return new Promise((resolve) => c.toBlob((b) => resolve(new File([b], 'photo.png', { type: 'image/png' })), 'image/png'));
}

const piece = (type) => ({ type, blob: new Blob(['x'], { type: 'image/png' }), colour: { hex: '#1B2A4A', family: 'navy' } });

test('model runs never overlap, even when a later one is started early', async () => {
  const events = [];
  const first = runExclusive(async () => { events.push('first start'); await wait(40); events.push('first end'); });
  const second = runExclusive(async () => { events.push('second start'); events.push('second end'); });
  await Promise.all([first, second]);
  assertEqual(events, ['first start', 'first end', 'second start', 'second end']);
});

test('a failed model run does not block the next one', async () => {
  const failed = runExclusive(async () => { throw new Error('boom'); });
  await failed.catch(() => {});
  assertEqual(await runExclusive(async () => 'ran'), 'ran');
});

test('both AI models go through the same gate', async () => {
  for (const file of ['../js/cutout.js', '../js/clothing-model.js']) {
    const source = await (await fetch(file)).text();
    assert(source.includes('runExclusive('), `${file} doesn't wait its turn`);
  }
});

test('a crash marker stays set while an older run is still going', () => {
  startRisk('removal');
  startRisk('removal');
  endRisk('removal');
  assert(crashedLastTime('removal'));
  assert(!crashedLastTime('removal'));
});

test('cancelling keeps the crash marker until the model finishes', async () => {
  await openDb(`outfit-test-${Date.now()}-${Math.random()}`);
  setPickerOff(false);
  setState(createState([]));
  let finish;
  showScreen('add-item', { cutout: () => new Promise((resolve) => { finish = resolve; }) });
  await feed(new File(['x'], 'x.png', { type: 'image/png' }));
  findButton('Cancel').click();
  assertEqual(localStorage.getItem('outfit-removal-started') !== null, true);
  finish({ blob: new Blob(['x']), colour: { hex: '#FFFFFF', family: 'white' } });
  await wait();
  assertEqual(localStorage.getItem('outfit-removal-started'), null);
});

test('the library cache keeps its name so phones keep the background remover', async () => {
  const source = await (await fetch('../sw.js')).text();
  assert(source.includes("const LIBRARY_CACHE = 'outfit-library-1.7.0';"), 'library cache was renamed');
});

async function editHoodie(params) {
  await openDb(`outfit-test-${Date.now()}-${Math.random()}`);
  const hoodie = item({ id: 'h1', type: 'hoodie', family: 'black', placement: { x: 10, y: 20, scale: 99 } });
  setState(createState([hoodie]));
  showScreen('add-item', { itemId: 'h1', ...params });
}

test('a tidied photo keeps the colour the user chose', async () => {
  await editHoodie({ cutout: async () => ({ blob: new Blob(['tidied'], { type: 'image/png' }), colour: { hex: '#808080', family: 'grey' } }) });
  await feed(new File(['x'], 'tidy.png', { type: 'image/png' }), 'Add tidied photo');
  findButton('Save').click();
  await wait(150);
  const [saved] = await getItems();
  assertEqual(saved.colour.family, 'black');
});

test('new items ask to be saved before using Gemini', async () => {
  await openDb(`outfit-test-${Date.now()}-${Math.random()}`);
  setState(createState([]));
  showScreen('add-item', { cutout: async () => ({ blob: new Blob(['x']), colour: { hex: '#FFFFFF', family: 'white' } }) });
  await feed(new File(['x'], 'x.png', { type: 'image/png' }));
  assert(!findButton('Copy instructions'), 'Gemini offered before saving');
  assert(screen().textContent.includes('To tidy it with Gemini, save it first, then open it from your wardrobe.'), screen().textContent);
});

test('Try again from one item never carries over to the next', async () => {
  await openDb(`outfit-test-${Date.now()}-${Math.random()}`);
  setState(createState([]));
  showScreen('add-item', {
    cutout: async () => { throw new CutoutError('removal-failed'); },
    findClothes: async () => ({ hasPerson: true, pieces: [piece('cap'), piece('pants')] }),
  });
  await feed(await opaquePhoto());
  findButton('Someone wearing it').click();
  await wait();
  findButton('Add selected').click();
  await wait();
  await feed(new File(['x'], 'back.png', { type: 'image/png' }), 'Add back photo');
  assert(findButton('Try again'), 'no Try again after the failed back photo');
  findButton('Cancel').click();
  await wait();
  assertEqual(screen().querySelector('select').value, 'pants');
  assert(!findButton('Try again'), 'Try again carried over');
});

test('retaking as a different type moves the item to the right place', async () => {
  await openDb(`outfit-test-${Date.now()}-${Math.random()}`);
  setState(createState([]));
  showScreen('add-item', {
    cutout: async () => ({ blob: new Blob(['x']), colour: { hex: '#FFFFFF', family: 'white' } }),
    findClothes: async () => ({ hasPerson: true, pieces: [piece('pants')] }),
  });
  await feed(await opaquePhoto());
  findButton('Clothes on their own').click();
  await wait();
  await feed(await opaquePhoto(), 'Retake');
  findButton('Someone wearing it').click();
  await wait();
  findButton('Save').click();
  await wait(150);
  const [saved] = await getItems();
  assertEqual(saved.type, 'pants');
  assertEqual(saved.placement, defaultPlacement('pants'));
});
