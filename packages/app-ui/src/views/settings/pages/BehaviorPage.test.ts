// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import BehaviorPage from './BehaviorPage.svelte';
import { settings } from '$lib/stores/settings.svelte';
import type { BridgeClient } from '$lib/appServer';
import * as m from '$lib/paraglide/messages.js';

afterEach(() => vi.unstubAllGlobals());

it('指令加载失败后可以直接重新加载并恢复编辑', async () => {
  const read = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ source: 'none', text: '' });
  await settings.load({
    loadUserEnv: async () => ({}),
    modelConfigurationRead: async () => ({ modelProvider: 'openai' }),
    userInstructionsRead: read,
  } as unknown as BridgeClient);
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(BehaviorPage, { target: host });
  try {
    flushSync();
    expect(host.querySelector('[role="switch"]')).toBeNull();
    expect(host.querySelectorAll('section')).toHaveLength(1);
    expect(host.querySelector('textarea')?.disabled).toBe(true);
    const retry = Array.from(host.querySelectorAll('button')).find((button) =>
      button.textContent?.includes(m.settings_user_instructions_retry()),
    );
    expect(retry).toBeDefined();
    retry!.click();
    await vi.waitFor(() => {
      flushSync();
      expect(host.querySelector('textarea')?.disabled).toBe(false);
    });
    expect(read).toHaveBeenCalledTimes(2);
    const save = host.querySelector<HTMLButtonElement>(`button[aria-label="${m.settings_save()}"]`)!;
    expect(save.disabled).toBe(true);
    expect(save.classList.contains('user-instructions-save-button--unchanged')).toBe(true);

    const input = host.querySelector('textarea')!;
    input.value = 'Use short replies.';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(save.disabled).toBe(false);
    expect(save.classList.contains('user-instructions-save-button--active')).toBe(true);
    expect(save.classList.contains('user-instructions-save-button--unchanged')).toBe(false);
  } finally {
    await unmount(component);
    host.remove();
  }
});

it.each(['iOS', 'Android'])('%s 用户指令在页面内编辑，点击保存才写入', async (platform) => {
  const request = vi.fn().mockResolvedValue({ type: 'cancelled' });
  if (platform === 'iOS') {
    vi.stubGlobal('codexBridge', { platform: 'ios', requestTextInput: request });
  } else {
    vi.stubGlobal('webUiTextInput', { onmessage: null, postMessage: request });
  }
  const initial = { source: 'agentsMd', text: '原指令' };
  const nextText = '第一行\n第二行';
  const write = vi.fn().mockResolvedValue({ ...initial, text: nextText });
  await settings.load({
    loadUserEnv: async () => ({}),
    modelConfigurationRead: async () => ({ modelProvider: 'openai' }),
    userInstructionsRead: async () => initial,
    userInstructionsWrite: write,
  } as unknown as BridgeClient);
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(BehaviorPage, { target: host });
  try {
    flushSync();
    const input = host.querySelector<HTMLTextAreaElement>('#settings-user-instructions')!;
    input.focus();
    input.click();
    expect(request).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);
    expect(input.readOnly).toBe(false);

    input.value = nextText;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(write).not.toHaveBeenCalled();

    const save = host.querySelector<HTMLButtonElement>(`button[aria-label="${m.settings_save()}"]`)!;
    expect(save.disabled).toBe(false);
    save.click();
    await vi.waitFor(() => {
      expect(write).toHaveBeenCalledExactlyOnceWith(initial, nextText);
      expect(settings.savedUserInstructions).toBe(nextText);
    });
  } finally {
    await unmount(component);
    host.remove();
  }
});
