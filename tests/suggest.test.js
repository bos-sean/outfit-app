import { test, assert, assertEqual } from './harness.js';
import { item } from './helpers.js';
import { suggest, outfitKey } from '../js/suggest.js';
import { scoreOutfit } from '../js/rules.js';

function seededRng(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const top = (o = {}) => item({ type: 'top', family: 'white', ...o });
const pants = (o = {}) => item({ type: 'pants', family: 'navy', ...o });

function args(items, extra = {}) {
  return { items, occasion: 'school', weather: 'mild', locks: {}, headwearOn: false, capBackwards: false, recent: [], rng: seededRng(), ...extra };
}

test('no tops reports a missing top', () => {
  assertEqual(suggest(args([pants()])), { ok: false, missing: 'top' });
});

test('tops but no bottoms reports a missing bottom', () => {
  assertEqual(suggest(args([top()])), { ok: false, missing: 'bottom' });
});

test('a locked top is always used', () => {
  const locked = top({ family: 'red' });
  const result = suggest(args([locked, top(), pants()], { locks: { top: locked } }));
  assertEqual(result.outfit.top.id, locked.id);
});

test('a locked top counts as having a top', () => {
  const locked = top();
  const result = suggest(args([pants()], { locks: { top: locked } }));
  assert(result.ok);
  assertEqual(result.outfit.top.id, locked.id);
});

test('cold adds a layer', () => {
  const jacket = item({ type: 'jacket', family: 'black' });
  const result = suggest(args([top(), pants(), jacket], { weather: 'cold' }));
  assertEqual(result.outfit.layer.id, jacket.id);
});

test('warm leaves the layer off unless locked', () => {
  const jacket = item({ type: 'jacket', family: 'black' });
  assertEqual(suggest(args([top(), pants(), jacket], { weather: 'warm' })).outfit.layer, null);
  const locked = suggest(args([top(), pants(), jacket], { weather: 'warm', locks: { layer: jacket } }));
  assertEqual(locked.outfit.layer.id, jacket.id);
});

test('mild picks the higher scoring option for the layer', () => {
  const coldOnly = item({ type: 'jacket', family: 'black', weather: ['cold'] });
  assertEqual(suggest(args([top(), pants(), coldOnly])).outfit.layer, null);
});

test('headwear follows the on and off setting', () => {
  const cap = item({ type: 'cap', family: 'black' });
  assertEqual(suggest(args([top(), pants(), cap])).outfit.headwear, null);
  assertEqual(suggest(args([top(), pants(), cap], { headwearOn: true })).outfit.headwear.id, cap.id);
  assertEqual(suggest(args([top(), pants()], { headwearOn: true })).outfit.headwear, null);
});

test('no shoes owned leaves shoes empty', () => {
  assertEqual(suggest(args([top(), pants()])).outfit.shoes, null);
});

test('caps face forwards unless a cap is locked', () => {
  const cap = item({ type: 'cap', family: 'black' });
  assertEqual(suggest(args([top(), pants(), cap], { headwearOn: true, capBackwards: true })).outfit.capBackwards, false);
  const locked = suggest(args([top(), pants(), cap], { headwearOn: true, capBackwards: true, locks: { headwear: cap } }));
  assertEqual(locked.outfit.capBackwards, true);
});

test('picks only from the five best outfits', () => {
  const tops = ['white', 'black', 'red', 'green', 'blue', 'yellow', 'orange'].map((family) => top({ family }));
  const bottoms = [pants(), pants({ family: 'black' }), pants({ family: 'green' }), pants({ family: 'red' })];
  const items = [...tops, ...bottoms];
  const ctx = { occasion: 'school', weather: 'mild' };
  const scores = [];
  for (const t of tops) for (const b of bottoms) {
    scores.push(scoreOutfit({ top: t, bottom: b, shoes: null, layer: null, headwear: null, capBackwards: false }, ctx).score);
  }
  const cutoff = scores.sort((a, b) => b - a)[4];
  for (let seed = 1; seed < 30; seed++) {
    const result = suggest(args(items, { rng: seededRng(seed) }));
    assert(scoreOutfit(result.outfit, ctx).score >= cutoff);
  }
});

test('skips recent outfits when alternatives exist', () => {
  const a = top();
  const b = top({ family: 'black' });
  const p = pants();
  const first = suggest(args([a, b, p]));
  const second = suggest(args([a, b, p], { recent: [first.key] }));
  assert(second.key !== first.key);
});

test('still returns an outfit when everything is recent or locked', () => {
  const t = top();
  const p = pants();
  const only = suggest(args([t, p]));
  for (let i = 0; i < 5; i++) {
    const again = suggest(args([t, p], { recent: [only.key], locks: { top: t, bottom: p } }));
    assert(again.ok);
    assertEqual(again.key, only.key);
  }
});

test('outfitKey includes cap direction and empty slots', () => {
  const t = top({ id: 't' });
  const p = pants({ id: 'p' });
  const cap = item({ id: 'c', type: 'cap' });
  const base = { top: t, bottom: p, shoes: null, layer: null, headwear: cap, capBackwards: false };
  assertEqual(outfitKey(base), '-|p|t|-|c');
  assertEqual(outfitKey({ ...base, capBackwards: true }), '-|p|t|-|c|b');
});

test('large wardrobes are sampled', () => {
  const make = (type, n) => Array.from({ length: n }, () => item({ type, family: 'black' }));
  const items = [...make('top', 40), ...make('pants', 40), ...make('shoes', 40), ...make('jacket', 40), ...make('cap', 40)];
  let calls = 0;
  const started = performance.now();
  const result = suggest(args(items, {
    headwearOn: true, sampleLimit: 500, score: (...a) => { calls++; return scoreOutfit(...a); },
  }));
  assert(result.ok);
  assert(calls <= 500, `scored ${calls} outfits`);
  assert(performance.now() - started < 1000);
});
