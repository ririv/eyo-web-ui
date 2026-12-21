// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, tick, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { expect, it, vi } from 'vitest';
import { ACTION_MENU_VIEWPORT } from '../../lib/actionMenuViewport';
import Popover from './Popover.svelte';

it('重新指定菜单锚点只更新位置，不改变浮层挂载目标', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const first = host.appendChild(document.createElement('button'));
  const second = host.appendChild(document.createElement('button'));
  vi.spyOn(first, 'getBoundingClientRect').mockReturnValue(new DOMRect(24, 60, 160, 30));
  vi.spyOn(second, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 120, 180, 30));
  const anchor = fromStore(writable(first));
  const component = mount(Popover, {
    target: host,
    props: {
      isOpen: true,
      side: 'bottom',
      align: 'start',
      get portalAnchor() {
        return anchor.current;
      },
      children: createRawSnippet(() => ({
        render: () => '<span data-test-popover>会话选项</span>',
      })),
    },
  });

  try {
    await tick();
    const menu = document.querySelector('[data-test-popover]')!.parentElement!;
    expect(menu.parentElement).toBe(document.body);
    await vi.waitFor(() => expect(menu.style.top).toBe('98px'));

    flushSync(() => {
      anchor.current = first;
    });
    await tick();
    expect(menu.parentElement).toBe(document.body);

    flushSync(() => {
      anchor.current = second;
    });
    await tick();
    expect(menu.parentElement).toBe(document.body);
    await vi.waitFor(() => expect(menu.style.top).toBe('158px'));
    expect(menu.style.left).toBe('40px');
    expect(document.querySelectorAll('[data-test-popover]')).toHaveLength(1);
  } finally {
    await unmount(component);
    host.remove();
  }
  expect(document.querySelector('[data-test-popover]')).toBeNull();
});

it('已弹出的居中浮层不随触发器变宽而移动', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  let anchorRect = new DOMRect(100, 400, 80, 32);
  vi.spyOn(host, 'getBoundingClientRect').mockImplementation(() => anchorRect);
  const offsetParent = vi
    .spyOn(HTMLElement.prototype, 'offsetParent', 'get')
    .mockImplementation(() => host);
  let notifyResize: (() => void) | undefined;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        notifyResize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  const component = mount(Popover, {
    target: host,
    props: {
      isOpen: true,
      side: 'top',
      align: 'center',
      children: createRawSnippet(() => ({
        render: () => '<span data-test-popover>思考强度</span>',
      })),
    },
  });

  try {
    await tick();
    const menu = document.querySelector('[data-test-popover]')!.parentElement!;
    expect(menu.style.marginLeft).toBe('');

    // 调档后按钮文字变长，右侧变宽 40px，中心右移 20px。
    anchorRect = new DOMRect(100, 400, 120, 32);
    notifyResize?.();
    flushSync();
    expect(menu.style.marginLeft).toBe('-20px');
  } finally {
    await unmount(component);
    host.remove();
    offsetParent.mockRestore();
    vi.unstubAllGlobals();
  }
});

it('滚动浮层按锚点到可见视口的距离限高，并随可见区域更新', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  let rect = new DOMRect(280, 346, 100, 28);
  let geometry = { top: 0, height: 772 };
  let updateViewport: () => void = () => {};
  const unsubscribe = vi.fn();
  vi.spyOn(host, 'getBoundingClientRect').mockImplementation(() => rect);
  const offsetParent = vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get')
    .mockReturnValue(host);
  const component = mount(Popover, {
    target: host,
    context: new Map([[ACTION_MENU_VIEWPORT, {
      read: () => geometry,
      subscribe(listener: () => void) {
        updateViewport = listener;
        return unsubscribe;
      },
    }]]),
    props: {
      isOpen: true,
      side: 'top',
      fitScrollArea: true,
      children: createRawSnippet(() => ({
        render: () => '<span data-test-popover>模型</span>',
      })),
    },
  });
  try {
    await tick();
    const menu = host.querySelector('[data-test-popover]')!.parentElement!;
    const limit = () => menu.style.getPropertyValue('--popover-available-height');
    expect(limit()).toBe('328px');
    expect(menu.classList.contains('bottom-full')).toBe(true);

    geometry = { top: 60, height: 460 };
    updateViewport();
    await vi.waitFor(() => expect(limit()).toBe('268px'));

    rect = new DOMRect(280, 78, 100, 28);
    updateViewport();
    await vi.waitFor(() => expect(limit()).toBe('396px'));
    expect(menu.classList.contains('top-full')).toBe(true);
  } finally {
    await unmount(component);
    host.remove();
    offsetParent.mockRestore();
  }
  expect(unsubscribe).toHaveBeenCalledOnce();
});
