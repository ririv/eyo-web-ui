// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';
import type { BridgeClient } from '$lib/appServer';
import type { ProviderCatalogModel } from '$lib/settings/providerCatalog';
import { providerCatalogsFor, providerCatalogTarget } from '$lib/settings/providerModelCatalogs';
import { findModelProvider } from '$lib/settings/providers';
import { settings } from '$lib/stores/settings.svelte';
import * as m from '$lib/paraglide/messages.js';
import { MODEL_CONNECTION_PREFERENCES_STORAGE_KEY } from '$lib/storageKeys';
import {
  deepseekModel,
  model,
  render,
  trigger,
  settled,
  loaded,
  openModelMenu,
  selectModel,
} from './modelSelectorTestHarness';

it('切到另一供应商的会话、空白会话再回来，只换当前选择，不重拉连接和目录', async () => {
  const { bridge, session } = render({
    providerEnv: { DEEPSEEK_API_KEY: 'test-key' },
    catalogs: { openai: [model], deepseek: [deepseekModel] },
  });
  await loaded();
  openModelMenu();
  await vi.waitFor(() => expect(document.body.textContent).toContain(deepseekModel.displayName));

  const readThread = bridge.threadModelContext.getMockImplementation()!;
  bridge.threadModelContext.mockImplementation(async (id) => {
    const context = await readThread(id);
    return id === 'thread-b'
      ? { ...context, modelProvider: 'deepseek', model: deepseekModel.model }
      : context;
  });
  // 模拟目录服务此刻离线：会话导航不应该访问它，更不该因此报告模型失效。
  bridge.providerModelCatalog.mockRejectedValue(new Error('目录离线'));
  bridge.loadUserEnv.mockRejectedValue(new Error('连接配置暂不可读'));
  for (const [threadId, expected] of [
    ['thread-b', deepseekModel], [null, model], ['thread-a', model],
  ] as const) {
    session.set('current', { threadId, streamedText: '', running: false });
    await settled();
    await loaded(expected.displayName);
    expect(document.querySelector('button.app-list-row:has(.lucide-check)')?.textContent)
      .toContain(expected.displayName);
    expect(document.querySelector('[data-catalog-failure-summary], button .lucide-circle-alert')).toBeNull();
    expect(document.body.textContent).not.toContain(m.model_selector_current_unavailable());
  }
  expect(bridge.loadUserEnv).toHaveBeenCalledTimes(1);
  expect(bridge.providerModelCatalog.mock.calls.map(([id]) => id).sort()).toEqual(['deepseek', 'openai']);
  expect(bridge.threadModelContext.mock.calls).toEqual([['thread-a'], ['thread-b'], ['thread-a']]);
  expect(bridge.modelConfigurationRead).toHaveBeenCalledOnce();
});

it('服务目录和手动添加有同 ID 时，选择器只显示服务条目', async () => {
  const service = {
    ...model,
    id: 'deepseek-flash',
    model: 'deepseek-flash',
    displayName: '服务模型',
  };
  const manualName = '手动添加的 Flash';
  const { bridge } = render({
    model: service,
    providerId: 'deepseek',
    active: true,
    providerEnv: {
      DEEPSEEK_MODEL_LIST: JSON.stringify({
        manual: [{ id: service.model, name: manualName }],
        excluded: [],
        order: [],
      }),
    },
  });
  await loaded(service.displayName);
  trigger().click();
  flushSync();

  const rows = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] fieldset button')];
  const serviceRows = rows.filter((row) => row.textContent?.includes(service.displayName));
  expect(serviceRows).toHaveLength(1);
  expect(rows.some((row) => row.textContent?.includes(manualName))).toBe(false);
  expect(bridge.selectThreadModelConfiguration).not.toHaveBeenCalled();
  serviceRows[0].click();
  await settled();
  expect(bridge.selectThreadModelConfiguration).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ modelProvider: 'deepseek', model: service.model }),
  );
});

it('服务条目移出目录后，选择器显示手动条目', async () => {
  const service = {
    ...model,
    id: 'deepseek-flash',
    model: 'deepseek-flash',
    displayName: '服务模型',
  };
  const manualName = '手动添加的 Flash';
  const { bridge } = render({
    providerEnv: {
      DEEPSEEK_API_KEY: 'test-key',
      DEEPSEEK_MODEL_LIST: JSON.stringify({
        manual: [{ id: service.model, name: manualName }],
        excluded: [],
        order: [],
      }),
    },
    catalogs: { deepseek: [] },
  });
  await loaded();
  await vi.waitFor(() =>
    expect(bridge.providerModelCatalog).toHaveBeenCalledWith('deepseek', expect.anything()),
  );
  trigger().click();
  flushSync();
  const picker = document.querySelector('[role="dialog"]')!;
  expect(picker.textContent).toContain(manualName);
  expect(picker.textContent).not.toContain(m.settings_models_duplicate_badge());
});

it('选择器即时跟随设置中的连接排序和开关，不重载目录或切换当前模型', async () => {
  const { bridge } = render({
    providerEnv: { DEEPSEEK_API_KEY: 'test-key' },
    catalogs: {
      deepseek: [
        {
          ...model,
          id: 'deepseek-flash',
          model: 'deepseek-flash',
          displayName: 'DeepSeek Flash',
        },
      ],
    },
  });
  try {
    await loaded();
    trigger().click();
    flushSync();
    const picker = document.querySelector('[role="dialog"]')!;
    const expectOrder = (first: string, second: string) => {
      const content = picker.textContent!;
      expect(content.indexOf(first)).toBeGreaterThanOrEqual(0);
      expect(content.indexOf(first)).toBeLessThan(content.indexOf(second));
    };
    expectOrder('GPT-5.2', 'DeepSeek Flash');
    settings.reorderModelConnections(['deepseek', 'openai']);
    flushSync();
    expectOrder('DeepSeek Flash', 'GPT-5.2');

    settings.setModelConnectionEnabled('openai', false);
    flushSync();
    expect(picker.querySelector('fieldset[aria-label]')?.textContent).not.toContain('GPT-5.2');
    expect(trigger().getAttribute('aria-label')).toContain('GPT-5.2');
    expect(picker.textContent).toContain('DeepSeek Flash');

    settings.setModelConnectionEnabled('deepseek', false);
    flushSync();
    expect(picker.textContent).toContain(m.model_selector_all_connections_disabled());
    settings.setModelConnectionEnabled('openai', true);
    flushSync();
    expect(picker.textContent).toContain('GPT-5.2');
    settings.setModelConnectionEnabled('deepseek', true);
    flushSync();
    expectOrder('DeepSeek Flash', 'GPT-5.2');
    expect(bridge.modelConfigurationRead).not.toHaveBeenCalled();
    expect(bridge.providerModelCatalog).toHaveBeenCalledTimes(2);
    expect(bridge.modelConfigurationWrite).not.toHaveBeenCalled();
    expect(bridge.selectThreadModelConfiguration).not.toHaveBeenCalled();
  } finally {
    localStorage.removeItem(MODEL_CONNECTION_PREFERENCES_STORAGE_KEY);
    await settings.load(bridge as unknown as BridgeClient);
  }
});

it('停用只改变选择器行，不切换当前模型，也不影响其他供应商的同 ID 模型', async () => {
  const { bridge } = render({
    providerEnv: { DEEPSEEK_API_KEY: 'mock-key' },
    catalogs: { deepseek: [{ ...model, displayName: 'DeepSeek same ID' }] },
  });
  const options = () => document.querySelector('fieldset[aria-label]')?.textContent;
  try {
    await loaded();
    openModelMenu();
    expect(options()).toContain(model.displayName);
    await vi.waitFor(() => expect(options()).toContain('DeepSeek same ID'));
    settings.setModelChoiceEnabled('openai', model.model, false);
    flushSync();
    expect(options()).not.toContain(model.displayName);
    expect(options()).toContain('DeepSeek same ID');
    expect(trigger().getAttribute('aria-label')).toContain(model.displayName);
    expect(bridge.selectThreadModelConfiguration).not.toHaveBeenCalled();
    expect(bridge.modelConfigurationWrite).not.toHaveBeenCalled();
    settings.setModelChoiceEnabled('openai', model.model, true);
    flushSync();
    expect(options()).toContain(model.displayName);
  } finally {
    settings.setModelChoiceEnabled('openai', model.model, true);
  }
});

function catalogRetryButton() {
  return document.querySelector<HTMLButtonElement>('[data-model-catalog-status] button');
}

it('单个供应商目录失败仍保留其它模型，重试仅请求该目录', async () => {
  const { bridge } = render({ providerEnv: { DEEPSEEK_API_KEY: 'mock-key' } });
  await loaded();
  const deepseek = {
    ...model,
    id: 'deepseek-flash',
    model: 'deepseek-flash',
    displayName: 'DeepSeek Flash',
  };
  const read = bridge.providerModelCatalog.getMockImplementation()!;
  let unavailable = true;
  bridge.providerModelCatalog.mockImplementation(async (providerId) => {
    if (providerId !== 'deepseek') return read(providerId);
    if (unavailable) throw new Error('HTTP 401');
    return { providerId, models: [deepseek] };
  });
  window.dispatchEvent(new CustomEvent('debug/model/reload', { detail: { type: 'refresh' } }));
  await settled();
  trigger().click();
  await vi.waitFor(() => expect(catalogRetryButton()).not.toBeNull());
  const retry = catalogRetryButton()!;
  const slot = retry.closest('[data-model-catalog-status]')!;
  const heading = slot.parentElement?.previousElementSibling;
  const summary = heading?.querySelector('[data-catalog-failure-summary]');
  expect(summary?.previousElementSibling?.textContent?.trim()).toBe('DeepSeek');
  expect(summary?.classList.contains('text-warning')).toBe(true);
  expect(slot.parentElement?.classList.contains('ml-auto')).toBe(true);
  expect(retry.querySelector('svg')).not.toBeNull();
  expect(retry.textContent?.trim()).toBe('');
  expect(retry.getAttribute('aria-label')).toBe(
    m.model_selector_catalog_retry_provider({ provider: 'DeepSeek' }),
  );
  expect(retry.classList.contains('touch-target')).toBe(true);
  expect(retry.dataset.foregroundHover).toBe('neutral');
  expect(retry.querySelector('[data-foreground-tint] svg')).not.toBeNull();
  expect(slot.querySelector('[role="status"]')?.textContent?.trim()).toBe(
    m.settings_models_catalog_refresh_failed(),
  );
  expect(summary?.textContent?.trim()).toBe(m.model_selector_catalog_refresh_failed_short());
  expect(document.body.textContent).toContain('GPT-5.2');
  expect(document.body.textContent).not.toContain('HTTP 401');
  bridge.providerModelCatalog.mockClear();
  unavailable = false;
  retry.click();
  await settled();
  await vi.waitFor(() => expect(catalogRetryButton()).toBeNull());
  expect(document.body.textContent).toContain('GPT-5.2');
  expect(document.body.textContent).toContain('DeepSeek Flash');
  expect(bridge.providerModelCatalog).toHaveBeenCalledExactlyOnceWith(
    'deepseek',
    expect.anything(),
  );
  expect(bridge.attachToAppServer).not.toHaveBeenCalled();
});

it.each(['已保存的默认模型', '当前会话的模型'])(
  '首次加载失败前后及重试期间，都不隐藏%s',
  async (source) => {
    const flash = { ...deepseekModel, id: 'deepseek-flash', model: 'deepseek-flash' };
    const initial = Promise.withResolvers<ProviderCatalogModel[]>();
    const { bridge } = render({
      providerEnv:
        source === '已保存的默认模型'
          ? { DEEPSEEK_API_KEY: 'mock-key', DEEPSEEK_MODEL_NAME: 'deepseek-flash' }
          : { DEEPSEEK_API_KEY: 'mock-key' },
      ...(source === '当前会话的模型' ? { providerId: 'deepseek', model: flash } : {}),
      catalogs: { deepseek: initial.promise },
    });
    await vi.waitFor(() =>
      expect(bridge.providerModelCatalog).toHaveBeenCalledWith('deepseek', expect.anything()),
    );
    await loaded(source === '当前会话的模型' ? flash.model : model.displayName);
    openModelMenu();
    const rows = () => [...document.querySelectorAll<HTMLButtonElement>('fieldset button')];
    const row = rows().find((button) => button.textContent?.trim() === flash.model);
    const header = row?.previousElementSibling;
    const slot = header?.querySelector('[data-model-catalog-status]');
    expect(document.body.textContent).toContain(m.model_selector_loading());
    expect(row).toBeDefined();
    expect(row?.matches(':disabled')).toBe(false);
    expect(slot?.querySelector('[data-catalog-loading]')).toBeTruthy();

    initial.reject(new Error('目录连接超时'));
    await vi.waitFor(() => expect(catalogRetryButton()).not.toBeNull());
    expect(catalogRetryButton()?.closest('[data-model-catalog-status]')).toBe(slot);
    expect(header?.querySelector('[data-catalog-failure-summary]')?.textContent?.trim()).toBe(
      m.model_selector_catalog_provider_failed(),
    );
    expect(rows()).toContain(row);
    expect(row?.previousElementSibling).toBe(header);

    const retry = Promise.withResolvers<{ providerId: string; models: ProviderCatalogModel[] }>();
    bridge.providerModelCatalog.mockReturnValueOnce(retry.promise);
    catalogRetryButton()!.click();
    flushSync();
    expect(document.body.textContent).toContain(m.model_selector_catalog_refreshing());
    expect(slot?.querySelector('[data-catalog-loading]')).toBeTruthy();
    expect(header?.querySelector('[data-catalog-failure-summary]')).toBeNull();
    expect(rows()).toContain(row);
    expect(row?.previousElementSibling).toBe(header);
    expect(row?.matches(':disabled')).toBe(false);

    retry.resolve({ providerId: 'deepseek', models: [flash] });
    await vi.waitFor(() => {
      flushSync();
      expect(rows().filter((button) => button.textContent?.includes(flash.displayName))).toEqual([
        row,
      ]);
    });
    expect(rows().some((button) => button.textContent?.trim() === 'deepseek-flash')).toBe(false);
  },
);

it('DeepSeek 目录未返回时可以选择 ChatGPT，远程目录返回后原地补上', async () => {
  const slow = Promise.withResolvers<ProviderCatalogModel[]>();
  const { bridge } = render({
    providerEnv: { DEEPSEEK_API_KEY: 'mock-key' },
    catalogs: { deepseek: slow.promise },
  });
  await loaded();
  openModelMenu();
  expect(document.body.textContent).toContain(m.model_selector_loading());
  expect(document.body.textContent).not.toContain('DeepSeek Flash');
  await selectModel('GPT-5.2');
  expect(bridge.selectThreadModelConfiguration).toHaveBeenCalledWith(
    expect.objectContaining({ modelProvider: 'openai', model: 'gpt-5.2' }),
  );
  openModelMenu();
  slow.resolve([deepseekModel]);
  await vi.waitFor(() => {
    flushSync();
    expect(document.body.textContent).toContain('DeepSeek Flash');
  });
});

it('有旧目录时只在供应商标题右侧显示刷新状态，旧模型仍可选', async () => {
  const env = { DEEPSEEK_API_KEY: 'mock-key' };
  const { bridge } = render({ providerEnv: env, catalogs: { deepseek: [deepseekModel] } });
  await loaded();
  openModelMenu();
  const deepseekRow = () =>
    [...document.querySelectorAll<HTMLButtonElement>('fieldset button')].find((button) =>
      button.textContent?.includes('DeepSeek Flash'),
    );
  await vi.waitFor(() => expect(deepseekRow()).toBeDefined());
  const row = deepseekRow();
  const refresh = Promise.withResolvers<{ providerId: string; models: ProviderCatalogModel[] }>();
  bridge.providerModelCatalog.mockReturnValueOnce(refresh.promise);
  const target = providerCatalogTarget(findModelProvider('deepseek')!, env)!;
  const pending = providerCatalogsFor(bridge).request(target, 'refresh');
  flushSync();

  const statuses = [...document.querySelectorAll('[role="status"]')];
  const status = statuses.find((status) =>
    status.textContent?.includes(m.model_selector_catalog_refreshing()),
  );
  const slot = status?.closest('[data-model-catalog-status]');
  expect(slot?.parentElement?.previousElementSibling?.textContent?.trim()).toBe(
    target.provider.name,
  );
  expect(slot?.parentElement?.classList.contains('ml-auto')).toBe(true);
  expect(slot?.querySelector('[data-catalog-loading]')).toBeTruthy();
  expect(document.body.textContent).not.toContain(m.model_selector_loading());
  expect(deepseekRow()).toBe(row);
  expect(row?.disabled).toBe(false);
  expect(row?.closest('fieldset')?.disabled).toBe(false);

  refresh.resolve({ providerId: 'deepseek', models: [deepseekModel] });
  await pending;
  flushSync();
  expect(document.body.textContent).not.toContain(m.model_selector_catalog_refreshing());
});

async function editNewConnection(bridge: ReturnType<typeof render>['bridge']) {
  await settings.load(bridge as unknown as BridgeClient);
  settings.setEditingProvider('custom');
  settings.setBaseUrl('http://localhost:8080/v1');
  settings.setModelId('added-model');
}

it('保存新增连接后原地刷新模型目录，不需要切换会话或重建选择器', async () => {
  const { bridge } = render();
  await loaded();
  await editNewConnection(bridge);
  const button = trigger();
  const readsBeforeSave = bridge.modelConfigurationRead.mock.calls.length;
  const revision = settings.providerConfigurationRevision;
  await settings.saveProviderSettings();
  await loaded();
  expect(settings.providerConfigurationRevision).toBe(revision + 1);
  expect(bridge.modelConfigurationRead).toHaveBeenCalledTimes(readsBeforeSave);
  expect(bridge.threadModelContext.mock.calls).toEqual([['thread-a']]);
  expect(bridge.providerModelCatalog.mock.calls.map(([id]) => id)).toEqual(['openai', 'custom']);
  expect(trigger()).toBe(button);
  expect(trigger().textContent?.trim()).toBe('');
  button.click();
  flushSync();
  expect(document.body.textContent).toContain('added-model');
});

it('保存模型排序立即更新选择器，不发目录或线程请求', async () => {
  const { bridge } = render({
    providerEnv: { DEEPSEEK_API_KEY: 'mock-key' },
    catalogs: {
      deepseek: [
        deepseekModel,
        { ...deepseekModel, id: 'fresh-pro', model: 'fresh-pro', displayName: 'DeepSeek Pro' },
      ],
    },
  });
  await loaded();
  await settings.load(bridge as unknown as BridgeClient);
  settings.setEditingProvider('deepseek');
  openModelMenu();
  const deepseekOrder = () =>
    [...document.querySelectorAll('fieldset button')]
      .map((button) => button.textContent?.trim())
      .filter((name) => name?.startsWith('DeepSeek'));
  expect(deepseekOrder()).toEqual(['DeepSeek Flash', 'DeepSeek Pro']);
  settings.setModelInventory({
    ...settings.modelInventory,
    order: ['fresh-pro', 'fresh-ds'],
  });
  await settings.saveProviderSettings();
  flushSync();
  expect(deepseekOrder()).toEqual(['DeepSeek Pro', 'DeepSeek Flash']);
  expect(trigger().getAttribute('aria-busy')).toBe('false');
  expect(bridge.providerModelCatalog.mock.calls.map(([id]) => id)).toEqual(['openai', 'deepseek']);
  expect(bridge.threadModelContext).toHaveBeenCalledOnce();
});

it('编辑或放弃未保存的模型连接草稿不刷新选择器', async () => {
  const { bridge } = render();
  await loaded();
  await settings.load(bridge as unknown as BridgeClient);
  const readsBeforeEdit = bridge.modelConfigurationRead.mock.calls.length;
  const revision = settings.providerConfigurationRevision;
  settings.setEditingProvider('custom');
  settings.setModelId('unsaved-model');
  await settled();
  settings.discardProviderSettings();
  await settled();
  expect(settings.providerConfigurationRevision).toBe(revision);
  expect(bridge.modelConfigurationRead).toHaveBeenCalledTimes(readsBeforeEdit);
  expect(trigger().getAttribute('aria-busy')).toBe('false');
});

it('连接保存失败不发布成功版本，也不触发模型读取', async () => {
  const { bridge } = render();
  await loaded();
  await editNewConnection(bridge);
  const readsBeforeSave = bridge.modelConfigurationRead.mock.calls.length;
  const revision = settings.providerConfigurationRevision;
  bridge.saveModelConnection.mockResolvedValueOnce({ type: 'definitionFailed' });
  await expect(settings.saveProviderSettings()).rejects.toMatchObject({
    step: 'definition',
  });
  await settled();
  expect(settings.providerConfigurationRevision).toBe(revision);
  expect(bridge.modelConfigurationRead).toHaveBeenCalledTimes(readsBeforeSave);
  expect(trigger().getAttribute('aria-busy')).toBe('false');
});
