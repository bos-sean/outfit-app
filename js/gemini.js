export const GEMINI_URL = 'https://gemini.google.com/app';

export const ITEM_NAMES = { top: 'top', pants: 'pants', shorts: 'shorts', skirt: 'skirt', jacket: 'jacket', hoodie: 'hoodie', cap: 'cap', headwear: 'hat', shoes: 'shoes' };

// The user pastes this into the Gemini app with their photo, to get a shop-style picture of one item.
export function geminiPrompt(type) {
  if (type === 'shoes') {
    return "Using the photo I've attached, show only the pair of shoes, side by side, facing straight forward, as in a shop product photo. Plain white background, no person. Keep the exact colour, logos and details.";
  }
  return `Using the photo I've attached, show only the ${ITEM_NAMES[type]} on an invisible mannequin, facing straight forward, as in a shop product photo. Arms relaxed at the sides, fabric neat and smooth. Plain white background, no person, no other clothing. Keep the exact colour, fabric, logos, text and details. Portrait image.`;
}
