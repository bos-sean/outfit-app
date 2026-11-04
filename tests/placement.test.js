import { test, assertEqual } from './harness.js';
import { movePlacement, scalePlacement, unitsPerPixel } from '../js/placement-editor.js';

const start = { x: 160, y: 200, scale: 100 };

test('dragging moves in view box units', () => {
  assertEqual(movePlacement(start, 10, -20, 2), { x: 180, y: 160, scale: 100 });
});

test('scaling multiplies the width', () => {
  assertEqual(scalePlacement(start, 1.5).scale, 150);
});

test('scale stays within limits', () => {
  assertEqual(scalePlacement(start, 0.01).scale, 40);
  assertEqual(scalePlacement(start, 100).scale, 400);
});

test('position stays on the mannequin', () => {
  assertEqual(movePlacement(start, -9999, 9999, 1), { x: 0, y: 640, scale: 100 });
});

test('unitsPerPixel uses the tighter side of the view box', () => {
  assertEqual(unitsPerPixel(320, 320), 2);
  assertEqual(unitsPerPixel(640, 640), 1);
});
