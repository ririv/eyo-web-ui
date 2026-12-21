// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import ComposerDock from './ComposerDock.svelte';

it('轨道与输入栏使用独立兄弟层，轨道内部高层级不能跨过输入菜单', async () => {
  const target = document.createElement('div');
  const component = mount(ComposerDock, {
    target,
    props: {
      track: createRawSnippet(() => ({
        render: () => '<div data-track><button>任务</button></div>',
      })),
      composer: createRawSnippet(() => ({
        render: () => '<div data-composer><button>模型</button></div>',
      })),
    },
  });
  flushSync();
  try {
    const trackLayer = target.querySelector('[data-track]')!.parentElement!;
    const composerLayer = target.querySelector('[data-composer]')!.parentElement!;
    expect(trackLayer.parentElement).toBe(composerLayer.parentElement);
    expect(trackLayer.classList.contains('z-0')).toBe(true);
    expect(trackLayer.classList.contains('h-0')).toBe(true);
    expect(composerLayer.classList.contains('z-10')).toBe(true);
    expect(composerLayer.parentElement?.classList.contains('isolate')).toBe(true);
    expect(target.querySelector('[class*="overflow-hidden"]')).toBeNull();
  } finally {
    await unmount(component);
  }
});
