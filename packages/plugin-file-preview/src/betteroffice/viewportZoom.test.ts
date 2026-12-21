// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { officeZoom, scaledScrollPoint, viewportZoom } from './viewportZoom';

describe('Office 预览局部缩放', () => {
  it('保持表格缩放中心，并限制最小和最大倍率', () => {
    const p = { x: 100, y: 120 };
    expect(scaledScrollPoint({ x: 20, y: 30 }, 2, p, p)).toEqual({ x: 140, y: 180 });
    expect([officeZoom(0.5), officeZoom(1.5), officeZoom(8)]).toEqual([0.75, 1.5, 4]);
  });

  it('单指不拦截滚动，双指更新比例和中心点后结束缩放', () => {
    const node = document.createElement('div');
    const apply = vi.fn();
    const active = vi.fn();
    const cleanup = viewportZoom(node, { zoom: () => 1, apply, active });
    function touch(type: string, ...xs: number[]) {
      const event = new Event(type, { cancelable: true });
      const points = xs.map((clientX) => ({ clientX, clientY: 100 }));
      Object.defineProperty(event, 'touches', { value: { length: points.length, item: (index: number) => points[index] } });
      node.dispatchEvent(event);
      return event.defaultPrevented;
    }
    try {
      expect(touch('touchstart', 100)).toBe(false);
      expect(touch('touchmove', 110)).toBe(false);
      expect(touch('touchstart', 100, 150)).toBe(true);
      expect(touch('touchmove', 90, 190)).toBe(true);
      touch('touchend', 90);
      expect(apply).toHaveBeenCalledWith({ factor: 2, from: { x: 125, y: 100 }, to: { x: 140, y: 100 } });
      expect(active.mock.calls).toEqual([[true], [false]]);
    } finally {
      cleanup.destroy();
    }
  });
});
