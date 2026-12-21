// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { observeComposerAccessoryMotion } from './composerAccessoryMotion';

let resize: ResizeObserverCallback;
const disconnect = vi.fn();
const observe = vi.fn();

beforeEach(() => {
  observe.mockClear();
  disconnect.mockClear();
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { resize = callback; }
    observe(target: Element, options?: ResizeObserverOptions) { observe(target, options); }
    disconnect() { disconnect(); }
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function fixture(isSuppressed = () => false) {
  const content = document.createElement('div');
  const viewport = document.createElement('div');
  const cancel = vi.fn();
  const animate = vi.fn(() => ({ cancel, onfinish: null }));
  Object.defineProperty(viewport, 'animate', { value: animate });
  const motion = observeComposerAccessoryMotion(content, viewport, isSuppressed);
  return {
    content, viewport, animate, cancel, motion,
    measure(blockSize: number, inlineSize = 375) {
      const boxes = [{ blockSize, inlineSize }];
      resize([{
        target: content,
        contentRect: new DOMRect(0, 0, inlineSize, blockSize),
        contentBoxSize: boxes,
        borderBoxSize: boxes,
        devicePixelContentBoxSize: boxes,
      }], {} as ResizeObserver);
    },
  };
}

it('从当前可见高度接续，收起比增高更短', () => {
  const { animate, cancel, motion, measure, viewport } = fixture();
  measure(32);
  measure(32);
  expect(animate).not.toHaveBeenCalled();
  measure(56);
  expect(animate).toHaveBeenLastCalledWith([{ height: '32px', overflow: 'clip' }, { height: '56px', overflow: 'clip' }], expect.objectContaining({ duration: 150 }));
  vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 375, 44));
  measure(80);
  expect(cancel).toHaveBeenCalledOnce();
  expect(animate).toHaveBeenLastCalledWith([{ height: '44px', overflow: 'clip' }, { height: '80px', overflow: 'clip' }], expect.anything());
  measure(32);
  expect(cancel).toHaveBeenCalledTimes(2);
  expect(animate).toHaveBeenCalledTimes(3);
  expect(animate).toHaveBeenLastCalledWith([{ height: '44px', overflow: 'clip' }, { height: '32px', overflow: 'clip' }], expect.objectContaining({ duration: 120 }));
  motion.destroy();
  expect(disconnect).toHaveBeenCalled();
});

it('总高度未变时不重播；宽度变化与受抑制时同步更新基准', () => {
  let suppressed = false;
  const { animate, motion, measure } = fixture(() => suppressed);
  measure(32);
  measure(56, 320);
  suppressed = true;
  measure(80, 320);
  expect(animate).not.toHaveBeenCalled();
  suppressed = false;
  measure(300, 320);
  measure(300, 320);
  expect(animate).toHaveBeenCalledExactlyOnceWith([{ height: '80px', overflow: 'clip' }, { height: '300px', overflow: 'clip' }], expect.anything());
  motion.destroy();
});

it('观察附加内容本身，不观察其动画容器', () => {
  const { content, motion } = fixture();
  expect(observe).toHaveBeenCalledOnce();
  expect(observe.mock.calls[0]?.[0]).toBe(content);
  motion.destroy();
});
