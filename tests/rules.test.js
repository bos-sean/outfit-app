import { test, assert, assertEqual } from './harness.js';
import { item, outfit } from './helpers.js';
import { familyFromHex, accentsCompatible, luminance } from '../js/colour.js';
import { scoreOutfit, ratingNote } from '../js/rules.js';

const whiteTop = (o = {}) => item({ type: 'top', family: 'white', ...o });
const navyPants = (o = {}) => item({ type: 'pants', family: 'navy', ...o });
const school = { occasion: 'school', weather: 'mild' };

test('familyFromHex recognises neutrals and accents', () => {
  assertEqual(familyFromHex('#FFFFFF'), 'white');
  assertEqual(familyFromHex('#000000'), 'black');
  assertEqual(familyFromHex('#808080'), 'grey');
  assertEqual(familyFromHex('#1B2A4A'), 'navy');
  assertEqual(familyFromHex('#4A6A8F'), 'denim');
  assertEqual(familyFromHex('#D8C8A8'), 'beige');
  assertEqual(familyFromHex('#C0392B'), 'red');
  assertEqual(familyFromHex('#27AE60'), 'green');
});

test('off-white and charcoal count as white and black', () => {
  assertEqual(familyFromHex('#F7F6F1'), 'white');
  assertEqual(familyFromHex('#1A1A1A'), 'black');
});

test('accentsCompatible accepts close and opposite hues only', () => {
  assert(accentsCompatible('blue', 'orange'));
  assert(accentsCompatible('blue', 'teal'));
  assert(!accentsCompatible('red', 'green'));
});

test('luminance runs from dark to light', () => {
  assertEqual(luminance('#000000'), 0);
  assertEqual(luminance('#FFFFFF'), 1);
});

test('white top and navy pants score 100 and mention both colours', () => {
  const result = scoreOutfit(outfit({ top: whiteTop(), bottom: navyPants() }), school);
  assertEqual(result.score, 100);
  assertEqual(result.rating, 'Great');
  assert(/white/.test(result.reason) && /navy/.test(result.reason), result.reason);
});

test('red and green clash', () => {
  const result = scoreOutfit(outfit({
    top: item({ family: 'red' }),
    bottom: item({ type: 'pants', family: 'green' }),
  }), school);
  assertEqual(result.score, 55);
  assertEqual(result.rating, 'Okay');
  assertEqual(result.reason, 'red and green clash');
});

test('three accents is too many colours', () => {
  const result = scoreOutfit(outfit({
    top: item({ family: 'red' }),
    bottom: item({ type: 'pants', family: 'blue', colour: { hex: '#0A1F66', family: 'blue' } }),
    layer: item({ type: 'jacket', family: 'yellow' }),
  }), school);
  assertEqual(result.score, 55);
  assert(/too many colours/i.test(result.reason), result.reason);
});

test('very dressy top with very casual pants is a clash', () => {
  const result = scoreOutfit(outfit({ top: whiteTop({ dressiness: 5 }), bottom: navyPants({ dressiness: 1 }) }), school);
  assertEqual(result.score, 30);
  assertEqual(result.rating, 'Clash');
  assert(/too dressy/.test(result.reason), result.reason);
});

test('one piece outside the occasion drops below Great', () => {
  const result = scoreOutfit(outfit({ top: whiteTop({ dressiness: 3 }), bottom: navyPants({ type: 'shorts', dressiness: 1 }) }), { occasion: 'dressy', weather: 'mild' });
  assertEqual(result.score, 75);
  assertEqual(result.rating, 'Good');
});

test('flawless outfits have no caveat', () => {
  assertEqual(scoreOutfit(outfit({ top: whiteTop(), bottom: navyPants() }), school).hasCaveat, false);
});

test('outfits with a problem have a caveat', () => {
  const result = scoreOutfit(outfit({ top: whiteTop(), bottom: navyPants() }), { occasion: 'school', weather: 'cold' });
  assertEqual(result.rating, 'Great');
  assertEqual(result.hasCaveat, true);
});

test('ratingNote keeps the rating and the reason consistent', () => {
  assertEqual(ratingNote({ rating: 'Great', reason: 'white and navy go well together', hasCaveat: false }), 'Great: white and navy go well together');
  assertEqual(ratingNote({ rating: 'Great', reason: "You'd want a jacket or hoodie in the cold", hasCaveat: true }), "Great overall, with one note. You'd want a jacket or hoodie in the cold");
  assertEqual(ratingNote({ rating: 'Clash', reason: 'red and green clash', hasCaveat: true }), 'Clash: red and green clash');
  assertEqual(ratingNote({ rating: 'Okay', reason: 'Add a top and a bottom to get a rating', hasCaveat: false, incomplete: true }), 'Add a top and a bottom to get a rating');
});

test('same shade accents lose contrast points', () => {
  const blue = { hex: '#3366CC', family: 'blue' };
  const result = scoreOutfit(outfit({ top: item({ colour: blue }), bottom: item({ type: 'pants', colour: blue }) }), school);
  assertEqual(result.score, 85);
  assertEqual(result.rating, 'Great');
  assert(/shade/.test(result.reason), result.reason);
});

test('black on black has no contrast penalty', () => {
  const result = scoreOutfit(outfit({ top: item({ family: 'black' }), bottom: item({ type: 'pants', family: 'black' }) }), school);
  assertEqual(result.score, 100);
});

test('missing bottom asks for one', () => {
  const result = scoreOutfit(outfit({ top: whiteTop() }), school);
  assertEqual(result.rating, 'Okay');
  assertEqual(result.reason, 'Add a top and a bottom to get a rating');
});

test('two patterned items lose 30', () => {
  const result = scoreOutfit(outfit({ top: whiteTop({ patterned: true }), bottom: navyPants({ patterned: true }) }), school);
  assertEqual(result.score, 70);
  assert(/pattern/i.test(result.reason), result.reason);
});

test('cold without a layer loses 15', () => {
  const result = scoreOutfit(outfit({ top: whiteTop(), bottom: navyPants() }), { occasion: 'school', weather: 'cold' });
  assertEqual(result.score, 85);
});

test('cold shorts lose 25 on top of no layer', () => {
  const result = scoreOutfit(outfit({ top: whiteTop(), bottom: navyPants({ type: 'shorts' }) }), { occasion: 'school', weather: 'cold' });
  assertEqual(result.score, 60);
});

test('warm with a layer loses 25', () => {
  const result = scoreOutfit(outfit({ top: whiteTop(), bottom: navyPants(), layer: item({ type: 'jacket', family: 'black' }) }), { occasion: 'school', weather: 'warm' });
  assertEqual(result.score, 75);
});

test('pieces not listing the weather lose 15 each, capped at 30', () => {
  const warmOnly = { weather: ['warm'] };
  const one = scoreOutfit(outfit({ top: whiteTop(warmOnly), bottom: navyPants() }), school);
  assertEqual(one.score, 85);
  const three = scoreOutfit(outfit({
    top: whiteTop(warmOnly), bottom: navyPants(warmOnly), shoes: item({ type: 'shoes', family: 'black', ...warmOnly }),
  }), school);
  assertEqual(three.score, 70);
});

test('compatible accent shoes add no penalty', () => {
  const result = scoreOutfit(outfit({
    top: item({ family: 'blue' }), bottom: navyPants(), shoes: item({ type: 'shoes', family: 'orange' }),
  }), school);
  assertEqual(result.score, 100);
});

test('clashing accent cap loses 15', () => {
  const result = scoreOutfit(outfit({
    top: item({ family: 'red' }), bottom: navyPants(), headwear: item({ type: 'cap', family: 'green' }),
  }), school);
  assertEqual(result.score, 85);
});

test('backwards cap counts as more casual', () => {
  const parts = {
    top: whiteTop({ dressiness: 4 }), bottom: navyPants({ dressiness: 4 }), headwear: item({ type: 'cap', family: 'black', dressiness: 2 }),
  };
  const ctx = { occasion: 'day-out', weather: 'mild' };
  assertEqual(scoreOutfit(outfit(parts), ctx).score, 100);
  assertEqual(scoreOutfit(outfit({ ...parts, capBackwards: true }), ctx).score, 55);
});

test('backwards cap at dressiness 1 stays at 1', () => {
  const parts = { top: whiteTop({ dressiness: 3 }), bottom: navyPants({ dressiness: 3 }), headwear: item({ type: 'cap', family: 'black', dressiness: 1 }) };
  assertEqual(scoreOutfit(outfit({ ...parts, capBackwards: true }), school).score, 100);
});

test('score never goes below 0', () => {
  const warmOnly = { weather: ['warm'], patterned: true };
  const result = scoreOutfit(outfit({
    top: item({ family: 'red', dressiness: 5, ...warmOnly }),
    bottom: item({ type: 'shorts', family: 'blue', dressiness: 1, colour: { hex: '#C0392B', family: 'blue' }, ...warmOnly }),
    shoes: item({ type: 'shoes', family: 'yellow', ...warmOnly }),
  }), { occasion: 'school', weather: 'cold' });
  assertEqual(result.score, 0);
  assertEqual(result.rating, 'Clash');
});
