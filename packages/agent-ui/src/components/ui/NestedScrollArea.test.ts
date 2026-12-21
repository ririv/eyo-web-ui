// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import NestedScrollArea from './NestedScrollArea.svelte';

let component: ReturnType<typeof mount> | undefined;
// Svelte 的 bind:clientHeight 共用一个模块级 ResizeObserver，回调要跨用例保留。
const callbacks: ResizeObserverCallback[] = [];

afterEach(async () => {
  if (component) await unmount(component);
  component = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function render(followBottom: boolean) {
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) {
      callbacks.push(callback);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  const target = document.createElement('div');
  target.dataset.agentEventRow = '';
  component = mount(NestedScrollArea, {
    target,
    props: {
      label: 'reasoning',
      followBottom,
      anchor: '[data-agent-event-row]',
      children: createRawSnippet(() => ({ render: () => '<p>step</p>' })),
    },
  });
  flushSync();
  const viewport = target.querySelector<HTMLElement>('.nested-scroll-area')!;
  const content = viewport.firstElementChild as HTMLElement;
  let contentHeight = 100;
  Object.defineProperty(viewport, 'clientHeight', { get: () => 200 });
  Object.defineProperty(viewport, 'scrollHeight', { get: () => Math.max(200, contentHeight) });
  Object.defineProperty(content, 'clientHeight', { get: () => contentHeight });

  return {
    viewport,
    grow(height: number) {
      contentHeight = height;
      const entries = [viewport, content].map((element) => ({ target: element }));
      for (const callback of callbacks) {
        callback(entries as unknown as ResizeObserverEntry[], {} as ResizeObserver);
      }
      flushSync();
    },
  };
}

describe('NestedScrollArea', () => {
  it('keeps streaming reasoning pinned to the latest line', () => {
    const { viewport, grow } = render(true);

    grow(500);
    expect(viewport.dataset.nestedScroll).toBe('');
    expect(viewport.scrollTop).toBe(500);
  });

  it('stops following once the reader scrolls back up', () => {
    const { viewport, grow } = render(true);
    grow(500);

    viewport.scrollTop = 100;
    viewport.dispatchEvent(new Event('scroll'));
    grow(800);
    expect(viewport.scrollTop).toBe(100);
  });

  it('停靠时锚点贴顶，框高扣掉锚点占位', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { top: this.classList.contains('nested-scroll-area') ? 136 : 100 } as DOMRect;
    });
    const { viewport } = render(false);

    expect(viewport.style.getPropertyValue('--nested-scroll-anchor-offset')).toBe('36px');
  });

  it('opens finished reasoning at its beginning', () => {
    const { viewport, grow } = render(false);

    grow(500);
    expect(viewport.scrollTop).toBe(0);
  });
});
