// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import ModelsPage from './ModelsPage.svelte';
import ProviderEditor from '../models/ProviderEditor.svelte';
import { settings } from '$lib/stores/settings.svelte';
import { dialogStore } from '$lib/stores/dialogStore.svelte';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import { appView } from '$lib/stores/appState.svelte';
import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
import { invalidateOpenAiCredentials } from '$lib/settings/openAiCredentials.svelte';
import type { ModelConnectionForm, ModelConnectionSaveResult } from '$lib/appServer/api/config';
import { mockRemovedModelEnv, mockSavedModelEnv } from '$lib/bridge/mock/settings/modelConnection';
import { MODEL_CONNECTION_PREFERENCES_STORAGE_KEY } from '$lib/storageKeys';
import * as m from '$lib/paraglide/messages.js';

afterEach(() => {
  localStorage.removeItem(MODEL_CONNECTION_PREFERENCES_STORAGE_KEY);
  dialogStore.close();
  sharedMessageStore.list = [];
  vi.unstubAllGlobals();
});

it.each([
  {
    providerId: 'deepseek',
    catalogUrl: 'https://api.deepseek.com',
    adapter: 'deepseek',
    envKey: 'DEEPSEEK_API_KEY',
  },
  {
    providerId: 'opencode-go',
    catalogUrl: 'https://opencode.ai/inference/go/v1',
    adapter: 'opencodeGo',
    envKey: 'OPENCODE_GO_API_KEY',
  },
] as const)('新增 $providerId 连接保存认证并读取目录，不自动切换当前模型', async ({
  providerId, catalogUrl, adapter, envKey,
}) => {
  let env: Record<string, string> = {};
  const writeModel = vi.fn(async () => {});
  const catalog = vi.fn(async () => ({
    providerId,
    models: [{ model: 'remote-new-model', displayName: 'Remote New Model' }],
  }));
  const bridge = {
    loadUserEnv: async () => ({ ...env }),
    saveModelConnection: async (form: ModelConnectionForm) => {
      env = mockSavedModelEnv(env, form);
      return { type: 'saved', env };
    },
    modelConfigurationRead: async () => ({ modelProvider: 'openai' }),
    modelConfigurationWrite: writeModel,
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
    providerModelCatalog: catalog,
  } as unknown as BridgeClient;
  await settings.load(bridge);
  settings.setEditingProvider(providerId);
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(ProviderEditor, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
  });
  try {
    await vi.waitFor(() => {
      flushSync();
      expect(host.querySelector('#settings-api-key')).not.toBeNull();
    });
    expect(settings.modelId).toBe('');
    const key = host.querySelector<HTMLInputElement>('#settings-api-key')!;
    key.value = 'test-saved-key';
    key.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(env[envKey]).toBeUndefined();
    expect(host.textContent).not.toContain(m.settings_save());
    key.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => {
      flushSync();
      expect(catalog).toHaveBeenCalledOnce();
    });
    expect(env[envKey]).toBe('test-saved-key');
    expect(settings.modelId).toBe('');
    expect(writeModel).not.toHaveBeenCalled();
    expect(catalog).toHaveBeenCalledWith(providerId, {
      type: 'remote',
      baseUrl: catalogUrl,
      adapter,
      authentication: { type: 'bearer', envKey },
    });
  } finally {
    await unmount(component);
    host.remove();
    settings.discardProviderSettings();
  }
});

it.each(['environment', 'definition'] as const)('保存失败区分阶段并允许重试：%s', async (step) => {
  let env: Record<string, string> = {};
  let shouldFail = true;
  const saveModelConnection = vi.fn(async (form: ModelConnectionForm): Promise<ModelConnectionSaveResult> => {
    if (step === 'environment' && shouldFail) return { type: 'environmentFailed' };
    env = mockSavedModelEnv(env, form);
    if (step === 'definition' && shouldFail) return { type: 'definitionFailed' };
    return { type: 'saved', env };
  });
  const bridge = {
    loadUserEnv: async () => ({ ...env }),
    saveModelConnection,
    modelConfigurationRead: async () => ({ modelProvider: 'openai' }),
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
    providerModelCatalog: async () => ({ providerId: 'deepseek', models: [] }),
  } as unknown as BridgeClient;
  await settings.load(bridge);
  settings.setEditingProvider('deepseek');
  settings.setApiKey('test-key');
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(ProviderEditor, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
  });
  try {
    flushSync();
    host.querySelector('#settings-api-key')!.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => {
      flushSync();
      expect(host.querySelector('[role="alert"]')?.textContent).toContain(
        step === 'environment'
          ? m.settings_models_environment_save_failed()
          : m.settings_models_definition_save_failed(),
      );
    });
    expect(env.DEEPSEEK_API_KEY).toBe(step === 'environment' ? undefined : 'test-key');
    expect(saveModelConnection).toHaveBeenCalledOnce();
    expect(settings.providerSettingsModified).toBe(true);
    shouldFail = false;
    const retry = [...host.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === m.settings_models_retry_save(),
    )!;
    retry.click();
    await vi.waitFor(() => {
      flushSync();
      expect(settings.providerSettingsModified).toBe(false);
    });
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(settings.providerSettingsModified).toBe(false);
  } finally {
    await unmount(component);
    host.remove();
    settings.discardProviderSettings();
  }
});

it.each([false, true])(
  '账号与 API 统一列出，菜单选择不改变账号认证（桌面：%s）',
  async (desktop) => {
    vi.stubGlobal('matchMedia', () => ({
      matches: desktop,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    let env: Record<string, string> = { DEEPSEEK_API_KEY: 'test-key' };
    const write = vi.fn(async (form: ModelConnectionForm) => {
      env = mockSavedModelEnv(env, form);
      return { type: 'saved', env };
    });
    const login = vi.fn();
    const logout = vi.fn();
    const bridge = {
      loadUserEnv: async () => ({ ...env }),
      saveModelConnection: write,
      modelConfigurationRead: async () => ({ modelProvider: 'openai' }),
      userInstructionsRead: async () => ({ source: 'none', text: '' }),
      openAiCredentialStatus: async () => ({
        type: 'chatgpt', email: 'test@example.invalid', planType: 'plus',
      }),
      providerModelCatalog: async () => ({ providerId: 'openai', models: [] }),
      accountUsageRead: async () => ({}),
      accountLogin: login,
      accountLogout: logout,
      subscribe: () => () => {},
    } as unknown as BridgeClient;
    await settings.load(bridge);
    appView.selectSettingsPage('models');
    const host = document.createElement('div');
    document.body.append(host);
    const component = mount(ModelsPage, {
      target: host,
      props: {
        get presentation() {
          const route = appView.modelSettingsLocation;
          return { type: 'settings' as const, providerId: route.type === 'detail' ? route.providerId : null };
        },
      },
      context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    });
    const click = (text: string) => {
      const button = [...document.querySelectorAll('button')].find(
        (item) => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === text,
      );
      expect(button, text).toBeDefined();
      button!.click();
      flushSync();
    };
    try {
      await vi.waitFor(() => {
        flushSync();
        expect(host.textContent).toContain(m.settings_models_chatgpt());
      });
      expect(host.textContent).toContain('DeepSeek API');
      expect(host.textContent).not.toContain('OpenAI API');
      const connectionIds = () =>
        [...host.querySelectorAll<HTMLElement>('[data-settings-sort-row]')].map(
          (row) => row.dataset.settingsSortRow,
        );
      const deepSeek = host.querySelector<HTMLElement>('[data-settings-sort-row="deepseek"]')!;
      const accountRow = () => host.querySelector('[data-settings-sort-row="openai"]');
      const authorized = m.settings_codex_account_authorized();
      expect(accountRow()?.textContent).toContain(authorized);
      const addConnection = [...host.querySelectorAll('button')].find(
        (button) => button.getAttribute('aria-label') === m.settings_models_add_connection(),
      )!;
      const manageConnection = [...host.querySelectorAll('button')].find(
        (button) => button.getAttribute('aria-label') === m.settings_models_manage(),
      );
      expect(addConnection.textContent?.trim()).toBe('');
      expect(addConnection.querySelector('svg')).not.toBeNull();
      if (desktop) {
        expect(manageConnection).toBeUndefined();
      } else {
        expect(manageConnection?.textContent?.trim()).toBe('');
        expect(manageConnection?.querySelector('svg')).not.toBeNull();
        expect(deepSeek.querySelector('[data-settings-sort-handle]')).toBeNull();
        expect(deepSeek.querySelector('[role="switch"]')).toBeNull();
        click(m.settings_models_manage());
        expect(manageConnection?.getAttribute('aria-label')).toBe(m.settings_models_finish_management());
        expect(manageConnection?.textContent?.trim()).toBe('');
        expect(accountRow()?.textContent).not.toContain(authorized);
        expect(accountRow()?.querySelector('[role="switch"]')).not.toBeNull();
        expect(deepSeek.querySelector('button:not([data-settings-sort-handle], [data-settings-list-remove], [role="switch"])')).toBeNull();
        expect(addConnection.isConnected).toBe(true);
      }
      deepSeek
        .querySelector('[data-settings-sort-handle]')!
        .dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }),
        );
      flushSync();
      expect(connectionIds()).toEqual(['deepseek', 'openai']);
      const enabled = deepSeek.querySelector<HTMLButtonElement>('[role="switch"]')!;
      const remove = deepSeek.querySelector('[data-settings-list-remove]')!;
      expect(remove.nextElementSibling).toBe(enabled);
      expect(enabled.getAttribute('aria-checked')).toBe('true');
      enabled.click();
      flushSync();
      expect(enabled.getAttribute('aria-checked')).toBe('false');
      expect(window.location.hash).toBe('#/settings/models');
      expect(settings.modelConnectionPreferences.disabled).toEqual(['deepseek']);
      expect(write).not.toHaveBeenCalled();
      await settings.load(bridge);
      flushSync();
      expect(connectionIds()).toEqual(['deepseek', 'openai']);
      expect(enabled.getAttribute('aria-checked')).toBe('false');
      expect(env.DEEPSEEK_API_KEY).toBe('test-key');
      if (!desktop) {
        click(m.settings_models_finish_management());
        expect(accountRow()?.textContent).toContain(authorized);
      }
      host.querySelector<HTMLButtonElement>('[data-settings-sort-row="openai"] button:not([data-settings-sort-handle], [data-settings-list-remove], [role="switch"])')!.click();
      flushSync();
      await vi.waitFor(() => {
        flushSync();
        expect(host.textContent).toContain('test@example.invalid');
      });

      expect(host.querySelector('input')).toBeNull();
      appView.selectSettingsPage('models');
      flushSync();
      click(m.settings_models_add_connection());
      expect(window.location.hash).toBe('#/settings/models');
      expect(host.textContent).toContain(m.settings_models_connections());
      const menu = document.querySelector(desktop ? '[role="menu"]' : '[role="dialog"]')!;
      expect(menu).not.toBeNull();
      expect(menu.textContent).toContain('OpenAI API');
      expect(menu.textContent).toContain('OpenCode Go');
      expect(menu.textContent).not.toContain('DeepSeek API');
      // 每个模型连接项都会显示对应的供应商或自定义图标。
      if (desktop) expect(menu.querySelector('.h-5.w-5.shrink-0')).not.toBeNull();
      // 关闭菜单仍留在连接列表，再选择才进入配置页。
      if (desktop) click(m.settings_models_add_connection());
      else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      flushSync();
      expect(host.querySelector('[aria-expanded]')?.getAttribute('aria-expanded')).toBe('false');
      click(m.settings_models_add_connection());
      click('OpenAI API');
      expect(window.location.hash).toBe('#/settings/model-provider/openai-api');
      expect(host.textContent).not.toContain('test@example.invalid');
      const key = host.querySelector<HTMLInputElement>('#settings-api-key')!;
      key.value = 'fake-api-key';
      key.dispatchEvent(new Event('input', { bubbles: true }));
      click(m.settings_models_add_model());
      const name = host.querySelector<HTMLInputElement>('#settings-model-name')!;
      name.value = 'API Model';
      name.dispatchEvent(new Event('input', { bubbles: true }));
      const model = host.querySelector<HTMLInputElement>('#settings-model-id')!;
      model.value = 'api-model';
      model.dispatchEvent(new Event('input', { bubbles: true }));
      flushSync();
      const add = [...host.querySelectorAll('button')]
        .filter((item) => item.textContent?.trim() === m.settings_models_add_model())
        .at(-1)!;
      add.click();
      await vi.waitFor(() => expect(write).toHaveBeenCalledOnce());
      await vi.waitFor(() => {
        flushSync();
        expect(host.querySelector('[data-settings-sort-row="api-model"]')).not.toBeNull();
        expect(settings.providerSaveState).toBe('idle');
      });
      host.querySelector<HTMLButtonElement>('[data-settings-sort-row="api-model"] [data-model-edit]')!.click();
      flushSync();
      const editTrigger = host.querySelector('[data-settings-sort-row="api-model"] [data-model-edit]')!;
      const editPanel = document.getElementById(editTrigger.getAttribute('aria-controls')!)!;
      editPanel.querySelector<HTMLButtonElement>('[role="switch"]')!.click();
      flushSync();
      await vi.waitFor(() => {
        flushSync();
        expect(write).toHaveBeenCalledTimes(2);
        expect(settings.providerSaveState).toBe('idle');
      });
      expect(write).toHaveBeenCalledWith(expect.objectContaining({
        providerId: 'openai-api',
        modelId: 'api-model',
        wireApi: 'responses',
      }));
      expect(env.OPENAI_API_API_KEY).toBe('fake-api-key');
      expect(login).not.toHaveBeenCalled();
      expect(logout).not.toHaveBeenCalled();
      appView.selectSettingsPage('models');
      flushSync();
      expect(host.textContent).toContain('OpenAI API');
      expect(host.textContent).toContain(m.settings_models_chatgpt());
    } finally {
      await unmount(component);
      host.remove();
      settings.discardProviderSettings();
    }
  },
);

it('移除 API 连接与退出账号都必须确认，默认连接不能直接删除', async () => {
  let env = { DEEPSEEK_API_KEY: 'test-key' } as Record<string, string>;
  const removeModelConnection = vi.fn()
    .mockResolvedValueOnce({ type: 'defaultProvider' })
    .mockImplementationOnce(async (providerId: string) => ({
      type: 'removed',
      env: (env = mockRemovedModelEnv(env, providerId)),
    }));
  let accountStatus: { type: 'required' } | { type: 'chatgpt'; email: null; planType: 'plus' } = {
    type: 'chatgpt', email: null, planType: 'plus',
  };
  const accountLogout = vi.fn(async () => {
    accountStatus = { type: 'required' };
    invalidateOpenAiCredentials(bridge);
    return {};
  });
  const bridge = {
    loadUserEnv: async () => ({ ...env }),
    modelConfigurationRead: async () => ({ modelProvider: 'openai' }),
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
    openAiCredentialStatus: async () => accountStatus,
    subscribe: () => () => {},
    removeModelConnection,
    accountLogout,
  } as unknown as BridgeClient;
  await settings.load(bridge);
  appView.selectSettingsPage('models');
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(ModelsPage, {
    target: host,
    props: { presentation: { type: 'settings', providerId: null } },
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
  });
  const row = (id: string) => host.querySelector(`[data-settings-sort-row="${id}"]`);
  const ask = (id: string) => row(id)?.querySelector<HTMLButtonElement>('[data-settings-list-remove]')?.click();
  const confirm = () => {
    expect(dialogStore.options?.intent).toBe('danger');
    dialogStore.options?.onConfirm();
    dialogStore.close();
  };
  try {
    await vi.waitFor(() => {
      flushSync();
      expect(row('openai')).not.toBeNull();
      expect(row('deepseek')).not.toBeNull();
    });
    const manage = [...host.querySelectorAll('button')].find(
      (button) => button.getAttribute('aria-label') === m.settings_models_manage(),
    );
    manage!.click();
    flushSync();
    ask('deepseek');
    expect(dialogStore.options?.message).toBe(m.settings_models_remove_connection_confirm({ name: 'DeepSeek API' }));
    dialogStore.close();
    expect(removeModelConnection).not.toHaveBeenCalled();
    ask('deepseek');
    confirm();
    await vi.waitFor(() => {
      flushSync();
      expect(sharedMessageStore.list.some(({ text }) => text === m.settings_models_remove_default_connection())).toBe(true);
    });
    expect(row('deepseek')).not.toBeNull();
    ask('deepseek');
    confirm();
    await vi.waitFor(() => {
      flushSync();
      expect(row('deepseek')).toBeNull();
    });
    expect(env.DEEPSEEK_API_KEY).toBeUndefined();
    ask('openai');
    expect(dialogStore.options?.message).toBe(
      m.settings_models_remove_account_confirm({ name: m.settings_models_chatgpt() }),
    );
    expect(accountLogout).not.toHaveBeenCalled();
    confirm();
    await vi.waitFor(() => {
      flushSync();
      expect(row('openai')).toBeNull();
    });
    expect(accountLogout).toHaveBeenCalledOnce();
  } finally {
    await unmount(component);
    host.remove();
    settings.discardProviderSettings();
  }
});
