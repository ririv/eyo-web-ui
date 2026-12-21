// @vitest-environment jsdom
import 'fake-indexeddb/auto';
// 在测试收集阶段编译画板，避免首次按需加载的编译耗时计入交互测试。
import '@ririv/sketch-ui';
import { flushSync, mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import * as m from '$lib/paraglide/messages.js';
import { composerSketchDialog } from '../sketchDraft.svelte';
import ComposerSketch from './ComposerSketch.svelte';

vi.mock('/packages/sketch-ui/src/sketchSurface.ts', () => ({
  mountSketchSurface: () => ({ setPaperColor: vi.fn(), destroy: vi.fn() }),
}));

it.each(['desktop', 'compact'] as const)('画板仅在全屏时避让屏幕四边：%s', async (presentation) => {
  await composerSketchDialog.open('sketch-safe-area', vi.fn());
  const component = mount(ComposerSketch, { target: document.body, props: { presentation } });
  try {
    await tick();
    const loading = document.querySelector<HTMLElement>('[role="status"]')!.parentElement!;
    expect(loading.style.paddingTop.includes('--app-safe-area-top')).toBe(presentation === 'compact');
    await vi.dynamicImportSettled();
    const board = document.querySelector<HTMLElement>('[data-sketch-board]')!;
    function checkInsets(mode: 'workspace' | 'fullscreen') {
      for (const edge of ['top', 'right', 'bottom', 'left']) {
        expect(board.style.getPropertyValue(`--sketch-safe-${edge}`)).toBe(
          mode === 'fullscreen' ? `var(--app-safe-area-${edge})` : '0px',
        );
      }
    }
    if (presentation === 'desktop') {
      checkInsets('workspace');
      board.querySelector<HTMLButtonElement>(`button[title="${m.sketch_maximize()}"]`)!.click();
      flushSync();
      checkInsets('fullscreen');
      board.querySelector<HTMLButtonElement>(`button[title="${m.sketch_restore_window()}"]`)!.click();
      flushSync();
      checkInsets('workspace');
    } else {
      checkInsets('fullscreen');
    }
  } finally {
    await unmount(component);
    composerSketchDialog.close();
  }
});
