// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createBackSwipeMotion } from './backSwipeMotion';

function mountLayers() {
  const stack = document.createElement('div');
  const front = document.createElement('div');
  const mask = document.createElement('div');
  const page = document.createElement('div');
  front.dataset.backSwipeLayer = 'front';
  mask.dataset.backSwipeLayer = 'back';
  page.dataset.backSwipeContent = '';
  mask.append(page);
  stack.append(mask, front);
  const frames: FrameRequestCallback[] = [];
  const request = vi.fn((frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal('requestAnimationFrame', request);
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const nextFrame = () => frames.shift()!(performance.now());
  return { stack, front, mask, page, request, nextFrame };
}

afterEach(() => vi.unstubAllGlobals());

it('首帧挂载完直接写入，后续每帧只使用最新位置', async () => {
  const { stack, front, mask, page, request, nextFrame } = mountLayers();
  const { promise, resolve } = Promise.withResolvers<void>();
  const motion = createBackSwipeMotion(stack, 400, promise);
  motion.move(40);
  expect(front.style.translate).toBe('');
  resolve();
  await promise;
  expect(front.style.translate).toBe('40px 0');
  expect(request).not.toHaveBeenCalled();
  motion.move(80);
  motion.move(120);
  expect(request).toHaveBeenCalledOnce();
  nextFrame();
  expect(front.style.translate).toBe('120px 0');
  expect(mask.style.translate).toBe('-280px 0');
  expect(page.style.translate).toBe('280px 0');
  motion.dispose();
  expect(front.style.translate).toBe('');
});

it('回弹等所有图层实际结束再交接，不提前拆掉还可见的预览', async () => {
  const { stack, front, mask, page, nextFrame } = mountLayers();
  const finish = [front, mask, page].map((node) => {
    let resolve!: () => void;
    const finished = new Promise<void>((done) => { resolve = done; });
    node.animate = vi.fn(() => ({ finished, cancel: vi.fn() }) as unknown as Animation);
    return resolve;
  });
  const mounted = Promise.resolve();
  const motion = createBackSwipeMotion(stack, 400, mounted);
  const done = vi.fn();
  motion.move(120);
  await mounted;
  motion.settle(false, done);
  nextFrame();
  expect(front.animate).toHaveBeenCalledWith(
    [{ translate: '120px 0' }, { translate: '0px 0' }], expect.anything(),
  );
  finish[0]();
  finish[1]();
  await Promise.resolve();
  expect(done).not.toHaveBeenCalled();
  finish[2]();
  await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
  motion.dispose();
});

it('预览在挂载前已取消，不补写首帧', async () => {
  const { stack, front, request } = mountLayers();
  const { promise, resolve } = Promise.withResolvers<void>();
  const motion = createBackSwipeMotion(stack, 400, promise);
  motion.move(40);
  motion.dispose();
  resolve();
  await promise;
  expect(front.style.translate).toBe('');
  expect(request).not.toHaveBeenCalled();
});
