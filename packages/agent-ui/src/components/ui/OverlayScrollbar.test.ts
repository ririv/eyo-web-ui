// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import OverlayScrollbar from './OverlayScrollbar.svelte';

it('键盘操作共用正文与内层的滚动范围，不跳过停靠内容', async () => {
  let afterLayout: (() => void) | undefined;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { afterLayout = callback; }
    observe() {}
    disconnect() {}
  });
  const host = document.body.appendChild(document.createElement('div'));
  const container = host.appendChild(document.createElement('div'));
  const area = container.appendChild(document.createElement('div'));
  area.dataset.nestedScroll = '';
  Object.defineProperties(container, { clientHeight: { value: 100 }, scrollHeight: { value: 1000 } });
  Object.defineProperties(area, { clientHeight: { value: 80 }, scrollHeight: { value: 280 } });
  container.getBoundingClientRect = () => ({ top: 0, bottom: 100 }) as DOMRect;
  area.getBoundingClientRect = () => ({
    top: 300 - container.scrollTop, bottom: 380 - container.scrollTop,
  }) as DOMRect;
  container.scrollTop = 300;
  const component = mount(OverlayScrollbar, {
    target: host,
    props: { container, controls: 'messages', label: '滚动条', nestedSelector: '[data-nested-scroll]' },
  });
  try {
    await tick();
    flushSync(() => afterLayout?.());
    const thumb = host.querySelector('[role="scrollbar"]')!;
    const press = (key: string) => {
      flushSync(() => thumb.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
      return [container.scrollTop, area.scrollTop];
    };
    expect(press('ArrowDown')).toEqual([300, 48]);
    expect(press('PageDown')).toEqual([300, 133]);
    expect(press('End')).toEqual([900, 200]);
    expect(thumb.getAttribute('aria-valuenow')).toBe('100');
    expect(press('Home')).toEqual([0, 0]);
    expect(thumb.getAttribute('aria-valuenow')).toBe('0');
  } finally {
    await unmount(component);
    host.remove();
    vi.unstubAllGlobals();
  }
});

it('首屏不强制读取滚动范围，布局后的首次观察通知会初始化滚动条', async () => {
  let afterLayout: (() => void) | undefined;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { afterLayout = callback; }
    observe() {}
    disconnect() {}
  });
  const container = document.createElement('div');
  const readScrollHeight = vi.spyOn(container, 'scrollHeight', 'get').mockReturnValue(1000);
  const readViewportHeight = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
  container.scrollTop = 400;
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(OverlayScrollbar, {
    target: host,
    props: { container, controls: 'test-scroll-area', label: '滚动条' },
  });
  try {
    await tick();
    expect(readScrollHeight).not.toHaveBeenCalled();
    flushSync(() => afterLayout?.());
    const thumb = host.querySelector<HTMLElement>('[role="scrollbar"]');
    expect(thumb?.style.height).toBe('40px');
    expect(thumb?.getAttribute('aria-valuenow')).toBe('50');
    expect(thumb?.tabIndex).toBe(0);
  } finally {
    await unmount(component);
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

it('按住滑块先接管滚动，再以停止后的偏移为拖动起点；取消时恢复原样式', async () => {
  let afterLayout: (() => void) | undefined;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { afterLayout = callback; }
    observe() {}
    disconnect() {}
  });
  const container = document.createElement('div');
  container.style.setProperty('overflow-y', 'scroll', 'important');
  container.scrollTop = 400;
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
  vi.spyOn(container, 'scrollHeight', 'get').mockReturnValue(1000);
  vi.spyOn(container, 'offsetHeight', 'get').mockImplementation(() => {
    expect(container.style.overflowY).toBe('hidden');
    container.scrollTop = 410;
    return 200;
  });
  const host = document.body.appendChild(document.createElement('div'));
  const onDragStart = vi.fn();
  const onDragEnd = vi.fn();
  const component = mount(OverlayScrollbar, {
    target: host,
    props: { container, controls: 'test-scroll-area', label: '滚动条', onDragStart, onDragEnd },
  });
  function pointer(target: EventTarget, type: string, y: number, pointerId: number) {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY: y });
    Object.defineProperty(event, 'pointerId', { value: pointerId });
    flushSync(() => target.dispatchEvent(event));
  }
  try {
    await tick();
    flushSync(() => afterLayout?.());
    const thumb = host.querySelector('[role="scrollbar"]')!;
    pointer(thumb, 'pointerdown', 100, 1);
    expect(onDragStart).toHaveBeenCalledOnce();
    expect(container.style.overflowY).toBe('hidden');
    pointer(window, 'pointermove', 120, 2);
    expect(container.scrollTop).toBe(410);
    pointer(window, 'pointermove', 120, 1);
    expect(container.scrollTop).toBe(510);
    pointer(window, 'pointercancel', 120, 1);
    expect(container.style.overflowY).toBe('scroll');
    expect(container.style.getPropertyPriority('overflow-y')).toBe('important');
    expect(onDragEnd).toHaveBeenCalledOnce();
  } finally {
    await unmount(component);
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
