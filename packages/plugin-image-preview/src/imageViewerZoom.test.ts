import { expect, it } from 'vitest';
import { imageZoomTransform, thumbnailPose } from './imageViewerZoom.js';
it('用实际缩略图位置和比例，而不是以视口中心为起点', () => {
  const source = thumbnailPose(
    { left: 24, top: 100, width: 120, height: 80 },
    { left: 100, top: 200, width: 480, height: 320 },
  );
  expect(source).toEqual({ x: -256, y: -220, scaleX: 0.25, scaleY: 0.25, rotation: 0 });

  const viewer = { x: 20, y: 10, scaleX: 2, scaleY: 2, rotation: 90 };
  expect(imageZoomTransform(source, viewer, 0)).toBe(
    'translate3d(-256px, -220px, 0) rotate(0deg) scale(0.25, 0.25)',
  );
  expect(imageZoomTransform(source, viewer, 0.5)).toBe(
    'translate3d(-118px, -105px, 0) rotate(45deg) scale(1.125, 1.125)',
  );
  expect(imageZoomTransform(source, viewer, 1)).toBe(
    'translate3d(20px, 10px, 0) rotate(90deg) scale(2, 2)',
  );
});
