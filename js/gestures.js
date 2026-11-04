const SWIPE_DISTANCE = 40;
const TAP_DISTANCE = 10;

export function zoneAt(fraction) {
  if (fraction < 0.18) return 'head';
  if (fraction < 0.5) return 'torso';
  if (fraction < 0.88) return 'legs';
  return 'feet';
}

export function classifyGesture(dx, dy) {
  if (Math.abs(dx) <= TAP_DISTANCE && Math.abs(dy) <= TAP_DISTANCE) return { kind: 'tap' };
  if (Math.abs(dx) >= SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy)) {
    return { kind: 'swipe', direction: dx < 0 ? 1 : -1 };
  }
  return { kind: 'none' };
}

export function attachGestures(el, { onSwipe, onTap }) {
  let start = null;
  el.addEventListener('pointerdown', (event) => {
    start = { x: event.clientX, y: event.clientY };
    el.setPointerCapture?.(event.pointerId);
  });
  el.addEventListener('pointercancel', () => {
    start = null;
  });
  el.addEventListener('pointerup', (event) => {
    if (!start) return;
    const rect = el.getBoundingClientRect();
    const zone = zoneAt((start.y - rect.top) / rect.height);
    const gesture = classifyGesture(event.clientX - start.x, event.clientY - start.y);
    start = null;
    if (gesture.kind === 'swipe') onSwipe(zone, gesture.direction);
    if (gesture.kind === 'tap') onTap(zone);
  });
}
