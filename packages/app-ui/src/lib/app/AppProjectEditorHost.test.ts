// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { readable } from 'svelte/store';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import { EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY } from '$lib/executionProviders/executionEnvironmentService';
import * as m from '$lib/paraglide/messages.js';
import { SPLIT_LAYOUT_MEDIA_QUERY } from '$lib/viewport/layoutMode';
import ProjectEditorHostHarness from './testing/ProjectEditorHostHarness.svelte';
import type { AppRuntime } from './appRuntime.svelte';

function setup() {
  const pickDirectory = vi.fn<() => Promise<string | null>>();
  const client = {
    selectedExecutionEnvironment: () => null,
    supportsSystemDirectoryPicker: () => true,
    listConnectedExecutionProviders: () => [],
    pickDirectory,
  };
  const executionEnvironmentService = { profileSnapshot: readable([]), listProfiles: async () => [] };
  const runtime = { client, executionEnvironmentService } as unknown as AppRuntime;
  const target = document.body.appendChild(document.createElement('div'));
  const component = mount(ProjectEditorHostHarness, {
    target,
    context: new Map<unknown, unknown>([
      [BRIDGE_CONTEXT_KEY, client],
      [EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY, executionEnvironmentService],
    ]),
    props: { runtime },
  });
  return {
    projects: component.projects, pickDirectory,
    async cleanup() {
      await unmount(component);
      target.remove();
    },
  };
}

it.each([
  { wide: false, trigger: 'close' },
  { wide: false, trigger: 'backdrop' },
  { wide: true, trigger: 'close' },
] as const)('新增项目：$trigger 触发退场，动画结束后才清理编辑器（宽屏：$wide）', async ({ wide, trigger }) => {
  const media = window.matchMedia;
  const matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...media(query), matches: wide && query === SPLIT_LAYOUT_MEDIA_QUERY,
  }));
  const { projects, cleanup } = setup();
  const phases: Array<Pick<Animation, 'onfinish'> & { element: Element }> = [];
  const animate = vi.spyOn(Element.prototype, 'animate').mockImplementation(function (this: Element) {
    const motion = { onfinish: null, cancel: () => {}, currentTime: 0, element: this };
    phases.push(motion);
    return motion as unknown as Animation;
  });
  const finish = (motion: Pick<Animation, 'onfinish'>) => motion.onfinish?.call({} as Animation, new Event('finish') as AnimationPlaybackEvent);
  try {
    flushSync(projects.openCreate);
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    const path = dialog.querySelector('input');
    expect(path).not.toBeNull();
    const label = trigger === 'close' ? m.common_close() : m.common_cancel();
    const button = dialog.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
    // Svelte 先完成入场的准备动画，再开始正文动画。
    phases.splice(0).forEach(finish);
    await Promise.resolve();
    phases.splice(0).forEach(finish);
    button.click();
    await vi.waitFor(() => {
      expect(projects.projectEditor.type).toBe('closing');
      expect(phases.some(({ element }) => wide ? element === dialog : element.contains(path))).toBe(true);
    });
    expect(dialog.isConnected).toBe(true);
    expect(dialog.querySelector('input')).toBe(path);
    phases.slice().forEach(finish);
    await Promise.resolve();
    phases.splice(0).forEach(finish);
    await vi.waitFor(() => {
      expect(projects.projectEditor.type).toBe('closed');
      expect(dialog.isConnected).toBe(false);
    });
  } finally {
    await cleanup();
    animate.mockRestore();
    matchMedia.mockRestore();
  }
});

it('取消本机系统目录选择时，不等待没有显示过的抽屉退场', async () => {
  const { projects, pickDirectory, cleanup } = setup();
  const chosen = Promise.withResolvers<string | null>();
  pickDirectory.mockReturnValue(chosen.promise);
  try {
    flushSync(projects.openQuickCreate);
    expect(pickDirectory).toHaveBeenCalledOnce();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    chosen.resolve(null);
    await vi.waitFor(() => expect(projects.projectEditor.type).toBe('closed'));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  } finally {
    await cleanup();
  }
});
