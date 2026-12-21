import { expect, it } from 'vitest';
import { visitSketchEraserHits, type EraserPoint } from './sketchEraserSweep';

function hits(
  from: EraserPoint,
  to: EraserPoint,
  diameter: number,
  dots: readonly { x: number; y: number; key: number; alpha?: number }[],
  pixelRatio = 1,
) {
  const keys: number[] = [];
  visitSketchEraserHits(
    { width: 64, height: 64, pixelRatio },
    {
      getImageData(left, top, width, height) {
        expect(left).toBeGreaterThanOrEqual(0);
        expect(top).toBeGreaterThanOrEqual(0);
        const data = new Uint8ClampedArray(width * height * 4);
        for (const { x, y, key, alpha = 255 } of dots) {
          if (x < left || x >= left + width || y < top || y >= top + height) continue;
          const index = ((y - top) * width + x - left) * 4;
          data.set([key >> 16, (key >> 8) & 255, key & 255, alpha], index);
        }
        return { data, width, height, colorSpace: 'srgb' };
      },
    },
    from,
    to,
    diameter,
    (key) => keys.push(key),
  );
  return keys;
}

it('大橡皮命中圆内的另一笔，不擦除正方形四角', () => {
  const center = { x: 12, y: 12 };
  const ink = [
    { x: 12, y: 12, key: 1 },
    { x: 18, y: 12, key: 2 },
    { x: 19, y: 19, key: 3 },
  ];
  expect(hits(center, center, 8, ink)).toEqual([1]);
  expect(hits(center, center, 16, ink)).toEqual([1, 2]);
});

it('两次采样相距较远时也覆盖中间的笔迹，同一对象只命中一次', () => {
  expect(
    hits({ x: 1, y: 4 }, { x: 53, y: 4 }, 6, [
      { x: 14, y: 4, key: 0x123456 },
      { x: 15, y: 4, key: 0x123456 },
      { x: 25, y: 6, key: 0xabcdef },
      { x: 45, y: 7, key: 4 },
      { x: 52, y: 4, key: 5, alpha: 96 },
    ]),
  ).toEqual([0x123456, 0xabcdef]);
});

it('高密屏的作用范围仍以 CSS 像素计，且不会读到画布外', () => {
  const center = { x: 1, y: 1 };
  expect(
    hits(
      center,
      center,
      8,
      [
        { x: 8, y: 2, key: 1 },
        { x: 10, y: 2, key: 2 },
      ],
      2,
    ),
  ).toEqual([1]);
});
