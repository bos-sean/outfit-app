import { scoreOutfit, SLOTS, SLOT_OF_TYPE } from './rules.js';

const SHORTLIST = 5;

export function outfitKey(outfit) {
  const ids = SLOTS.map((slot) => outfit[slot]?.id ?? '-');
  return ids.join('|') + (outfit.capBackwards ? '|b' : '');
}

function candidatesFor(items, { weather, locks, headwearOn }) {
  const bySlot = { top: [], bottom: [], shoes: [], layer: [], headwear: [] };
  for (const item of items) bySlot[SLOT_OF_TYPE[item.type]].push(item);

  const orNone = (list) => (list.length ? list : [null]);
  const layer = weather === 'cold' ? orNone(bySlot.layer)
    : weather === 'warm' ? [null]
    : [null, ...bySlot.layer];

  const candidates = {
    top: bySlot.top,
    bottom: bySlot.bottom,
    shoes: orNone(bySlot.shoes),
    layer,
    headwear: headwearOn ? orNone(bySlot.headwear) : [null],
  };
  for (const [slot, item] of Object.entries(locks)) {
    if (item) candidates[slot] = [item];
  }
  return candidates;
}

function pickCombos(candidates, sampleLimit, rng) {
  const slots = Object.keys(candidates);
  const total = slots.reduce((product, slot) => product * candidates[slot].length, 1);
  if (total > sampleLimit) {
    return Array.from({ length: sampleLimit }, () => {
      const combo = {};
      for (const slot of slots) combo[slot] = candidates[slot][Math.floor(rng() * candidates[slot].length)];
      return combo;
    });
  }
  let combos = [{}];
  for (const slot of slots) {
    combos = combos.flatMap((combo) => candidates[slot].map((item) => ({ ...combo, [slot]: item })));
  }
  return combos;
}

function shuffle(list, rng) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// In mild weather the layer is optional, so only the better version of each outfit competes.
function keepBestLayer(scored) {
  const best = new Map();
  for (const entry of scored) {
    const base = outfitKey({ ...entry.outfit, layer: null });
    const current = best.get(base);
    const better = !current || entry.score > current.score || (entry.score === current.score && !entry.outfit.layer && current.outfit.layer);
    if (better) best.set(base, entry);
  }
  return [...best.values()];
}

export function suggest({ items, occasion, weather, locks = {}, headwearOn, capBackwards = false, recent = [], rng = Math.random, sampleLimit = 20000, score = scoreOutfit }) {
  const candidates = candidatesFor(items, { weather, locks, headwearOn });
  if (!candidates.top.length) return { ok: false, missing: 'top' };
  if (!candidates.bottom.length) return { ok: false, missing: 'bottom' };

  const keepBackwards = capBackwards && locks.headwear?.type === 'cap';
  let scored = pickCombos(candidates, sampleLimit, rng).map((combo) => {
    const outfit = { ...combo, capBackwards: keepBackwards };
    return { outfit, key: outfitKey(outfit), score: score(outfit, { occasion, weather }).score };
  });
  if (weather === 'mild' && !locks.layer) scored = keepBestLayer(scored);

  const ranked = shuffle(scored, rng).sort((a, b) => b.score - a.score);
  const fresh = ranked.filter((entry) => !recent.includes(entry.key));
  const pool = (fresh.length ? fresh : ranked).slice(0, SHORTLIST);
  const choice = pool[Math.floor(rng() * pool.length)];
  return { ok: true, outfit: choice.outfit, key: choice.key };
}
