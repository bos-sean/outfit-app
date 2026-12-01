# Clothing picker and Gemini tidy-up: design

Date: 2026-12-01
Status: awaiting approval
Builds on: `docs/superpowers/specs/2026-11-04-outfit-app-design.md` (the shipped app)

## Why

The app's cut-outs keep clothes exactly as photographed. The user wants each item to look like it does in a shop: worn straight on, as if on a mannequin. Their photos are mostly of clothes being worn, either shop product screenshots with a model or mirror selfies in a changing room. A few are taken at home. The user can't pay for anything.

Success means:

- A shop screenshot or mirror selfie becomes clean, separate cut-outs of each item worn in it, with no face, skin, hands, background, or other clothes.
- When a cut-out is awkward (a bent sleeve, a hand covering a pocket), the user can get a shop-style redraw for free through the Gemini app, in a few taps.

## Goals

- Pick out individual clothing items from a photo of a person wearing them, on the phone, for free and offline after a one-time download.
- Add several items from one photo.
- Offer a guided, manual Gemini tidy-up for any item.
- Photos without a person keep working exactly as they do now.

## Non-goals

- Changing a pose automatically (straightening a raised arm) without Gemini.
- Filling gaps where something covered the clothing, without Gemini.
- Dresses, scarves, bags, belts and sunglasses. The picker ignores them.
- Calling Gemini or any other online AI from the app itself.

## Anti-goals

These would make it a failure even if it technically works:

- The app uploads a photo anywhere. Only the user sends photos to Gemini, by hand.
- Anything costs money.
- Existing items, saved outfits, backups or the current add flow break.
- A person's face or skin ends up in a cut-out.

## Constraints

- iPhone Safari home screen web app, plain JS modules, no build step. These are the same as the shipped app.
- Free only. No accounts or keys owned by the app.
- iPhone memory is limited. The background remover (`isnet_quint8`, 44 MB) is already a risk, so the two models must never run at the same time.
- The user may be a school student. Gemini has a minimum age that varies by country, so the app's copy should say it's optional.

## Approaches

The user was shown three and picked the second.

1. **Built-in clothing picker only.** Free, private, offline. It keeps the photographed pose and leaves gaps where something covered the clothing.
2. **Clothing picker plus a manual Gemini tidy-up (picked).** Approach 1 handles most photos. For awkward ones, the app copies ready-made instructions and opens the free Gemini app, which can make about 20 images a day for free (from a secondary source). The user brings the result back. It costs a few extra taps, sends that photo to Google at the user's choice, and Gemini may change small details.
3. **An online AI built into the app.** Ruled out. Recent sources say Google's developer image API has no free tier, and free ghost mannequin sites allow about one image.

## Design

### Clothing picker model

- **Model:** `Xenova/segformer_b2_clothes`, `onnx/model_quantized.onnx` (28.8 MB), run with `@huggingface/transformers` 4.3.2 from `cdn.jsdelivr.net`. Both the model and library versions are pinned.
- **Labels used:**

  | Model label | App item type |
  | --- | --- |
  | 1 Hat | headwear |
  | 4 Upper-clothes | top |
  | 5 Skirt | skirt |
  | 6 Pants | pants |
  | 9 and 10 Left-shoe and Right-shoe | shoes (one item) |

  The user can change the type in the existing details step. Shorts usually come out as Pants, and jackets and hoodies as Upper-clothes.
- **When it runs (the user's choice):** after choosing a photo, the user taps **Someone wearing it** or **Clothes on their own**. Only "Someone wearing it" runs the picker. "Clothes on their own" uses today's path unchanged, with no picker download, time or memory.
- **Person check:** a safety net for "Someone wearing it". The photo counts as showing a person if Face, Left-arm, Right-arm, Left-leg or Right-leg together cover at least 1% of it. Otherwise, show "No one wearing clothes was found, so the background was removed instead" and use background removal.
- **Mirror reflections and background clutter:** first find the main person, which is the largest connected region of all person and clothing labels together (everything except Background). Each piece keeps only the parts of its label inside that region, so an open jacket's two halves stay together, while reflections in side mirrors and clothes on rails are dropped. Builder's call: do this at mask resolution. A piece is offered only if it covers at least 1.5% of the image.
- **Layers:** the model gives a jacket and the top under it the same label, so they come out as one piece. The details step suggests Gemini to separate them, using the item named in the type, for example "show only the jacket". Builder's call, flagged to the user.

### Edges

The picker's mask is coarse. A piece's final transparency is the person cut-out from the existing background remover, multiplied by the piece's mask after it has been scaled up, widened by about 3 px, and softened. That gives crisp outer edges from the background remover and the item boundaries from the picker. The existing haze cleanup, trim and colour detection then run on each piece.

The two models run one after the other. Run the picker first, then the background remover, releasing each model's memory as far as the libraries allow. The builder decides the details.

### Add item flow

```
Choose photo
  -> photo has transparency?                yes -> current path (no removal, no question)
  -> "Who's in this photo?"  [ Someone wearing it ]  [ Clothes on their own ] -> current path
  -> picker finds a person and pieces?      no  -> background removal, with a note
  -> "We found: [x] Top  [x] Pants  [ ] Shoes"  (all pieces ticked, preview of each)
       [ Add selected ]
  -> details step for each ticked item, one after another (type pre-filled)
```

- The piece list shows a small cut-out preview per piece. Each piece is in its default position on the mannequin.
- Details for several items are filled in one after another. Cancel on any item stops adding that item and moves to the next. Items already saved stay saved.
- If the picker finds a person but no usable pieces, show "No clothes found in this photo. Try a photo where the clothes are clearly visible" and offer Try again with a different photo.
- **Progress copy:** "Getting the clothing finder ready. This only happens once" while the picker downloads, then "Finding clothes", then "Cutting out".
- **Failures:**
  - If the picker can't load, fall back to background removal with a short note.
  - If the background remover fails after the picker, use the picker's mask alone for edges and keep going.
- **Crashes (builder's call):** each model has its own crash marker. If the picker takes the app down, it is turned off on that device and a note says so. The add screen then shows "Try the clothing finder again", which turns it back on. Background remover crashes keep today's behaviour.
- **Other photo pickers (builder's call):**
  - Change photo, Retake and adding for one slot from the Outfit screen use the picker in single-item mode. A list appears with only one piece selectable, preferring the piece that matches the slot or item type. With one match, it's used directly.
  - Add back photo for caps and Add tidied photo never use the picker. They use background removal only.

### Gemini tidy-up

Available in the details step for every item, new or existing:

```
[ preview ]
Want it to look like a shop photo?
[ Copy instructions ]  [ Open Gemini ]
[ Add tidied photo ]
Gemini is optional and free. Your photo goes to Google if you use it.
```

- **Copy instructions** puts the item's prompt on the clipboard from the tap.
- **Open Gemini** opens `https://gemini.google.com/app`, which opens the Gemini app if it's installed.
- The user attaches the original photo from their Photos library in Gemini, pastes the instructions, saves the result to Photos, and returns. The app doesn't keep original photos. Builder's call: storage stays unchanged, and the user's photos are still in their library.
- **Add tidied photo** picks the saved image and runs the current background removal path. It replaces only the item's image and keeps its other details. The previous image is replaced only once the new cut-out succeeds. Placement resets to the default for its type.
- **Prompt for tops, pants, skirts and headwear:**

  > Using the photo I've attached, show only the {item} on an invisible mannequin, facing straight forward, as in a shop product photo. Arms relaxed at the sides, fabric neat and smooth. Plain white background, no person, no other clothing. Keep the exact colour, fabric, logos, text and details. Portrait image.

- **Prompt for shoes:**

  > Using the photo I've attached, show only the pair of shoes, side by side, facing straight forward, as in a shop product photo. Plain white background, no person. Keep the exact colour, logos and details.

- `{item}` comes from the type: top, pants, shorts, skirt, jacket, hoodie, cap or hat.

### Offline and caching

The service worker caches the picker library and model the same way as the background remover, so it can be used offline after first use. Its hosts are `cdn.jsdelivr.net`, `huggingface.co` and whatever download hosts Hugging Face redirects to. The builder verifies the exact hosts. Bump the service worker version.

### Data

No storage format changes. Pieces become ordinary items. Backups stay at version 1.

## Testing

- **Unit tests:** label map to pieces (largest region, the two shoes, area thresholds, the person check), combining the picker mask with the background remover's transparency, and the multi-item flow. These use synthetic label maps and stubbed models.
- **Real model check in the built-in browser:** run with the user's three example photos. These are kept local only. They must never be committed, published or shared. Expected:
  - The hoodie screenshots give a top piece, and the maroon one gives a pants piece too.
  - The mirror selfie gives a top, pants and shoes, with none from the reflection or the rail.
- **iPhone checklist additions:** run the picker and the background remover together on a real phone without a crash, and test Copy instructions and Open Gemini.

## Left to the builder

- Mask scaling, widening and softening details.
- The exact layout of the piece list.
- How to free model memory between runs.
- Verifying the Hugging Face download hosts for caching.
