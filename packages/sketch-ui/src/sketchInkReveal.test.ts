import { afterEach, expect, it, vi } from 'vitest';
import { createSketchInkReveal } from './sketchInkReveal';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function clock() {
  vi.spyOn(performance, 'now').mockReturnValue(10);
  let callback: FrameRequestCallback;
  const cancel = vi.fn();
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    callback = next;
    return 42;
  });
  vi.stubGlobal('cancelAnimationFrame', cancel);
  return { drawFrame: (at: number) => callback(at), cancel };
}

it('恢复的笔迹从隐到显，并在最后一帧完全显示', () => {
  const frames = clock();
  const redraw = vi.fn();
  const opacity = vi.fn();
  const reveal = createSketchInkReveal(redraw);
  reveal.start([opacity]);
  expect(opacity).toHaveBeenLastCalledWith(0);
  frames.drawFrame(95);
  expect(opacity).toHaveBeenLastCalledWith(0.75);
  frames.drawFrame(180);
  expect(opacity).toHaveBeenLastCalledWith(1);
  expect(redraw).toHaveBeenCalledTimes(2);
});

it('导出或切换历史时可以立即结束动画，让笔迹完整显示', () => {
  const frames = clock();
  const opacity = vi.fn();
  const reveal = createSketchInkReveal(vi.fn());
  reveal.start([opacity]);
  reveal.finish();
  expect(frames.cancel).toHaveBeenCalledWith(42);
  expect(opacity).toHaveBeenLastCalledWith(1);
});
