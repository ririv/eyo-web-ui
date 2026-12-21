// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it } from 'vitest';
import type { WholeFileDownloadProgress } from '@ririv/shared-kit';
import DownloadProgress from './DownloadProgress.svelte';

it.each([
  [{ type: 'known', received: 3, total: 4 }, '75'],
  [{ type: 'unknown', received: 3 }, null],
] as const)('总量无法确认时不显示数值进度：%j', async (progress: WholeFileDownloadProgress, value) => {
  const target = document.createElement('div');
  const component = mount(DownloadProgress, { target, props: { label: '正在下载', progress } });
  try {
    flushSync();
    const bar = target.querySelector('progress')!;
    expect(bar.getAttribute('aria-label')).toBe('正在下载');
    expect(bar.getAttribute('value')).toBe(value);
    expect(target.textContent?.includes('%')).toBe(value !== null);
  } finally {
    await unmount(component);
  }
});
