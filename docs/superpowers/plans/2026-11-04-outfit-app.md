# Outfit App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a home screen iPhone web app that puts the user's own clothes on a mannequin, lets them swipe and lock items, and suggests outfits using built-in style rules.

**Architecture:** Static ES modules with no build step. Pure logic (`colour`, `rules`, `suggest`, `outfit-state`) is separate from browser storage (`db`, `backup`), image handling (`cutout`), and UI (`mannequin`, `screens/*`). A service worker provides offline use.

**Tech Stack:** HTML, CSS, JavaScript modules, IndexedDB, Canvas, SVG, `@imgly/background-removal` 1.7.0 via `https://esm.sh/@imgly/background-removal@1.7.0`, Python 3 `http.server` for local preview only.

**Spec:** `docs/superpowers/specs/2026-11-04-outfit-app-design.md`

## Global Constraints

- No Node, npm, or build step. The Mac has Python 3.9 and git, but no Node, Xcode, or iOS Simulator.
- All data stays on the phone. No accounts, analytics, or image uploads.
- Occasions: `school`, `day-out`, `dressy`. Weather: `warm`, `mild`, `cold`.
- Dressiness 1 (casual) to 5 (dressy). Targets: school 1 to 3, day out 1 to 4, dressy 3 to 5.
- Ratings: Great 80 and above, Good 60 to 79, Okay 40 to 59, Clash below 40.
- Neutrals: black, white, grey, navy, beige, denim.
- Cut-outs: PNG, longest side 1000 pixels.
- Layout targets a 375 by 812 screen, with safe-area insets and tap targets of at least 44 pixels.
- Interface copy: sentence case, no exclamation marks, errors say what happened and what to do.

## Review Focus

1. A full-size iPhone photo: it is resized to 1000 pixels and stays upright (Task 4).
2. A chosen file that isn't a readable image: friendly error and the form stays usable (Task 4).
3. Deleting an item that is worn, locked, or in a saved outfit: no crash, and the slot moves on or stays empty (Task 5).
4. A tiny wardrobe where everything is locked or only one outfit exists: repeated Suggest still returns an outfit and swiping does nothing harmful (Tasks 2 and 5).
5. A corrupt or partly valid backup: rejected before anything is replaced (Task 3).

---

### Task 1: Project, test page, colours, and style rules

**Files:**
- Create: `.gitignore`, `.claude/launch.json`, `js/colour.js`, `js/rules.js`, `tests/index.html`, `tests/harness.js`, `tests/helpers.js`, `tests/rules.test.js`

**Interfaces:**
- Produces, `js/colour.js`:
  - `NEUTRALS: string[]`, `ACCENT_HUES: {red:0, orange:30, yellow:55, green:120, teal:175, blue:215, purple:275, pink:330}`, `FAMILY_HEX: Record<family, hex>`
  - `familyFromHex(hex: string): string`, `luminance(hex: string): number` (0 to 1, using 0.2126 R + 0.7152 G + 0.0722 B on 0 to 1 channels), `isNeutral(family): boolean`, `accentsCompatible(a, b): boolean`
- Produces, `js/rules.js`:
  - `SLOTS = ['shoes','bottom','top','layer','headwear']` (draw order), `SLOT_OF_TYPE: {top:'top', pants:'bottom', shorts:'bottom', skirt:'bottom', jacket:'layer', hoodie:'layer', cap:'headwear', headwear:'headwear', shoes:'shoes'}`
  - `scoreOutfit(outfit, {occasion, weather}): {score: number, rating: 'Great'|'Good'|'Okay'|'Clash', reason: string}`
- Item shape used everywhere: `{id, type, image: Blob, backImage: Blob|null, colour: {hex, family}, dressiness, weather: string[], patterned: boolean, placement: {x, y, scale}, createdAt}`
- Outfit shape used everywhere: `{top, bottom, shoes, layer, headwear: Item|null, capBackwards: boolean}`
- Tests: `tests/harness.js` exports `test(name, fn)`, `assert(cond, msg)`, `assertEqual(a, b)`, `run()`. `run()` writes `N passed, M failed` plus failure details to `#results`. `tests/helpers.js` exports `item(overrides)`, whose defaults are a white top, dressiness 2, all weather, not patterned.

- [ ] **Step 1: Set up the repository and local preview**

Run `git init -b main`. `.gitignore` covers `.DS_Store`. `.claude/launch.json` has one configuration named `app`, running `python3 -m http.server 8123`, port 8123. Test results appear at `/tests/index.html`.

- [ ] **Step 2: Write the failing tests in `tests/rules.test.js`**

```js
assertEqual(familyFromHex('#FFFFFF'), 'white'); assertEqual(familyFromHex('#000000'), 'black');
assertEqual(familyFromHex('#808080'), 'grey');  assertEqual(familyFromHex('#1B2A4A'), 'navy');
assertEqual(familyFromHex('#4A6A8F'), 'denim'); assertEqual(familyFromHex('#D8C8A8'), 'beige');
assertEqual(familyFromHex('#C0392B'), 'red');   assertEqual(familyFromHex('#27AE60'), 'green');
assert(accentsCompatible('blue','orange')); assert(accentsCompatible('blue','teal'));
assert(!accentsCompatible('red','green'));

// Each line: top, bottom, other pieces, context => expected
// white d2 top + navy d2 pants, school, mild => score 100, 'Great', reason mentions white and navy
// red top + green pants (different luminance) => 55, 'Okay', reason 'red and green clash'
// red, blue, yellow top/bottom/layer, mild => 3 accents, 55, reason mentions too many colours
// d5 white top + d1 navy pants, school => 35, 'Clash', reason matches /too dressy/
// same-shade #3366CC top and pants => 85, 'Great', reason mentions shade
// no bottom => rating 'Okay', reason 'Add a top and a bottom to get a rating'
// black top + black pants => 100 (both neutral, no contrast penalty)
// two patterned items => 70, reason mentions patterns
// cold with no layer => 85; cold with shorts listing cold => penalty 25 plus 15 for no layer => 60
// warm with a layer that lists warm => 75
// item that doesn't list the weather => -15 each, capped at -30 in total
// blue core outfit + orange-compatible shoes => no penalty; red top + green cap => 85
// top d4, pants d4, cap d2, day-out: forwards => 100; capBackwards true => gap 3 => score 55
// cap d1 backwards stays dressiness 1
// score never goes below 0
```

Convert each comment line to a `test()` with those exact values.

- [ ] **Step 3: Start the preview, open `/tests/index.html`, and confirm the tests fail**

Expected: failures, because the modules don't exist yet.

- [ ] **Step 4: Implement `js/colour.js`**

`familyFromHex` order: saturation under 0.12 gives black (lightness under 0.2), white (over 0.85), or grey; hue 205 to 250 with lightness under 0.3 gives navy; hue 200 to 230, saturation 0.2 to 0.6, lightness 0.3 to 0.55 gives denim; hue 25 to 55, saturation under 0.5, lightness over 0.65 gives beige; otherwise the nearest `ACCENT_HUES` entry. `accentsCompatible` is true if the circular hue gap is 60 or less, or 150 or more.

- [ ] **Step 5: Implement `scoreOutfit` in `js/rules.js`**

Start at 100, apply each penalty, clamp at 0. The reason is the largest penalty's message, with the earlier rule winning ties. With no penalties the reason is `${top family} and ${bottom family} go well together`.

| Rule | Penalty |
| --- | --- |
| More than 2 distinct accents across the outfit | 45 |
| Two accents among top, bottom, and layer are incompatible (skipped if the rule above applied) | 45 |
| Headwear or shoes accent incompatible with an accent in top, bottom, or layer (skipped if the 3-accent rule applied) | 15 |
| Top and bottom luminance differ by under 0.12 and aren't both neutral | 15 |
| Most and least dressy pieces more than 2 apart | 45 |
| Any piece outside the occasion target | 20, once |
| Each piece not listing the weather | 15, capped at 30 |
| Cold and no layer | 15 |
| Cold and shorts | 25 |
| Warm and a layer | 25 |
| More than one patterned piece | 30 |

A cap's effective dressiness is `max(1, d - 1)` when `capBackwards` is true. Empty slots are ignored. Handle an outfit with no top or bottom by scoring what's present, and return the reason `Add a top and a bottom to get a rating` with rating `Okay` if either is missing.

- [ ] **Step 6: Reload the test page and confirm everything passes**

Expected: `N passed, 0 failed`.

- [ ] **Step 7: Commit**

```bash
git add .gitignore .claude js tests docs
git commit -m "feat: add colour families and outfit scoring rules"
```

### Task 2: Suggest

**Files:**
- Create: `js/suggest.js`, `tests/suggest.test.js`
- Modify: `tests/index.html`

**Interfaces:**
- Consumes: `scoreOutfit`, `SLOT_OF_TYPE`
- Produces: `outfitKey(outfit): string`; `suggest({items, occasion, weather, locks, headwearOn, capBackwards, recent, rng = Math.random, sampleLimit = 20000, score = scoreOutfit}): {ok: true, outfit, key} | {ok: false, missing: 'top'|'bottom'}`. `locks` maps a slot to its locked `Item`. `recent` is an array of `outfitKey` strings, newest first.

- [ ] **Step 1: Write the failing tests**

Cover these cases with an injected seeded `rng`:

- No tops gives `{ok:false, missing:'top'}`. Tops but no bottoms gives `{ok:false, missing:'bottom'}`.
- A locked top is always in the result. A locked top counts as having a top even with no other tops.
- Cold fills the layer. Warm leaves it null unless the layer is locked. Mild picks whichever of with or without the layer scores higher.
- `headwearOn: false` gives null headwear. `headwearOn: true` picks from owned headwear, or null if there is none. No shoes owned gives null shoes.
- `capBackwards` is false unless a cap is locked, in which case the given value is kept.
- The result is among the top five scores for a small known wardrobe, and never in `recent` when alternatives exist.
- Review Focus 4: when every item is locked, or only one outfit exists and its key is in `recent`, repeated calls still return `ok: true` with that outfit.
- A wardrobe of 40 of each slot with `sampleLimit: 500` scores no more than 500 outfits (pass a counting wrapper through an optional `score` parameter, default `scoreOutfit`) and returns in under 1 second.

- [ ] **Step 2: Confirm the new tests fail on the test page**

- [ ] **Step 3: Implement `suggest` and `outfitKey` in `js/suggest.js`**

`outfitKey` joins item ids in `SLOTS` order, using `-` for empty slots, plus `b` when `capBackwards`. Take the product of each slot's candidates. Sample randomly only when the product exceeds `sampleLimit`. Sort by score, drop `recent` keys, take the top five, and pick one with `rng`. If that leaves nothing, repeat ignoring `recent`.

- [ ] **Step 4: Confirm the test page shows 0 failed**

- [ ] **Step 5: Commit**

```bash
git add js/suggest.js tests
git commit -m "feat: add outfit suggestions"
```

### Task 3: Storage and backup

**Files:**
- Create: `js/db.js`, `js/backup.js`, `tests/db.test.js`
- Modify: `tests/index.html`

**Interfaces:**
- Produces, `js/db.js` (database `outfit-app`, stores `items` and `outfits`, keyed by `id`):
  - `openDb(name = 'outfit-app')`, `saveItem(item)`, `getItems()`, `deleteItem(id)`, `saveOutfit(saved)`, `getOutfits()`, `deleteOutfit(id)`, `replaceAll({items, outfits})`, `requestPersistence()`
  - `class StorageFullError extends Error`, thrown when a write hits `QuotaExceededError`
- Saved outfit shape: `{id, slots: {top, bottom, shoes, layer, headwear: itemId|null}, capBackwards, occasion, weather, createdAt}`
- Produces, `js/backup.js`:
  - `exportBackup(): Promise<Blob>` writes JSON `{app:'outfit-app', version:1, items, outfits}` with images as data URLs
  - `parseBackup(text): Promise<{items, outfits}>` throws `BackupError` on anything invalid
  - `restoreBackup(text): Promise<void>` runs `parseBackup`, then `replaceAll`

- [ ] **Step 1: Write the failing tests against a throwaway database name**

- Saving and reading an item keeps its `image` as a readable Blob, and saves and deletes round-trip for items and outfits.
- `exportBackup` followed by `restoreBackup` gives identical ids and byte-identical images.
- Review Focus 5: `parseBackup` throws `BackupError` for each of: `not json`, `{}`, `{"app":"other"}`, a higher `version`, an item missing `image`, an item with an unknown `type`, and a broken image data URL. After a failed `restoreBackup`, `getItems()` is unchanged.
- A saved write that fails with a `QuotaExceededError` (use a stubbed store) rejects with `StorageFullError`.

- [ ] **Step 2: Confirm the new tests fail**

- [ ] **Step 3: Implement `js/db.js` and `js/backup.js`**

`replaceAll` clears and writes both stores in a single transaction, so a failure leaves the old data in place. `requestPersistence` calls `navigator.storage.persist()` if present and ignores failure.

- [ ] **Step 4: Confirm the test page shows 0 failed**

- [ ] **Step 5: Commit**

```bash
git add js/db.js js/backup.js tests
git commit -m "feat: add on-device storage and backup"
```

### Task 4: Cut-out pipeline

**Files:**
- Create: `js/cutout.js`, `tests/cutout.test.js`, `tests/removal-check.html`
- Modify: `tests/index.html`

**Interfaces:**
- Consumes: `familyFromHex`
- Produces, all in `js/cutout.js`:
  - `class CutoutError extends Error` with `code: 'unreadable'|'removal-failed'`
  - `loadImage(file: Blob): Promise<ImageBitmap>`, using `createImageBitmap(file, {imageOrientation: 'from-image'})` and throwing `CutoutError('unreadable')`
  - `resizeToLimit(bitmap, limit = 1000): HTMLCanvasElement`
  - `hasTransparency(canvas): boolean`, true when at least 2% of pixels have alpha under 128
  - `trimToContent(canvas): HTMLCanvasElement`
  - `dominantColour(canvas): {hex, family}`, ignoring pixels with alpha under 128
  - `removeBackground(canvas, onProgress): Promise<HTMLCanvasElement>`
  - `makeCutout(file, onProgress, remove = removeBackground): Promise<{blob: Blob, colour: {hex, family}}>`, which runs load, resize, removal if not already transparent, trim, encode to PNG, and colour detection

- [ ] **Step 1: Write the failing tests, using canvases drawn in the test**

- Review Focus 1: a 4000 by 3000 canvas resized gives 1000 by 750, and a 3000 by 4000 canvas gives 750 by 1000. An image already under the limit is unchanged.
- A canvas with a transparent half gives `hasTransparency` true. A fully opaque canvas gives false.
- A 200 by 200 transparent canvas with a 50 by 80 opaque block trims to 50 by 80.
- A red block on transparency gives family `red`, and the transparent area doesn't affect the colour.
- `makeCutout` on an already transparent PNG returns a PNG and doesn't call the `remove` function.
- Review Focus 2: `makeCutout(new Blob(['not an image']))` rejects with `CutoutError` code `unreadable`.
- `makeCutout` on an opaque image with a `remove` stub that throws rejects with code `removal-failed`.

- [ ] **Step 2: Confirm the new tests fail**

- [ ] **Step 3: Implement `js/cutout.js`**

`removeBackground` uses `await import('https://esm.sh/@imgly/background-removal@1.7.0')` so the library only loads when needed, and calls it with `{model: 'isnet_quint8', device: 'cpu', output: {format: 'image/png'}, progress: onProgress}`. `dominantColour` buckets pixels at 32 levels per channel and takes the largest bucket's average.

- [ ] **Step 4: Confirm the test page shows 0 failed**

- [ ] **Step 5: Create `tests/removal-check.html` and run real removal in the built-in browser**

The page draws a coloured shape over a detailed, non-uniform background, runs `removeBackground`, and shows the result on a checkerboard along with the time taken. This same page is used later on the real iPhone.

Expected: the output has transparent pixels. If the library fails to load from esm.sh, stop and report back rather than switching libraries.

- [ ] **Step 6: Commit**

```bash
git add js/cutout.js tests
git commit -m "feat: add cut-out pipeline with on-device background removal"
```

### Task 5: Outfit state and mannequin rendering

**Files:**
- Create: `js/outfit-state.js`, `js/mannequin.js`, `tests/outfit-state.test.js`
- Modify: `tests/index.html`

**Interfaces:**
- Consumes: `SLOT_OF_TYPE`, `outfitKey`, `suggest`, `scoreOutfit`
- Produces, `js/outfit-state.js` (pure; every function returns a new state):
  - State: `{items, outfit, locks: Set<slot>, layerOn, headwearOn, occasion, weather, recent}`
  - `createState(items)`, `swipe(state, slot, direction: 1|-1)`, `zoneSlot(state, zone: 'head'|'torso'|'legs'|'feet')`, `toggleLock(state, slot)`, `toggleOptional(state, 'layer'|'headwear')`, `flipCap(state)`, `applySuggestion(state, rng)` returning `{state, error: null|'top'|'bottom'}`, `removeItem(state, id)`, `loadSaved(state, saved)`, `setContext(state, {occasion, weather})`
- Produces, `js/mannequin.js`:
  - `renderMannequin(el, outfit, {size: 'full'|'thumb'})`, `defaultPlacement(type): {x, y, scale}`
  - Coordinates are in a 320 by 640 view box. `placement.x` and `y` are the item's centre, and `scale` is its width in view box units.

- [ ] **Step 1: Write the failing tests for `outfit-state`**

- `swipe` wraps around in both directions, and treats pants, shorts, and skirts as one bottom row.
- `swipe` on a locked slot does nothing. Review Focus 4: `swipe` on a slot with one or zero items does nothing and doesn't throw.
- `zoneSlot(state, 'torso')` is `layer` when a layer is on and worn, otherwise `top`. Head, legs, and feet give `headwear`, `bottom`, and `shoes`.
- `toggleOptional` off clears the worn item and removes its lock. On wears the first available item, if any.
- `flipCap` does nothing unless the worn headwear is a cap with a `backImage`. A new cap always starts forwards.
- Review Focus 3: `removeItem` for a worn, locked item clears the lock and moves to the next item in that slot, or null if none. Removing an unrelated item changes nothing in `outfit`.
- `loadSaved` with a deleted item id leaves that slot null and restores `capBackwards`.
- `applySuggestion` keeps locked slots, records the key in `recent` (keeping 5), and returns `error: 'top'` when there are no tops, with state unchanged.

- [ ] **Step 2: Confirm the new tests fail**

- [ ] **Step 3: Implement `js/outfit-state.js`**

- [ ] **Step 4: Confirm the test page shows 0 failed**

- [ ] **Step 5: Implement `js/mannequin.js`**

Draw a neutral grey SVG mannequin with a stand, as in the approved mockup. Draw worn items in `SLOTS` order as `<image>` elements from `URL.createObjectURL`, revoking old URLs on each render. Use `backImage` for a backwards cap. Default placement (centre x, centre y, width):

| Type | x | y | scale |
| --- | --- | --- | --- |
| cap, headwear | 160 | 50 | 90 |
| top | 160 | 200 | 190 |
| jacket, hoodie | 160 | 205 | 215 |
| pants | 160 | 400 | 150 |
| shorts | 160 | 335 | 150 |
| skirt | 160 | 345 | 150 |
| shoes | 160 | 590 | 130 |

Check it in the browser with a temporary fixture page using canvases as images, then delete the page.

- [ ] **Step 6: Commit**

```bash
git add js/outfit-state.js js/mannequin.js tests
git commit -m "feat: add outfit state and mannequin rendering"
```

### Task 6: App shell and Outfit screen

**Files:**
- Create: `index.html`, `styles.css`, `js/app.js`, `js/gestures.js`, `js/screens/outfit.js`

**Interfaces:**
- Consumes: `outfit-state`, `renderMannequin`, `scoreOutfit`, `getItems`, `saveOutfit`, `requestPersistence`
- Produces:
  - `js/app.js`: `showScreen(name, params)`, `refreshItems()`, `toast(message)`, with a tab bar for Outfit, Wardrobe, and Saved. Other tasks register screens with `registerScreen(name, {mount(el, params)})`.
  - `js/gestures.js`: `attachGestures(el, {onSwipe(zone, direction), onTap(zone)})`. Swipes need at least 40 pixels of horizontal travel, taps at most 10 pixels of movement. Zones by height: head under 18%, torso 18 to 50%, legs 50 to 88%, feet above 88%. The mannequin area uses `touch-action: none`.

- [ ] **Step 1: Build the screen as specified**

Top to bottom:

- Occasion and weather pickers. These persist in `localStorage`, wrapped in try/catch.
- The mannequin, using `zoneSlot` to route gestures.
- A chip row with one chip per slot, showing lock state, plus on or off for layer and headwear.
- The rating note, as `${rating}: ${reason}`.
- Suggest and heart buttons, plus a flip button shown only for caps with a back photo.

Copy:

- Empty slot prompt: `Add ${slot label}`, which opens Add item for that slot.
- Suggest with a missing top: `Add a top first, then try Suggest again`. Bottom works the same way.

- [ ] **Step 2: Verify in the built-in browser at the mobile preset**

Seed test items from the console. Confirm that dragging across each zone changes the right item, tapping locks it, Suggest respects locks, the rating updates on every change, and the heart saves an outfit. Check the console for errors.

- [ ] **Step 3: Commit**

```bash
git add index.html styles.css js
git commit -m "feat: add outfit screen with swiping, locking, and suggestions"
```

### Task 7: Add item and Wardrobe

**Files:**
- Create: `js/screens/add-item.js`, `js/screens/wardrobe.js`, `js/placement-editor.js`

**Interfaces:**
- Consumes: `makeCutout`, `CutoutError`, `saveItem`, `deleteItem`, `StorageFullError`, `defaultPlacement`, `removeItem`, `FAMILY_HEX`
- Produces: screens `add-item` (params `{slot?, itemId?}`; an `itemId` means edit mode) and `wardrobe`. `attachPlacementEditor(el, item, onChange(placement))` handles one-finger drag and two-finger pinch.

- [ ] **Step 1: Build Add item as specified**

Flow:

1. A photo input with `accept="image/*"`, with no `capture` attribute so iOS offers both camera and library.
2. Progress text while processing: `Getting the background remover ready. This only happens once` during the model download, then `Removing the background`.
3. The form: type, colour swatches for every family with the detected one selected, dressiness 1 to 5, weather multi-select with all three on by default, and a patterned toggle.
4. For caps, an optional `Add back photo` control, which runs `makeCutout`.
5. The placement editor over a mannequin, then Save and Retake.

Errors:

- `unreadable`: `That file can't be opened as a photo. Try another one`.
- `removal-failed`: `The background couldn't be removed. In Photos, press and hold the clothing to lift it out, save the image, then choose it here`. Keep the Choose photo control visible.
- `StorageFullError`: `Your iPhone's storage is full, so this item wasn't saved. Free up some space and try again`.
- Save needs at least one weather option selected, otherwise show `Choose at least one type of weather`.

- [ ] **Step 2: Build Wardrobe**

A grid of cut-outs grouped under Tops, Bottoms, Jackets and hoodies, Shoes, and Headwear. Tapping an item opens edit mode, which has Delete with a confirmation. Delete calls `deleteItem` and then `removeItem` on the outfit state. An empty wardrobe shows `Start your wardrobe` with an Add item button.

- [ ] **Step 3: Verify in the built-in browser at the mobile preset**

Add items from generated transparent PNGs (to skip removal) and one opaque photo (to exercise removal). Confirm items appear on the mannequin, adjusted placement persists after reload, a text file shows the unreadable message, and deleting a worn item works.

- [ ] **Step 4: Commit**

```bash
git add js
git commit -m "feat: add item flow and wardrobe screen"
```

### Task 8: Saved outfits and backup screen

**Files:**
- Create: `js/screens/saved.js`

**Interfaces:**
- Consumes: `getOutfits`, `deleteOutfit`, `loadSaved`, `renderMannequin`, `exportBackup`, `restoreBackup`, `BackupError`

- [ ] **Step 1: Build the screen**

- A grid of `thumb` mannequins. Tapping loads the outfit on the Outfit screen. Each has a delete control.
- An empty state: `Save your first outfit`, with a line saying to tap the heart on the Outfit screen.
- Back up: `navigator.share({files: [file]})` when `navigator.canShare` allows it, otherwise a download link. The filename is `outfit-backup-YYYY-MM-DD.json`.
- Restore: a file input, then a confirmation saying `This replaces your current wardrobe`. On `BackupError`, show `That backup file can't be used. Your wardrobe hasn't changed`.

- [ ] **Step 2: Verify in the built-in browser**

Save outfits, delete a used item and confirm the empty slot, back up, change the wardrobe, restore, and confirm it matches. Try a bad file and confirm nothing changes.

- [ ] **Step 3: Commit**

```bash
git add js
git commit -m "feat: add saved outfits and backup"
```

### Task 9: Offline, full run, and iPhone release

**Files:**
- Create: `sw.js`, `manifest.webmanifest`, `icons/icon-180.png`, `icons/icon-512.png`, `README.md`
- Modify: `index.html`, `js/app.js`

**Interfaces:**
- Consumes: every earlier module

- [ ] **Step 1: Add the service worker and manifest**

`sw.js` precaches all app files under a versioned cache name and deletes old caches on activate. Serve app files cache-first, and cache GET requests to `esm.sh` and `staticimgly.com` on first use. `manifest.webmanifest` sets `display: standalone` and portrait orientation. All URLs are relative so the app works from a GitHub Pages subpath. Add `apple-touch-icon` and `apple-mobile-web-app-capable` tags. `README.md` explains what the app is and links to the licence requirement in the spec.

- [ ] **Step 2: Run the full journey in the built-in browser at the mobile preset**

Start empty, add items in every category, use Suggest for all occasion and weather combinations, swipe and lock, flip a backwards cap, save, back up, and restore. Then stop the preview server and reload to confirm the app still opens. Expected: the journey works with no console errors and the test page shows 0 failed.

- [ ] **Step 3: Commit**

```bash
git add .
git commit -m "feat: add offline support and home screen install"
```

- [ ] **Step 4: Ask the user to create a free GitHub account, then publish after their go-ahead**

The user signs up themselves. Publishing is outward-facing, so confirm before pushing. Create a public repository, push, and enable GitHub Pages from `main`.

- [ ] **Step 5: Hand the user an iPhone checklist and fix what it finds**

1. Open the link in Safari, tap Share, then Add to Home Screen.
2. Open `tests/removal-check.html` on the same site and report whether it finishes.
3. Add three real items from photos and report the cut-out quality and whether they're upright.
4. Swipe, lock, and use Suggest on the mannequin.
5. Turn on Airplane Mode, reopen the app, and confirm it works.
6. Run a backup and save it to iCloud Drive.

If background removal crashes the page, the fallback through the Photos app remains available and the plan needs no redesign.
