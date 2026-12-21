import { useMockBridgeTimers } from '../testSetup';
import { describe, expect, it, vi } from 'vitest';
import { MockBridgeImpl } from '..';
import { catalogRequestSource, type ProviderCatalogModel } from '../../../settings/providerCatalog';
import { findModelProvider } from '../../../settings/providers';
import { buildProviderModelGroups } from '../../../settings/modelCatalog';
import type { ThreadModelContext } from '../../../appServer/api/thread';
import { MOCK_MINIMAX_REASONING } from '../fixtures/modelList';

describe('Mock · 模型目录与会话配置', () => {
  useMockBridgeTimers();

  it('离线未初始化持续拒绝读取，恢复后完成握手才会成功', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const read = () => bridge.callV2('config/read', { includeLayers: false });
    const set = (scenario: 'ready' | 'notInitialized') =>
      bridge.callV2('i-mock/modelConfiguration/scenario', { scenario });
    const initial = await read();
    await set('notInitialized');
    await expect(read()).rejects.toMatchObject({ code: -32600, message: 'Not initialized' });
    await expect(read()).rejects.toThrow('Not initialized');
    await expect(bridge.callV2('ext/client/attach')).rejects.toThrow('Not initialized');
    await set('ready');
    await expect(read()).rejects.toThrow('Not initialized');
    await bridge.callV2('ext/client/attach');
    await expect(read()).resolves.toEqual(initial);
  });

  it('默认 Mock 选择器预置 OpenCode Go，并保留原默认模型', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const catalogs = await Promise.all(
      [
        { providerId: 'openai', source: { type: 'host' } },
        { providerId: 'deepseek', source: { type: 'remote', adapter: 'deepseek' } },
        { providerId: 'opencode-go', source: { type: 'remote', adapter: 'opencodeGo' } },
      ].map((params) =>
        bridge.callV2<{ providerId: string; models: ProviderCatalogModel[] }>(
          'ext/modelCatalog/list',
          params,
        ),
      ),
    );
    const groups = buildProviderModelGroups({
      selectedProviderId: 'openai',
      selectedModelId: 'gpt-5.2',
      env: await bridge.loadUserEnv(),
      catalogs: new Map(catalogs.map(({ providerId, models }) => [providerId, models])),
    });
    const rows = groups.flatMap((group) => group.models);
    expect(groups.map((group) => group.providerId)).toEqual(['openai', 'deepseek', 'opencode-go']);
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.find((row) => row.model === 'gpt-5.2')?.catalogModel?.inputModalities).toEqual([
      'text',
      'image',
    ]);
    expect(
      rows.find((row) => row.model === 'deepseek-flash')?.catalogModel?.inputModalities,
    ).toEqual(['text']);
    expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
    expect(rows.filter((row) => row.catalogModel?.isDefault).map((row) => row.model)).toEqual([
      'gpt-5.2',
    ]);
  });

  it('固定 MiniMax M3 会话可以关闭思考和恢复默认，不影响主会话', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const { threadId, model, modelProvider } = MOCK_MINIMAX_REASONING;
    await expect(bridge.callV2('thread/read', { threadId })).resolves.toMatchObject({
      thread: { id: threadId, model, modelProvider, reasoningEffort: null },
    });
    for (const reasoningEffort of ['none', null] as const) {
      await bridge.callV2('ext/thread/selectModel', {
        threadId, model, modelProvider, reasoningEffort, serviceTier: null,
      });
      await expect(bridge.callV2('ext/thread/modelContext', { threadId })).resolves.toMatchObject({
        model, modelProvider, reasoningEffort,
      });
    }
    await expect(bridge.callV2('ext/thread/modelContext', { threadId: 'mock-thread-id' }))
      .resolves.toMatchObject({ model: 'gpt-5.2', reasoningEffort: 'medium' });
  });

  it('OpenCode Go 按各模型声明展示档位和图片能力，不沿用同名 DeepSeek 的默认档', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const provider = findModelProvider('opencode-go')!;
    const env = await bridge.loadUserEnv();
    const { models } = await bridge.callV2<{ models: ProviderCatalogModel[] }>(
      'ext/modelCatalog/list',
      { providerId: provider.id, source: catalogRequestSource(provider, env) },
    );
    const groups = buildProviderModelGroups({
      selectedProviderId: 'openai',
      selectedModelId: 'gpt-5.2',
      env,
      catalogs: new Map([[provider.id, models]]),
    });
    const rows = groups.find((group) => group.providerId === provider.id)?.models;
    expect(rows?.map((row) => row.catalogModel)).toMatchObject([
      {
        model: 'deepseek-v4.1-flash',
        inputModalities: ['text', 'image'],
        reasoning: {
          type: 'supported',
          defaultEffort: null,
          options: ['low', 'high', 'max'].map((reasoningEffort) => ({ reasoningEffort })),
        },
      },
      {
        model: 'deepseek-v4-pro',
        inputModalities: ['text'],
        reasoning: {
          type: 'supported',
          defaultEffort: null,
          options: ['high', 'max'].map((reasoningEffort) => ({ reasoningEffort })),
        },
      },
      { model: 'qwen3.7-plus', reasoning: { type: 'toggle', offEffort: 'none' } },
      {
        model: 'claude-haiku-5-5',
        reasoning: {
          type: 'supported',
          options: ['none', 'low', 'medium', 'high', 'xhigh', 'max'].map((reasoningEffort) => ({ reasoningEffort })),
        },
      },
      { model: 'minimax-m3', reasoning: { type: 'toggle', offEffort: 'none' } },
    ]);
  });

  it('目录场景明确区分动态能力、能力未知和请求失败', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const params = { providerId: 'deepseek', source: { type: 'remote', adapter: 'deepseek' } };
    const read = () =>
      bridge.callV2<{ models: ProviderCatalogModel[] }>('ext/modelCatalog/list', params);
    const normal = await read();
    expect(normal.models.every((model) => !model.isDefault)).toBe(true);
    expect(normal.models[0].reasoning).toMatchObject({
      type: 'supported',
      defaultEffort: 'high',
      options: ['none', 'low', 'high', 'max'].map((reasoningEffort) => ({
        reasoningEffort,
      })),
    });
    await bridge.callV2('i-mock/modelCatalog/scenario', {
      scenario: 'unknown',
    });
    expect((await read()).models[0].reasoning).toEqual({ type: 'unknown' });
    await bridge.callV2('i-mock/modelCatalog/scenario', { scenario: 'error' });
    await expect(read()).rejects.toThrow('HTTP 401');
    expect(
      await bridge.callV2('ext/modelCatalog/list', {
        providerId: 'openai',
        source: { type: 'host' },
      }),
    ).toMatchObject({ providerId: 'openai' });
    await bridge.callV2('i-mock/modelCatalog/scenario', { scenario: 'normal' });
    expect((await read()).models[0].reasoning.type).toBe('supported');
    expect(
      await bridge.callV2('ext/thread/modelContext', {
        threadId: bridge.getState().view.activeSessionId,
      }),
    ).toMatchObject({ modelProvider: 'deepseek', reasoningEffort: null });
  });

  it('目录延迟场景只延迟 DeepSeek，不改变当前会话的模型', async () => {
    vi.useFakeTimers();
    try {
      const bridge = new MockBridgeImpl(() => {});
      const threadId = bridge.getState().view.activeSessionId!;
      const readContext = () => bridge.callV2('ext/thread/modelContext', { threadId });
      const original = await readContext();
      await bridge.callV2('i-mock/modelCatalog/scenario', { scenario: 'slow' });
      expect(await readContext()).toEqual(original);
      const finished = vi.fn();
      const slow = bridge
        .callV2('ext/modelCatalog/list', {
          providerId: 'deepseek',
          source: { type: 'remote', adapter: 'deepseek' },
        })
        .then(finished);
      await expect(
        bridge.callV2('ext/modelCatalog/list', {
          providerId: 'openai',
          source: { type: 'host' },
        }),
      ).resolves.toMatchObject({ providerId: 'openai' });
      expect(finished).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(5000);
      await slow;
      expect(finished).toHaveBeenCalledWith(expect.objectContaining({ providerId: 'deepseek' }));
    } finally {
      vi.useRealTimers();
    }
  });

  it('运行中跨供应商先保留选择，下一轮用新配置且不创建新会话', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const threadId = bridge.getState().view.activeSessionId!;
    const sessionCount = Object.keys(bridge.getState().sessions).length;

    bridge.updateSession({ agentTurnRunning: true }, threadId);
    const response = await bridge.callV2('ext/thread/selectModel', {
      threadId,
      model: 'deepseek-v4-flash',
      modelProvider: 'deepseek',
      serviceTier: null,
      reasoningEffort: null,
    });

    expect(response).toMatchObject({
      modelProvider: 'openai',
      next: { type: 'pending', selection: { modelProvider: 'deepseek' } },
    });
    expect(bridge.getState().sessions[threadId].agentTurnRunning).toBe(true);
    await expect(bridge.callV2('turn/start', { threadId, input: [] })).rejects.toThrow(
      '请先完成',
    );
    await bridge.callV2('i-mock/modelConfiguration/completeTurn');
    expect(await bridge.callV2('ext/thread/modelContext', { threadId })).toMatchObject({
      modelProvider: 'deepseek',
      next: null,
    });
    expect(bridge.getState().view.activeSessionId).toBe(threadId);
    expect(Object.keys(bridge.getState().sessions)).toHaveLength(sessionCount);
  });

  it('全局默认速度、现有线程与其它线程的速度相互独立', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const first = await bridge.threadStart({});
    const second = await bridge.threadStart({});
    const context = (threadId: string) =>
      bridge.callV2<ThreadModelContext>('ext/thread/modelContext', { threadId });
    const selectSpeed = async (serviceTier: string | null) => {
      const { model, modelProvider, reasoningEffort } = await context(first.thread.id);
      await bridge.callV2('ext/thread/selectModel', {
        threadId: first.thread.id,
        model,
        modelProvider,
        reasoningEffort,
        serviceTier,
      });
    };
    await bridge.configValueWrite({ keyPath: 'service_tier', value: 'priority' });
    expect((await context(first.thread.id)).serviceTier).toBe('default');
    await selectSpeed('priority');
    expect((await context(first.thread.id)).serviceTier).toBe('priority');
    expect((await context(second.thread.id)).serviceTier).toBe('default');
    await bridge.configValueWrite({ keyPath: 'service_tier', value: 'default' });
    expect((await context(first.thread.id)).serviceTier).toBe('priority');
    await selectSpeed(null);
    expect((await context(first.thread.id)).serviceTier).toBeNull();
  });

  it('复制会话保留来源模型快照，不偷用已变化的全局默认值', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const source = await bridge.threadStart({});
    await bridge.configValueWrite({ keyPath: 'service_tier', value: 'priority' });
    await bridge.callV2('thread/fork', { threadId: source.thread.id, excludeTurns: true });
    const forkId = bridge.getState().view.activeSessionId!;
    const context = await bridge.callV2<{ serviceTier: string | null }>(
      'ext/thread/modelContext',
      { threadId: forkId },
    );
    expect(context.serviceTier).toBe('default');
  });
});
