# Outfits

A home screen iPhone web app for trying your own clothes on a mannequin, swiping through combinations, and getting outfit suggestions from built-in style rules.

Your photos and outfits stay on your phone. There are no accounts and nothing is uploaded. Two models are downloaded once: IMG.LY's background remover and a clothing finder ([segformer_b2_clothes](https://huggingface.co/mattmdjaga/segformer_b2_clothes)) from Hugging Face.

Photos of someone wearing clothes, like shop photos and mirror selfies, are split into separate items. For a shop-style picture of an item, the app can copy instructions for the free Gemini app. Using Gemini is optional and sends that photo to Google.

## Install

Open the app's link in Safari on your iPhone, tap Share, then tap Add to Home Screen.

## Development

There is no build step.

- Run the tests with `python3 tests/run.py`. This needs Google Chrome.
- Preview the app with `python3 -m http.server 8123`.
- Change `VERSION` in `sw.js` with every release, so phones pick up the new files.

## Licence

This app uses [`@imgly/background-removal`](https://github.com/imgly/background-removal-js), which is licensed under the AGPL. This app is released under the same licence, in [LICENSE](LICENSE).
