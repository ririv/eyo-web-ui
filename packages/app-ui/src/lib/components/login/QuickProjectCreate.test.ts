// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import type { DirectoryListing } from '$lib/appServer/api/config';
import { MockBridgeImpl } from '$lib/bridge/mock';
import { createMockSystemDirectoryPicker } from '$lib/bridge/mock/files/mockSystemDirectoryPicker.svelte';
import { EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY } from '$lib/executionProviders/executionEnvironmentService';
import { MockSystemPermissions } from '$lib/bridge/mock/platform/systemPermissions';
import { appPlatform } from '$lib/stores/appPlatform.svelte';
import * as m from '$lib/paraglide/messages.js';
import MockSystemDirectoryPicker from '../debug/MockSystemDirectoryPicker.svelte';
import QuickProjectCreate from './QuickProjectCreate.svelte';

beforeEach(() => appPlatform.set('macos'));

it('只选目录就创建项目，失败后保留已浏览的目录', async () => {
  const environment = { environmentId: 'ssh:demo', displayName: 'Demo SSH', reconnect: { type: 'manual' } } as const;
  const browseExternalWorkingDirectory = vi.fn(async (_selection: typeof environment, path: string | null) => ({
    path: path ?? '/work',
    parent: path ? '/work' : null,
    entries: path ? [] : [{ fileName: 'repo', isDirectory: true, isFile: false }],
  }));
  const readDirectory = vi.fn();
  const pickDirectory = vi.fn();
  const onCreate = vi.fn().mockRejectedValueOnce(new Error('创建失败')).mockResolvedValueOnce(undefined);
  const onClose = vi.fn();
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(QuickProjectCreate, {
    target: host,
    context: new Map<unknown, unknown>([
      [BRIDGE_CONTEXT_KEY, { readDirectory, browseExternalWorkingDirectory, pickDirectory, supportsSystemDirectoryPicker: () => true }],
      [EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY, { selectionFor: async () => environment }],
    ]),
    props: { environment, onCreate, onClose },
  });
  const dialog = () => document.querySelector('[role="dialog"]')!;
  const button = (label: string) => [...dialog().querySelectorAll('button')].find((btn) => btn.textContent?.trim() === label || btn.getAttribute('aria-label') === label)!;
  const confirm = () => button(m.working_directory_use_this_folder());

  try {
    flushSync();
    expect(dialog().querySelector('input, button[aria-expanded]')).toBeNull();
    expect(button(m.thread_workspaces_add())).toBeUndefined();
    await vi.waitFor(() => expect(button('repo')).toBeDefined());
    button('repo').click();
    await vi.waitFor(() => expect(dialog().querySelector('[aria-current="location"]')?.getAttribute('title')).toBe('/work/repo'));
    expect(onCreate).not.toHaveBeenCalled();
    confirm().click();
    await vi.waitFor(() => expect(dialog().textContent).toContain('创建失败'));
    expect(onClose).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(confirm()).toBeDefined());
    expect(browseExternalWorkingDirectory).toHaveBeenLastCalledWith(environment, '/work/repo');
    confirm().click();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(onCreate).toHaveBeenLastCalledWith({
      name: 'repo', environmentId: environment.environmentId, path: '/work/repo', roots: ['/work/repo'],
    });
    expect(onCreate).toHaveBeenCalledTimes(2);
    expect(readDirectory).not.toHaveBeenCalled();
    expect(pickDirectory).not.toHaveBeenCalled();
  } finally {
    await unmount(component);
    host.remove();
  }
});

it.each(['confirm', 'cancel'] as const)('Mock 本机选择器等待用户 %s，不预填路径创建项目', async (action) => {
  const picker = createMockSystemDirectoryPicker();
  const bridge = new MockBridgeImpl(() => {}, undefined, undefined, undefined, picker.request);
  const readDirectory = (environmentId: string | null, path?: string) =>
    bridge.callV2<DirectoryListing>('ext/fs/readDirectory', { environmentId, path });
  const context = new Map([[BRIDGE_CONTEXT_KEY, {
    pickDirectory: () => bridge.pickDirectory(),
    supportsSystemDirectoryPicker: () => bridge.supportsSystemDirectoryPicker(),
    readDirectory,
  }]]);
  const target = document.body.appendChild(document.createElement('div'));
  const onCreate = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  const mockView = mount(MockSystemDirectoryPicker, { target, context, props: { picker } });
  const quickCreate = mount(QuickProjectCreate, { target, context, props: { environment: null, onCreate, onClose } });
  const dialog = () => document.querySelector('[role="dialog"]');
  const button = (label: string) => [...(dialog()?.querySelectorAll('button') ?? [])].find(
    (item) => item.textContent?.trim() === label || item.getAttribute('aria-label') === label,
  );
  try {
    await vi.waitFor(() => expect(button('Downloads')).toBeDefined());
    expect(dialog()?.textContent).toContain(m.mock_system_directory_picker_title());
    expect(onCreate).not.toHaveBeenCalled();
    button('Downloads')!.click();
    await vi.waitFor(() => expect(dialog()?.querySelector('[aria-current="location"]')?.getAttribute('title')).toBe('/sdcard/Folders/Downloads'));
    expect(onCreate).not.toHaveBeenCalled();
    button(action === 'confirm' ? m.working_directory_use_this_folder() : m.common_close())!.click();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    if (action === 'confirm') {
      expect(onCreate).toHaveBeenCalledExactlyOnceWith({
        name: 'Downloads', environmentId: null, path: '/sdcard/Folders/Downloads', roots: ['/sdcard/Folders/Downloads'],
      });
    } else {
      expect(onCreate).not.toHaveBeenCalled();
    }
    expect(picker.pending).toBe(false);
  } finally {
    await unmount(quickCreate);
    await unmount(mockView);
    target.remove();
  }
});

function mountSystemPicker(
  pickDirectory = vi.fn<() => Promise<string | null>>().mockResolvedValue('/device/repo'),
  readDirectory = vi.fn(async (_environmentId: string | null, path: string) => ({
    path, parent: '/device', entries: [],
  })),
  rpc = vi.fn<(method: string, params?: Record<string, unknown>) => Promise<unknown>>(),
) {
  const host = document.body.appendChild(document.createElement('div'));
  const onCreate = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  const component = mount(QuickProjectCreate, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, {
      supportsSystemDirectoryPicker: () => true,
      pickDirectory,
      readDirectory,
      rpc,
    }]]),
    props: { environment: null, onCreate, onClose },
  });
  return {
    onCreate, onClose, pickDirectory, readDirectory,
    async cleanup() {
      await unmount(component);
      host.remove();
    },
  };
}

it('本机直接打开系统选择器，校验原生路径通过后才创建项目', async () => {
  const selection = Promise.withResolvers<string | null>();
  const picker = mountSystemPicker(vi.fn(() => selection.promise));
  try {
    flushSync();
    expect(picker.pickDirectory).toHaveBeenCalledOnce();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(picker.readDirectory).not.toHaveBeenCalled();
    expect(picker.onCreate).not.toHaveBeenCalled();
    selection.resolve('/device/repo');
    await vi.waitFor(() => expect(picker.onClose).toHaveBeenCalledOnce());
    expect(picker.readDirectory).toHaveBeenCalledExactlyOnceWith(null, '/device/repo');
    expect(picker.readDirectory).toHaveBeenCalledBefore(picker.onCreate);
    expect(picker.onCreate).toHaveBeenCalledExactlyOnceWith({
      name: 'repo', environmentId: null, path: '/device/repo', roots: ['/device/repo'],
    });
  } finally {
    await picker.cleanup();
  }
});

it('Android 到系统设置授权，返回后自动重读同一目录，不再次打开选择器', async () => {
  appPlatform.set('android');
  const visibility = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const permissions = new MockSystemPermissions();
  const pickDirectory = vi.fn().mockResolvedValue('/device/repo');
  const readDirectory = vi.fn(async () => {
    if (!permissions.granted('files')) throw new Error('Permission denied');
    return { path: '/device/repo', parent: '/device', entries: [] };
  });
  const rpc = vi.fn(async (method: string) => {
    expect(method).toMatch(/^i-platform\/systemPermissions\/(status|grant)$/);
    // 打开系统设置不是授权结果。用户尚未改变系统状态。
    return permissions.handle('status');
  });
  const picker = mountSystemPicker(pickDirectory, readDirectory, rpc);
  const go = () => [...document.querySelectorAll('button')].find((item) =>
    item.textContent?.trim() === m.system_permission_open_settings(),
  );
  try {
    await vi.waitFor(() => expect(go()).toBeDefined());
    expect(picker.onCreate).not.toHaveBeenCalled();
    go()!.click();
    await vi.waitFor(() => {
      expect(rpc).toHaveBeenCalledWith('i-platform/systemPermissions/grant', { id: 'files' });
      expect(go()?.disabled).toBe(false);
    });
    await vi.waitFor(() => {
      flushSync();
      document.dispatchEvent(new Event('visibilitychange'));
      expect(rpc.mock.calls.filter(([method]) => method.endsWith('/status')).length).toBeGreaterThanOrEqual(2);
    });
    expect(readDirectory).toHaveBeenCalledTimes(1);
    expect(picker.onCreate).not.toHaveBeenCalled();
    permissions.setScenario('allGranted');
    await vi.waitFor(() => {
      flushSync();
      document.dispatchEvent(new Event('visibilitychange'));
      expect(picker.onClose).toHaveBeenCalledOnce();
    }, { timeout: 2600 });
    expect(readDirectory.mock.calls).toEqual([[null, '/device/repo'], [null, '/device/repo']]);
    expect(pickDirectory).toHaveBeenCalledOnce();
    expect(picker.onCreate).toHaveBeenCalledExactlyOnceWith({
      name: 'repo', environmentId: null, path: '/device/repo', roots: ['/device/repo'],
    });
  } finally {
    await picker.cleanup();
    visibility.mockRestore();
  }
});

it('取消系统选择不读取目录，也不创建项目', async () => {
  const picker = mountSystemPicker(vi.fn().mockResolvedValue(null));
  try {
    flushSync();
    await vi.waitFor(() => expect(picker.onClose).toHaveBeenCalledOnce());
    expect(picker.readDirectory).not.toHaveBeenCalled();
    expect(picker.onCreate).not.toHaveBeenCalled();
  } finally {
    await picker.cleanup();
  }
});

it('本机无法读取时只允许重选，不转去浏览根目录', async () => {
  appPlatform.set('android');
  const permissions = new MockSystemPermissions();
  permissions.setScenario('allGranted');
  const pickDirectory = vi.fn().mockResolvedValueOnce('/device/denied').mockResolvedValueOnce('/device/repo');
  const readDirectory = vi.fn().mockRejectedValueOnce(new Error('Permission denied'))
    .mockResolvedValueOnce({ path: '/device/repo', parent: '/device', entries: [] });
  const rpc = vi.fn(async () => permissions.handle('status'));
  const picker = mountSystemPicker(pickDirectory, readDirectory, rpc);
  try {
    flushSync();
    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent)
      .toContain(m.project_folder_unavailable()));
    expect(rpc).toHaveBeenCalledExactlyOnceWith('i-platform/systemPermissions/status', undefined);
    expect([...document.querySelectorAll('button')].some((item) =>
      item.textContent?.trim() === m.system_permission_open_settings(),
    )).toBe(false);
    expect(picker.onCreate).not.toHaveBeenCalled();
    expect(picker.onClose).not.toHaveBeenCalled();
    const retry = Array.from(document.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === m.project_folder_pick_again())!;
    retry.click();
    await vi.waitFor(() => expect(picker.onClose).toHaveBeenCalledOnce());
    expect(picker.readDirectory.mock.calls).toEqual([[null, '/device/denied'], [null, '/device/repo']]);
    expect(picker.onCreate).toHaveBeenCalledOnce();
  } finally {
    await picker.cleanup();
  }
});
