import { getState, mountGuard, refreshItems, registerScreen, setState, showScreen, toast } from '../shell.js';
import { makeCutout, CutoutError } from '../cutout.js';
import { saveItem, deleteItem, StorageFullError } from '../db.js';
import { defaultPlacement, renderMannequin } from '../mannequin.js';
import { attachPlacementEditor, scalePlacement } from '../placement-editor.js';
import { removeItem } from '../outfit-state.js';
import { SLOT_OF_TYPE } from '../rules.js';
import { FAMILY_HEX } from '../colour.js';
import { button, heading, paragraph, photoPicker, segmented } from '../ui.js';

const TYPES = [
  ['top', 'Top'], ['pants', 'Pants'], ['shorts', 'Shorts'], ['skirt', 'Skirt'], ['jacket', 'Jacket'],
  ['hoodie', 'Hoodie'], ['cap', 'Cap'], ['headwear', 'Other headwear'], ['shoes', 'Shoes'],
];
const REMOVAL_MARKER = 'outfit-removal-started';
const FIRST_TYPE ={ top: 'top', bottom: 'pants', layer: 'jacket', headwear: 'cap', shoes: 'shoes' };
const DRESSINESS = [1, 2, 3, 4, 5].map((n) => [n, String(n)]);
const WEATHER = [['warm', 'Warm'], ['mild', 'Mild'], ['cold', 'Cold']];
const ERRORS = {
  unreadable: "That file can't be opened as a photo. Try another one",
  'removal-failed': "The background couldn't be removed. In Photos, press and hold the clothing to lift it out, save the image, then choose it here",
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

function setRemovalMarker(on) {
  try {
    if (on) localStorage.setItem(REMOVAL_MARKER, '1');
    else localStorage.removeItem(REMOVAL_MARKER);
  } catch {
    // The marker only improves the message after a crash.
  }
}

// Still set at the next visit means background removal took the whole app down last time.
function removalCrashed() {
  try {
    return localStorage.getItem(REMOVAL_MARKER) !== null;
  } catch {
    return false;
  }
}

function mount(el, { slot, itemId, cutout = makeCutout } = {}) {
  const isCurrent = mountGuard();
  const existing = itemId ? getState().items.find((item) => item.id === itemId) : null;
  const leaveTo = slot ? 'outfit' : 'wardrobe';
  const firstType = FIRST_TYPE[slot] ?? 'top';

  let draft = existing ? { ...existing, weather: [...existing.weather], placement: { ...existing.placement } } : null;
  let detected = existing ? existing.colour : null;
  let moved = Boolean(existing);
  let chosenType = existing?.type ?? firstType;
  let message = removalCrashed() ? ERRORS['removal-failed'] : '';
  let weatherMessage = '';
  let latestRun = 0;
  let retry = null;
  setRemovalMarker(false);

  async function cutOut(file, onDone) {
    const run = ++latestRun;
    setRemovalMarker(true);
    const status = paragraph('Removing the background', 'status');
    el.replaceChildren(heading('Add item'), status, button('Cancel', () => {
      latestRun++;
      setRemovalMarker(false);
      render();
    }, 'secondary-wide'));
    const stillWanted = () => run === latestRun && isCurrent();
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
      if (run === latestRun) setRemovalMarker(false);
    }
  }

  function retryButton() {
    return button('Try again', () => cutOut(retry.file, retry.onDone), 'secondary-wide');
  }

  function takePhoto(file) {
    cutOut(file, ({ blob, colour }) => {
      detected = colour;
      const keep = draft ?? {};
      draft = {
        id: keep.id ?? crypto.randomUUID(),
        type: chosenType,
        image: blob,
        backImage: null,
        colour,
        dressiness: keep.dressiness ?? 2,
        weather: keep.weather ?? ['warm', 'mild', 'cold'],
        patterned: keep.patterned ?? false,
        placement: keep.placement ?? defaultPlacement(chosenType),
        createdAt: keep.createdAt ?? Date.now(),
      };
      render();
    });
  }

  function renderPhotoStep() {
    el.replaceChildren(heading(existing ? 'Change photo' : 'Add item'));
    el.append(paragraph('Lay the item flat and photograph it straight on, on a plain background.'));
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

    el.replaceChildren(
      heading(existing ? 'Edit item' : 'Add item'),
      stage,
      paragraph('Drag to move it. Pinch or use the buttons to resize it.'),
      sizes,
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
    actions.append(button('Cancel', () => showScreen(leaveTo)));
    el.append(actions);
    if (existing) el.append(button('Delete item', remove, 'danger'));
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
      await saveItem(draft);
      await refreshItems();
      toast('Saved');
      showScreen(leaveTo);
    } catch (error) {
      message = error instanceof StorageFullError
        ? "Your iPhone's storage is full, so this item wasn't saved. Free up some space and try again"
        : "This item couldn't be saved. Close the app, reopen it, and try again";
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
    if (draft) renderForm();
    else renderPhotoStep();
    el.scrollTop = top;
  }

  render();
}

registerScreen('add-item', { mount });
