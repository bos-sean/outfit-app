import { test, assertEqual } from './harness.js';
import { zoneAt, classifyGesture } from '../js/gestures.js';

test('zoneAt splits the body by height', () => {
  assertEqual(zoneAt(0.1), 'head');
  assertEqual(zoneAt(0.18), 'torso');
  assertEqual(zoneAt(0.49), 'torso');
  assertEqual(zoneAt(0.5), 'legs');
  assertEqual(zoneAt(0.87), 'legs');
  assertEqual(zoneAt(0.88), 'feet');
});

test('a small movement is a tap', () => {
  assertEqual(classifyGesture(5, -3), { kind: 'tap' });
  assertEqual(classifyGesture(10, 10), { kind: 'tap' });
});

test('a drag left moves to the next item', () => {
  assertEqual(classifyGesture(-40, 5), { kind: 'swipe', direction: 1 });
});

test('a drag right moves to the previous item', () => {
  assertEqual(classifyGesture(80, -10), { kind: 'swipe', direction: -1 });
});

test('short or mostly vertical drags do nothing', () => {
  assertEqual(classifyGesture(30, 0), { kind: 'none' });
  assertEqual(classifyGesture(50, 90), { kind: 'none' });
});
