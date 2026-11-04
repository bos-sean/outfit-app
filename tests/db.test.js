import { test, assert, assertEqual, assertRejects } from './harness.js';
import { item } from './helpers.js';
import { openDb, saveItem, getItems, deleteItem, saveOutfit, getOutfits, deleteOutfit, replaceAll, mapStorageError, StorageFullError } from '../js/db.js';
import { exportBackup, parseBackup, restoreBackup, BackupError } from '../js/backup.js';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const fresh = () => openDb(`outfit-test-${Date.now()}-${Math.random()}`);

async function bytes(blob) {
  return [...new Uint8Array(await blob.arrayBuffer())];
}

const saved = (o = {}) => ({
  id: 'o1', slots: { top: 't', bottom: 'b', shoes: null, layer: null, headwear: null }, capBackwards: false, occasion: 'school', weather: 'mild', createdAt: 0, ...o,
});

function backupWith(overrides = {}) {
  const good = {
    id: 'a', type: 'top', image: PNG, backImage: null, colour: { hex: '#FFFFFF', family: 'white' }, dressiness: 2,
    weather: ['mild'], patterned: false, placement: { x: 1, y: 2, scale: 3 }, createdAt: 0,
  };
  return JSON.stringify({ app: 'outfit-app', version: 1, items: [{ ...good, ...overrides }], outfits: [] });
}

test('items round trip with a readable image', async () => {
  await fresh();
  const it = item({ image: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }) });
  await saveItem(it);
  const [got] = await getItems();
  assertEqual(got.id, it.id);
  assertEqual(await bytes(got.image), [1, 2, 3]);
  await deleteItem(it.id);
  assertEqual((await getItems()).length, 0);
});

test('outfits round trip', async () => {
  await fresh();
  await saveOutfit(saved());
  assertEqual((await getOutfits())[0].id, 'o1');
  await deleteOutfit('o1');
  assertEqual((await getOutfits()).length, 0);
});

test('replaceAll swaps both stores', async () => {
  await fresh();
  await saveItem(item({ id: 'old' }));
  await saveOutfit(saved({ id: 'old-outfit' }));
  await replaceAll({ items: [item({ id: 'new' })], outfits: [] });
  assertEqual((await getItems()).map((i) => i.id), ['new']);
  assertEqual((await getOutfits()).length, 0);
});

test('backup and restore give identical wardrobe', async () => {
  await fresh();
  const image = await (await fetch(PNG)).blob();
  const backImage = await (await fetch(PNG)).blob();
  const imageBytes = await bytes(image);
  await saveItem(item({ id: 'kept', type: 'cap', image, backImage }));
  await saveOutfit(saved());
  const text = await (await exportBackup()).text();
  await replaceAll({ items: [], outfits: [] });
  await restoreBackup(text);
  const [got] = await getItems();
  assertEqual(got.id, 'kept');
  assertEqual(await bytes(got.image), imageBytes);
  assertEqual(await bytes(got.backImage), imageBytes);
  assertEqual(got.image.type, 'image/png');
  assertEqual((await getOutfits())[0].id, 'o1');
});

const badBackups = {
  'not json': 'not json',
  'empty object': '{}',
  'another app': '{"app":"other"}',
  'newer version': JSON.stringify({ app: 'outfit-app', version: 2, items: [], outfits: [] }),
  'missing image': backupWith({ image: undefined }),
  'unknown type': backupWith({ type: 'scarf' }),
  'broken image': backupWith({ image: 'data:image/png;base64,@@@' }),
  'not an image': backupWith({ image: 'data:text/html;base64,AAAA' }),
  'bad back image': backupWith({ backImage: 'nope' }),
  'bad dressiness': backupWith({ dressiness: 9 }),
};

for (const [name, text] of Object.entries(badBackups)) {
  test(`parseBackup rejects ${name}`, async () => {
    await assertRejects(() => parseBackup(text), (e) => assert(e instanceof BackupError, e.message));
  });
}

test('parseBackup accepts a valid backup', async () => {
  const { items, outfits } = await parseBackup(backupWith());
  assertEqual(items[0].id, 'a');
  assert(items[0].image instanceof Blob);
  assertEqual(outfits, []);
});

test('a failed restore leaves the wardrobe unchanged', async () => {
  await fresh();
  await saveItem(item({ id: 'safe' }));
  await assertRejects(() => restoreBackup(backupWith({ type: 'scarf' })));
  assertEqual((await getItems()).map((i) => i.id), ['safe']);
});

test('quota errors become StorageFullError', () => {
  const quota = new DOMException('full', 'QuotaExceededError');
  assert(mapStorageError(quota) instanceof StorageFullError);
  const other = new Error('other');
  assertEqual(mapStorageError(other) === other, true);
});
