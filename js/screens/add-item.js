import { getState, mountGuard, refreshItems, registerScreen, setState, showScreen, toast } from '../shell.js';
import { makeCutout, CutoutError, loadImage, resizeToLimit, hasTransparency } from '../cutout.js';
import { findClothes as findClothesInPhoto } from '../clothing.js';
import { startRisk, endRisk, crashedLastTime, isPickerOff, setPickerOff } from '../crash-guard.js';
import { saveItem, deleteItem, StorageFullError } from '../db.js';
import { defaultPlacement, imageUrl, renderMannequin } from '../mannequin.js';
import { attachPlacementEditor, scalePlacement } from '../placement-editor.js';
import { removeItem } from '../outfit-state.js';
import { SLOT_OF_TYPE } from '../rules.js';
import { FAMILY_HEX } from '../colour.js';
import { button, heading, paragraph, photoPicker, segmented } from '../ui.js';
import { geminiPrompt, GEMINI_URL, ITEM_NAMES } from '../gemini.js';

const TYPES = [
  ['top', 'Top'], ['pants', 'Pants'], ['shorts', 'Shorts'], ['skirt', 'Skirt'], ['jacket', 'Jacket'],
  ['hoodie', 'Hoodie'], ['cap', 'Cap'], ['headwear', 'Other headwear'], ['shoes', 'Shoes'],
];
const PLURAL = ['pants', 'shorts', 'shoes'];
const LAYERED = ['top', 'jacket', 'hoodie'];
const FIRST_TYPE = { top: 'top', bottom: 'pants', layer: 'jacket', headwear: 'cap', shoes: 'shoes' };
const DRESSINESS = [1, 2, 3, 4, 5].map((n) => [n, String(n)]);
const WEATHER = [['warm', 'Warm'], ['mild', 'Mild'], ['cold', 'Cold']];
const ERRORS = {
  unreadable: "That file can't be opened as a photo. Try another one",
  'removal-failed': "The background couldn't be removed. In Photos, press and hold the clothing to lift it out, save the image, then choose it here",
};
const NOTES = {
  noPerson: 'No one wearing clothes was found, so the background was removed instead',
  finderFailed: "The clothing finder couldn't run, so the background was removed instead",
  noClothes: 'No clothes found in this photo. Try a photo where the clothes are clearly visible',
  pickerOff: 'The clothing finder was turned off after it crashed',
};

function cutoutMessage(error) {
  return error instanceof CutoutError ? ERRORS[error.code] : ERRORS['removal-failed'];
}

function field(label, control) {
  const wrapper = document.createElement('div');
  wrapper.className = 'field';
  const title = document.createElement('div');
  title.className = 'field-label';
  title.textContent = label;
  wrapper.append(title, control);
  return wrapper;
}

// Returns null when the file can't be read, so the normal path can report it.
async function inspect(file) {
  try {
    const canvas = resizeToLimit(await loadImage(file));
    return { canvas, transparent: hasTransparency(canvas) };
  } catch {
    return null;
  }
}

function pickerStatus(key) {
  if (key === 'fetch') return 'Getting the clothing finder ready. This only happens once';
  if (key === 'compute') return 'Finding clothes';
  return 'Cutting out';
}

const copyText = (text) => navigator.clipboard.writeText(text);

function mount(el, { slot, itemId, cutout = makeCutout, findClothes = findClothesInPhoto, store = saveItem, copy = copyText } = {}) {
  const isCurrent = mountGuard();
  const existing = itemId ? getState().items.find((item) => item.id === itemId) : null;
  const leaveTo = slot ? 'outfit' : 'wardrobe';
  const firstType = FIRST_TYPE[slot] ?? 'top';

  let draft = existing ? { ...existing, weather: [...existing.weather], placement: { ...existing.placement } } : null;
  let detected = existing ? existing.colour : null;
  let moved = Boolean(existing);
  let chosenType = existing?.type ?? firstType;
  let message = crashedLastTime('removal') ? ERRORS['removal-failed'] : '';
  let note = '';
  let weatherMessage = '';
  let latestRun = 0;
  let retry = null;
  let question = null;
  let choices = null;
  let pending = [];
  let fromPicker = false;
  if (crashedLastTime('picker')) setPickerOff(true);

  function showProgress(text, run) {
    const status = paragraph(text, 'status');
    el.replaceChildren(heading('Add item'), status, button('Cancel', () => {
      latestRun++;
      render();
    }, 'secondary-wide'));
    return { status, stillWanted: () => run === latestRun && isCurrent() };
  }

  async function cutOut(file, onDone) {
    const run = ++latestRun;
    startRisk('removal');
    const { status, stillWanted } = showProgress('Removing the background', run);
    try {
      const result = await cutout(file, (key) => {
        status.textContent = key.startsWith('fetch') ? 'Getting the background remover ready. This only happens once' : 'Removing the background';
      });
      if (!stillWanted()) return;
      message = '';
      retry = null;
      onDone(result);
    } catch (error) {
      if (!stillWanted()) return;
      message = cutoutMessage(error);
      retry = error instanceof CutoutError && error.code === 'unreadable' ? null : { file, onDone };
      render();
    } finally {
      endRisk('removal');
    }
  }

  function retryButton() {
    return button('Try again', () => cutOut(retry.file, retry.onDone), 'secondary-wide');
  }

  // One item per draft. In single mode (changing a photo, one slot, or retaking) only one piece is used.
  const singleMode = () => Boolean(existing || slot || draft);
  const wantedSlot = () => (draft ? SLOT_OF_TYPE[draft.type] : existing ? SLOT_OF_TYPE[existing.type] : slot);

  function startDraft({ blob, colour }, type, picked) {
    detected = colour;
    fromPicker = picked;
    const keep = draft ?? {};
    const keepType = existing || (draft && !picked) ? (draft?.type ?? chosenType) : type;
    chosenType = keepType;
    draft = {
      id: keep.id ?? crypto.randomUUID(),
      type: keepType,
      image: blob,
      backImage: null,
      colour,
      dressiness: keep.dressiness ?? 2,
      weather: keep.weather ?? ['warm', 'mild', 'cold'],
      patterned: keep.patterned ?? false,
      placement: keep.placement && (keep.type === keepType || moved) ? keep.placement : defaultPlacement(keepType),
      createdAt: keep.createdAt ?? Date.now(),
    };
    render();
  }

  const fromCutout = (result) => startDraft(result, chosenType, false);

  async function takePhoto(file) {
    note = '';
    const run = ++latestRun;
    startRisk('removal');
    const { stillWanted } = showProgress('Opening the photo', run);
    const looked = await inspect(file);
    endRisk('removal');
    if (!stillWanted()) return;
    if (!looked || looked.transparent) {
      cutOut(file, fromCutout);
      return;
    }
    question = { file, canvas: looked.canvas };
    render();
  }

  async function pickClothes({ file, canvas }) {
    question = null;
    if (isPickerOff()) {
      cutOut(file, fromCutout);
      return;
    }
    const run = ++latestRun;
    startRisk('picker');
    const { status, stillWanted } = showProgress('Finding clothes', run);
    let result;
    try {
      result = await findClothes(canvas, { onProgress: (key) => { status.textContent = pickerStatus(key); } });
    } catch {
      endRisk('picker');
      if (!stillWanted()) return;
      note = NOTES.finderFailed;
      cutOut(file, fromCutout);
      return;
    }
    endRisk('picker');
    if (!stillWanted()) return;
    if (!result.hasPerson) {
      note = NOTES.noPerson;
      cutOut(file, fromCutout);
      return;
    }
    if (!result.pieces.length) {
      message = NOTES.noClothes;
      retry = null;
      render();
      return;
    }
    offer(result.pieces);
  }

  function offer(pieces) {
    if (singleMode()) {
      const matches = pieces.filter((p) => SLOT_OF_TYPE[p.type] === wantedSlot());
      const only = matches.length === 1 ? matches[0] : pieces.length === 1 ? pieces[0] : null;
      if (only) {
        startDraft(only, only.type, true);
        return;
      }
    }
    choices = { pieces, selected: new Set(pieces.map((_, i) => i)), single: singleMode() };
    render();
  }

  function addSelected() {
    const picked = choices.pieces.filter((_, i) => choices.selected.has(i));
    if (!picked.length) {
      message = 'Choose at least one item';
      render();
      return;
    }
    choices = null;
    message = '';
    const [first, ...rest] = picked;
    pending = rest;
    startDraft(first, first.type, true);
  }

  function nextOrLeave() {
    retry = null;
    message = '';
    if (pending.length) {
      const [next, ...rest] = pending;
      pending = rest;
      draft = null;
      moved = false;
      message = '';
      startDraft(next, next.type, true);
      return;
    }
    showScreen(leaveTo);
  }

  function renderQuestion() {
    el.replaceChildren(
      heading("Who's in this photo?"),
      paragraph('Choose someone wearing it for shop photos and mirror selfies. The app then picks out each item of clothing.'),
      button('Someone wearing it', () => pickClothes(question), 'primary wide'),
      button('Clothes on their own', () => {
        const { file } = question;
        question = null;
        cutOut(file, fromCutout);
      }, 'wide'),
      button('Cancel', () => {
        question = null;
        render();
      }, 'secondary-wide'),
    );
  }

  function renderChoices() {
    el.replaceChildren(heading(choices.single ? 'Choose the item' : 'We found these'));
    el.append(paragraph(choices.single ? 'Tap the item to use.' : 'Untick anything you don\'t want to add.'));
    const grid = document.createElement('div');
    grid.className = 'pieces';
    choices.pieces.forEach((p, i) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'piece';
      cell.setAttribute('aria-pressed', String(!choices.single && choices.selected.has(i)));
      cell.setAttribute('aria-label', ITEM_NAMES[p.type]);
      const image = document.createElement('img');
      image.src = imageUrl(p.blob);
      image.alt = '';
      const label = document.createElement('span');
      label.textContent = TYPES.find(([value]) => value === p.type)[1];
      cell.append(image, label);
      cell.onclick = () => {
        if (choices.single) {
          choices = null;
          startDraft(p, p.type, true);
          return;
        }
        if (choices.selected.has(i)) choices.selected.delete(i);
        else choices.selected.add(i);
        render();
      };
      grid.append(cell);
    });
    el.append(grid);
    if (message) el.append(paragraph(message, 'error'));
    if (!choices.single) el.append(button('Add selected', addSelected, 'primary wide'));
    el.append(button('Cancel', () => {
      choices = null;
      message = '';
      render();
    }, 'secondary-wide'));
  }

  function renderPhotoStep() {
    el.replaceChildren(heading(existing ? 'Change photo' : 'Add item'));
    el.append(paragraph('Use a photo of someone wearing it, like a shop photo or mirror selfie, or lay the item flat on a plain background.'));
    if (isPickerOff()) {
      el.append(paragraph(NOTES.pickerOff, 'hint'), button('Try the clothing finder again', () => {
        setPickerOff(false);
        render();
      }, 'secondary-wide'));
    }
    if (message) el.append(paragraph(message, 'error'));
    if (retry) el.append(retryButton());
    el.append(photoPicker('Choose photo', takePhoto));
    el.append(button('Cancel', () => (existing ? (message = '', render()) : showScreen(leaveTo)), 'secondary-wide'));
  }

  function swatches() {
    const row = document.createElement('div');
    row.className = 'swatches';
    for (const [family, hex] of Object.entries(FAMILY_HEX)) {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'swatch';
      swatch.style.background = hex;
      swatch.setAttribute('aria-label', family);
      swatch.setAttribute('aria-pressed', String(draft.colour.family === family));
      swatch.onclick = () => {
        draft.colour = family === detected?.family ? detected : { hex, family };
        render();
      };
      row.append(swatch);
    }
    return row;
  }

  function renderForm() {
    const stage = document.createElement('div');
    stage.className = 'placement';
    renderMannequin(stage, { [SLOT_OF_TYPE[draft.type]]: draft }, { size: 'full' });
    attachPlacementEditor(stage, draft, () => { moved = true; });

    const sizes = document.createElement('div');
    sizes.className = 'row';
    const resize = (ratio) => () => {
      draft.placement = scalePlacement(draft.placement, ratio);
      moved = true;
      render();
    };
    sizes.append(button('Smaller', resize(1 / 1.1)), button('Larger', resize(1.1)));

    const typeSelect = document.createElement('select');
    for (const [value, label] of TYPES) typeSelect.add(new Option(label, value, false, value === draft.type));
    typeSelect.setAttribute('aria-label', 'Type');
    typeSelect.onchange = () => {
      draft.type = typeSelect.value;
      chosenType = draft.type;
      if (!moved) draft.placement = defaultPlacement(draft.type);
      if (draft.type !== 'cap') draft.backImage = null;
      render();
    };

    const weather = document.createElement('div');
    weather.className = 'segmented';
    for (const [value, label] of WEATHER) {
      const toggle = button(label, () => {
        draft.weather = draft.weather.includes(value) ? draft.weather.filter((w) => w !== value) : [...draft.weather, value];
        weatherMessage = '';
        render();
      });
      toggle.setAttribute('aria-pressed', String(draft.weather.includes(value)));
      weather.append(toggle);
    }

    const patterned = document.createElement('label');
    patterned.className = 'check';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = draft.patterned;
    box.onchange = () => { draft.patterned = box.checked; };
    patterned.append(box, document.createTextNode('This item is patterned'));

    el.replaceChildren(heading(existing ? 'Edit item' : 'Add item'));
    if (note) el.append(paragraph(note, 'hint'));
    el.append(
      stage,
      paragraph('Drag to move it. Pinch or use the buttons to resize it.'),
      sizes,
    );
    el.append(existing ? geminiSection() : paragraph('To tidy it with Gemini, save it first, then open it from your wardrobe.', 'hint'));
    if (fromPicker && LAYERED.includes(draft.type)) {
      el.append(paragraph('If this includes a jacket and the top under it, use Gemini to keep just one.', 'hint'));
    }
    el.append(
      field('Type', typeSelect),
      field('Main colour', swatches()),
      field('Dressiness: 1 is casual, 5 is dressy', segmented(DRESSINESS, draft.dressiness, 'Dressiness', (dressiness) => {
        draft.dressiness = dressiness;
        render();
      })),
      field('Weather it suits', weather),
    );
    if (weatherMessage) el.append(paragraph(weatherMessage, 'error'));
    el.append(patterned);

    if (draft.type === 'cap') el.append(backPhotoControl());
    if (message) el.append(paragraph(message, 'error'));
    if (retry) el.append(retryButton());

    const actions = document.createElement('div');
    actions.className = 'form-actions';
    actions.append(button('Save', save, 'primary'), photoPicker(existing ? 'Change photo' : 'Retake', takePhoto, 'file-button quiet'));
    actions.append(button('Cancel', nextOrLeave));
    el.append(actions);
    if (existing) el.append(button('Delete item', remove, 'danger'));
  }

  // A free, manual tidy-up: the user takes the item to the Gemini app and brings back a shop-style picture.
  function geminiSection() {
    const section = document.createElement('div');
    section.className = 'field gemini';
    const title = document.createElement('div');
    title.className = 'field-label';
    title.textContent = 'Want it to look like a shop photo?';
    const copyButton = button('Copy instructions', async () => {
      try {
        await copy(geminiPrompt(draft.type));
        copyButton.textContent = 'Copied';
      } catch {
        toast("The instructions couldn't be copied. Try again");
      }
    });
    const open = document.createElement('a');
    open.className = 'link-button';
    open.href = GEMINI_URL;
    open.target = '_blank';
    open.rel = 'noopener';
    open.textContent = 'Open Gemini';
    const row = document.createElement('div');
    row.className = 'row';
    row.append(copyButton, open);
    const tidied = photoPicker('Add tidied photo', (file) => cutOut(file, ({ blob, colour }) => {
      draft.image = blob;
      detected = colour;
      draft.placement = defaultPlacement(draft.type);
      moved = false;
      render();
    }), 'file-button quiet');
    section.append(title, row, tidied, paragraph('Gemini is optional and free. Your photo goes to Google if you use it.', 'hint'));
    return section;
  }

  function backPhotoControl() {
    const row = document.createElement('div');
    row.className = 'field';
    if (draft.backImage) {
      row.append(paragraph('Back photo added, so this cap can face backwards.'), button('Remove back photo', () => {
        draft.backImage = null;
        render();
      }));
    } else {
      row.append(photoPicker('Add back photo', (file) => cutOut(file, ({ blob }) => {
        draft.backImage = blob;
        render();
      }), 'file-button quiet'));
    }
    return row;
  }

  async function save() {
    if (!draft.weather.length) {
      weatherMessage = 'Choose at least one type of weather';
      render();
      return;
    }
    try {
      await store(draft);
      await refreshItems();
      toast('Saved');
      note = '';
      nextOrLeave();
    } catch (error) {
      const name = ITEM_NAMES[draft.type];
      const was = PLURAL.includes(draft.type) ? "weren't" : "wasn't";
      message = error instanceof StorageFullError
        ? `Your iPhone's storage is full, so the ${name} ${was} saved. Free up some space and try again`
        : `The ${name} couldn't be saved. Close the app, reopen it, and try again`;
      render();
    }
  }

  async function remove() {
    if (!window.confirm('Delete this item?')) return;
    await deleteItem(draft.id);
    setState(removeItem(getState(), draft.id));
    showScreen('wardrobe');
  }

  function render() {
    const top = el.scrollTop;
    if (question) renderQuestion();
    else if (choices) renderChoices();
    else if (draft) renderForm();
    else renderPhotoStep();
    el.scrollTop = top;
  }

  render();
}

registerScreen('add-item', { mount });
