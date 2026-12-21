import { expect, it } from 'vitest';
import { isSketchTextDoubleTap, isSketchTextTap, passedSketchDragThreshold } from './sketchTap';

const point = (timeStamp: number, clientX = 50, pointerType = 'mouse') => ({
  clientX,
  clientY: 50,
  pointerType,
  timeStamp,
});
const tap = (time: number, x = 50, id = '文字甲', kind = 'mouse') => ({
  id,
  end: point(time, x, kind),
});

it('只有在同一文字上连续点两下才进入编辑', () => {
  const first = tap(100);
  expect(isSketchTextDoubleTap(null, first)).toBe(false);
  expect(isSketchTextDoubleTap(first, tap(270, 52))).toBe(true);
  expect(isSketchTextDoubleTap(first, tap(270, 52, '文字乙'))).toBe(false);
  expect(isSketchTextDoubleTap(first, tap(270, 90))).toBe(false);
  expect(isSketchTextDoubleTap(first, tap(650))).toBe(false);
});

it('允许触摸抖动，但拖动和长按不计入双点', () => {
  const press = point(100, 50, 'touch');
  expect(isSketchTextTap(press, point(150, 56, 'touch'))).toBe(true);
  expect(passedSketchDragThreshold(press, point(150, 63, 'touch'))).toBe(true);
  expect(isSketchTextTap(press, point(150, 63, 'touch'))).toBe(false);
  expect(isSketchTextTap(press, point(650, 50, 'touch'))).toBe(false);
  expect(
    isSketchTextDoubleTap(tap(150, 53, '文字甲', 'touch'), tap(320, 67, '文字甲', 'touch')),
  ).toBe(true);
  expect(isSketchTextDoubleTap(tap(150), tap(320, 50, '文字甲', 'touch'))).toBe(false);
});
