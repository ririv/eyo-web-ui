import { expect, it, vi } from 'vitest';
import { BuildFeature } from '../buildFeatures';
import type { ProviderCatalogModel } from './providerCatalog';
import { providerCatalogsFor, providerCatalogTarget, readUpdatedOpenAiCatalog, openAiCatalogTarget } from './providerModelCatalogs';
import { findModelProvider } from './providers';

const deepseek = findModelProvider('deepseek')!;
const model = { model: 'deepseek-flash' } as ProviderCatalogModel;

it('只有已配置且可用的远程连接才构造目录请求', () => {
  expect(providerCatalogTarget(deepseek, {}, [])).toBeNull();
  expect(
    providerCatalogTarget(
      findModelProvider('custom')!,
      { CUSTOM_BASE_URL: 'http://localhost:8080/v1' },
      [],
    )?.source,
  ).toEqual({
    type: 'remote',
    baseUrl: 'http://localhost:8080/v1',
    adapter: 'openaiCompatible',
    authentication: { type: 'none' },
  });
});

it('不启用实验性功能时仍允许读取 ChatGPT 原生模型目录', () => {
  expect(providerCatalogTarget(findModelProvider('openai')!, {}, [])?.source).toEqual({
    type: 'host',
  });
});

it('本地清单共享在途请求和目录结果，目录协议独立于模型调用协议', async () => {
  const providerModelCatalog = vi.fn(async (providerId: string) => ({
    providerId,
    models: [model],
  }));
  const bridge = { providerModelCatalog };
  const directory = providerCatalogsFor(bridge);
  const env = {
    DEEPSEEK_API_KEY: 'private-key',
    DEEPSEEK_BASE_URL: 'http://localhost:8080/custom/v1',
    DEEPSEEK_WIRE_API: 'messages',
  };
  const target = providerCatalogTarget(deepseek, env, [BuildFeature.AnthropicMessages])!;
  const pending = directory.request(target, 'reuse');
  const sameTarget = providerCatalogTarget(
    deepseek,
    { ...env, DEEPSEEK_MODEL_NAME: 'other-model' },
    [BuildFeature.AnthropicMessages],
  )!;
  await providerCatalogsFor(bridge).request(sameTarget, 'refresh');
  await pending;
  await directory.request(sameTarget, 'reuse');
  expect(directory.read(sameTarget)).toEqual({ type: 'ready', models: [model] });
  expect(providerModelCatalog).toHaveBeenCalledExactlyOnceWith('deepseek', {
    type: 'remote',
    baseUrl: 'http://localhost:8080/custom/v1',
    adapter: 'deepseek',
    authentication: { type: 'bearer', envKey: 'DEEPSEEK_API_KEY' },
  });
});

it.each(['DEEPSEEK_API_KEY', 'DEEPSEEK_BASE_URL'])(
  '连接变更后不复用旧目录，也不接受迟到的旧结果（%s）',
  async (field) => {
    const oldResponse = Promise.withResolvers<{
      providerId: string;
      models: ProviderCatalogModel[];
    }>();
    const providerModelCatalog = vi
      .fn()
      .mockReturnValueOnce(oldResponse.promise)
      .mockRejectedValueOnce(new Error('HTTP 401'));
    const directory = providerCatalogsFor({ providerModelCatalog });
    const env = { DEEPSEEK_API_KEY: 'old-key', DEEPSEEK_BASE_URL: 'https://old.example/v1' };
    const before = providerCatalogTarget(deepseek, env)!;
    const after = providerCatalogTarget(deepseek, {
      ...env,
      [field]: field === 'DEEPSEEK_API_KEY' ? 'new-key' : 'https://new.example/v1',
    })!;
    const pending = directory.request(before, 'reuse');
    expect(directory.read(after)).toBeUndefined();
    await directory.request(after, 'reuse');
    expect(directory.read(after)).toEqual({ type: 'error' });
    oldResponse.resolve({ providerId: 'deepseek', models: [model] });
    await pending;
    expect(directory.read(after)).toEqual({ type: 'error' });
    expect(directory.read(before)).toBeUndefined();
  },
);

it('内置账号目录失效后重读，迟到的旧目录不会回写', async () => {
  const target = providerCatalogTarget(findModelProvider('openai')!, {})!;
  const old = Promise.withResolvers<{ providerId: string; models: ProviderCatalogModel[] }>();
  const next = { model: 'new-openai-model' } as ProviderCatalogModel;
  const providerModelCatalog = vi.fn()
    .mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce({ providerId: 'openai', models: [next] });
  const directory = providerCatalogsFor({ providerModelCatalog });

  const pending = directory.request(target, 'reuse');
  directory.invalidateOpenAiCatalog();
  expect(directory.read(target)).toBeUndefined();
  await directory.request(target, 'reuse');
  await vi.waitFor(() => expect(directory.read(target)).toEqual({ type: 'ready', models: [next] }));
  expect(providerModelCatalog).toHaveBeenCalledTimes(2);
  old.resolve({ providerId: 'openai', models: [model] });
  await pending;
  expect(directory.read(target)).toEqual({ type: 'ready', models: [next] });
});

it('同一账号显式刷新期间保留模型，刷新失败才报告错误', async () => {
  const target = providerCatalogTarget(findModelProvider('openai')!, {})!;
  const refresh = Promise.withResolvers<{ providerId: string; models: ProviderCatalogModel[] }>();
  const providerModelCatalog = vi.fn()
    .mockResolvedValueOnce({ providerId: 'openai', models: [model] })
    .mockReturnValueOnce(refresh.promise);
  const directory = providerCatalogsFor({ providerModelCatalog });
  await directory.request(target, 'reuse');
  const pending = directory.request(target, 'refresh');
  expect(directory.read(target)).toEqual({ type: 'refreshing', models: [model] });
  refresh.reject(new Error('目录刷新失败'));
  await pending;
  expect(directory.read(target)).toEqual({ type: 'refreshFailed', models: [model] });
});

it('后台通知只读取已发布目录；迟到的初次读取和手动刷新自身的通知不覆盖结果', async () => {
  const first = Promise.withResolvers<{ providerId: string; models: ProviderCatalogModel[] }>();
  const latest = { model: 'latest' } as ProviderCatalogModel;
  const manual = Promise.withResolvers<{ providerId: string; models: ProviderCatalogModel[] }>();
  const providerModelCatalog = vi.fn()
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce({ providerId: 'openai', models: [latest] })
    .mockReturnValueOnce(manual.promise);
  const bridge = { providerModelCatalog };
  const directory = providerCatalogsFor(bridge);
  const target = openAiCatalogTarget();
  await readUpdatedOpenAiCatalog(bridge);
  expect(providerModelCatalog).not.toHaveBeenCalled();

  const firstRead = directory.request(target, 'reuse');
  await readUpdatedOpenAiCatalog(bridge);
  expect(providerModelCatalog).toHaveBeenNthCalledWith(2, 'openai', { type: 'hostCurrent' });
  first.resolve({ providerId: 'openai', models: [] });
  await firstRead;
  expect(directory.read(target)).toEqual({ type: 'ready', models: [latest] });

  const manualRead = directory.refreshOpenAiAccount();
  await readUpdatedOpenAiCatalog(bridge);
  expect(providerModelCatalog).toHaveBeenCalledTimes(3);
  manual.resolve({ providerId: 'openai', models: [] });
  await manualRead;
  expect(directory.read(target)).toEqual({ type: 'ready', models: [] });
});
