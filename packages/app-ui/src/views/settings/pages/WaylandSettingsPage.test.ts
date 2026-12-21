// @vitest-environment jsdom
import { mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import { WAYLAND_INPUT_MODE_METHOD, type WaylandInputMode, type WaylandInputRequest } from '$lib/android/waylandInput';
import { formatAppRoute, parseAppRoute } from '$lib/navigation/appRoute';
import { appPlatform } from '$lib/stores/appPlatform.svelte';
import * as m from '$lib/paraglide/messages.js';
import { visibleSettingsPages } from '../settingsPages';
import WaylandSettingsPage from './WaylandSettingsPage.svelte';

it('Android 可从一级入口进入 Wayland 副屏设置', () => {
  try {
    appPlatform.set('android');
    expect(visibleSettingsPages(false).some((page) => page.id === 'wayland')).toBe(true);
    expect(formatAppRoute(parseAppRoute('#/settings/wayland'))).toBe('#/settings/wayland');
    appPlatform.set('linux');
    expect(visibleSettingsPages(false).some((page) => page.id === 'wayland')).toBe(false);
  } finally {
    appPlatform.set('android');
  }
});

it('显示宿主确认的模式，保存失败不误改勾选，重开页面读取已保存值', async () => {
  let savedMode: WaylandInputMode = 'simulatedTouchscreen';
  const rpc = vi.fn(async (_method: string, request: WaylandInputRequest) => {
    if (request.action === 'set') {
      if (request.mode === 'directTouch') throw new Error('写盘失败');
      savedMode = request.mode;
    }
    return { mode: savedMode };
  });
  const target = document.body.appendChild(document.createElement('div'));
  const render = () => mount(WaylandSettingsPage, {
    target,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc }]]),
  });
  const choice = (label: string) => [...target.querySelectorAll('button')]
    .find((button) => button.textContent?.includes(label));
  const selected = () => target.querySelector('button[aria-pressed="true"]')?.textContent;
  let view = render();

  try {
    await vi.waitFor(() => expect(selected()).toContain(m.wayland_simulated_touchscreen()));
    const trackpad = choice(m.wayland_trackpad())!;
    expect(trackpad.textContent).toContain(m.wayland_trackpad_description());
    trackpad.click();
    await vi.waitFor(() => expect(selected()).toContain(m.wayland_trackpad()));
    expect(rpc).toHaveBeenLastCalledWith(WAYLAND_INPUT_MODE_METHOD, { action: 'set', mode: 'trackpad' });

    choice(m.wayland_direct_touch())!.click();
    await vi.waitFor(() => expect(target.querySelector('[role="alert"]')).not.toBeNull());
    expect(selected()).toContain(m.wayland_trackpad());

    await unmount(view);
    view = render();
    await vi.waitFor(() => expect(selected()).toContain(m.wayland_trackpad()));
    expect(rpc).toHaveBeenLastCalledWith(WAYLAND_INPUT_MODE_METHOD, { action: 'read' });
  } finally {
    await unmount(view);
    target.remove();
  }
});
