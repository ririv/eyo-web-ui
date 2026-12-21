// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createViewportHeaderAnchor, type ViewportHeaderAnchorUpdate } from './agentViewportHeaderAnchor';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it('流式渲染期间同一个标题栏位置不撤销；真正换会话或离开时才清除', () => {
  const pending = new Map<number, FrameRequestCallback>();
  const observers: (() => void)[] = [];
  let nextFrame = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    pending.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => pending.delete(id));
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { observers.push(callback); }
    observe() {}
    disconnect() {}
  });
  function flushFrame() {
    const callbacks = [...pending.values()];
    pending.clear();
    for (const callback of callbacks) callback(0);
  }

  const button = document.createElement('button');
  document.body.append(button);
  let left = 250;
  vi.spyOn(button, 'getBoundingClientRect').mockImplementation(() => new DOMRect(left, 40, 48, 40));
  const updates: ViewportHeaderAnchorUpdate[] = [];
  const anchor = createViewportHeaderAnchor(18, (update) => updates.push(update))(button, 'a');
  flushFrame();
  for (let index = 0; index < 20; index++) {
    anchor.update('a');
    observers[0]();
    flushFrame();
  }
  expect(observers).toHaveLength(1);
  expect(updates.map(({ action, threadId }) => [action, threadId])).toEqual([['place', 'a']]);

  left = 220;
  observers[0]();
  flushFrame();
  expect(updates.at(-1)).toMatchObject({ action: 'place', threadId: 'a', rect: { left: 220 } });

  anchor.update('b');
  flushFrame();
  observers[1]();
  anchor.destroy();
  flushFrame();
  expect(updates.map(({ action, threadId }) => [action, threadId])).toEqual([
    ['place', 'a'], ['place', 'a'], ['clear', 'a'], ['place', 'b'], ['clear', 'b'],
  ]);
});
