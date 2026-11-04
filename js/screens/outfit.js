import { getState, registerScreen, setState, showScreen, toast } from '../shell.js';
import { applySuggestion, flipCap, setContext, swipe, toggleLock, toggleOptional, zoneSlot } from '../outfit-state.js';
import { renderMannequin } from '../mannequin.js';
import { attachGestures } from '../gestures.js';
import { scoreOutfit, SLOT_OF_TYPE } from '../rules.js';
import { saveOutfit, StorageFullError } from '../db.js';

const OCCASIONS = [['school', 'School'], ['day-out', 'Day out'], ['dressy', 'Dressy']];
const WEATHER = [['warm', 'Warm'], ['mild', 'Mild'], ['cold', 'Cold']];
const CHIPS = [['headwear', 'Hat'], ['top', 'Top'], ['layer', 'Jacket'], ['bottom', 'Bottom'], ['shoes', 'Shoes']];
const OPTIONAL = { layer: 'layerOn', headwear: 'headwearOn' };
const CONTEXT_KEY = 'outfit-context';
const LOCK_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2H13v7H3V7h1.5Zm1.5 0h4V5a2 2 0 0 0-4 0v2Z"/></svg>';

function readContext() {
  try {
    return JSON.parse(localStorage.getItem(CONTEXT_KEY)) ?? {};
  } catch {
    return {};
  }
}

function writeContext({ occasion, weather }) {
  try {
    localStorage.setItem(CONTEXT_KEY, JSON.stringify({ occasion, weather }));
  } catch {
    // Remembering the picker is only a convenience.
  }
}

const hasItems = (state, slot) => state.items.some((item) => SLOT_OF_TYPE[item.type] === slot);

function segmented(options, current, label, onPick) {
  const group = document.createElement('div');
  group.className = 'segmented';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  for (const [value, text] of options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.setAttribute('aria-pressed', String(value === current));
    button.onclick = () => onPick(value);
    group.append(button);
  }
  return group;
}

function chip(state, slot, label, onPress) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'chip';
  const owned = hasItems(state, slot);
  const flag = OPTIONAL[slot];
  const locked = state.locks.has(slot);
  if (!owned) {
    button.textContent = `Add ${label.toLowerCase()}`;
    button.dataset.state = 'empty';
  } else if (flag && !state[flag]) {
    button.textContent = label;
    button.dataset.state = 'off';
    button.setAttribute('aria-label', `${label} off`);
  } else {
    button.innerHTML = `${locked ? LOCK_ICON : ''}<span>${label}</span>`;
    button.dataset.state = locked ? 'locked' : 'on';
    button.setAttribute('aria-label', `${label} ${locked ? 'locked' : 'unlocked'}`);
  }
  button.onclick = () => onPress(slot, owned);
  return button;
}

function mount(el) {
  const saved = readContext();
  if (saved.occasion || saved.weather) setState(setContext(getState(), saved));

  const pickers = document.createElement('div');
  pickers.className = 'pickers';
  const stage = document.createElement('div');
  stage.className = 'stage';
  const chips = document.createElement('div');
  chips.className = 'chips';
  const note = document.createElement('p');
  note.className = 'rating';
  note.setAttribute('aria-live', 'polite');
  const actions = document.createElement('div');
  actions.className = 'actions';

  const suggestButton = document.createElement('button');
  suggestButton.type = 'button';
  suggestButton.className = 'primary';
  suggestButton.textContent = 'Suggest';
  const flipButton = document.createElement('button');
  flipButton.type = 'button';
  const heartButton = document.createElement('button');
  heartButton.type = 'button';
  heartButton.setAttribute('aria-label', 'Save this outfit');
  heartButton.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M12 20s-7.5-4.6-9.2-9.1C1.7 7.8 3.6 4.5 7 4.5c2.2 0 3.8 1.2 5 3 1.2-1.8 2.8-3 5-3 3.4 0 5.3 3.3 4.2 6.4C19.5 15.4 12 20 12 20Z"/></svg>';
  actions.append(suggestButton, flipButton, heartButton);
  el.append(pickers, stage, chips, note, actions);

  function update(next) {
    setState(next);
    render();
  }

  function render() {
    const state = getState();
    pickers.replaceChildren(
      segmented(OCCASIONS, state.occasion, 'Occasion', (occasion) => pickContext({ occasion })),
      segmented(WEATHER, state.weather, 'Weather', (weather) => pickContext({ weather })),
    );
    renderMannequin(stage, state.outfit);
    chips.replaceChildren(...CHIPS.map(([slot, label]) => chip(state, slot, label, pressChip)));
    const { rating, reason } = scoreOutfit(state.outfit, state);
    note.textContent = rating === 'Okay' && reason.startsWith('Add') ? reason : `${rating}: ${reason}`;
    note.dataset.rating = rating;
    const { headwear, capBackwards } = state.outfit;
    flipButton.hidden = !(headwear?.type === 'cap' && headwear.backImage);
    flipButton.textContent = capBackwards ? 'Face forwards' : 'Face backwards';
  }

  function pickContext(change) {
    const next = setContext(getState(), change);
    writeContext(next);
    update(next);
  }

  function pressChip(slot, owned) {
    if (!owned) {
      showScreen('add-item', { slot });
      return;
    }
    const state = getState();
    const flag = OPTIONAL[slot];
    if (flag && !state[flag]) update(toggleOptional(state, slot));
    else if (flag && state.locks.has(slot)) update(toggleOptional(state, slot));
    else update(toggleLock(state, slot));
  }

  attachGestures(stage, {
    onSwipe(zone, direction) {
      const state = getState();
      update(swipe(state, zoneSlot(state, zone), direction));
    },
    onTap(zone) {
      const state = getState();
      const slot = zoneSlot(state, zone);
      if (!hasItems(state, slot)) showScreen('add-item', { slot });
      else if (state.outfit[slot]) update(toggleLock(state, slot));
    },
  });

  suggestButton.onclick = () => {
    const { state, error } = applySuggestion(getState());
    if (error) toast(`Add a ${error} first, then try Suggest again`);
    update(state);
  };
  flipButton.onclick = () => update(flipCap(getState()));
  heartButton.onclick = async () => {
    const { outfit, occasion, weather } = getState();
    const slots = {};
    for (const [slot] of CHIPS) slots[slot] = outfit[slot]?.id ?? null;
    if (!Object.values(slots).some(Boolean)) {
      toast('Add some clothes before saving an outfit');
      return;
    }
    try {
      await saveOutfit({ id: crypto.randomUUID(), slots, capBackwards: outfit.capBackwards, occasion, weather, createdAt: Date.now() });
      toast('Outfit saved');
    } catch (e) {
      toast(e instanceof StorageFullError ? "Your iPhone's storage is full, so this outfit wasn't saved" : "This outfit couldn't be saved. Try again");
    }
  };

  render();
}

registerScreen('outfit', { mount });
