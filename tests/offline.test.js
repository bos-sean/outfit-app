import { test, assert, assertEqual } from './harness.js';

const APP_MODULES = [
  'js/app.js', 'js/backup.js', 'js/colour.js', 'js/cutout.js', 'js/db.js', 'js/gestures.js', 'js/mannequin.js',
  'js/outfit-state.js', 'js/placement-editor.js', 'js/rules.js', 'js/shell.js', 'js/suggest.js', 'js/ui.js',
  'js/screens/add-item.js', 'js/screens/outfit.js', 'js/screens/saved.js', 'js/screens/wardrobe.js',
  'js/clothing.js', 'js/clothing-model.js', 'js/crash-guard.js', 'js/gemini.js', 'js/model-gate.js',
];

async function precacheList() {
  const source = await (await fetch('../sw.js')).text();
  const match = source.match(/const PRECACHE = \[([\s\S]*?)\];/);
  assert(match, 'sw.js has no PRECACHE list');
  return [...match[1].matchAll(/'([^']*)'/g)].map((m) => m[1]);
}

test('every app file is cached for offline use', async () => {
  const list = await precacheList();
  for (const file of [...APP_MODULES, './', 'styles.css', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-512.png']) {
    assert(list.includes(file), `${file} is not precached`);
  }
});

test('every precached file exists', async () => {
  for (const file of await precacheList()) {
    const response = await fetch(`../${file}`);
    assert(response.ok, `${file} returned ${response.status}`);
  }
});

test('the manifest uses relative URLs and home screen display', async () => {
  const manifest = await (await fetch('../manifest.webmanifest')).json();
  assertEqual(manifest.display, 'standalone');
  assertEqual(manifest.start_url, '.');
  assert(manifest.icons.every((icon) => !icon.src.startsWith('/')));
});
