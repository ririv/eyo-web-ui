// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createDictionaryView } from './dictionaryView';

it('从小窗迁移到右栏时保留同一个词典实例和滚动位置', async () => {
  const from = document.body.appendChild(document.createElement('div'));
  const to = document.body.appendChild(document.createElement('div'));
  const dispose = vi.fn();
  const mountView = vi.fn((host: HTMLElement) => {
    host.append(document.createElement('textarea'));
    return dispose;
  });
  const { renderer, dispose: close } = createDictionaryView(mountView);
  const context = { signal: new AbortController().signal };
  try {
    const cleanupFrom = await renderer.mount(from, {}, context);
    const content = from.querySelector('textarea')!;
    content.value = '当前词条';
    content.parentElement!.scrollTop = 42;
    await cleanupFrom?.();
    const cleanupTo = await renderer.mount(to, {}, context);
    expect(to.querySelector('textarea')).toBe(content);
    expect(content.value).toBe('当前词条');
    expect(content.parentElement?.scrollTop).toBe(42);
    expect(mountView).toHaveBeenCalledExactlyOnceWith(content.parentElement);
    expect(dispose).not.toHaveBeenCalled();
    await cleanupTo?.();
    close();
    expect(dispose).toHaveBeenCalledTimes(1);
  } finally {
    from.remove();
    to.remove();
  }
});
