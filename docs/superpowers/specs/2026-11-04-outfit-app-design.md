# Outfit app: design

Date: 2026-11-04
Status: awaiting review

## Purpose

Picking an outfit for school or a day out is hard. This personal iPhone app lets one person photograph their own clothes, see them on a mannequin, swipe through combinations, and get suggestions for what goes best together.

The app succeeds if the user can:

- Add a clothing item from a photo in under a minute.
- Keep one item fixed and swipe through the alternatives for another.
- Get a sensible, complete outfit for an occasion and the weather with one tap.

## Scope

In scope: one user on one iPhone; headwear, tops, jackets and hoodies, pants, shorts, skirts, and shoes; suggestions from built-in style rules; saved outfits; backup and restore; offline use.

Out of scope for this version:

- Dresses.
- Virtual try-on, personal body shape, or fit checking. The single neutral mannequin is for comparing outfits.
- AI styling, current trends, or learning the user's taste from saved outfits.
- Live weather. The user picks the weather.
- Syncing between devices and accounts.

## Platform

A web app added to the iPhone home screen from Safari, built with plain HTML, CSS, and JavaScript with no build step. It is hosted as static files on a free host, on an account the user signs up for themselves. A service worker makes it work offline after the first load.

## Slots

The mannequin has five slots, drawn back to front in this order: shoes, bottom, top, layer, headwear.

| Slot | Item types | Required for Suggest | Can be turned off |
| --- | --- | --- | --- |
| Top | Top | Yes | No |
| Bottom | Pants, shorts, skirt | Yes | No |
| Shoes | Shoes | No | Bare when none are owned |
| Layer | Jacket, hoodie | No | Yes |
| Headwear | Cap, other headwear | No | Yes |

## Screens

### Outfit (main screen)

- The mannequin wears the current outfit. Swiping left or right on a body zone changes the item in that zone.
- When a jacket is on, swiping the torso changes the jacket. The user turns the jacket off to swipe tops.
- Tapping an item locks it. A row of chips below the mannequin has one chip per slot, showing lock state and on or off for optional slots, so a top hidden under a jacket can still be locked.
- Occasion picker: school, day out, dressy. Weather picker: warm, mild, cold.
- Suggest fills every unlocked slot.
- A note shows the current rating and its main reason, updated on every change.
- A heart saves the outfit.
- Caps with a back photo show a flip button that switches between forwards and backwards.

### Wardrobe

A grid of cut-outs grouped by category. Tapping an item opens it for editing or deletion.

### Add item

1. Take or choose a photo.
2. The app removes the background and detects the main colour. An image that already has a transparent background skips removal.
3. The user confirms the colour and the item type, and sets dressiness (1 casual to 5 dressy), suitable weather (any of warm, mild, cold), and whether it is patterned.
4. Caps can have an optional second photo of the back, which goes through the same removal step.
5. The app trims the cut-out and places it on the mannequin. The user can drag and pinch to adjust the position, which is stored on the item.

The user can retake the photo at any point before saving.

### Saved outfits

Small mannequin previews. Tapping one loads it on the Outfit screen, including cap direction. If an item in a saved outfit has been deleted, that slot is left empty.

## Style rules

The rules are pure functions that take an outfit, occasion, and weather, and return a score from 0 to 100 and the main reason.

- Colour: neutrals (black, white, grey, navy, beige, denim) go with anything. At most two accent colours, and accents must be a compatible pair on the colour wheel.
- Contrast: a clear light and dark difference between top and bottom scores well. Nearly the same shade scores lower unless both are neutrals.
- Dressiness: the most and least dressy items should be no more than 2 points apart. Target ranges are school 1 to 3, day out 1 to 4, and dressy 3 to 5.
- Weather: an item that does not list the chosen weather scores lower. Cold favours a layer and avoids shorts. Warm leaves the layer off.
- Patterns: at most one patterned item.
- Headwear and shoes: must not add a clashing accent colour.
- Backwards cap: counts as 1 point more casual, with a minimum of 1.

Ratings: Great 80 and above, Good 60 to 79, Okay 40 to 59, Clash below 40.

### Suggest

- Scores combinations of the unlocked slots, respecting locked items. If there are more than 20,000 combinations, it scores a random sample of 20,000.
- Picks randomly from the five highest-scoring outfits, skipping the last five it showed. If that leaves none, it ignores the skip list.
- Layer: on in cold, off in warm, and whichever scores higher in mild, unless the slot is locked.
- Headwear: keeps the current on or off setting. Caps start facing forwards.

## Data and storage

All data stays on the phone in IndexedDB.

- Item: id, type, cut-out image, optional back image, colour, dressiness, weather list, patterned flag, placement (position and scale).
- Saved outfit: id, item id per slot, cap direction, occasion, weather.

Cut-outs are resized to a longest side of 1000 pixels and stored as PNG.

Backup writes the whole wardrobe to one file that can be saved to iCloud Drive through the iPhone share sheet. Restore replaces the current wardrobe after a confirmation.

## Background removal

`@imgly/background-removal` 1.7.0 runs on the phone using its small `isnet_quint8` model. The model is a 44 MB download from IMG.LY's server on first use and is cached for offline use. Photos are never uploaded.

The library's AGPL licence requires the app's source code to be available to its users, so the code goes in a public repository. The repository holds code only, never wardrobe photos.

This is the main technical risk, because the model may be too heavy for some iPhones. If it fails, the app explains the fallback: press and hold the clothing in the Photos app to lift it out, save the image, and add that image to the app.

## Error handling

- Background removal fails or the model can't download: show the fallback above and keep the chosen photo in the flow.
- Empty slot: that body zone stays bare with a prompt to add an item.
- No top or no bottom for Suggest: say which is missing.
- Storage full: warn and don't save the new item. Existing data is unaffected.
- Backup file invalid on restore: say so and leave the current wardrobe unchanged.

## Testing

- Automated tests for the style rules and Suggest, run in a browser page so that no extra tools are needed on the Mac.
- A full run through the app with sample clothes at iPhone size in the built-in browser. This isn't iPhone Safari, and the Mac has no iOS Simulator.
- Background removal, swiping, home screen install, and offline use need a final check by the user on their real iPhone.
