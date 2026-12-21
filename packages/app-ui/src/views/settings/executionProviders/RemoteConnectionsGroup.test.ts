// @vitest-environment jsdom
import { appleIconUrl, linuxIconUrl, sshIconUrl, windowsIconUrl } from '@ririv/icons';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { MOCK_SSH_PROFILE, MockSshStorage } from '$lib/bridge/mock/platform/sshStorage';
import type { SshConnectionProfile } from '$lib/executionProviders/sshConnectionProfile';
import RemoteConnectionsGroup from './RemoteConnectionsGroup.svelte';
import { appView } from '$lib/stores/appState.svelte';
import { dialogStore } from '$lib/stores/dialogStore.svelte';
import * as m from '$lib/paraglide/messages.js';

afterEach(() => {
  dialogStore.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('连接列表按远端报告的系统显示图标，不凭设备名称猜测', async () => {
  const storage = new MockSshStorage([{
    ...MOCK_SSH_PROFILE,
    id: 'unconnected-host',
    displayName: 'macOS 未连接',
  }]);
  const connectedProviders = storage.previewSystems();
  const profiles = storage.handle({ type: 'listProfiles' }) as SshConnectionProfile[];
  const target = document.createElement('div');
  const view = mount(RemoteConnectionsGroup, {
    target,
    props: {
      editor: { profiles, connectedProviders, availableProviders: [], supportsSsh: true },
      removing: false,
      onRemove: vi.fn(),
      onReorder: vi.fn(),
    },
  });
  try {
    flushSync();
    for (const [label, iconUrl] of [
      ['macOS', appleIconUrl],
      ['Linux', linuxIconUrl],
      ['Windows', windowsIconUrl],
      ['macOS 未连接', sshIconUrl],
    ]) {
      const row = Array.from(target.querySelectorAll('button'))
        .find((button) => button.querySelector('.truncate')?.textContent === label);
      expect(row?.querySelector('[style*="mask"]')?.getAttribute('style')).toContain(iconUrl);
    }
  } finally {
    await unmount(view);
  }
});

it.each([false, true])('远程连接与模型页共用图标和管理模式（宽屏：%s）', async (wide) => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)' || wide,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const open = vi.spyOn(appView, 'openSshConnection').mockImplementation(() => {});
  const onRemove = vi.fn();
  const onReorder = vi.fn();
  const profile = MOCK_SSH_PROFILE;
  const second = { ...profile, id: 'other-ssh', displayName: '另一台电脑' };
  const target = document.createElement('div');
  const view = mount(RemoteConnectionsGroup, {
    target,
    props: {
      editor: { profiles: [profile, second], connectedProviders: [], availableProviders: [], supportsSsh: true },
      removing: false,
      onRemove,
      onReorder,
    },
  });
  const action = (label: string) => [...target.querySelectorAll('button')]
    .find((button) => button.getAttribute('aria-label') === label);
  const profileButton = () => [...target.querySelectorAll('button')]
    .find((button) => button.querySelector('.truncate')?.textContent === profile.displayName);
  const removeButton = () => target.querySelector<HTMLButtonElement>('[data-settings-list-remove]');
  const sortHandle = () => target.querySelector<HTMLButtonElement>('[data-settings-sort-handle]');
  try {
    flushSync();
    const add = action(m.execution_provider_add_profile())!;
    expect(add.textContent?.trim()).toBe('');
    expect(add.querySelector('svg')).not.toBeNull();
    add.click();
    profileButton()!.click();
    expect(open.mock.calls).toEqual([[null], [profile.id]]);
    const manage = action(m.settings_models_manage());
    if (wide) {
      expect(manage).toBeUndefined();
    } else {
      expect(removeButton()).toBeNull();
      expect(sortHandle()).toBeNull();
      expect(manage?.textContent?.trim()).toBe('');
      expect(manage?.querySelector('svg')).not.toBeNull();
      manage!.click();
      flushSync();
      expect(manage?.getAttribute('aria-label')).toBe(m.settings_models_finish_management());
      expect(profileButton()).toBeUndefined();
    }
    sortHandle()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(onReorder).toHaveBeenCalledExactlyOnceWith([second.id, profile.id]);
    removeButton()!.click();
    expect(open).toHaveBeenCalledTimes(2);
    expect(onRemove).not.toHaveBeenCalled();
    expect(dialogStore.options?.message).toContain(profile.displayName);
    dialogStore.options?.onConfirm();
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(profile);
    if (manage) {
      manage.click();
      flushSync();
      expect(profileButton()).toBeDefined();
    }
  } finally {
    await unmount(view);
  }
});
