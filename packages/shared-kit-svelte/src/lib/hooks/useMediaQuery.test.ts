// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import MediaQueryProbe from './MediaQueryProbe.test.svelte';

afterEach(() => vi.unstubAllGlobals());

it.each([false, true])('同步读取首次匹配结果 %s，尺寸变化更新，卸载后解除监听', async (initial) => {
  const events = new EventTarget();
  const media = {
    matches: initial,
    addEventListener: vi.fn(events.addEventListener.bind(events)),
    removeEventListener: vi.fn(events.removeEventListener.bind(events)),
  };
  const matchMedia = vi.fn(() => media);
  vi.stubGlobal('matchMedia', matchMedia);
  const onInitial = vi.fn();
  const host = document.createElement('div');
  const view = mount(MediaQueryProbe, {
    target: host,
    props: { query: '(min-width: 768px)', onInitial },
  });
  try {
    flushSync();
    expect(onInitial).toHaveBeenCalledExactlyOnceWith(initial);
    expect(host.textContent).toBe(initial ? 'split' : 'stacked');
    media.matches = !initial;
    events.dispatchEvent(Object.assign(new Event('change'), { matches: !initial }));
    flushSync();
    expect(host.textContent).toBe(initial ? 'stacked' : 'split');
    expect(matchMedia).toHaveBeenCalledExactlyOnceWith('(min-width: 768px)');
  } finally {
    await unmount(view);
    host.remove();
  }
  expect(media.removeEventListener).toHaveBeenCalledWith(
    'change',
    media.addEventListener.mock.calls[0][1],
  );
});
