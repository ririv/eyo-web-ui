// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import AppTabs from './AppTabs.svelte';

it('首屏挂载不强制测量，布局完成后把滑块放在已选标签下', async () => {
  let afterLayout: (() => void) | undefined;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { afterLayout = callback; }
    observe() {}
    disconnect() {}
  });
  const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(64);
  const left = vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockReturnValue(12);
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(AppTabs, {
    target: host,
    props: {
      value: 'apps',
      options: [{ value: 'apps', label: '插件包' }, { value: 'skills', label: '技能' }],
      onChange: vi.fn(),
    },
  });
  try {
    flushSync();
    expect(width).not.toHaveBeenCalled();
    expect(host.querySelector('[aria-selected="true"]')?.textContent?.trim()).toBe('插件包');
    expect(host.querySelector('[data-selection-indicator]')).toBeNull();

    flushSync(() => afterLayout?.());
    const indicator = host.querySelector<HTMLElement>('[data-selection-indicator]');
    expect(indicator?.style.width).toBe('64px');
    expect(indicator?.style.transform).toBe('translateX(12px)');
  } finally {
    await unmount(component);
    host.remove();
    width.mockRestore();
    left.mockRestore();
    vi.unstubAllGlobals();
  }
});
