// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import BottomSheet from './BottomSheet.svelte';

it('组件独立挂载时显式禁选标题与控制区，不给正文和输入区添加禁选', async () => {
  const target = document.createElement('div');
  document.body.append(target);
  const close = vi.fn();
  const component = mount(BottomSheet, {
    target,
    props: {
      isOpen: true,
      label: '工作目录',
      onClose: close,
      children: createRawSnippet(() => ({
        render: () =>
          '<article><p class="selectable-content">可读正文</p><input aria-label="目录" /></article>',
      })),
    },
  });
  flushSync();
  try {
    const dialog = document.querySelector('[role="dialog"]')!;
    const title = dialog.querySelector('h2')!;
    expect(title.closest('.app-ui-shell')).toBeNull();
    expect(title.classList.contains('select-none')).toBe(true);
    expect(title.parentElement!.classList.contains('select-none')).toBe(true);
    const closeButton = title.parentElement!.querySelector('button')!;
    expect(closeButton.classList.contains('select-none')).toBe(true);
    expect(dialog.querySelector('article')!.closest('.select-none')).toBeNull();
    expect(dialog.querySelector('input')!.closest('.select-none')).toBeNull();
    expect(dialog.querySelector('.selectable-content')).not.toBeNull();
    closeButton.click();
    expect(close).toHaveBeenCalledOnce();
  } finally {
    await unmount(component);
    target.remove();
  }
});

it('内容区下拉关闭后，从最后跟手位置退场，不提前卸载面板或回调退场完成', async () => {
  const target = document.createElement('div');
  document.body.append(target);
  const open = fromStore(writable(true));
  const afterClose = vi.fn();
  const finished = Promise.withResolvers<void>();
  const animate = vi.fn(() => ({ finished: finished.promise, cancel: vi.fn() }));
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
  Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate });
  const media = vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);
  const component = mount(BottomSheet, {
    target,
    props: {
      get isOpen() { return open.current; },
      label: '选择模型',
      onClose: () => { open.current = false; },
      onAfterClose: afterClose,
      children: createRawSnippet(() => ({ render: () => '<div data-test-sheet-content></div>' })),
    },
  });
  flushSync();
  try {
    const content = document.querySelector<HTMLElement>('[data-test-sheet-content]')!;
    const panel = content.closest<HTMLElement>('[role="group"]')!;
    vi.spyOn(panel, 'offsetHeight', 'get').mockReturnValue(600);
    function touch(type: 'start' | 'move' | 'end', y: number) {
      const point = { identifier: 1, clientX: 80, clientY: y } as Touch;
      flushSync(() => content.dispatchEvent(new TouchEvent(`touch${type}`, {
        bubbles: true, cancelable: true, touches: type === 'end' ? [] : [point], changedTouches: [point],
      })));
    }
    touch('start', 300);
    touch('move', 312);
    touch('move', 405);
    expect(panel.style.translate).toBe('0 93px');
    touch('end', 420);
    await vi.waitFor(() => expect(animate).toHaveBeenCalledTimes(2));
    expect(open.current).toBe(false);
    expect(panel.isConnected).toBe(true);
    expect(afterClose).not.toHaveBeenCalled();
    expect(animate).toHaveBeenNthCalledWith(1, [
      { translate: '0 93px' },
      { translate: '0 616px' },
    ], expect.objectContaining({ easing: expect.stringMatching(/^cubic-bezier/) }));
    finished.resolve();
    await vi.waitFor(() => {
      expect(panel.isConnected).toBe(false);
      expect(afterClose).toHaveBeenCalledOnce();
    });
    expect(animate).toHaveBeenCalledTimes(2);
  } finally {
    await unmount(component);
    target.remove();
    media.mockRestore();
    if (original) Object.defineProperty(HTMLElement.prototype, 'animate', original);
    else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  }
});
