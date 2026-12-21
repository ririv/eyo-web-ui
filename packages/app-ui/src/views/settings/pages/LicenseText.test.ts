// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import LicenseText from './LicenseText.svelte';

it('限制每帧新增的正文节点，离开页面时取消后续挂载', async () => {
  let next = 0;
  const queue = new Map<number, FrameRequestCallback>();
  const runFrame = () => {
    const frames = [...queue.values()];
    queue.clear();
    flushSync(() => frames.forEach((f) => f(0)));
  };
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    queue.set(++next, callback);
    return next;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => queue.delete(id));
  const target = document.createElement('div');
  document.body.append(target);
  const chunks = Array.from({ length: 10 }, (_, i) => ({ text: `第 ${i} 段\n`, lines: 1 }));
  const page = mount(LicenseText, { target, props: { chunks } });
  try {
    flushSync();
    expect(target.querySelectorAll('pre span')).toHaveLength(4);
    runFrame();
    expect(target.querySelectorAll('pre span')).toHaveLength(8);
    runFrame();
    expect(target.querySelector('pre')?.textContent).toBe(chunks.map((chunk) => chunk.text).join(''));
  } finally {
    await unmount(page);
  }
  const departing = mount(LicenseText, { target, props: { chunks } });
  try {
    flushSync();
    expect(queue.size).toBe(1);
    await unmount(departing);
    expect(queue.size).toBe(0);
  } finally {
    target.remove();
    vi.unstubAllGlobals();
  }
});
