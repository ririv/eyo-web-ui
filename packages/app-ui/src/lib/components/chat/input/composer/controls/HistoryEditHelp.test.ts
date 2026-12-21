// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import HistoryEditHelp from './HistoryEditHelp.svelte';

function pointer(target: HTMLElement, type: 'pointerenter' | 'pointerleave', pointerType: string) {
  const event = new Event(type);
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  target.dispatchEvent(event);
  flushSync();
}

it('触摸不触发预览，点开后可通过滚动或点击外部关闭', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(HistoryEditHelp, { target: host });
  try {
    await tick();
    const button = host.querySelector('button')!;
    const open = () => button.getAttribute('aria-expanded') === 'true';
    pointer(button, 'pointerenter', 'touch');
    expect(open()).toBe(false);

    button.click();
    flushSync();
    expect(open()).toBe(true);
    pointer(button, 'pointerleave', 'touch');
    expect(open()).toBe(true);
    host.dispatchEvent(new Event('scroll'));
    flushSync();
    expect(open()).toBe(false);

    button.click();
    flushSync();
    expect(open()).toBe(true);
    document.body.click();
    flushSync();
    expect(open()).toBe(false);

    button.click();
    flushSync();
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();
    expect(open()).toBe(false);
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('鼠标移入显示预览，移出后关闭', async () => {
  vi.useFakeTimers();
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(HistoryEditHelp, { target: host });
  try {
    await tick();
    const button = host.querySelector('button')!;
    pointer(button, 'pointerenter', 'mouse');
    expect(button.getAttribute('aria-expanded')).toBe('true');
    pointer(button, 'pointerleave', 'mouse');
    vi.advanceTimersByTime(100);
    flushSync();
    expect(button.getAttribute('aria-expanded')).toBe('false');
  } finally {
    await unmount(component);
    host.remove();
    vi.useRealTimers();
  }
});
