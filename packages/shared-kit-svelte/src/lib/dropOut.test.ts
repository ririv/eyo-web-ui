// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { dropOut } from './dropOut';

function createCardSurface() {
  const node = document.createElement('div');
  const measure = vi
    .spyOn(node, 'getBoundingClientRect')
    .mockReturnValue(DOMRect.fromRect({ width: 320, height: 200 }));
  return { node, measure };
}

it('从原位开始，向一侧倾斜并加速落出，不修改透明度或定位', () => {
  const { node } = createCardSurface();
  const animation = dropOut(node);
  const css = (progress: number) => animation.css?.(1 - progress, progress) ?? '';
  expect(animation.duration).toBe(260);
  expect(css(0)).toBe('transform: translate3d(0px, 0px, 0) rotate(0deg);');
  expect(css(0.5)).toContain('rotate(6.75deg)');
  expect(css(1)).toMatch(/translate3d\(20px, 25\d\.\d+px, 0\) rotate\(9deg\)/);
  expect(css(1)).not.toMatch(/opacity|position/);
});

it('支持反向倾斜，并保持相同的下落距离', () => {
  const { node } = createCardSurface();
  const right = dropOut(node);
  const left = dropOut(node, { sidewaysPx: -20, tiltDegrees: -9, durationMs: 200 });
  expect(left.duration).toBe(200);
  expect(left.css?.(0, 1)).toBe(
    right.css?.(0, 1)?.replace('20px,', '-20px,').replace('rotate(9deg)', 'rotate(-9deg)'),
  );
});

it('时长为零时不测量节点或生成样式', () => {
  const { node, measure } = createCardSurface();
  expect(dropOut(node, { durationMs: 0 })).toEqual({ duration: 0 });
  expect(measure).not.toHaveBeenCalled();
});
