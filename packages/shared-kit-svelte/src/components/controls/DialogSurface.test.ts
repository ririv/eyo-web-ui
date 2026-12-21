// @vitest-environment jsdom
import { createRawSnippet, mount, tick, unmount } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { expect, it, vi } from 'vitest';
import DialogSurface from './DialogSurface.svelte';

it.each(['standard', 'wide', 'fullscreen'] as const)(
  '弹窗 %s 保持正确的遮罩、焦点和 Escape 行为',
  async (size) => {
    const host = document.body.appendChild(document.createElement('div'));
    const trigger = host.appendChild(document.createElement('button'));
    trigger.focus();
    const onClose = vi.fn();
    const onEscape = vi.fn();
    const fullscreen = size === 'fullscreen';
    const view = mount(DialogSurface, {
      target: host,
      props: {
        isOpen: true,
        title: '手绘',
        closeLabel: '关闭弹窗',
        size,
        heading: fullscreen ? 'screenReaderOnly' : 'visible',
        onClose,
        onEscape: fullscreen ? onEscape : undefined,
        children: createRawSnippet(() => ({
          render: () => '<button data-initial-focus>画笔</button>',
        })),
      },
    });
    try {
      await tick();
      const modal = host.querySelector('[role="dialog"]')!;
      const title = document.getElementById(modal.getAttribute('aria-labelledby')!)!;
      expect(title.textContent).toBe('手绘');
      expect(title.classList.contains('sr-only')).toBe(fullscreen);
      if (!fullscreen) {
        const header = title.parentElement!;
        expect(header.classList.contains('pt-2')).toBe(true);
        expect(header.parentElement!.style.getPropertyValue('--dialog-padding-inline')).toBe('1rem');
      }
      expect(modal.classList.contains('h-full')).toBe(fullscreen);
      expect(modal.parentElement!.querySelector('button[tabindex="-1"]') !== null).toBe(
        !fullscreen,
      );
      expect(document.activeElement).toBe(modal.querySelector('[data-initial-focus]'));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(onClose).toHaveBeenCalledTimes(fullscreen ? 0 : 1);
      expect(onEscape).toHaveBeenCalledTimes(fullscreen ? 1 : 0);
    } finally {
      await unmount(view);
      expect(document.activeElement).toBe(trigger);
      host.remove();
    }
  },
);

it('工作窗和全屏来回切换时保留内容节点和焦点', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const options = new SvelteMap<'size', 'workspace' | 'fullscreen'>([['size', 'workspace']]);
  const view = mount(DialogSurface, {
    target: host,
    props: {
      isOpen: true,
      title: '手绘',
      closeLabel: '关闭',
      heading: 'screenReaderOnly',
      get size() {
        return options.get('size')!;
      },
      onClose: vi.fn(),
      children: createRawSnippet(() => ({
        render: () => '<button data-initial-focus>最大化</button>',
      })),
    },
  });
  try {
    await tick();
    const modal = host.querySelector('[role="dialog"]')!;
    const action = modal.querySelector('[data-initial-focus]');
    expect(modal.classList.contains('max-w-[min(50rem,86dvw)]')).toBe(true);
    expect(document.activeElement).toBe(action);
    options.set('size', 'fullscreen');
    await tick();
    expect(host.querySelector('[role="dialog"]')).toBe(modal);
    expect(modal.classList.contains('h-full')).toBe(true);
    options.set('size', 'workspace');
    await tick();
    expect(modal.querySelector('[data-initial-focus]')).toBe(action);
    expect(document.activeElement).toBe(action);
    expect(modal.classList.contains('max-w-[min(50rem,86dvw)]')).toBe(true);
  } finally {
    await unmount(view);
    host.remove();
  }
});
