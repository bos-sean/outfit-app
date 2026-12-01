# Clothing Picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pick individual clothing items out of photos of someone wearing them, on the phone, and add a guided Gemini tidy-up for any item.

**Architecture:**
- **New modules:**
  - `js/clothing.js` holds pure mask logic and the `findClothes` orchestrator.
  - `js/clothing-model.js` wraps transformers.js.
  - `js/crash-guard.js` holds the per-model crash markers.
  - `js/gemini.js` builds the prompts.
- **Existing code:** `js/screens/add-item.js` gains a photo-kind question, a piece list, and a queue of drafts. Its old background-removal path stays intact for "Clothes on their own".

**Tech Stack:**
- The existing app: plain JS modules, no build step, IndexedDB, and the `tests/run.py` headless Chrome runner.
- `@huggingface/transformers` 4.3.2 from `https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/+esm`.
- `Xenova/segformer_b2_clothes` with quantized weights.

**Spec:** `docs/superpowers/specs/2026-12-01-clothing-picker-design.md`

## Global Constraints

- Free only. The app never uploads a photo, and only the user sends photos to Gemini, by hand.
- Models run one after the other, never at the same time. The picker runs first, then the background remover.
- Labels used: 1 Hat → headwear, 4 Upper-clothes → top, 5 Skirt → skirt, 6 Pants → pants, 9 and 10 Left-shoe and Right-shoe → shoes (one item). All other labels are ignored.
- Thresholds:
  - Person check: Face, arms and legs (labels 11 to 15) cover at least 1% of the image.
  - A piece is offered only if it covers at least 1.5%.
- Storage format, backup version and existing items stay unchanged.
- The user's example photos live only in `.superpowers/private-photos/`, which git ignores. They must never be committed, pushed or published.
- Copy is sentence case with no exclamation marks, and errors say what happened and what to do.
- Bump `VERSION` in `sw.js` with every release.

## Review Focus

1. **A shop screenshot with no face, only arms and hands**, like the user's grey hoodie: the person check still passes through the arms (Task 1).
2. **A mirror selfie with a smaller reflection and clothes on a rail:** only the main person's clothes are offered (Task 1).
3. **Storage fills up partway through adding several items:** items already saved stay saved, and the error names the item that failed (Task 3).
4. **"Someone wearing it" chosen but no person found:** background removal runs with the note, instead of a dead end (Task 3).
5. **A tidied Gemini image replacing an existing item:** the id, details and saved outfits are kept, and only the image and placement change (Task 4).

---

### Task 1: Mask logic

**Files:**
- Create: `js/clothing.js`, `tests/clothing.test.js`
- Modify: `tests/index.html`, to add the test file

**Interfaces:**
- Produces:
  - `LABEL_TYPES = {1: 'headwear', 4: 'top', 5: 'skirt', 6: 'pants', 9: 'shoes', 10: 'shoes'}`
  - `labelsToPieces(labels: Uint8Array, width, height): {hasPerson: boolean, pieces: Array<{type, mask: Uint8Array, area: number}>}`
    - `labels` holds one label index per pixel. `mask` is 0 or 1 at the same size.
    - Pieces come in the order top, pants, skirt, shoes, headwear.
  - `composePiece(person: HTMLCanvasElement, mask: Uint8Array, maskWidth, maskHeight): HTMLCanvasElement`
    - The result is the same size as `person`. Its alpha is the person's alpha multiplied by the mask, after the mask has been scaled to the person's size, widened by 3 px and softened.

- [ ] **Step 1: Write the failing tests**

Build label maps with a helper `paint(labels, w, x, y, rw, rh, value)`.
- **Main person only:** in a 100 by 100 map, a main person (face and arms, plus a 40 by 40 top and a 30 by 20 pants block below it) and a separate 10 by 10 "reflection" top far away. The result is `hasPerson` true, types `['top', 'pants']`, and the top's area equal to the main block only.
- **Split pieces stay together:** an open jacket made of two top blocks that touch the person region through the face and arms gives one top piece with both halves' area.
- **Shoes:** left-shoe and right-shoe blocks give one `shoes` piece.
- **Small pieces dropped:** a top covering 1% of the image is left out, while one covering 2% is kept.
- **Review Focus 1:** a map with no face, arms covering 3% and a top gives `hasPerson` true.
- **No person:** a map with only a top and no face, arms or legs gives `hasPerson` false.
- **Review Focus 2:** clothes on a rail (a top block not connected to the person) are not offered.
- **composePiece, alpha:** a 200 by 200 fully opaque person canvas, with a 50 by 50 mask whose left half is 1, gives alpha 255 at (20, 100), alpha 0 at (190, 100), and soft alpha strictly between 0 and 255 within 3 px of x = 100.
- **composePiece, person alpha:** where the person canvas is transparent, the result is transparent even if the mask is 1.

- [ ] **Step 2: Run `python3 tests/run.py`**

Expected: FAIL, because `js/clothing.js` doesn't exist yet.

- [ ] **Step 3: Implement both functions in `js/clothing.js`**

- **Main person:** the 4-connected component of all non-zero labels that has the largest area.
- **Pieces:** a piece is its label's pixels inside that component.
- **Scaling in composePiece:** nearest-neighbour upscaling, then widening, then a 3 px box blur on the mask's alpha.

- [ ] **Step 4: Run `python3 tests/run.py`**

Expected: 0 failed.

- [ ] **Step 5: Commit** with the message `feat: add clothing mask logic`

### Task 2: Picker model, findClothes and crash guard

**Files:**
- Create: `js/clothing-model.js`, `js/crash-guard.js`, `tests/find-clothes.test.js`
- Modify: `js/clothing.js`, `sw.js`, `tests/index.html`

**Interfaces:**
- Consumes: `labelsToPieces` and `composePiece` from Task 1, and `loadImage`, `resizeToLimit`, `removeBackground`, `removeHaze`, `trimToContent`, `dominantColour` and `CutoutError` from `js/cutout.js`.
- Produces:
  - In `js/clothing-model.js`: `segmentClothes(canvas, onProgress): Promise<{labels: Uint8Array, width, height}>`. It uses `pipeline('image-segmentation', 'Xenova/segformer_b2_clothes', {dtype: 'q8'})`, sets `env.useBrowserCache = false` so the service worker owns caching, and maps each returned label name to its index in the model's `id2label`.
  - In `js/clothing.js`: `findClothes(canvas, {onProgress, segment = segmentClothes, remove = removeBackground}): Promise<{hasPerson: boolean, pieces: Array<{type, blob: Blob, colour}>}>`.
    - Run `segment`, then `labelsToPieces`. Return early if there's no person.
    - Then run `remove(canvas)` once to get the person. If that throws, use an opaque copy of `canvas` as the person, so the mask alone sets the edges.
    - For each piece: `composePiece`, then `removeHaze`, then `trimToContent`, then encode a PNG and run `dominantColour`.
  - In `js/crash-guard.js`:
    - `startRisk(name)`, `endRisk(name)` and `crashedLastTime(name): boolean`. The last reads and clears the marker. Names are `'removal'` and `'picker'`, and keys are `outfit-${name}-started`.
    - `isPickerOff(): boolean` and `setPickerOff(off: boolean)`, using the key `outfit-picker-off`.
    - Every function wraps storage in try/catch.

- [ ] **Step 1: Write the failing tests**

- **Two pieces:** `findClothes` with a stub `segment` returning a top-and-pants map and a stub `remove` returning an opaque canvas gives two pieces of types top and pants, each blob a PNG trimmed to its block.
- **No person:** `findClothes` with no person gives `{hasPerson: false, pieces: []}` and never calls `remove`.
- **Remover fails:** `findClothes` where `remove` throws still returns pieces.
- **Order:** `segment` resolves before `remove` is called. Record the call order and assert `['segment', 'remove']`.
- **Crash markers:** `crashedLastTime('picker')` is true once after `startRisk('picker')` with no `endRisk`, then false. `isPickerOff` round-trips.
- **Caching:** the `sw.js` source includes `cdn.jsdelivr.net` and `huggingface.co` in `LIBRARY_HOSTS`, and it accepts subdomains of `hf.co`.

- [ ] **Step 2: Run `python3 tests/run.py`**

Expected: FAIL.

- [ ] **Step 3: Implement the three modules, and update `sw.js`**

- Change the library host check to `LIBRARY_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith('.' + h))`, with hosts `['esm.sh', 'staticimgly.com', 'cdn.jsdelivr.net', 'huggingface.co', 'hf.co']`.
- Rename `LIBRARY_CACHE` to `outfit-library-2`.
- Bump `VERSION`.

- [ ] **Step 4: Run `python3 tests/run.py`**

Expected: 0 failed.

- [ ] **Step 5: Run the real model check**

Copy the user's three photos from this session's image folder into `.superpowers/private-photos/`. Start the `app` preview. In the browser pane, with the pane visible, run `findClothes` on each photo.

Expected:
- **Grey hoodie screenshot:** a top.
- **Maroon hoodie screenshot:** a top and pants.
- **Mirror selfie:** a top, pants and shoes, with nothing from the reflection or the rail.

Screenshot the pieces on a checkerboard and look for skin or background. If the thresholds need tuning, change them in one place and record the new values.

- [ ] **Step 6: Commit** with the message `feat: find clothing pieces on the phone`. Confirm `git status` shows nothing under `.superpowers/`.

### Task 3: Add item, photo kind and piece list

**Files:**
- Modify: `js/screens/add-item.js`, `styles.css`
- Test: `tests/add-item-picker.test.js`, and modify `tests/index.html`

**Interfaces:**
- Consumes:
  - `findClothes` (injected through mount params as `findClothes`, default the real one), plus `loadImage`, `resizeToLimit` and `hasTransparency`.
  - Everything from `js/crash-guard.js`.
  - The existing `cutout` param, which stays as the background removal path.
- Changes:
  - Replace `setRemovalMarker` and `removalCrashed` with the crash guard (`'removal'`).
  - Each picked piece fills a draft the same way `takePhoto` does today: type from the piece, image `blob`, `colour`, and `defaultPlacement(type)`.
  - Add back photo keeps using `cutout` only, never the picker.

- [ ] **Step 1: Write the failing tests**

All use stubbed `findClothes` and `cutout`:
- **Question shown:** choosing an opaque photo shows "Who's in this photo?" with **Someone wearing it** and **Clothes on their own**.
- **Transparent photo:** a transparent PNG skips the question and calls `cutout`.
- **Clothes on their own:** this choice calls `cutout` and never `findClothes`.
- **Someone wearing it:** with a stub returning top and pants, both are listed and ticked. **Add selected** shows the details form for the top, then for pants after saving. Both are saved, and the top's type select reads Top.
- **Unticked piece:** an unticked piece isn't added.
- **Cancel mid-queue:** cancel on the first draft moves to the second. Cancel on the last returns to the screen it came from.
- **Review Focus 4:** a stub returning `hasPerson: false` falls back to `cutout` and shows "No one wearing clothes was found, so the background was removed instead".
- **Person but no pieces:** shows "No clothes found in this photo. Try a photo where the clothes are clearly visible".
- **Review Focus 3:** with a `saveItem` failure on the second item (inject a failing `save` param, default `saveItem`), the first item stays in `getItems()`. The error reads "Your iPhone's storage is full, so the pants weren't saved. Free up some space and try again".
- **Single mode:** mounting with `{slot: 'bottom'}` and a stub returning top and pants goes straight to the pants form with no list. With `{itemId}`, Change photo uses the piece matching the item's slot, or shows a one-choice list if there are several pieces and none match.
- **Crash, part 1:** with `startRisk('picker')` set before mount, the photo step shows "The clothing finder was turned off after it crashed", and `isPickerOff()` is true.
- **Crash, part 2:** **Try the clothing finder again** sets it back on. While it's off, **Someone wearing it** uses `cutout`.
- **Layers hint:** a draft that came from the picker with type top, jacket or hoodie shows "If this includes a jacket and the top under it, use Gemini to keep just one".

- [ ] **Step 2: Run `python3 tests/run.py`**

Expected: FAIL.

- [ ] **Step 3: Implement in `js/screens/add-item.js`**

- **New state:** `pending` (the queue of pieces), `fromPicker` (a boolean on the draft view), and `kindQuestion` (the chosen file waiting for an answer).
- **Progress copy:** "Getting the clothing finder ready. This only happens once", "Finding clothes", then "Cutting out".
- **Piece list:** a 2-column grid of piece previews with tick toggles of at least 44 px, and an **Add selected** primary button.

- [ ] **Step 4: Run `python3 tests/run.py`**

Expected: 0 failed.

- [ ] **Step 5: Commit** with the message `feat: add clothes from photos of someone wearing them`

### Task 4: Gemini tidy-up

**Files:**
- Create: `js/gemini.js`, `tests/gemini.test.js`
- Modify: `js/screens/add-item.js`, `tests/index.html`

**Interfaces:**
- Produces: `geminiPrompt(type): string`.
  - Shoes use the spec's shoes prompt. Every other type uses the main prompt, with `{item}` set to top, pants, shorts, skirt, jacket, hoodie, cap or hat. The `headwear` type gives "hat".
  - `GEMINI_URL = 'https://gemini.google.com/app'`.
- Consumes: the existing `cutout` (background removal) for **Add tidied photo**.

- [ ] **Step 1: Write the failing tests**

- **Main prompt:** `geminiPrompt('hoodie')` equals the spec's main prompt with `{item}` set to "hoodie", character for character. `geminiPrompt('headwear')` contains "the hat".
- **Shoes prompt:** `geminiPrompt('shoes')` equals the spec's shoes prompt.
- **Form section:** the details form shows **Copy instructions**, an **Open Gemini** link to `GEMINI_URL` that opens in a new tab, and **Add tidied photo**.
- **Copy:** **Copy instructions** calls an injected `copy` param (default `navigator.clipboard.writeText`) with `geminiPrompt(draft.type)` and shows "Copied".
- **Review Focus 5:** **Add tidied photo** on an existing item, with a stub `cutout`, replaces `draft.image` and colour, resets placement to `defaultPlacement(type)`, and keeps the same `id`, dressiness and weather. If the stub throws, the old image stays and the fallback message shows.

- [ ] **Step 2: Run `python3 tests/run.py`**

Expected: FAIL.

- [ ] **Step 3: Implement**

Add the section under the preview, with the spec's copy, including "Gemini is optional and free. Your photo goes to Google if you use it."

- [ ] **Step 4: Run `python3 tests/run.py`**

Expected: 0 failed.

- [ ] **Step 5: Commit** with the message `feat: add guided Gemini tidy-up`

### Task 5: Full run and release prep

**Files:**
- Modify: `sw.js` (`VERSION` and `PRECACHE`, adding the new modules), `tests/offline.test.js` (`APP_MODULES`), `README.md`, and `tests/removal-check.html` (add a **Run clothing finder check** button that runs `segmentClothes` on a drawn figure and reports the time)

- [ ] **Step 1: Update the module lists, then run `python3 tests/run.py`**

Expected: 0 failed, including the offline precache test with the new modules.

- [ ] **Step 2: Walk through the full journey in the built-in browser at the mobile preset, with the pane visible**

- Add from each private photo with **Someone wearing it**.
- Add a drawn flat item with **Clothes on their own**.
- Use the Gemini section with a drawn image as the tidied photo.
- Check the console has no errors, the outfit screen shows the new pieces, and reloading offline still opens the app.

Afterwards, clear the test data and stop the preview.

- [ ] **Step 3: Commit** with the message `chore: release clothing picker`

- [ ] **Step 4: Ask the user before merging to main and pushing**

Pushing updates the live site.
