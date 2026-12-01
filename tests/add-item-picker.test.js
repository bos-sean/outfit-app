import { test, assert, assertEqual } from './harness.js';
import { item } from './helpers.js';
import { openDb, getItems } from '../js/db.js';
import { createState } from '../js/outfit-state.js';
import { setState, showScreen } from '../js/shell.js';
import { startRisk, isPickerOff, setPickerOff } from '../js/crash-guard.js';
import { StorageFullError } from '../js/db.js';
import '../js/screens/add-item.js';
import '../js/screens/wardrobe.js';
import '../js/screens/outfit.js';

const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));
const screen = () => document.getElementById('screen');
const text = () => screen().textContent;
const findButton = (label) => [...screen().querySelectorAll('button')].find((b) => b.textContent.trim() === label);
const fresh = () => openDb(`outfit-test-${Date.now()}-${Math.random()}`);

function imageFile(transparent = false) {
  const c = document.createElement('canvas');
  c.width = 60;
  c.height = 60;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#24344F';
  ctx.fillRect(0, 0, transparent ? 30 : 60, 60);
  return new Promise((resolve) => c.toBlob((b) => resolve(new File([b], 'photo.png', { type: 'image/png' })), 'image/png'));
}

const piece = (type, family = 'navy') => ({ type, blob: new Blob(['x'], { type: 'image/png' }), colour: { hex: '#1B2A4A', family } });
const found = (...types) => async () => ({ hasPerson: true, pieces: types.map((t) => piece(t)) });
const cutoutStub = (calls = []) => async (file) => {
  calls.push(file.name);
  return { blob: new Blob(['x'], { type: 'image/png' }), colour: { hex: '#FFFFFF', family: 'white' } };
};

async function choose(file, label = null) {
  const host = label ? [...screen().querySelectorAll('label')].find((l) => l.textContent.trim() === label) : screen();
  const input = host.querySelector('input[type=file]');
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change'));
  await wait(80);
}

async function start(params = {}, items = []) {
  await fresh();
  setPickerOff(false);
  setState(createState(items));
  showScreen('add-item', params);
}

test('an opaque photo asks who is in it', async () => {
  await start({ cutout: cutoutStub(), findClothes: found('top') });
  await choose(await imageFile());
  assert(/Who's in this photo\?/.test(text()), text());
  assert(findButton('Someone wearing it') && findButton('Clothes on their own'));
});

test('a transparent photo skips the question', async () => {
  const calls = [];
  await start({ cutout: cutoutStub(calls), findClothes: found('top') });
  await choose(await imageFile(true));
  assertEqual(calls.length, 1);
  assert(screen().querySelector('select'), 'no details form');
});

test('clothes on their own never use the clothing finder', async () => {
  const calls = [];
  let finder = false;
  await start({ cutout: cutoutStub(calls), findClothes: async () => { finder = true; return { hasPerson: true, pieces: [] }; } });
  await choose(await imageFile());
  findButton('Clothes on their own').click();
  await wait();
  assertEqual(calls.length, 1);
  assert(!finder, 'clothing finder ran');
});

test('every piece found is listed and added one after another', async () => {
  await start({ cutout: cutoutStub(), findClothes: found('top', 'pants') });
  await choose(await imageFile());
  findButton('Someone wearing it').click();
  await wait();
  const ticks = [...screen().querySelectorAll('.piece[aria-pressed="true"]')];
  assertEqual(ticks.length, 2);
  findButton('Add selected').click();
  await wait();
  assertEqual(screen().querySelector('select').value, 'top');
  findButton('Save').click();
  await wait(150);
  assertEqual(screen().querySelector('select').value, 'pants');
  findButton('Save').click();
  await wait(150);
  assertEqual((await getItems()).map((i) => i.type).sort(), ['pants', 'top']);
});

test('an unticked piece is not added', async () => {
  await start({ cutout: cutoutStub(), findClothes: found('top', 'pants') });
  await choose(await imageFile());
  findButton('Someone wearing it').click();
  await wait();
  screen().querySelectorAll('.piece')[1].click();
  findButton('Add selected').click();
  await wait();
  findButton('Save').click();
  await wait(150);
  assertEqual((await getItems()).map((i) => i.type), ['top']);
});

test('cancel moves on to the next piece, then leaves', async () => {
  await start({ cutout: cutoutStub(), findClothes: found('top', 'pants') });
  await choose(await imageFile());
  findButton('Someone wearing it').click();
  await wait();
  findButton('Add selected').click();
  await wait();
  findButton('Cancel').click();
  await wait();
  assertEqual(screen().querySelector('select').value, 'pants');
  findButton('Cancel').click();
  await wait();
  assertEqual(screen().dataset.screen, 'wardrobe');
});

test('no one found falls back to removing the background', async () => {
  const calls = [];
  await start({ cutout: cutoutStub(calls), findClothes: async () => ({ hasPerson: false, pieces: [] }) });
  await choose(await imageFile());
  findButton('Someone wearing it').click();
  await wait();
  assertEqual(calls.length, 1);
  assert(text().includes('No one wearing clothes was found, so the background was removed instead'), text());
});

test('a person with no clothes found says so', async () => {
  await start({ cutout: cutoutStub(), findClothes: async () => ({ hasPerson: true, pieces: [] }) });
  await choose(await imageFile());
  findButton('Someone wearing it').click();
  await wait();
  assert(text().includes('No clothes found in this photo. Try a photo where the clothes are clearly visible'), text());
});

test('items already saved stay saved when storage fills up', async () => {
  let saves = 0;
  const store = async (it) => {
    saves++;
    if (saves === 2) throw new StorageFullError();
    const { saveItem } = await import('../js/db.js');
    return saveItem(it);
  };
  await start({ cutout: cutoutStub(), findClothes: found('top', 'pants'), store });
  await choose(await imageFile());
  findButton('Someone wearing it').click();
  await wait();
  findButton('Add selected').click();
  await wait();
  findButton('Save').click();
  await wait(150);
  findButton('Save').click();
  await wait(150);
  assertEqual((await getItems()).map((i) => i.type), ['top']);
  assert(text().includes("Your iPhone's storage is full, so the pants weren't saved. Free up some space and try again"), text());
});

test('adding for one slot goes straight to the matching piece', async () => {
  await start({ slot: 'bottom', cutout: cutoutStub(), findClothes: found('top', 'pants') });
  await choose(await imageFile());
  findButton('Someone wearing it').click();
  await wait();
  assertEqual(screen().querySelector('select').value, 'pants');
});

test('changing a photo with no matching piece offers one choice', async () => {
  const shoes = item({ id: 'shoe', type: 'shoes', family: 'black' });
  await start({ itemId: 'shoe', cutout: cutoutStub(), findClothes: found('top', 'pants') }, [shoes]);
  await choose(await imageFile(), 'Change photo');
  findButton('Someone wearing it').click();
  await wait();
  assert(!findButton('Add selected'), 'multi-select shown');
  screen().querySelectorAll('.piece')[1].click();
  await wait();
  assertEqual(screen().querySelector('select').value, 'shoes');
});

test('a crash turns the clothing finder off until asked', async () => {
  startRisk('picker');
  const calls = [];
  await fresh();
  setState(createState([]));
  showScreen('add-item', { cutout: cutoutStub(calls), findClothes: found('top') });
  assert(text().includes('The clothing finder was turned off after it crashed'), text());
  assert(isPickerOff());
  await choose(await imageFile());
  findButton('Someone wearing it').click();
  await wait();
  assertEqual(calls.length, 1);
  showScreen('add-item', { cutout: cutoutStub(), findClothes: found('top') });
  findButton('Try the clothing finder again').click();
  assert(!isPickerOff());
});

test('tops from the clothing finder mention layers', async () => {
  await start({ cutout: cutoutStub(), findClothes: found('top') });
  await choose(await imageFile());
  findButton('Someone wearing it').click();
  await wait();
  findButton('Add selected').click();
  await wait();
  assert(text().includes('If this includes a jacket and the top under it, use Gemini to keep just one'), text());
});
