import { SLOTS } from './rules.js';

const SVG = 'http://www.w3.org/2000/svg';
const VIEW_WIDTH = 320;
const VIEW_HEIGHT = 640;
// A tall box means width alone decides an image's size, whatever its proportions.
const BOX_ASPECT = 3;

const DEFAULT_PLACEMENTS = {
  cap: { x: 160, y: 50, scale: 90 },
  headwear: { x: 160, y: 50, scale: 90 },
  top: { x: 160, y: 200, scale: 190 },
  jacket: { x: 160, y: 205, scale: 215 },
  hoodie: { x: 160, y: 205, scale: 215 },
  pants: { x: 160, y: 400, scale: 150 },
  shorts: { x: 160, y: 335, scale: 150 },
  skirt: { x: 160, y: 345, scale: 150 },
  shoes: { x: 160, y: 590, scale: 130 },
};

const BODY = `
  <ellipse cx="160" cy="618" rx="74" ry="10" fill="var(--mannequin-stand)"/>
  <rect x="155" y="560" width="10" height="58" fill="var(--mannequin-stand)"/>
  <g fill="var(--mannequin-body)">
    <circle cx="160" cy="58" r="30"/>
    <rect x="148" y="84" width="24" height="34"/>
    <path d="M118 118 H202 L240 246 L222 254 L196 170 L190 300 H130 L124 170 L98 254 L80 246 Z"/>
    <circle cx="231" cy="256" r="11"/>
    <circle cx="89" cy="256" r="11"/>
    <path d="M130 298 H190 L186 568 H164 L160 340 L156 568 H134 Z"/>
    <path d="M134 566 H156 L156 586 H118 Q120 572 134 566 Z"/>
    <path d="M164 566 H186 Q200 572 202 586 H164 Z"/>
  </g>
`;

const urls = new WeakMap();

export function imageUrl(blob) {
  if (!urls.has(blob)) urls.set(blob, URL.createObjectURL(blob));
  return urls.get(blob);
}

export function defaultPlacement(type) {
  return { ...DEFAULT_PLACEMENTS[type] };
}

export function placeImage(image, placement) {
  const height = placement.scale * BOX_ASPECT;
  image.setAttribute('x', placement.x - placement.scale / 2);
  image.setAttribute('y', placement.y - height / 2);
  image.setAttribute('width', placement.scale);
  image.setAttribute('height', height);
  image.setAttribute('preserveAspectRatio', 'xMidYMid meet');
}

function imageFor(item, blob) {
  const image = document.createElementNS(SVG, 'image');
  image.setAttribute('href', imageUrl(blob));
  image.dataset.itemId = item.id;
  placeImage(image, item.placement);
  return image;
}

export function renderMannequin(el, outfit, { size = 'full' } = {}) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`);
  svg.setAttribute('class', `mannequin mannequin-${size}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Mannequin wearing the current outfit');
  svg.innerHTML = BODY;
  for (const slot of SLOTS) {
    const item = outfit[slot];
    if (!item) continue;
    const backwards = slot === 'headwear' && outfit.capBackwards && item.backImage;
    svg.append(imageFor(item, backwards ? item.backImage : item.image));
  }
  el.replaceChildren(svg);
  return svg;
}
