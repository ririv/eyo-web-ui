// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import { routeV2Notification } from '$lib/appServer/runtime/notification-router';
import { rootClient, setRootClient, type BridgeRuntimeClient } from '$lib/appServer/runtime/root-client';
import * as developmentFeatures from '$lib/developmentFeatures';
import * as m from '$lib/paraglide/messages.js';
import type { OpenAiCredentialStatus } from '$lib/settings/chatAccess';
import { invalidateOpenAiCredentials } from '$lib/settings/openAiCredentials.svelte';
import { settings } from '$lib/stores/settings.svelte';
import AccountPanel from './AccountPanel.svelte';

it.each([true, false])('按实验开关显示 ChatGPT 登录且始终支持 API 密钥（%s）', async (enabled) => {
  // jsdom 无法推进离场动画；本用例用减少动效模式验证状态和按键语义。
  const nativeMatchMedia = window.matchMedia.bind(window);
  const motion = vi.spyOn(window, 'matchMedia').mockImplementation((query) => query === '(prefers-reduced-motion: reduce)'
    ? { ...nativeMatchMedia(query), matches: true }
    : nativeMatchMedia(query));
  const feature = vi.spyOn(developmentFeatures, 'isFeatureEnabled').mockImplementation(
    (name) => enabled && name === developmentFeatures.BuildFeature.ChatGptLogin,
  );
  let status: OpenAiCredentialStatus = { type: 'required' };
  const accountLogin = vi.fn();
  const accountLoginWithApiKey = vi.fn()
    .mockRejectedValueOnce(new Error('不会向界面回显的测试错误'))
    .mockImplementationOnce(async () => {
      status = { type: 'apiKey' };
      invalidateOpenAiCredentials(bridge);
    });
  const accountLogout = vi.fn(async () => {
    status = { type: 'required' };
    invalidateOpenAiCredentials(bridge);
  });
  const accountUsageRead = vi.fn();
  const bridge = {
    openAiCredentialStatus: async () => status,
    providerModelCatalog: async () => ({ providerId: 'openai', models: [] }),
    accountLogin,
    accountLoginWithApiKey,
    accountLogout,
    accountUsageRead,
  };
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(AccountPanel, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
  });
  const button = (label: string) => [...host.querySelectorAll('button')].find(
    (item) => item.textContent?.trim() === label,
  );
  try {
    await vi.waitFor(() => {
      flushSync();
      expect(button(m.settings_codex_account_use_api_key())).toBeDefined();
    });
    if (enabled) {
      button(m.settings_codex_account_use_chatgpt())!.click();
      flushSync();
      expect(button(m.login_signin_btn())).toBeDefined();
      button(m.settings_cancel())!.click();
      flushSync();
    } else {
      expect(button(m.settings_codex_account_use_chatgpt())).toBeUndefined();
    }
    expect(accountLogin).not.toHaveBeenCalled();
    button(m.settings_codex_account_use_api_key())!.click();
    flushSync();
    expect(button(m.settings_codex_account_save_api_key())?.disabled).toBe(true);
    button(m.settings_cancel())!.click();
    flushSync();
    expect(host.querySelector('input[type="password"]')).toBeNull();
    button(m.settings_codex_account_use_api_key())!.click();
    flushSync();

    const enterKey = (value: string) => {
      const input = host.querySelector<HTMLInputElement>('input[type="password"]')!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      flushSync();
      button(m.settings_codex_account_save_api_key())!.click();
      flushSync();
    };
    enterKey('test-only-first-key');
    await vi.waitFor(() => {
      flushSync();
      expect(host.querySelector('[role="alert"]')?.textContent).toContain(
        m.settings_codex_account_save_api_key_failed(),
      );
    });
    expect(host.querySelector('input')?.value).toBe('');
    enterKey(' test-only-active-key ');
    await vi.waitFor(() => {
      flushSync();
      expect(button(m.common_remove())?.getAttribute('aria-label')).toBe(m.settings_codex_account_remove_api_key());
    });
    expect(accountLoginWithApiKey).toHaveBeenLastCalledWith('test-only-active-key');
    expect(host.querySelector('input')).toBeNull();
    expect(host.textContent).toContain(m.settings_codex_account_api_key_desc());
    expect(button(m.login_signin_btn())).toBeUndefined();
    expect(accountUsageRead).not.toHaveBeenCalled();
    button(m.common_remove())!.click();
    await vi.waitFor(() => {
      flushSync();
      expect(button(m.settings_codex_account_use_api_key())).toBeDefined();
    });
    expect(accountLogout).toHaveBeenCalledOnce();
  } finally {
    feature.mockRestore();
    await unmount(component);
    motion.mockRestore();
    host.remove();
  }
});

it('账号页刷新会强制联网更新模型，失败时保留上次列表并明确提示', async () => {
  const status = { type: 'chatgpt', email: null, planType: 'plus' } as const;
  const before = { model: 'before', displayName: 'Before' };
  const after = { model: 'after', displayName: 'After' };
  const pushed = { model: 'pushed', displayName: 'Pushed' };
  const accountProfileRead = vi.fn().mockResolvedValue({});
  const providerModelCatalog = vi.fn()
    .mockResolvedValueOnce({ providerId: 'openai', models: [before] })
    .mockRejectedValueOnce(new Error('目录不可达'))
    .mockResolvedValueOnce({ providerId: 'openai', models: [before, after] })
    .mockResolvedValueOnce({ providerId: 'openai', models: [pushed] });
  const bridge = {
    openAiCredentialStatus: async () => status,
    accountUsageRead: async () => ({ primary: null, secondary: null, credits: null }),
    accountProfileRead,
    providerModelCatalog,
  };
  const previousClient = rootClient;
  setRootClient(bridge as unknown as BridgeRuntimeClient);
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(AccountPanel, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
  });
  const button = (label: string) => [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);
  try {
    await vi.waitFor(() => expect(host.querySelector('button[aria-expanded]')?.textContent).toContain(
      m.settings_models_catalog_count({ count: 1 }),
    ));
    button(m.settings_codex_account_refresh())!.click();
    await vi.waitFor(() => expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      m.settings_models_catalog_refresh_failed(),
    ));
    expect(accountProfileRead).toHaveBeenCalledWith(true);
    expect(providerModelCatalog).toHaveBeenNthCalledWith(2, 'openai', { type: 'hostRefresh' });
    expect(host.querySelector('button[aria-expanded]')?.textContent).toContain(m.settings_models_catalog_count({ count: 1 }));
    button(m.model_selector_reload())!.click();
    await vi.waitFor(() => {
      expect(host.querySelector('[role="alert"]')).toBeNull();
      expect(host.querySelector('button[aria-expanded]')?.textContent).toContain(m.settings_models_catalog_count({ count: 2 }));
    });
    expect(providerModelCatalog).toHaveBeenNthCalledWith(3, 'openai', { type: 'hostRefresh' });
    host.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
    routeV2Notification('ext/modelCatalog/changed', { providerId: 'openai' });
    await vi.waitFor(() => {
      expect(host.textContent).toContain(pushed.displayName);
      expect(host.textContent).not.toContain(after.displayName);
    });
    expect(providerModelCatalog).toHaveBeenNthCalledWith(4, 'openai', { type: 'hostCurrent' });
    expect(accountProfileRead).toHaveBeenCalledOnce();
  } finally {
    await unmount(component);
    setRootClient(previousClient);
    host.remove();
  }
});

it.each([
  { type: 'chatgpt', email: null, planType: 'plus' },
  { type: 'apiKey' },
] satisfies OpenAiCredentialStatus[])('两种认证都列出内置模型，可控制聊天选择器可见性（$type）', async (status) => {
  const model = { model: 'test-catalog-model', displayName: 'Test Catalog Model' };
  const providerModelCatalog = vi.fn(async () => ({ providerId: 'openai', models: [model, model] }));
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(AccountPanel, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, {
      openAiCredentialStatus: async () => status,
      accountUsageRead: async () => ({ primary: null, secondary: null, credits: null }),
      providerModelCatalog,
    }]]),
  });
  try {
    const disclosure = () => host.querySelector<HTMLButtonElement>('button[aria-expanded]');
    const modelSwitch = () => host.querySelector<HTMLButtonElement>('[role="switch"]');
    await vi.waitFor(() => {
      flushSync();
      expect(disclosure()?.textContent).toContain(m.settings_models_catalog_count({ count: 1 }));
    });
    expect(disclosure()?.getAttribute('aria-expanded')).toBe('false');
    expect(modelSwitch()).toBeNull();
    disclosure()!.click();
    flushSync();
    expect(modelSwitch()?.getAttribute('aria-label')).toBe(
      m.settings_models_model_enabled({ name: model.displayName }),
    );
    expect(modelSwitch()?.getAttribute('aria-checked')).toBe('true');
    modelSwitch()!.click();
    flushSync();
    expect(settings.isModelChoiceEnabled('openai', model.model)).toBe(false);
    expect(modelSwitch()?.getAttribute('aria-checked')).toBe('false');
    expect(providerModelCatalog).toHaveBeenCalledExactlyOnceWith('openai', { type: 'host' });
  } finally {
    await unmount(component);
    host.remove();
    settings.setModelChoiceEnabled('openai', model.model, true);
  }
});
