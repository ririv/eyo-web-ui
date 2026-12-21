// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import HorizontalOverlayScrollArea from './HorizontalOverlayScrollArea.svelte';

it.each([
  { mode: 'indicator', fadeEdges: false, revealOnClick: true },
  { mode: 'interactive', fadeEdges: true, revealOnClick: true },
  { mode: 'indicator', fadeEdges: true, revealOnClick: false },
  { mode: 'interactive', fadeEdges: false, revealOnClick: false },
] as const)('边缘渐隐和点击提示独立组合：%o', async (options) => {
  vi.useFakeTimers();
  const callbacks: (() => void)[] = [];
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { callbacks.push(callback); }
    observe() {}
    disconnect() {}
  });
  const host = document.body.appendChild(document.createElement('div'));
  const view = mount(HorizontalOverlayScrollArea, {
    target: host,
    props: {
      ...options, label: '滚动位置',
      children: createRawSnippet(() => ({ render: () => '<span>内容</span>' })),
    },
  });
  try {
    flushSync();
    const area = host.querySelector<HTMLElement>('.overlay-scrollbar-target')!;
    const track = host.querySelector('.overlay-scrollbar-track')!;
    // jsdom 不解析渐变蒙版，检查公共渐隐 action 的实际样式写入。
    const writeStyle = vi.spyOn(area.style, 'setProperty');
    const click = () => flushSync(() => area.querySelector('span')!.click());
    const visible = () => track.classList.contains('is-visible');
    let width = 100;
    Object.defineProperties(area, { clientWidth: { value: 100 }, scrollWidth: { get: () => width } });
    const layout = () => flushSync(() => callbacks.forEach((refresh) => refresh()));
    layout();
    click();
    expect(visible()).toBe(false);
    width = 300;
    layout();
    expect(writeStyle.mock.calls.some(([key, value]) =>
      key === '-webkit-mask-image' && value?.startsWith('linear-gradient(to right'),
    )).toBe(options.fadeEdges);
    expect(visible()).toBe(false);
    click();
    expect(visible()).toBe(options.revealOnClick);
    expect(area.scrollLeft).toBe(0);
    expect(!!track.querySelector('[role="scrollbar"]')).toBe(options.mode === 'interactive');
    flushSync(() => vi.advanceTimersByTime(700));
    click();
    flushSync(() => vi.advanceTimersByTime(500));
    expect(visible()).toBe(options.revealOnClick);
    flushSync(() => vi.advanceTimersByTime(500));
    expect(visible()).toBe(false);
  } finally {
    await unmount(view);
    host.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
