import { expect, it, vi } from 'vitest';
import type { OpenAiCredentialStatus } from './chatAccess';
import { invalidateOpenAiCredentials, openAiCredentialsFor } from './openAiCredentials.svelte';
import { providerCatalogsFor, providerCatalogTarget } from './providerModelCatalogs';
import { findModelProvider } from './providers';

it('凭据查询按客户端共享，旧查询不会覆盖账号变更后的结果', async () => {
  const stale = Promise.withResolvers<OpenAiCredentialStatus>();
  const bridge = {
    providerModelCatalog: vi.fn(),
    openAiCredentialStatus: vi.fn<() => Promise<OpenAiCredentialStatus>>()
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce({ type: 'apiKey' }),
  };
  const settings = openAiCredentialsFor(bridge);
  const composer = openAiCredentialsFor(bridge);
  invalidateOpenAiCredentials(bridge);
  expect(bridge.openAiCredentialStatus).not.toHaveBeenCalled();

  const oldRequest = settings.ensureLoaded();
  expect(composer.ensureLoaded()).toBe(oldRequest);
  expect(bridge.openAiCredentialStatus).toHaveBeenCalledOnce();
  invalidateOpenAiCredentials(bridge);
  await composer.ensureLoaded();
  stale.resolve({ type: 'required' });
  await oldRequest;

  expect(settings.status).toEqual({ type: 'apiKey' });
  expect(composer.status).toEqual({ type: 'apiKey' });
  expect(bridge.openAiCredentialStatus).toHaveBeenCalledTimes(2);
});

it('显式更换同类凭据时立即清除旧目录；例行读取未变化的账号则复用', async () => {
  const bridge = {
    providerModelCatalog: vi.fn(async (providerId: string) => ({ providerId, models: [] })),
    openAiCredentialStatus: vi.fn<() => Promise<OpenAiCredentialStatus>>()
      .mockResolvedValue({ type: 'apiKey' }),
  };
  const credentials = openAiCredentialsFor(bridge);
  const catalogs = providerCatalogsFor(bridge);
  const target = providerCatalogTarget(findModelProvider('openai')!, {})!;
  await credentials.ensureLoaded();
  await catalogs.request(target, 'reuse');
  await credentials.refresh();
  expect(catalogs.read(target)?.type).toBe('ready');
  invalidateOpenAiCredentials(bridge);
  expect(catalogs.read(target)).toBeUndefined();
  await credentials.ensureLoaded();
  await catalogs.request(target, 'reuse');
  expect(bridge.providerModelCatalog).toHaveBeenCalledTimes(2);
});

it('重新读取凭据发现 ChatGPT 账号或套餐变化时失效宿主目录', async () => {
  const bridge = {
    providerModelCatalog: vi.fn(async (providerId: string) => ({ providerId, models: [] })),
    openAiCredentialStatus: vi.fn<() => Promise<OpenAiCredentialStatus>>()
      .mockResolvedValueOnce({ type: 'chatgpt', email: 'a@example.com', planType: 'plus' })
      .mockResolvedValueOnce({ type: 'chatgpt', email: 'b@example.com', planType: 'plus' })
      .mockResolvedValueOnce({ type: 'chatgpt', email: 'b@example.com', planType: 'pro' }),
  };
  const credentials = openAiCredentialsFor(bridge);
  const catalogs = providerCatalogsFor(bridge);
  const target = providerCatalogTarget(findModelProvider('openai')!, {})!;
  await credentials.ensureLoaded();
  for (let change = 0; change < 2; change++) {
    await catalogs.request(target, 'reuse');
    await credentials.refresh();
    expect(catalogs.read(target)).toBeUndefined();
  }
});
