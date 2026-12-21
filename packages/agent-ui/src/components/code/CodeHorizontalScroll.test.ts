// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import FileChangeDiffViewer from '../agent-events/FileChangeDiffViewer.svelte';
import MarkdownCodeBlock from '../markdown/MarkdownCodeBlock.svelte';

it.each(['pending', 'completed', 'diff'] as const)(
  '点击溢出的代码显示可拖动横向滚动条，不改变阅读位置：%s',
  async (kind) => {
    const callbacks: (() => void)[] = [];
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { callbacks.push(callback); }
      observe() {}
      disconnect() {}
    });
    const target = document.body.appendChild(document.createElement('div'));
    const code = 'const next = sequence[sequence.length - 1] + sequence[sequence.length - 2];';
    const view = kind === 'diff'
      ? mount(FileChangeDiffViewer, {
          target,
          props: { changes: [{ path: 'example.js', kind: { type: 'add' }, diff: code }] },
        })
      : mount(MarkdownCodeBlock, {
          target,
          props: {
            block: {
              id: 'example', renderKey: 'example:0', status: kind,
              node: { type: 'code', lang: 'js', value: code },
              startOffset: 0, endOffset: code.length, rawText: code,
            },
          },
        });
    try {
      flushSync();
      const area = target.querySelector<HTMLElement>('.overlay-scrollbar-target')!;
      const thumb = target.querySelector('[role="scrollbar"][aria-orientation="horizontal"]')!;
      expect(thumb.getAttribute('aria-controls')).toBe(area.id);
      Object.defineProperties(area, { clientWidth: { value: 328 }, scrollWidth: { value: 412 } });
      area.scrollLeft = 24;
      flushSync(() => callbacks.forEach((refresh) => refresh()));
      expect(thumb.parentElement!.classList.contains('is-visible')).toBe(false);
      flushSync(() => area.querySelector<HTMLElement>('*')!.click());
      expect(thumb.parentElement!.classList.contains('is-visible')).toBe(true);
      expect(area.scrollLeft).toBe(24);
    } finally {
      await unmount(view);
      target.remove();
      vi.unstubAllGlobals();
    }
  },
);
