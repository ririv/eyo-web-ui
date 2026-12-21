// @vitest-environment jsdom
import { AppPluginRuntime, UiSlot } from '@ririv/app-plugin-runtime';
import { createThemeRuntime } from '@ririv/theme-runtime';
import { flushSync, mount, tick, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { expect, it, vi } from 'vitest';
import type { StartupScreenState } from '$lib/components/startup/StartupScreen.svelte';
import type { AppPluginInfrastructureState } from '$lib/plugins/pluginRuntimeContext';
import * as m from '$lib/paraglide/messages.js';
import AppStartupOverlays from './AppStartupOverlays.svelte';

let runtimeContext: ReturnType<typeof makeRuntime>;
function makeRuntime() {
  const runtime = new AppPluginRuntime(createThemeRuntime());
  const infrastructure = writable<AppPluginInfrastructureState>('loading');
  const state = fromStore(infrastructure);
  return { runtime, infrastructure, getInfrastructureState: () => state.current };
}

vi.mock('$lib/plugins/pluginRuntimeContext', () => ({
  useAppPluginRuntimeContext: () => runtimeContext,
}));

it.each(['显示交互内容', '同步抛错'] as const)('启动插件%s时不接管状态或重试', async (mode) => {
  runtimeContext = makeRuntime();
  const { runtime, infrastructure } = runtimeContext;
  await runtime.ready();
  const dispose = vi.fn();
  const visualButton = document.createElement('button');
  visualButton.textContent = '切换启动画面';
  const onVisualClick = vi.fn();
  visualButton.addEventListener('click', onVisualClick);
  const mountVisual = vi.fn((container: HTMLElement) => {
    if (mode === '同步抛错') throw new Error('visual failure');
    container.append(visualButton);
    return dispose;
  });
  await runtime.install({
    id: 'test.startup-visual',
    version: '1.0.0',
    name: { en: 'Test startup visual', zh: '测试启动视觉' },
    description: { en: 'Test startup visual', zh: '测试启动视觉' },
    capabilities: ['uiSlots'],
    icon: { mount() {} },
    apply(ctx) {
      ctx.uiSlots.register(ctx, {
        name: UiSlot.StartupVisual,
        id: UiSlot.StartupVisual,
        renderer: { mount: mountVisual },
      });
    },
  });
  const screenStore = writable<StartupScreenState>({ type: 'loading', message: 'starting' });
  const screen = fromStore(screenStore);
  const onRetry = vi.fn();
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(AppStartupOverlays, {
    target: host,
    props: {
      startup: {
        embeddedBackendDisconnected: false,
        startupInstance: 'test',
        get startupScreen() { return screen.current; },
      },
    },
  });

  try {
    flushSync();
    const status = host.querySelector('[data-startup-status]');
    const visual = host.querySelector('[data-startup-visual]');
    expect(status?.textContent).toContain('starting');
    expect(visual?.textContent).toContain(m.startup_cloud_write_email());
    expect(mountVisual).not.toHaveBeenCalled();

    flushSync(() => infrastructure.set('ready'));
    await tick();
    expect(mountVisual).toHaveBeenCalledOnce();
    if (mode === '显示交互内容') {
      expect(visualButton.closest('[inert], [aria-hidden="true"]')).toBeNull();
      expect(visualButton.closest('[data-startup-visual]')).toBe(visual);
      expect(visualButton.closest('[data-startup-status]')).toBeNull();
      visualButton.click();
      expect(onVisualClick).toHaveBeenCalledOnce();
    } else {
      expect(error).toHaveBeenCalledWith('插件界面挂载失败', expect.anything());
    }
    expect(host.querySelector('[data-startup-status]')).toBe(status);
    expect(status?.textContent).toContain('starting');

    flushSync(() => screenStore.set({ type: 'failed', retry: 'idle', onRetry }));
    expect(host.querySelector('[data-startup-status]')).toBe(status);
    expect(status?.querySelector('[role="alert"]')?.textContent).toContain(m.connection_backend_startup_failed());
    if (mode === '显示交互内容') {
      expect(visualButton.isConnected).toBe(true);
      visualButton.click();
      expect(onVisualClick).toHaveBeenCalledTimes(2);
      expect(onRetry).not.toHaveBeenCalled();
    }
    status?.querySelector('button')?.click();
    expect(onRetry).toHaveBeenCalledOnce();
    expect(mountVisual).toHaveBeenCalledOnce();
  } finally {
    await unmount(component);
    await runtime.dispose();
    host.remove();
    error.mockRestore();
  }
  if (mode === '显示交互内容') expect(dispose).toHaveBeenCalledOnce();
});
