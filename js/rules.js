import { accentsCompatible, isNeutral, luminance } from './colour.js';

export const SLOTS = ['shoes', 'bottom', 'top', 'layer', 'headwear'];

export const SLOT_OF_TYPE = {
  top: 'top', pants: 'bottom', shorts: 'bottom', skirt: 'bottom',
  jacket: 'layer', hoodie: 'layer', cap: 'headwear', headwear: 'headwear', shoes: 'shoes',
};

const TARGETS = { school: [1, 3], 'day-out': [1, 4], dressy: [3, 5] };
export const OCCASIONS = Object.keys(TARGETS);
export const WEATHERS = ['warm', 'mild', 'cold'];
const OCCASION_LABELS ={ school: 'school', 'day-out': 'a day out', dressy: 'a dressy occasion' };

const isOrAre = (type) => (type === 'pants' || type === 'shorts' || type === 'shoes' ? 'are' : 'is');

function effectiveDressiness(piece, outfit) {
  if (piece.type === 'cap' && outfit.capBackwards) return Math.max(1, piece.dressiness - 1);
  return piece.dressiness;
}

function firstClash(accents) {
  for (let i = 0; i < accents.length; i++) {
    for (let j = i + 1; j < accents.length; j++) {
      if (!accentsCompatible(accents[i], accents[j])) return [accents[i], accents[j]];
    }
  }
  return null;
}

function colourPenalties(outfit, pieces) {
  const accentsOf = (list) => [...new Set(list.map((p) => p.colour.family).filter((f) => !isNeutral(f)))];
  const all = accentsOf(pieces);
  if (all.length > 2) return [{ points: 45, reason: 'Too many colours in one outfit' }];
  const penalties = [];
  const core = accentsOf([outfit.top, outfit.bottom, outfit.layer].filter(Boolean));
  const clash = firstClash(core);
  if (clash) penalties.push({ points: 45, reason: `${clash[0]} and ${clash[1]} clash` });
  for (const extra of [outfit.headwear, outfit.shoes]) {
    if (!extra || isNeutral(extra.colour.family)) continue;
    const other = core.find((family) => !accentsCompatible(family, extra.colour.family));
    if (other) {
      penalties.push({ points: 15, reason: `The ${extra.type} ${isOrAre(extra.type)} ${extra.colour.family}, which clashes with ${other}` });
      break;
    }
  }
  return penalties;
}

function contrastPenalties(outfit) {
  const { top, bottom } = outfit;
  if (!top || !bottom) return [];
  if (isNeutral(top.colour.family) && isNeutral(bottom.colour.family)) return [];
  if (Math.abs(luminance(top.colour.hex) - luminance(bottom.colour.hex)) >= 0.12) return [];
  return [{ points: 15, reason: 'The top and bottom are too close in shade' }];
}

function dressinessPenalties(outfit, pieces, occasion) {
  if (!pieces.length) return [];
  const penalties = [];
  const sorted = [...pieces].sort((a, b) => effectiveDressiness(b, outfit) - effectiveDressiness(a, outfit));
  const dressiest = sorted[0];
  const casual = sorted[sorted.length - 1];
  if (effectiveDressiness(dressiest, outfit) - effectiveDressiness(casual, outfit) > 2) {
    penalties.push({ points: 45, reason: `The ${dressiest.type} ${isOrAre(dressiest.type)} too dressy for the ${casual.type}` });
  }
  const [low, high] = TARGETS[occasion];
  const outside = pieces.find((p) => {
    const d = effectiveDressiness(p, outfit);
    return d < low || d > high;
  });
  if (outside) {
    const word = effectiveDressiness(outside, outfit) < low ? 'casual' : 'dressy';
    penalties.push({ points: 25, reason: `The ${outside.type} ${isOrAre(outside.type)} too ${word} for ${OCCASION_LABELS[occasion]}` });
  }
  return penalties;
}

function weatherPenalties(outfit, pieces, weather) {
  const penalties = [];
  const unsuited = pieces.filter((p) => !p.weather.includes(weather));
  if (unsuited.length) {
    penalties.push({
      points: Math.min(30, unsuited.length * 15),
      reason: `The ${unsuited[0].type} ${isOrAre(unsuited[0].type)} not right for ${weather} weather`,
    });
  }
  if (weather === 'cold' && !outfit.layer) penalties.push({ points: 15, reason: "You'd want a jacket or hoodie in the cold" });
  if (weather === 'cold' && outfit.bottom?.type === 'shorts') penalties.push({ points: 25, reason: 'Shorts are too light for the cold' });
  if (weather === 'warm' && outfit.layer) penalties.push({ points: 25, reason: `A ${outfit.layer.type} is too warm for this weather` });
  return penalties;
}

function patternPenalties(pieces) {
  return pieces.filter((p) => p.patterned).length > 1 ? [{ points: 30, reason: 'Two patterned pieces compete with each other' }] : [];
}

function ratingFor(score) {
  if (score >= 80) return 'Great';
  if (score >= 60) return 'Good';
  if (score >= 40) return 'Okay';
  return 'Clash';
}

export function scoreOutfit(outfit, { occasion, weather }) {
  const pieces = SLOTS.map((slot) => outfit[slot]).filter(Boolean);
  const penalties = [
    ...colourPenalties(outfit, pieces),
    ...contrastPenalties(outfit),
    ...dressinessPenalties(outfit, pieces, occasion),
    ...weatherPenalties(outfit, pieces, weather),
    ...patternPenalties(pieces),
  ];
  const score = Math.max(0, 100 - penalties.reduce((sum, p) => sum + p.points, 0));
  const hasCaveat = penalties.length > 0;
  if (!outfit.top || !outfit.bottom) {
    return { score, rating: 'Okay', reason: 'Add a top and a bottom to get a rating', hasCaveat, incomplete: true };
  }
  const worst = penalties.reduce((a, b) => (b.points > a.points ? b : a), { points: 0, reason: null });
  const reason = worst.reason ?? `${outfit.top.colour.family} and ${outfit.bottom.colour.family} go well together`;
  return { score, rating: ratingFor(score), reason, hasCaveat };
}

export function ratingNote({ rating, reason, hasCaveat, incomplete }) {
  if (incomplete) return reason;
  if (rating === 'Great' && hasCaveat) return `Great overall, with one note. ${reason}`;
  return `${rating}: ${reason}`;
}
