// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import * as m from '$lib/paraglide/messages.js';
import { MockSystemPermissions } from '$lib/bridge/mock/platform/systemPermissions';
import SystemPermissionsSettings from './SystemPermissionsSettings.svelte';

// 设置行的展开块带收起动画，jsdom 的动画替身不推进时间；结构测试显式使用减少动态效果模式。
beforeEach(() => {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    Object.defineProperty(matchMedia(query), 'matches', {
      value: query === '(prefers-reduced-motion: reduce)',
    }),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

vi.hoisted(() => {
  // 共享组件在模块加载时创建 MediaQuery，jsdom 没有 matchMedia。
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});
vi.mock('$lib/stores/sharedMessageStore.svelte', () => ({
  sharedMessageStore: { error: vi.fn() },
}));

async function setup(scenario: string) {
  const fake = new MockSystemPermissions();
  fake.setScenario(scenario);
  const rpc = vi.fn(async (method: string, params?: Record<string, unknown>) =>
    fake.handle(method.replace('i-platform/systemPermissions/', ''), params),
  );
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(SystemPermissionsSettings, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc }]]),
  });
  const button = (title: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
      item.getAttribute('aria-label')?.endsWith(title),
    );
  await vi.waitFor(() => {
    flushSync();
    expect(host.textContent).toContain(m.system_permission_files_title());
  });
  return { host, rpc, button, destroy: () => unmount(component) };
}

it('按授权方式显示按钮，授权后改为已开启', async () => {
  const { host, rpc, button, destroy } = await setup('denied');
  expect(button(m.system_permission_battery_title())?.textContent).toContain(
    m.system_permission_grant(),
  );
  expect(button(m.system_permission_notifications_title())?.textContent).toContain(
    m.system_permission_open_settings(),
  );
  expect(button(m.system_permission_files_title())).toBeUndefined();

  button(m.system_permission_battery_title())!.click();
  await vi.waitFor(() => {
    flushSync();
    expect(button(m.system_permission_battery_title())).toBeUndefined();
  });
  expect(rpc).toHaveBeenCalledWith('i-platform/systemPermissions/grant', { id: 'battery' });
  expect(host.textContent).toContain(m.system_permission_granted());
  await destroy();
});

it('无障碍受限时展示引导，打开应用信息解除后再去设置开启', async () => {
  const { host, rpc, button, destroy } = await setup('accessibilityRestricted');
  const title = m.system_permission_accessibility_title();
  expect(host.textContent).toContain(m.system_permission_restricted());
  expect(host.querySelectorAll('ol > li')).toHaveLength(3);
  expect(button(title)?.textContent).toContain(m.system_permission_open_app_info());

  button(title)!.click();
  await vi.waitFor(() => {
    flushSync();
    expect(host.textContent).not.toContain(m.system_permission_restricted());
  });
  expect(rpc).toHaveBeenCalledWith('i-platform/systemPermissions/grant', { id: 'accessibility' });
  expect(button(title)?.textContent).toContain(m.system_permission_open_settings());
  await destroy();
});
