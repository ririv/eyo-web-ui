import { describe, expect, it, vi } from 'vitest';
import type { AppServerModel } from '@ririv/codex-api';
import { createCodexModelAdapter } from './model';

const protocolModel = {
  id: 'gpt-test',
  model: 'gpt-test',
  displayName: 'GPT Test',
  description: '测试模型',
  modelSpecialty: 'coding',
  supportedReasoningEfforts: [{ reasoningEffort: 'high', description: '深入推理' }],
  defaultReasoningEffort: 'high',
  serviceTiers: [{ id: 'fast', name: 'Fast', description: '低延迟' }],
  defaultServiceTier: 'fast',
  isDefault: true,
} as AppServerModel;

describe('createCodexModelAdapter', () => {
  it('只向界面暴露稳定的模型目录字段', async () => {
    const adapter = createCodexModelAdapter({
      modelList: vi.fn().mockResolvedValue({ data: [protocolModel], nextCursor: 'next' }),
      configRead: vi.fn(),
      configBatchWrite: vi.fn(),
    });

    await expect(adapter.modelList()).resolves.toEqual({
      models: [
        {
          id: 'gpt-test',
          model: 'gpt-test',
          displayName: 'GPT Test',
          description: '测试模型',
          modelSpecialty: 'coding',
          supportedReasoningEfforts: [{ reasoningEffort: 'high', description: '深入推理' }],
          defaultReasoningEffort: 'high',
          serviceTiers: [{ id: 'fast', name: 'Fast', description: '低延迟' }],
          defaultServiceTier: 'fast',
          isDefault: true,
        },
      ],
      nextCursor: 'next',
    });
  });

  it('由适配器独占配置路径映射', async () => {
    const configBatchWrite = vi.fn().mockResolvedValue({});
    const adapter = createCodexModelAdapter({
      modelList: vi.fn(),
      configRead: vi.fn(),
      configBatchWrite,
    });

    await adapter.configBatchWrite([
      { type: 'selectProvider', modelProvider: 'deepseek' },
      { type: 'selectModel', model: 'deepseek-v4-pro' },
      { type: 'setReasoningEffort', reasoningEffort: null },
      { type: 'setServiceTier', serviceTier: 'priority' },
    ]);

    expect(configBatchWrite).toHaveBeenCalledWith({
      edits: [
        { keyPath: 'model_provider', value: 'deepseek', mergeStrategy: 'replace' },
        { keyPath: 'model', value: 'deepseek-v4-pro', mergeStrategy: 'replace' },
        { keyPath: 'model_reasoning_effort', value: null, mergeStrategy: 'replace' },
        { keyPath: 'service_tier', value: 'priority', mergeStrategy: 'replace' },
      ],
      reloadUserConfig: true,
    });
  });
});
