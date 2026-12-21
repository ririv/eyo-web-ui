import { expect, it } from 'vitest';
import { tabContentEnter, tabContentDirection } from './tabContentMotion';

it('新列表按标签顺序轻移，第一帧不闪空白', () => {
  const order = ['apps', 'skills', 'mcp', 'extensions'];
  const forward = tabContentDirection(order, 'apps', 'mcp');
  const backward = tabContentDirection(order, 'mcp', 'skills');

  expect(forward).toBe('forward');
  expect(tabContentEnter(forward, 160).css?.(0, 1)).toContain('opacity: 0.86; transform: translate3d(16px,');
  expect(tabContentEnter(forward, 160).css?.(1, 0)).toContain('opacity: 1; transform: translate3d(0px,');
  expect(backward).toBe('backward');
  expect(tabContentEnter(backward, 160).css?.(0, 1)).toContain('translate3d(-16px,');
});

it('同一个标签与减少动态效果不播放位移', () => {
  expect(tabContentEnter(tabContentDirection(['apps'], 'apps', 'apps'), 160)).toEqual({ duration: 0 });
  expect(tabContentEnter('forward', 0)).toEqual({ duration: 0 });
});
