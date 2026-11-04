import { getItems } from './db.js';
import { createState, setItems } from './outfit-state.js';

const screens = {};
const TABS = [
  ['outfit', 'Outfit'],
  ['wardrobe', 'Wardrobe'],
  ['saved', 'Saved'],
];

let state = createState([]);
let toastTimer = null;

export const getState = () => state;

export function setState(next) {
  state = next;
}

export async function refreshItems() {
  state = setItems(state, await getItems());
}

export function registerScreen(name, screen) {
  screens[name] = screen;
}

export function showScreen(name, params = {}) {
  const el = document.getElementById('screen');
  el.replaceChildren();
  el.scrollTop = 0;
  el.dataset.screen = name;
  for (const tab of document.querySelectorAll('#tabs button')) {
    tab.setAttribute('aria-current', tab.dataset.screen === name ? 'page' : 'false');
  }
  screens[name].mount(el, params);
}

export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 4000);
}

export function buildTabs() {
  const nav = document.getElementById('tabs');
  for (const [name, label] of TABS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.dataset.screen = name;
    button.onclick = () => showScreen(name);
    nav.append(button);
  }
}
