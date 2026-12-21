// @vitest-environment jsdom
import { mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import Message from './Message.svelte';

it.each(['touch', 'pen', 'mouse'])('通知计时不会被触摸或笔的移入暂停（%s）', async (type) => {
  vi.useFakeTimers();
  const host = document.createElement('div');
  document.body.append(host);
  const onClose = vi.fn();
  const component = mount(Message, {
    target: host,
    props: { id: 1, type: 'INFO', text: '通知', duration: 500, onClose },
  });
  try {
    await tick();
    const message = host.querySelector('[role="status"]')!;
    const enter = new Event('pointerenter');
    Object.defineProperty(enter, 'pointerType', { value: type });
    message.dispatchEvent(enter);
    vi.advanceTimersByTime(500);
    expect(onClose).toHaveBeenCalledTimes(type === 'mouse' ? 0 : 1);
    if (type === 'mouse') {
      const leave = new Event('pointerleave');
      Object.defineProperty(leave, 'pointerType', { value: type });
      message.dispatchEvent(leave);
      vi.advanceTimersByTime(500);
      expect(onClose).toHaveBeenCalledOnce();
    }
  } finally {
    await unmount(component);
    host.remove();
    vi.useRealTimers();
  }
});
