// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { expect, it, vi } from 'vitest';
import ChatFilePreviewPanel from './ChatFilePreviewPanel.svelte';

it('覆盖模式隔离聊天并支持 Escape；旋转到分栏不重建预览或锁住聊天', async () => {
  const host = document.body.appendChild(document.createElement('main'));
  const chat = host.appendChild(document.createElement('button'));
  chat.focus();
  const mode = writable<'fullscreen' | 'side'>('fullscreen');
  const layout = fromStore(mode);
  const close = vi.fn();
  const component = mount(ChatFilePreviewPanel, { target: host, props: {
    state: { type: 'loading', title: 'demo.docx', threadId: 'thread' },
    get layout() { return layout.current; },
    onClose: close,
    preview: undefined,
  } });
  try {
    flushSync();
    const panel = host.querySelector('[role="dialog"]')!;
    expect(panel.getAttribute('aria-label')).toBe('demo.docx');
    expect(chat.inert).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(close).toHaveBeenCalledTimes(1);

    mode.set('side');
    flushSync();
    expect(host.querySelector('[role="complementary"]')).toBe(panel);
    expect(chat.inert).not.toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(close).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(chat);
  } finally {
    await unmount(component);
    host.remove();
  }
});
