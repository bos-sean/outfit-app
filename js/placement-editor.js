import { placeImage } from './mannequin.js';

const VIEW_WIDTH = 320;
const VIEW_HEIGHT = 640;
const MIN_SCALE = 40;
const MAX_SCALE = 400;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function unitsPerPixel(width, height) {
  return 1 / Math.min(width / VIEW_WIDTH, height / VIEW_HEIGHT);
}

export function movePlacement(placement, dx, dy, units) {
  return {
    ...placement,
    x: clamp(placement.x + dx * units, 0, VIEW_WIDTH),
    y: clamp(placement.y + dy * units, 0, VIEW_HEIGHT),
  };
}

export function scalePlacement(placement, ratio) {
  return { ...placement, scale: clamp(placement.scale * ratio, MIN_SCALE, MAX_SCALE) };
}

const distance = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y);

// The item's placement is read when each gesture starts, so outside changes are picked up.
export function attachPlacementEditor(el, item, onChange) {
  const pointers = new Map();
  let anchor = null;

  const image = () => el.querySelector(`image[data-item-id="${item.id}"]`);

  function resetAnchor() {
    const points = [...pointers.values()];
    anchor = {
      placement: item.placement,
      points: points.map((p) => ({ ...p })),
      spread: points.length === 2 ? distance(points) : 0,
    };
  }

  el.addEventListener('pointerdown', (event) => {
    if (!image()) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    el.setPointerCapture?.(event.pointerId);
    resetAnchor();
  });

  el.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId) || !anchor) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointers.values()];
    let next;
    if (points.length === 1) {
      const rect = el.getBoundingClientRect();
      next = movePlacement(anchor.placement, points[0].x - anchor.points[0].x, points[0].y - anchor.points[0].y, unitsPerPixel(rect.width, rect.height));
    } else if (points.length === 2 && anchor.spread > 0) {
      next = scalePlacement(anchor.placement, distance(points) / anchor.spread);
    } else {
      return;
    }
    item.placement = next;
    placeImage(image(), next);
  });

  const release = (event) => {
    if (!pointers.delete(event.pointerId)) return;
    resetAnchor();
    onChange(item.placement);
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
}
