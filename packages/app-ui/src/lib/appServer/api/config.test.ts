import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProviderCatalogModel } from '$lib/settings/providerCatalog';
import type { BaseClient } from '../base-client';
import { createConfigApi } from './config';

const model = {
  id: 'gpt-test',
  model: 'gpt-test',
  displayName: 'GPT Test',
  description: '',
  reasoning: { type: 'unknown' },
  serviceTiers: [],
  defaultServiceTier: null,
  isDefault: true,
  contextWindow: null,
  maxOutputTokens: null,
  inputModalities: null,
  outputModalities: null,
} as ProviderCatalogModel;

describe('模型目录 API', () => {
  it('保留宿主返回的明确提供商归属', async () => {
    const rpc = vi.fn().mockResolvedValue({ providerId: 'openai', models: [model] });
    const api = createConfigApi({ rpc } as unknown as BaseClient);

    await expect(api.providerModelCatalog('openai', { type: 'host' })).resolves.toEqual({
      providerId: 'openai',
      models: [expect.objectContaining({ id: 'gpt-test', model: 'gpt-test' })],
    });
    expect(rpc).toHaveBeenCalledWith('ext/modelCatalog/list', {
      providerId: 'openai',
      source: { type: 'host' },
      includeHidden: false,
    });
  });

  it('拒绝把宿主目录重新标记成请求的提供商', async () => {
    const rpc = vi.fn().mockResolvedValue({ providerId: 'deepseek', models: [model] });
    const api = createConfigApi({ rpc } as unknown as BaseClient);

    await expect(api.providerModelCatalog('openai', { type: 'host' })).rejects.toThrow(
      '模型目录提供商不匹配',
    );
  });

  it('向宿主透传显式在线刷新，不接受隐藏模型', async () => {
    const rpc = vi.fn().mockResolvedValue({ providerId: 'openai', models: [] });
    const api = createConfigApi({ rpc } as unknown as BaseClient);
    await api.providerModelCatalog('openai', { type: 'hostRefresh' });
    expect(rpc).toHaveBeenCalledExactlyOnceWith('ext/modelCatalog/list', {
      providerId: 'openai', source: { type: 'hostRefresh' }, includeHidden: false,
    });
  });
});

describe('插件授权窗口', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('iOS 插件授权等待原窗口返回关闭结果，不改变账号登录', async () => {
    vi.stubGlobal('window', { codexBridge: { platform: 'ios' } });
    const rpc = vi.fn().mockResolvedValueOnce({ type: 'closed' }).mockResolvedValueOnce({});
    const api = createConfigApi({ rpc } as unknown as BaseClient);

    await expect(api.openPluginAuthorizationWindow('https://login.example', { type: 'connector' })).resolves.toBe('closed');
    await api.openAuthorizationUrl('https://login.example', 'account-id');
    expect(rpc.mock.calls).toEqual([
      ['i-platform/openAuthorizationUrl', { url: 'https://login.example', loginId: undefined, waitForClose: true }],
      ['i-platform/openAuthorizationUrl', { url: 'https://login.example', loginId: 'account-id' }],
    ]);
  });

  it('外部浏览器沿用两种原入口，不声称收到了 iOS 的关窗结果', async () => {
    vi.stubGlobal('window', {});
    const rpc = vi.fn().mockResolvedValue({});
    const api = createConfigApi({ rpc } as unknown as BaseClient);
    await expect(api.openPluginAuthorizationWindow('https://login.example', { type: 'connector' })).resolves.toBe('external');
    await expect(api.openPluginAuthorizationWindow('https://login.example', { type: 'mcp', loginId: 'mcp-id' })).resolves.toBe('external');
    expect(rpc.mock.calls).toEqual([
      ['i-platform/openBrowser', { url: 'https://login.example' }],
      ['i-platform/openAuthorizationUrl', { url: 'https://login.example', loginId: 'mcp-id' }],
    ]);
  });
});
