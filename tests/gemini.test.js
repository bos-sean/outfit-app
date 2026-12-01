import { test, assert, assertEqual } from './harness.js';
import { item } from './helpers.js';
import { geminiPrompt, GEMINI_URL } from '../js/gemini.js';
import { openDb } from '../js/db.js';
import { createState } from '../js/outfit-state.js';
import { setState, showScreen } from '../js/shell.js';
import { defaultPlacement } from '../js/mannequin.js';
import { CutoutError } from '../js/cutout.js';
import '../js/screens/add-item.js';

const wait = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));
const screen = () => document.getElementById('screen');
const findButton = (label) => [...screen().querySelectorAll('button')].find((b) => b.textContent.trim() === label);
const pickerLabelled = (label) => [...screen().querySelectorAll('label')].find((l) => l.textContent.trim() === label);

test('the clothing prompt matches the design word for word', () => {
  assertEqual(geminiPrompt('hoodie'), "Using the photo I've attached, show only the hoodie on an invisible mannequin, facing straight forward, as in a shop product photo. Arms relaxed at the sides, fabric neat and smooth. Plain white background, no person, no other clothing. Keep the exact colour, fabric, logos, text and details. Portrait image.");
  assert(geminiPrompt('headwear').includes('show only the hat '), geminiPrompt('headwear'));
});

test('the shoes prompt matches the design word for word', () => {
  assertEqual(geminiPrompt('shoes'), "Using the photo I've attached, show only the pair of shoes, side by side, facing straight forward, as in a shop product photo. Plain white background, no person. Keep the exact colour, logos and details.");
});

async function editItem(params) {
  await openDb(`outfit-test-${Date.now()}-${Math.random()}`);
  const hoodie = item({ id: 'h1', type: 'hoodie', family: 'grey', dressiness: 4, weather: ['cold'], placement: { x: 10, y: 20, scale: 99 } });
  setState(createState([hoodie]));
  showScreen('add-item', { itemId: 'h1', ...params });
}

test('the details form offers the Gemini tidy-up', async () => {
  await editItem({});
  assert(findButton('Copy instructions'), 'no Copy instructions');
  const link = [...screen().querySelectorAll('a')].find((a) => a.textContent.trim() === 'Open Gemini');
  assertEqual(link?.href, GEMINI_URL);
  assertEqual(link?.target, '_blank');
  assert(pickerLabelled('Add tidied photo'), 'no Add tidied photo');
  assert(screen().textContent.includes('Gemini is optional and free. Your photo goes to Google if you use it.'));
});

test('Copy instructions copies the prompt for the item', async () => {
  const copied = [];
  await editItem({ copy: async (t) => copied.push(t) });
  findButton('Copy instructions').click();
  await wait();
  assertEqual(copied, [geminiPrompt('hoodie')]);
  assert(screen().textContent.includes('Copied'));
});

async function addTidied() {
  const input = pickerLabelled('Add tidied photo').querySelector('input');
  const transfer = new DataTransfer();
  transfer.items.add(new File(['x'], 'tidy.png', { type: 'image/png' }));
  input.files = transfer.files;
  input.dispatchEvent(new Event('change'));
  await wait();
}

test('a tidied photo replaces only the picture', async () => {
  const tidied = new Blob(['tidied'], { type: 'image/png' });
  await editItem({ cutout: async () => ({ blob: tidied, colour: { hex: '#808080', family: 'grey' } }) });
  await addTidied();
  findButton('Save').click();
  await wait(150);
  const { getItems } = await import('../js/db.js');
  const [saved] = await getItems();
  assertEqual(saved.id, 'h1');
  assertEqual(await saved.image.text(), 'tidied');
  assertEqual([saved.dressiness, saved.weather], [4, ['cold']]);
  assertEqual(saved.placement, defaultPlacement('hoodie'));
});

test('a failed tidy-up keeps the old picture', async () => {
  await editItem({ cutout: async () => { throw new CutoutError('removal-failed'); } });
  await addTidied();
  assert(screen().textContent.includes('press and hold'), 'no fallback message');
  findButton('Save').click();
  await wait(150);
  const { getItems } = await import('../js/db.js');
  const [saved] = await getItems();
  assertEqual(await saved.image.text(), 'x');
  assertEqual(saved.placement, { x: 10, y: 20, scale: 99 });
});
