import { describe, expect, it } from 'vitest';
import { Line } from 'konva/lib/shapes/Line';
import { Path } from 'konva/lib/shapes/Path';
import type { Point, SketchShape } from './sketchDocument';
import { sketchMarkNode } from './sketchMarkNode';

describe('预览与导出图形', () => {
  const from: Point = [105, 70, 0.5];
  const to: Point = [25, 10, 0.5];
  const draw = (type: SketchShape) =>
    sketchMarkNode({ type, id: 'mark', color: '#9333EA', from, to }, true);

  it.each([
    ['ellipse', { x: 65, y: 40, radiusX: 40, radiusY: 30 }],
    ['triangle', { x: 25, y: 10, closed: true, points: [40, 0, 80, 60, 0, 60] }],
    ['diamond', { x: 25, y: 10, closed: true, points: [40, 0, 80, 30, 40, 60, 0, 30] }],
  ] as const)('反向拖动仍绘制正确的 %s', (type, geometry) => {
    expect(draw(type).getAttrs()).toMatchObject({ ...geometry, stroke: '#9333EA' });
  });

  it('双向箭头保留拖动顺序并从起点再画一侧箭头', () => {
    expect(draw('doubleArrow').getAttrs()).toMatchObject({
      points: [105, 70, 25, 10],
      pointerAtBeginning: true,
    });
    expect(draw('arrow').getAttrs()).toMatchObject({ pointerAtBeginning: false });
  });
  it('星形闭合为十个顶点，爱心保留闭合曲线', () => {
    const star = draw('star');
    const heart = draw('heart');
    if (!(star instanceof Line) || !(heart instanceof Path)) throw new Error('未生成对应图形');
    expect(star.closed()).toBe(true);
    expect(star.points()).toHaveLength(20);
    expect(heart.data()).toMatch(/^M .+ C .+ Z$/);
  });
});
