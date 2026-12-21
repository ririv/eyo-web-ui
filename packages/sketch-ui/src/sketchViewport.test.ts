import { describe, expect, it } from 'vitest';
import type { Point, Sheet } from './sketchDocument';
import { fitSketchViewport, pointOnViewport, sketchPoint } from './sketchViewport';

describe('全窗口画板', () => {
  it('旧纸面外的上下区域也能绘制，出窗坐标只裁到窗边', () => {
    const size = { width: 360, height: 800 };
    const viewport = fitSketchViewport(size, []);
    const bounds = { left: 0, top: 0, ...size };
    const top = sketchPoint(viewport, bounds, { clientX: -10, clientY: 0, pressure: 0.3 });
    expect(top[1]).toBeLessThan(0);
    expect(pointOnViewport(viewport, top)).toEqual({ x: 0, y: 0 });
    const bottom = sketchPoint(viewport, bounds, { clientX: 360, clientY: 900, pressure: 0.7 });
    expect(bottom[1]).toBeGreaterThan(720);
    expect(pointOnViewport(viewport, bottom)).toEqual({ x: 360, y: 800 });
  });

  it('横竖屏切换时画在边缘的笔迹仍然可见，圆的横纵比例不变', () => {
    const from: Point = [300, -400, 0.5];
    const to: Point = [600, -100, 0.5];
    const sheet = [
      { id: 'near-edge', type: 'ellipse', color: '#2563EB', from, to },
    ] satisfies Sheet;
    const view = fitSketchViewport({ width: 800, height: 360 }, sheet);
    const start = pointOnViewport(view, from),
      end = pointOnViewport(view, to);
    expect(start.y).toBeGreaterThan(0);
    expect(end.x).toBeLessThan(800);
    expect(end.x - start.x).toBeCloseTo(end.y - start.y);
  });
});
