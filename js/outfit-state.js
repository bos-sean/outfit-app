import { SLOT_OF_TYPE } from './rules.js';
import { suggest } from './suggest.js';

const OPTIONAL_FLAG = { layer: 'layerOn', headwear: 'headwearOn' };
const ALWAYS_WORN = ['top', 'bottom', 'shoes'];

const itemsInSlot = (items, slot) => items.filter((item) => SLOT_OF_TYPE[item.type] === slot);
const isOff = (state, slot) => OPTIONAL_FLAG[slot] && !state[OPTIONAL_FLAG[slot]];

export function createState(items) {
  const outfit = { top: null, bottom: null, shoes: null, layer: null, headwear: null, capBackwards: false };
  for (const slot of ALWAYS_WORN) outfit[slot] = itemsInSlot(items, slot)[0] ?? null;
  return { items, outfit, locks: new Set(), layerOn: false, headwearOn: false, occasion: 'school', weather: 'mild', recent: [] };
}

export function setContext(state, context) {
  return { ...state, ...context };
}

export function zoneSlot(state, zone) {
  if (zone === 'head') return 'headwear';
  if (zone === 'legs') return 'bottom';
  if (zone === 'feet') return 'shoes';
  return state.layerOn && state.outfit.layer ? 'layer' : 'top';
}

function wearItem(state, slot, item) {
  const outfit = { ...state.outfit, [slot]: item };
  if (slot === 'headwear') outfit.capBackwards = false;
  return { ...state, outfit };
}

export function swipe(state, slot, direction) {
  if (state.locks.has(slot) || isOff(state, slot)) return state;
  const row = itemsInSlot(state.items, slot);
  if (row.length < 2) return state;
  const index = row.findIndex((item) => item.id === state.outfit[slot]?.id);
  return wearItem(state, slot, row[(index + direction + row.length) % row.length]);
}

export function toggleLock(state, slot) {
  if (!state.outfit[slot]) return state;
  const locks = new Set(state.locks);
  if (locks.has(slot)) locks.delete(slot);
  else locks.add(slot);
  return { ...state, locks };
}

export function toggleOptional(state, slot) {
  const flag = OPTIONAL_FLAG[slot];
  if (state[flag]) {
    const locks = new Set(state.locks);
    locks.delete(slot);
    return { ...wearItem(state, slot, null), locks, [flag]: false };
  }
  return { ...wearItem(state, slot, itemsInSlot(state.items, slot)[0] ?? null), [flag]: true };
}

export function flipCap(state) {
  const { headwear, capBackwards } = state.outfit;
  if (headwear?.type !== 'cap' || !headwear.backImage) return state;
  return { ...state, outfit: { ...state.outfit, capBackwards: !capBackwards } };
}

export function applySuggestion(state, rng = Math.random) {
  const locks = {};
  for (const slot of state.locks) locks[slot] = state.outfit[slot];
  const result = suggest({
    items: state.items,
    occasion: state.occasion,
    weather: state.weather,
    locks,
    headwearOn: state.headwearOn,
    capBackwards: state.outfit.capBackwards,
    recent: state.recent,
    rng,
  });
  if (!result.ok) return { state, error: result.missing };
  return {
    state: {
      ...state,
      outfit: result.outfit,
      layerOn: Boolean(result.outfit.layer),
      recent: [result.key, ...state.recent].slice(0, 5),
    },
    error: null,
  };
}

export function removeItem(state, id) {
  const removed = state.items.find((item) => item.id === id);
  if (!removed) return state;
  const slot = SLOT_OF_TYPE[removed.type];
  const row = itemsInSlot(state.items, slot);
  const items = state.items.filter((item) => item.id !== id);
  const next = { ...state, items };
  if (state.outfit[slot]?.id !== id) return next;

  const remaining = itemsInSlot(items, slot);
  const replacement = remaining.length ? remaining[row.findIndex((item) => item.id === id) % remaining.length] : null;
  const locks = new Set(state.locks);
  locks.delete(slot);
  const result = { ...wearItem(next, slot, replacement), locks };
  if (OPTIONAL_FLAG[slot] && !replacement) result[OPTIONAL_FLAG[slot]] = false;
  return result;
}

const wornInSlot = (items, slot, id) => items.find((item) => item.id === id && SLOT_OF_TYPE[item.type] === slot) ?? null;

export function outfitFromSaved(items, saved) {
  const outfit = { capBackwards: false };
  for (const slot of ['top', 'bottom', 'shoes', 'layer', 'headwear']) outfit[slot] = wornInSlot(items, slot, saved.slots[slot]);
  outfit.capBackwards = Boolean(saved.capBackwards && outfit.headwear?.type === 'cap' && outfit.headwear.backImage);
  return outfit;
}

export function loadSaved(state, saved) {
  const outfit = outfitFromSaved(state.items, saved);
  return {
    ...state,
    outfit,
    locks: new Set(),
    layerOn: Boolean(outfit.layer),
    headwearOn: Boolean(outfit.headwear),
    occasion: saved.occasion,
    weather: saved.weather,
  };
}

// Brings the state in line with a changed wardrobe: edited items are picked up, gone items drop out.
export function setItems(state, items) {
  const outfit = { ...state.outfit };
  const locks = new Set(state.locks);
  for (const slot of Object.keys(OPTIONAL_FLAG).concat(ALWAYS_WORN)) {
    const worn = wornInSlot(items, slot, outfit[slot]?.id);
    if (!worn) locks.delete(slot);
    const wanted = !isOff(state, slot);
    outfit[slot] = worn ?? (wanted ? itemsInSlot(items, slot)[0] ?? null : null);
  }
  if (outfit.headwear?.type !== 'cap' || !outfit.headwear.backImage) outfit.capBackwards = false;
  return { ...state, items, outfit, locks };
}
