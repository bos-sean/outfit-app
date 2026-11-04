import { test, assert, assertEqual } from './harness.js';
import { item } from './helpers.js';
import { createState, swipe, zoneSlot, toggleLock, toggleOptional, flipCap, applySuggestion, removeItem, loadSaved, setContext, setItems } from '../js/outfit-state.js';

const top = (id, o = {}) => item({ id, type: 'top', family: 'white', ...o });
const pants = (id, o = {}) => item({ id, type: 'pants', family: 'navy', ...o });
const jacket = (id) => item({ id, type: 'jacket', family: 'black' });
const cap = (id, o = {}) => item({ id, type: 'cap', family: 'black', ...o });
const back = new Blob(['b'], { type: 'image/png' });

test('createState wears the first top and bottom with optional slots off', () => {
  const state = createState([top('t1'), top('t2'), pants('p1'), jacket('j1'), cap('c1')]);
  assertEqual(state.outfit.top.id, 't1');
  assertEqual(state.outfit.bottom.id, 'p1');
  assertEqual(state.outfit.layer, null);
  assertEqual(state.outfit.headwear, null);
  assert(!state.layerOn && !state.headwearOn);
});

test('swipe moves both ways and wraps around', () => {
  let state = createState([top('t1'), top('t2'), top('t3'), pants('p1')]);
  state = swipe(state, 'top', 1);
  assertEqual(state.outfit.top.id, 't2');
  state = swipe(state, 'top', -1);
  state = swipe(state, 'top', -1);
  assertEqual(state.outfit.top.id, 't3');
  state = swipe(state, 'top', 1);
  assertEqual(state.outfit.top.id, 't1');
});

test('pants, shorts, and skirts share one row', () => {
  let state = createState([top('t1'), pants('p1'), item({ id: 's1', type: 'shorts' }), item({ id: 'k1', type: 'skirt' })]);
  state = swipe(state, 'bottom', 1);
  assertEqual(state.outfit.bottom.id, 's1');
  state = swipe(state, 'bottom', 1);
  assertEqual(state.outfit.bottom.id, 'k1');
});

test('swiping a locked slot does nothing', () => {
  let state = createState([top('t1'), top('t2'), pants('p1')]);
  state = toggleLock(state, 'top');
  assertEqual(swipe(state, 'top', 1).outfit.top.id, 't1');
});

test('swiping a slot with one or no items does nothing', () => {
  const state = createState([top('t1')]);
  assertEqual(swipe(state, 'top', 1).outfit.top.id, 't1');
  assertEqual(swipe(state, 'bottom', 1).outfit.bottom, null);
});

test('swiping an optional slot that is off does nothing', () => {
  const state = createState([top('t1'), jacket('j1'), jacket('j2')]);
  assertEqual(swipe(state, 'layer', 1).outfit.layer, null);
});

test('zoneSlot routes the torso to the jacket when one is on', () => {
  let state = createState([top('t1'), jacket('j1')]);
  assertEqual(zoneSlot(state, 'torso'), 'top');
  state = toggleOptional(state, 'layer');
  assertEqual(zoneSlot(state, 'torso'), 'layer');
  assertEqual(zoneSlot(state, 'head'), 'headwear');
  assertEqual(zoneSlot(state, 'legs'), 'bottom');
  assertEqual(zoneSlot(state, 'feet'), 'shoes');
});

test('turning an optional slot off clears the item and lock', () => {
  let state = createState([top('t1'), jacket('j1')]);
  state = toggleOptional(state, 'layer');
  assertEqual(state.outfit.layer.id, 'j1');
  state = toggleLock(state, 'layer');
  state = toggleOptional(state, 'layer');
  assertEqual(state.outfit.layer, null);
  assert(!state.locks.has('layer'));
});

test('locking an empty slot does nothing', () => {
  const state = toggleLock(createState([top('t1')]), 'bottom');
  assert(!state.locks.has('bottom'));
});

test('flipCap needs a cap with a back photo', () => {
  let plain = toggleOptional(createState([cap('c1')]), 'headwear');
  assertEqual(flipCap(plain).outfit.capBackwards, false);
  let beanie = toggleOptional(createState([item({ id: 'h1', type: 'headwear', backImage: back })]), 'headwear');
  assertEqual(flipCap(beanie).outfit.capBackwards, false);
  let good = toggleOptional(createState([cap('c1', { backImage: back })]), 'headwear');
  good = flipCap(good);
  assertEqual(good.outfit.capBackwards, true);
  assertEqual(flipCap(good).outfit.capBackwards, false);
});

test('a different cap starts forwards', () => {
  let state = toggleOptional(createState([cap('c1', { backImage: back }), cap('c2', { backImage: back })]), 'headwear');
  state = flipCap(state);
  assertEqual(swipe(state, 'headwear', 1).outfit.capBackwards, false);
});

test('deleting a worn locked item moves to the next one', () => {
  let state = createState([top('t1'), top('t2'), pants('p1')]);
  state = toggleLock(state, 'top');
  state = removeItem(state, 't1');
  assertEqual(state.outfit.top.id, 't2');
  assert(!state.locks.has('top'));
  assertEqual(state.items.length, 2);
});

test('deleting the only item in a slot empties it', () => {
  let state = toggleOptional(createState([top('t1'), cap('c1', { backImage: back })]), 'headwear');
  state = flipCap(state);
  state = removeItem(state, 'c1');
  assertEqual(state.outfit.headwear, null);
  assertEqual(state.outfit.capBackwards, false);
  assert(!state.headwearOn);
  assertEqual(removeItem(createState([top('t1')]), 't1').outfit.top, null);
});

test('deleting an unworn item leaves the outfit alone', () => {
  const state = createState([top('t1'), top('t2'), pants('p1')]);
  const next = removeItem(state, 't2');
  assertEqual(next.outfit.top.id, 't1');
  assertEqual(next.outfit.bottom.id, 'p1');
});

test('loadSaved restores the outfit and leaves deleted items empty', () => {
  const state = createState([top('t1'), top('t2'), pants('p1'), cap('c1', { backImage: back })]);
  const next = loadSaved(state, {
    id: 'o', slots: { top: 't2', bottom: 'gone', shoes: null, layer: null, headwear: 'c1' }, capBackwards: true, occasion: 'dressy', weather: 'cold',
  });
  assertEqual(next.outfit.top.id, 't2');
  assertEqual(next.outfit.bottom, null);
  assertEqual(next.outfit.capBackwards, true);
  assert(next.headwearOn);
  assertEqual([next.occasion, next.weather], ['dressy', 'cold']);
  assertEqual(next.locks.size, 0);
});

test('applySuggestion keeps locks and remembers the last five', () => {
  let state = createState([top('t1'), top('t2'), top('t3'), pants('p1'), pants('p2'), pants('p3')]);
  state = toggleLock(state, 'top');
  for (let i = 0; i < 7; i++) {
    const result = applySuggestion(state, Math.random);
    assertEqual(result.error, null);
    state = result.state;
    assertEqual(state.outfit.top.id, 't1');
  }
  assertEqual(state.recent.length, 5);
});

test('applySuggestion turns on the layer it picks', () => {
  const state = setContext(createState([top('t1'), pants('p1'), jacket('j1')]), { weather: 'cold' });
  const next = applySuggestion(state, Math.random).state;
  assertEqual(next.outfit.layer.id, 'j1');
  assert(next.layerOn);
});

test('applySuggestion reports what is missing and keeps the state', () => {
  const state = createState([pants('p1')]);
  const result = applySuggestion(state, Math.random);
  assertEqual(result.error, 'top');
  assertEqual(result.state, state);
});

test('setItems keeps worn items, picks up edits, and fills empty slots', () => {
  let state = createState([top('t1')]);
  state = setItems(state, [top('t1', { dressiness: 4 }), pants('p1')]);
  assertEqual(state.outfit.top.dressiness, 4);
  assertEqual(state.outfit.bottom.id, 'p1');
});
