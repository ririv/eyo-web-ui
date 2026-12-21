import { expect, it } from 'vitest';
import { placeFloatingSurface } from './floatingSurfacePlacement';

const frame = { top: 48, bottom: 788, left: 12, right: 378 };

it('锚点靠上时向下开，贴边但箭头仍指向锚点', () => {
  expect(placeFloatingSurface(frame, { top: 90, bottom: 110, left: 45, right: 95 })).toMatchObject({
    side: 'below', left: 0, edge: 72, arrow: 58,
  });
});

it('锚点靠下时向上开，浮层高度不超过可见空间', () => {
  const placement = placeFloatingSurface(frame, { top: 630, bottom: 650, left: 250, right: 300 });
  expect(placement).toMatchObject({ side: 'above', edge: 168, maxHeight: 500 });
  expect(placement!.left + placement!.width).toBeLessThanOrEqual(frame.right - frame.left);
});

it('锚点滚出可见内容区时不再呈现小窗', () => {
  expect(placeFloatingSurface(frame, { top: 0, bottom: 25, left: 40, right: 60 })).toBeNull();
});
