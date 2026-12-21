// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { revealTaskPanel, TASK_PANEL_TRANSITION_DURATION_MS } from './taskTrackLayout';

it.each([
  { placement: 'top', hidden: '0 0 100% 0', half: '0 0 50% 0', shift: -12 },
  { placement: 'bottom', hidden: '100% 0 0 0', half: '50% 0 0 0', shift: 12 },
] as const)('任务面板从 $placement 边展开，不读取几何或改变正文占位', ({ placement, hidden, half, shift }) => {
  const panel = document.createElement('div');
  const measure = vi.spyOn(panel, 'getBoundingClientRect');
  const { css, duration } = revealTaskPanel(panel, placement === 'top'
    ? { placement, reducedMotion: false, onProgress: vi.fn() }
    : { placement, reducedMotion: false });
  expect(duration).toBe(TASK_PANEL_TRANSITION_DURATION_MS);
  expect(css!(0, 1)).toBe(`clip-path: inset(${hidden}); translate: 0 ${shift}px`);
  expect(css!(0.5, 0.5)).toBe(`clip-path: inset(${half}); translate: 0 ${shift / 2}px`);
  expect(css!(1, 0)).toBe(
    `clip-path: inset(${placement === 'top' ? '0 0 0% 0' : '0% 0 0 0'}); translate: 0 0px`,
  );
  expect(measure).not.toHaveBeenCalled();
});

it('顶部面板把同一转场进度交给布局，反向时从当前进度继续', () => {
  const onProgress = vi.fn();
  const transition = revealTaskPanel(document.createElement('div'), {
    placement: 'top', reducedMotion: false, onProgress,
  });
  for (const progress of [0, 0.25, 0.5, 0.25, 0]) transition.tick!(progress, 1 - progress);
  expect(onProgress.mock.calls).toEqual([[0], [0.25], [0.5], [0.25], [0]]);
});

it('减少动态效果时直接完成任务面板转场', () => {
  expect(revealTaskPanel(document.createElement('div'), {
    placement: 'top', reducedMotion: true, onProgress: vi.fn(),
  }).duration).toBe(0);
});
