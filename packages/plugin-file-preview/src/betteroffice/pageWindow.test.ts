import { describe, expect, it } from 'vitest';
import { pageAt, pageLayout, pageWindow, pageZoomScroll } from './pageWindow';

describe('连续页预览', () => {
  it('放大和移动双指时，在混合页宽的文档里保持手势中心下方的内容', () => {
    const sizes = [{ width: 600, height: 800 }, { width: 800, height: 600 }];
    const before = pageLayout(sizes, 400, 1);
    const after = pageLayout(sizes, 400, 2);
    const scroll = { x: 0, y: before.pages[1]!.top };
    const next = pageZoomScroll(before, after, scroll, { x: 150, y: 50 }, { x: 140, y: 60 });
    expect(next.x).toBe(160);
    expect(next.y).toBeCloseTo(after.pages[1]!.top + 40);
  });

  it('按每页真实宽高保留不同方向的页位置', () => {
    const { pages, height } = pageLayout([{ width: 600, height: 800 }, { width: 800, height: 600 }], 400, 1);
    expect(pages.map((page) => page.width)).toEqual([400, 400]);
    expect(pages[1]?.top).toBeCloseTo(12 + 800 * (400 / 600) + 1);
    expect(height).toBeCloseTo((pages[1]?.top ?? 0) + 300 + 12);
    expect(pageAt(pages, 200)).toBe(0);
    expect(pageAt(pages, 600)).toBe(1);
  });

  it('页间只留一像素分隔线，缩放不拉宽接缝', () => {
    const size = { width: 600, height: 800 };
    for (const zoom of [1, 2.5]) {
      const { pages, height } = pageLayout([size, size], 400, zoom);
      const [first, second] = pages as [typeof pages[number], typeof pages[number]];
      expect(second.top - first.top - first.height).toBeCloseTo(1);
      expect(height - second.top - second.height).toBeCloseTo(12);
    }
  });

  it('优先可见页，只保留前后各两页', () => {
    const { pages } = pageLayout(Array.from({ length: 20 }, () => ({ width: 600, height: 800 })), 400, 1);
    const { slots, priority } = pageWindow(pages, 8, 9);
    expect(slots.map((page) => page.index)).toEqual([6, 7, 8, 9, 10, 11]);
    expect(priority.map((page) => page.index)).toEqual([8, 9, 10, 7, 11, 6]);
    expect(pageWindow(pages, 0, 0).slots.map((page) => page.index)).toEqual([0, 1, 2]);
    expect(pageWindow(pages, 19, 19).slots.map((page) => page.index)).toEqual([17, 18, 19]);
  });
});
