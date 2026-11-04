export const NEUTRALS = ['black', 'white', 'grey', 'navy', 'beige', 'denim'];

export const ACCENT_HUES = { red: 0, orange: 30, yellow: 55, green: 120, teal: 175, blue: 215, purple: 275, pink: 330 };

export const FAMILY_HEX = {
  black: '#1A1A1A', white: '#F7F6F1', grey: '#8A8C90', navy: '#1B2A4A', beige: '#D8C8A8', denim: '#4A6A8F',
  red: '#C0392B', orange: '#E67E22', yellow: '#F1C40F', green: '#27AE60', teal: '#16A39A', blue: '#3366CC', purple: '#7D4CC2', pink: '#E86FA0',
};

function channels(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
}

function toHsl(hex) {
  const [r, g, b] = channels(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === r) h = ((g - b) / d + 6) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

function hueGap(a, b) {
  const gap = Math.abs(a - b) % 360;
  return gap > 180 ? 360 - gap : gap;
}

export function familyFromHex(hex) {
  const { h, s, l } = toHsl(hex);
  if (s < 0.12 || l < 0.08 || l > 0.97) {
    if (l < 0.2) return 'black';
    if (l > 0.85) return 'white';
    return 'grey';
  }
  if (h >= 205 && h <= 250 && l < 0.3) return 'navy';
  if (h >= 200 && h <= 230 && s >= 0.2 && s <= 0.6 && l >= 0.3 && l <= 0.55) return 'denim';
  if (h >= 25 && h <= 55 && s < 0.5 && l > 0.65) return 'beige';
  let best = 'red';
  for (const [family, hue] of Object.entries(ACCENT_HUES)) {
    if (hueGap(h, hue) < hueGap(h, ACCENT_HUES[best])) best = family;
  }
  return best;
}

export function luminance(hex) {
  const [r, g, b] = channels(hex);
  return Math.round((0.2126 * r + 0.7152 * g + 0.0722 * b) * 1000) / 1000;
}

export function isNeutral(family) {
  return NEUTRALS.includes(family);
}

export function accentsCompatible(a, b) {
  const gap = hueGap(ACCENT_HUES[a], ACCENT_HUES[b]);
  return gap <= 60 || gap >= 150;
}
