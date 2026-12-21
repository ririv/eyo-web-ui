// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
import type { ModelConnectionForm, ModelConnectionSaveResult } from '$lib/appServer/api/config';
import { mockSavedModelEnv } from '$lib/bridge/mock/settings/modelConnection';
import { settings } from '$lib/stores/settings.svelte';
import { dialogStore } from '$lib/stores/dialogStore.svelte';
import { SPLIT_LAYOUT_MEDIA_QUERY } from '$lib/viewport/layoutMode';
import * as m from '$lib/paraglide/messages.js';
import ProviderEditor from './ProviderEditor.svelte';

it('DeepSeek Responses 的独立搜索默认开启，关闭后重新读取仍然关闭', async () => {
  let env = { DEEPSEEK_API_KEY: 'test-key', DEEPSEEK_WIRE_API: 'responses' } as Record<string, string>;
  const save = vi.fn(async (form: ModelConnectionForm): Promise<ModelConnectionSaveResult> => {
    env = mockSavedModelEnv(env, form);
    return { type: 'saved', env };
  });
  const bridge = {
    loadUserEnv: async () => env,
    modelConfigurationRead: async () => ({ modelProvider: 'deepseek' }),
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
    providerModelCatalog: async () => ({ providerId: 'deepseek', models: [] }),
    saveModelConnection: save,
  } as unknown as BridgeClient;
  await settings.load(bridge);
  settings.setEditingProvider('deepseek');
  const target = document.body.appendChild(document.createElement('div'));
  const view = mount(ProviderEditor, {
    target,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
  });
  const toggle = () => target.querySelector<HTMLButtonElement>(
    `[role="switch"][aria-label="${m.settings_models_standalone_web_search()}"]`,
  );
  try {
    flushSync();
    expect(toggle()?.getAttribute('aria-checked')).toBe('true');
    expect(save).not.toHaveBeenCalled();
    toggle()!.click();
    await vi.waitFor(() => expect(settings.providerSaveState).toBe('idle'));
    expect(save).toHaveBeenCalledWith(expect.objectContaining({
      providerId: 'deepseek', wireApi: 'responses', standaloneWebSearch: false,
    }));
    await settings.load(bridge);
    flushSync();
    expect(toggle()?.getAttribute('aria-checked')).toBe('false');
  } finally {
    await unmount(view);
    target.remove();
    settings.discardProviderSettings();
  }
});

it.each([false, true])('仅窄屏需要先打开管理（宽屏：%s）', async (wide) => {
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: wide && media === SPLIT_LAYOUT_MEDIA_QUERY,
    media,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const bridge = {
    loadUserEnv: async () => ({
      DEEPSEEK_API_KEY: 'test-key',
      DEEPSEEK_MODEL_LIST: JSON.stringify({
        manual: [{ id: 'manual', name: 'Manual model' }], excluded: [], order: [],
      }),
    }),
    modelConfigurationRead: async () => ({ modelProvider: 'deepseek' }),
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
    providerModelCatalog: async () => ({
      providerId: 'deepseek',
      models: [{ model: 'service', displayName: 'Service model' }],
    }),
  } as unknown as BridgeClient;
  await settings.load(bridge);
  const host = document.createElement('div');
  const component = mount(ProviderEditor, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
  });
  const toggle = () =>
    [...host.querySelectorAll('button')].find((button) => {
      const label = button.getAttribute('aria-label');
      return label === m.settings_models_manage() || label === m.settings_models_finish_management();
    });
  const controls = () => host.querySelectorAll(
    '[data-settings-sort-handle], [data-model-management] [role="switch"], [data-settings-list-remove]',
  );
  try {
    await vi.waitFor(() => {
      flushSync();
      expect(host.querySelectorAll('[data-settings-sort-row]')).toHaveLength(2);
    });
    const serviceRow = host.querySelector('[data-settings-sort-row="service"]')!;
    const edit = serviceRow.querySelector<HTMLButtonElement>('[data-model-edit]')!;
    if (wide) expect(toggle()).toBeUndefined();
    else {
      expect(toggle()?.getAttribute('aria-label')).toBe(m.settings_models_manage());
      expect(toggle()?.textContent?.trim()).toBe('');
      expect(toggle()?.querySelector('svg')).not.toBeNull();
      expect([...toggle()!.classList]).toEqual(expect.arrayContaining([
        'size-10', 'before:inset-1', 'enabled:hover:before:bg-surface-hover',
      ]));
      expect(toggle()?.classList.contains('hover:bg-surface-hover')).toBe(false);
      expect(controls()).toHaveLength(0);
      edit.click();
      flushSync();
      expect(edit.getAttribute('aria-expanded')).toBe('true');
      toggle()!.click();
      flushSync();
      expect(toggle()?.getAttribute('aria-label')).toBe(m.settings_models_finish_management());
      expect(toggle()?.textContent?.trim()).toBe('');
      expect(edit.disabled).toBe(true);
      expect(edit.getAttribute('aria-expanded')).toBe('false');
      edit.click();
      flushSync();
      expect(edit.getAttribute('aria-expanded')).toBe('false');
    }
    expect(controls()).toHaveLength(5);
    expect(host.querySelector('[data-settings-sort-row="service"] [data-settings-list-remove]')).toBeNull();
    const enable = serviceRow.querySelector<HTMLButtonElement>(
      `[aria-label="${m.settings_models_model_enabled({ name: 'Service model' })}"]`,
    )!;
    enable.click();
    flushSync();
    expect(enable.getAttribute('aria-checked')).toBe('false');
    await settings.load(bridge);
    flushSync();
    expect(enable.getAttribute('aria-checked')).toBe('false');
    if (!wide) {
      toggle()!.click();
      flushSync();
      expect(host.querySelector('[data-model-management]')).toBeNull();
      expect(edit.disabled).toBe(false);
      edit.click();
      flushSync();
      expect(edit.getAttribute('aria-expanded')).toBe('true');
    }
  } finally {
    settings.setModelChoiceEnabled('deepseek', 'service', true);
    await unmount(component);
    settings.discardProviderSettings();
    vi.unstubAllGlobals();
  }
});

it('自定义接口在模型行内编辑，列表末尾的添加表单展开后整体滚入视口', async () => {
  const bridge = {
    loadUserEnv: async () => ({ CUSTOM_BASE_URL: 'https://custom.example/v1' }),
    providerModelCatalog: async (providerId: string) => ({ providerId, models: [] }),
    saveModelConnection: async (form: ModelConnectionForm) => ({
      type: 'saved',
      env: mockSavedModelEnv({}, form),
    }),
    modelConfigurationRead: async () => ({ modelProvider: 'openai' }),
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
  } as unknown as BridgeClient;
  await settings.load(bridge);
  settings.setEditingProvider('custom');
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(ProviderEditor, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
  });
  try {
    flushSync();
    const modelHeading = host.querySelector('#settings-model-choice-label')!.parentElement!;
    expect(modelHeading.querySelector('button')).toBeNull();
    const add = [...host.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === m.settings_models_add_model(),
    );
    expect(add).toBeDefined();
    const addModel = async (id: string) => {
      add!.click();
      flushSync();
      const form = host.querySelector<HTMLElement>(`[role="group"][aria-label="${m.settings_models_add_model()}"]`)!;
      expect(form.closest('[data-settings-sort-row]')).toBeNull();
      const modelId = form.querySelector<HTMLInputElement>('#settings-model-id')!;
      form.scrollIntoView = vi.fn();
      form.dispatchEvent(new CustomEvent('introend'));
      expect(form.scrollIntoView).toHaveBeenCalledExactlyOnceWith({
        block: 'nearest', inline: 'nearest', behavior: 'smooth',
      });
      expect(document.activeElement).not.toBe(modelId);
      modelId.value = id;
      modelId.dispatchEvent(new Event('input', { bubbles: true }));
      flushSync();
      form.querySelector('button')!.click();
      await vi.waitFor(() => {
        flushSync();
        expect(host.querySelector(`[data-settings-sort-row="${id}"]`)).not.toBeNull();
        expect(add!.disabled).toBe(false);
      });
    };
    await addModel('first');
    await addModel('second');
    const firstRow = host.querySelector('[data-settings-sort-row="first"]')!;
    const secondRow = host.querySelector('[data-settings-sort-row="second"]')!;
    const firstTrigger = firstRow.querySelector<HTMLButtonElement>('[data-model-edit]')!;
    const secondTrigger = secondRow.querySelector<HTMLButtonElement>('[data-model-edit]')!;
    firstTrigger.click();
    flushSync();
    const firstPanel = document.getElementById(firstTrigger.getAttribute('aria-controls')!)!;
    expect(firstPanel.closest('[data-settings-sort-row]')).toBe(firstRow);
    expect(firstTrigger.compareDocumentPosition(firstPanel)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(firstPanel.compareDocumentPosition(secondTrigger)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(secondTrigger.compareDocumentPosition(add!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(firstPanel.querySelector<HTMLInputElement>('input[id$="-id"]')?.value).toBe('first');
    expect(add!.disabled).toBe(false);
    firstTrigger.click();
    flushSync();
    expect(firstTrigger.getAttribute('aria-expanded')).toBe('false');
    secondTrigger.click();
    flushSync();
    const secondPanel = document.getElementById(secondTrigger.getAttribute('aria-controls')!)!;
    expect(secondPanel.closest('[data-settings-sort-row]')).toBe(secondRow);
    expect(secondPanel.querySelector<HTMLInputElement>('input[id$="-id"]')?.value).toBe('second');
    add!.click();
    flushSync();
    expect(secondTrigger.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('#settings-model-id')).not.toBeNull();
  } finally {
    await unmount(component);
    host.remove();
    settings.discardProviderSettings();
  }
});

it('失焦保存中点模型行会等待结果，失败保留草稿供 Enter 重试', async () => {
  const env = mockSavedModelEnv({}, {
    providerId: 'custom',
    apiKey: '',
    baseUrl: 'https://custom.example/v1',
    wireApi: 'responses',
    modelId: 'first',
    modelInventory: { manual: [{ id: 'first', name: 'Original' }], excluded: [], order: [] },
  });
  const first = Promise.withResolvers<ModelConnectionSaveResult>();
  const retry = Promise.withResolvers<void>();
  const save = vi.fn(async (form: ModelConnectionForm): Promise<ModelConnectionSaveResult> => {
    await retry.promise;
    return { type: 'saved', env: mockSavedModelEnv(env, form) };
  }).mockReturnValueOnce(first.promise);
  const bridge = {
    loadUserEnv: async () => env,
    saveModelConnection: save,
    modelConfigurationRead: async () => ({ modelProvider: 'openai' }),
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
  } as unknown as BridgeClient;
  await settings.load(bridge);
  settings.setEditingProvider('custom');
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(ProviderEditor, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
  });
  try {
    flushSync();
    const trigger = host.querySelector<HTMLButtonElement>('[data-settings-sort-row="first"] [data-model-edit]')!;
    trigger.click();
    flushSync();
    const panel = document.getElementById(trigger.getAttribute('aria-controls')!)!;
    const name = panel.querySelector<HTMLInputElement>('input[id$="-name"]')!;
    name.value = 'Renamed';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(save).not.toHaveBeenCalled();
    name.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();
    trigger.click();
    expect(save).toHaveBeenCalledTimes(1);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    first.resolve({ type: 'environmentFailed' });
    await vi.waitFor(() => {
      flushSync();
      expect(host.textContent).toContain(m.settings_models_environment_save_failed());
    });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(name.value).toBe('Renamed');
    expect(trigger.textContent).toContain('Original');

    name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    flushSync();
    trigger.click();
    expect(save).toHaveBeenCalledTimes(2);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    retry.resolve();
    await vi.waitFor(() => {
      flushSync();
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
    });
    expect(trigger.textContent).toContain('Renamed');
  } finally {
    await unmount(component);
    host.remove();
    settings.discardProviderSettings();
  }
});

it('本地修改不刷新目录，重开详情时同连接刷新失败仍保留列表', async () => {
  type CatalogResult = { providerId: string; models: { model: string; displayName: string }[] };
  const first = Promise.withResolvers<CatalogResult>();
  const refresh = Promise.withResolvers<CatalogResult>();
  const retry = Promise.withResolvers<CatalogResult>();
  const catalog = vi
    .fn<() => Promise<CatalogResult>>()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(refresh.promise)
    .mockReturnValueOnce(retry.promise);
  let env: Record<string, string> = {
    DEEPSEEK_API_KEY: 'test-key',
    DEEPSEEK_MODEL_NAME: 'deepseek-flash',
  };
  const bridge = {
    loadUserEnv: async () => ({ ...env }),
    saveModelConnection: async (form: ModelConnectionForm) => {
      env = mockSavedModelEnv(env, form);
      return { type: 'saved', env };
    },
    modelConfigurationRead: async () => ({ modelProvider: 'deepseek', model: 'deepseek-flash' }),
    modelConfigurationWrite: async () => {},
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
    providerModelCatalog: catalog,
  } as unknown as BridgeClient;
  await settings.load(bridge);
  settings.setEditingProvider('deepseek');
  const host = document.createElement('div');
  document.body.append(host);
  const render = () =>
    mount(ProviderEditor, {
      target: host,
      context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    });
  let component = render();
  const waitFor = async (assert: () => void) =>
    vi.waitFor(() => {
      flushSync();
      assert();
    });
  const selectedText = () => host.querySelector('[data-model-edit][aria-current="true"]')?.textContent;
  try {
    await waitFor(() => expect(catalog).toHaveBeenCalledTimes(1));
    expect(host.textContent).toContain(m.settings_models_loading_catalog());
    expect(host.querySelector('[data-settings-sort-row]')).toBeNull();
    expect(host.textContent).not.toContain(m.settings_models_source_configured());

    first.resolve({
      providerId: 'deepseek',
      models: [{ model: 'deepseek-flash', displayName: 'DeepSeek Flash' }],
    });
    await waitFor(() => expect(selectedText()).toContain('DeepSeek Flash'));
    expect(selectedText()).toContain(m.settings_models_source_service());

    settings.setModelInventory({
      ...settings.modelInventory,
      order: ['deepseek-flash'],
    });
    await settings.saveProviderSettings();
    flushSync();
    expect(catalog).toHaveBeenCalledTimes(1);

    await unmount(component);
    component = render();
    await waitFor(() => expect(catalog).toHaveBeenCalledTimes(2));
    const slot = host.querySelector('[data-model-catalog-status]')!;
    const row = host.querySelector('[data-settings-sort-row]');
    expect(slot.querySelector('[data-catalog-loading]')).not.toBeNull();
    expect(selectedText()).toContain('DeepSeek Flash');
    expect(host.textContent).not.toContain(m.settings_models_source_configured());

    refresh.reject(new Error('目录不可用'));
    await waitFor(() =>
      expect(host.textContent).toContain(m.settings_models_catalog_refresh_failed()),
    );
    expect(selectedText()).toContain('DeepSeek Flash');

    const retryButton = [...host.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === m.settings_models_catalog_retry(),
    );
    expect(retryButton).toBeDefined();
    expect(retryButton?.closest('[data-model-catalog-status]')).toBe(slot);
    expect(host.querySelector('[data-settings-sort-row]')).toBe(row);
    retryButton!.click();
    await waitFor(() => expect(catalog).toHaveBeenCalledTimes(3));
    expect(slot.querySelector('[data-catalog-loading]')).not.toBeNull();
    expect(host.querySelector('[data-settings-sort-row]')).toBe(row);
    expect(selectedText()).toContain('DeepSeek Flash');

    // 空目录是成功返回，只有这时才确定已配置模型不在目录中。
    retry.resolve({ providerId: 'deepseek', models: [] });
    await waitFor(() => expect(selectedText()).toContain(m.settings_models_source_configured()));
    expect(selectedText()).toContain('deepseek-flash');
  } finally {
    await unmount(component);
    host.remove();
    settings.discardProviderSettings();
  }
});

it('更换地址后即使新连接读取失败，也不把旧模型显示为来自服务', async () => {
  type CatalogResult = { providerId: string; models: { model: string; displayName: string }[] };
  const pending = Promise.withResolvers<CatalogResult>();
  const catalog = vi
    .fn<() => Promise<CatalogResult>>()
    .mockResolvedValueOnce({
      providerId: 'deepseek',
      models: [{ model: 'old-model', displayName: 'Old Model' }],
    })
    .mockReturnValueOnce(pending.promise);
  let env: Record<string, string> = { DEEPSEEK_API_KEY: 'test-key' };
  const bridge = {
    loadUserEnv: async () => ({ ...env }),
    saveModelConnection: async (form: ModelConnectionForm) => {
      env = mockSavedModelEnv(env, form);
      return { type: 'saved', env };
    },
    modelConfigurationRead: async () => ({ modelProvider: 'deepseek' }),
    modelConfigurationWrite: async () => {},
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
    providerModelCatalog: catalog,
  } as unknown as BridgeClient;
  await settings.load(bridge);
  settings.setEditingProvider('deepseek');
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(ProviderEditor, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
  });
  const waitFor = (assert: () => void) =>
    vi.waitFor(() => {
      flushSync();
      assert();
    });
  try {
    await waitFor(() => expect(host.textContent).toContain('Old Model'));
    settings.setBaseUrl('https://new.example/v1');
    await settings.saveProviderSettings();
    await waitFor(() => expect(catalog).toHaveBeenCalledTimes(2));
    expect(host.textContent).not.toContain('Old Model');
    pending.reject(new Error('HTTP 401'));
    await waitFor(() =>
      expect(host.textContent).toContain(m.settings_models_catalog_unavailable()),
    );
    expect(host.textContent).not.toContain('Old Model');
  } finally {
    await unmount(component);
    host.remove();
    settings.discardProviderSettings();
  }
});

it('模型操作即时保存，手动字段提交时校验，重复点击模型行收起', async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: media === SPLIT_LAYOUT_MEDIA_QUERY,
    media,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  let env: Record<string, string> = { DEEPSEEK_API_KEY: 'test-key', DEEPSEEK_MODEL_NAME: 'a' };
  const write = vi.fn(async (form: ModelConnectionForm) => {
    env = mockSavedModelEnv(env, form);
    return { type: 'saved', env };
  });
  const bridge = {
    loadUserEnv: async () => ({ ...env }),
    saveModelConnection: write,
    modelConfigurationRead: async () => ({ modelProvider: 'deepseek', model: 'a' }),
    userInstructionsRead: async () => ({ source: 'none', text: '' }),
    providerModelCatalog: async () => ({
      providerId: 'deepseek',
      models: [{ model: 'a', displayName: 'Model A' }],
    }),
  } as unknown as BridgeClient;
  await settings.load(bridge);
  settings.setEditingProvider('deepseek');
  const host = document.createElement('div');
  document.body.append(host);
  let component = mount(ProviderEditor, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
  });
  const click = (label: string, last = false) => {
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('button')].filter(
      (item) => item.textContent?.trim() === label || item.getAttribute('aria-label') === label,
    );
    const button = last ? buttons.at(-1) : buttons[0];
    expect(button, label).toBeDefined();
    button!.click();
    flushSync();
  };
  const fill = (id: string, value: string) => {
    const input = document.getElementById(id.slice(1)) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
  };
  const editPanel = () =>
    document.getElementById(
      host.querySelector('[data-model-edit][aria-expanded="true"]')!.getAttribute('aria-controls')!,
    )!;
  const chooseDefault = () => {
    editPanel().querySelector<HTMLButtonElement>('[role="switch"]')!.click();
    flushSync();
  };
  const idInput = () => editPanel().querySelector<HTMLInputElement>('input[id$="-id"]')!;
  const saved = (calls: number) => vi.waitFor(() => {
    flushSync();
    expect(write).toHaveBeenCalledTimes(calls);
    expect(settings.providerSaveState).toBe('idle');
  });
  try {
    await vi.waitFor(() => {
      flushSync();
      expect(host.textContent).toContain('Model A');
    });
    expect(host.querySelector('select')).toBeNull();
    expect(
      host.querySelector('[data-model-edit][aria-current="true"]')?.closest('[data-settings-sort-row]')
        ?.textContent,
    ).toContain(m.model_selector_default());
    const serviceRemoveLabel = m.settings_models_remove_named({ name: 'Model A' });
    expect(host.querySelector(`button[aria-label="${serviceRemoveLabel}"]`)).toBeNull();
    const modelHeading = host.querySelector('#settings-model-choice-label')?.parentElement;
    const addButtons = [...host.querySelectorAll('button')].filter(
      (button) => button.textContent?.trim() === m.settings_models_add_model(),
    );
    expect(addButtons).toHaveLength(1);
    expect(modelHeading?.contains(addButtons[0])).toBe(false);
    expect(addButtons[0].classList.contains('border-dashed')).toBe(true);
    expect(
      host.querySelector('[data-settings-sort-row="a"]')!.compareDocumentPosition(addButtons[0]) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    click(m.settings_models_add_model());
    click(m.settings_models_add_model(), true);
    expect(host.textContent).toContain(m.settings_models_add_required());
    fill('#settings-model-name', '  ');
    fill('#settings-model-id', ' a ');
    click(m.settings_models_add_model(), true);
    await saved(1);
    expect(host.textContent).toContain(m.settings_models_duplicate_badge());
    expect(settings.modelInventory.manual).toEqual([{ id: 'a', name: 'a' }]);
    expect(
      host.querySelectorAll('[data-model-edit][aria-current="true"]'),
    ).toHaveLength(1);
    expect(host.querySelectorAll('[data-settings-sort-handle]')).toHaveLength(1);
    const duplicateButton = [...host.querySelectorAll<HTMLButtonElement>('[data-model-edit]')].find(
      (item) => item.textContent?.includes(m.settings_models_duplicate_badge()),
    )!;
    duplicateButton.click();
    flushSync();
    expect(duplicateButton.getAttribute('aria-expanded')).toBe('true');
    expect(editPanel().parentElement?.contains(duplicateButton)).toBe(true);
    expect(editPanel().parentElement?.querySelector('[aria-current="true"]')).toBeNull();
    expect(duplicateButton.closest('.bg-surface-selected')).not.toBeNull();
    expect(host.querySelector('[data-model-edit][aria-current="true"]')?.closest('.bg-surface-selected')).toBeNull();
    duplicateButton.click();
    flushSync();

    // 再添加相同手动 ID 才报错，且错误跟随模型 ID 字段。
    click(m.settings_models_add_model());
    fill('#settings-model-name', 'Another A');
    fill('#settings-model-id', 'a');
    click(m.settings_models_add_model(), true);
    expect(
      host
        .querySelector('label[for="settings-model-id"]')
        ?.parentElement?.querySelector('[role="alert"]')?.textContent,
    ).toContain(m.settings_models_duplicate());
    expect(settings.modelInventory.manual).toEqual([{ id: 'a', name: 'a' }]);
    click(m.common_cancel());

    click(m.settings_models_remove_named({ name: 'a' }));
    expect(dialogStore.options?.intent).toBe('danger');
    expect(write).toHaveBeenCalledTimes(1);
    dialogStore.close();
    expect(settings.modelInventory.manual).toEqual([{ id: 'a', name: 'a' }]);
    click(m.settings_models_remove_named({ name: 'a' }));
    dialogStore.options?.onConfirm();
    dialogStore.close();
    await saved(2);
    expect(settings.modelInventory.manual).toEqual([]);
    expect(settings.modelInventory.excluded).toEqual([]);
    expect(host.textContent).not.toContain(m.settings_models_duplicate_badge());
    expect(settings.modelId).toBe('a');
    expect(host.textContent).toContain('Model A');
    click(m.settings_models_add_model());
    fill('#settings-model-name', 'My Model');
    fill('#settings-model-id', 'my-model');
    click(m.settings_models_add_model(), true);
    await saved(3);
    const modelButton = [...host.querySelectorAll<HTMLButtonElement>('[data-model-edit]')].find((item) =>
      item.textContent?.includes('My Model'),
    )!;
    modelButton.click();
    flushSync();
    expect(settings.modelId).toBe('a');
    expect(editPanel().querySelector<HTMLInputElement>('input[id$="-id"]')?.value).toBe('my-model');
    chooseDefault();
    await saved(4);
    expect(editPanel().querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true');
    expect(editPanel().querySelectorAll('button:not([role="switch"])')).toHaveLength(0);
    expect([...host.querySelectorAll('button')].filter(
      (button) => button.textContent?.trim() === m.settings_save(),
    )).toHaveLength(0);
    expect(settings.modelId).toBe('my-model');
    fill(`#${editPanel().id}-name`, 'Edited Model');
    fill(`#${editPanel().id}-id`, '');
    idInput().dispatchEvent(new Event('change', { bubbles: true }));
    modelButton.click();
    flushSync();
    expect(modelButton.getAttribute('aria-expanded')).toBe('true');
    expect(editPanel().textContent).toContain(m.settings_models_add_required());
    expect(write).toHaveBeenCalledTimes(4);
    fill(`#${editPanel().id}-id`, 'edited-model');
    const handle = host.querySelector('[data-settings-sort-row="my-model"] [data-settings-sort-handle]')!;
    handle.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }),
    );
    await saved(5);
    expect(settings.modelId).toBe('my-model');
    expect(settings.modelInventory.manual).toEqual([{ id: 'my-model', name: 'My Model' }]);
    idInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
    expect(write).toHaveBeenCalledTimes(5);
    idInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await saved(6);
    expect(settings.modelId).toBe('edited-model');
    expect(JSON.parse(env.DEEPSEEK_MODEL_LIST).manual).toEqual([
      { id: 'edited-model', name: 'Edited Model' },
    ]);
    expect(JSON.parse(env.DEEPSEEK_MODEL_LIST).order).toEqual(['edited-model', 'a']);
    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: 'deepseek', modelId: 'edited-model' }),
    );
    expect(editPanel().closest('[data-settings-sort-row]')?.getAttribute('data-settings-sort-row')).toBe('edited-model');
    await unmount(component);
    await settings.load(bridge);
    component = mount(ProviderEditor, {
      target: host,
      context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    });
    await vi.waitFor(() => {
      flushSync();
      expect(host.textContent).toContain('Edited Model');
      expect(host.textContent).toContain('Model A');
    });
    expect(
      [...host.querySelectorAll<HTMLElement>('[data-settings-sort-row]')].map(
        (row) => row.dataset.settingsSortRow,
      ),
    ).toEqual(['edited-model', 'a']);
    const serviceButton = [...host.querySelectorAll<HTMLButtonElement>('[data-model-edit]')].find(
      (item) => item.textContent?.includes('Model A'),
    )!;
    serviceButton.click();
    flushSync();
    expect(settings.modelId).toBe('edited-model');
    expect(editPanel().querySelector<HTMLInputElement>('input[id$="-name"]')?.value).toBe('Model A');
    expect(editPanel().querySelectorAll('input:disabled')).toHaveLength(2);
    expect(editPanel().querySelectorAll('button:not([role="switch"])')).toHaveLength(0);
    expect(serviceButton.getAttribute('aria-expanded')).toBe('true');
    expect(serviceButton.closest('.bg-surface-selected')).not.toBeNull();
    expect(host.querySelector('[data-model-edit][aria-current="true"]')?.closest('.bg-surface-selected')).toBeNull();
    chooseDefault();
    await saved(7);
    expect(editPanel().querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true');
    expect(settings.modelId).toBe('a');
    serviceButton.click();
    flushSync();
    expect(serviceButton.getAttribute('aria-expanded')).toBe('false');
    expect(settings.modelId).toBe('a');
    click(m.settings_models_remove_named({ name: 'Edited Model' }));
    expect(write).toHaveBeenCalledTimes(7);
    dialogStore.options?.onConfirm();
    dialogStore.close();
    await saved(8);
    expect(host.textContent).not.toContain('Edited Model');
    expect(host.querySelector('[data-model-edit][aria-expanded="true"]')).toBeNull();
    expect([...host.querySelectorAll('button')].some(
      (button) =>
        button.textContent?.trim() === m.settings_save() && !button.closest('[data-settings-sort-row]'),
    )).toBe(false);
    expect(JSON.parse(env.DEEPSEEK_MODEL_LIST).manual).toEqual([]);
  } finally {
    await unmount(component);
    host.remove();
    settings.discardProviderSettings();
    vi.unstubAllGlobals();
  }
});
