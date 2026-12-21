import { describe, expect, it } from 'vitest';
import {
  catalogRequestSource,
  reasoningCapabilityForWireApi,
  resolveReasoningEffort,
  type ReasoningCapability,
} from './providerCatalog';
import { findModelProvider } from './providers';

it('OpenCode Go 使用独立的官方目录地址和独立的凭据', () => {
  const provider = findModelProvider('opencode-go')!;
  expect(provider.defaultBaseUrl).toBe('https://opencode.ai/inference/go/openai/v1');
  expect(catalogRequestSource(provider, { OPENCODE_GO_BASE_URL: provider.defaultBaseUrl })).toEqual({
    type: 'remote',
    adapter: 'opencodeGo',
    baseUrl: 'https://opencode.ai/inference/go/v1',
    authentication: { type: 'bearer', envKey: 'OPENCODE_GO_API_KEY' },
  });
});

describe('resolveReasoningEffort', () => {
  const supported: ReasoningCapability = {
    type: 'supported',
    options: ['none', 'low', 'high', 'max'].map((reasoningEffort) => ({
      reasoningEffort,
      description: '',
    })),
    defaultEffort: 'high',
    inputAliases: { medium: 'high' },
  };

  it('没有配置才使用目录默认值，已有配置只接受目录值或明确协议映射', () => {
    expect(resolveReasoningEffort(supported, null)).toBe('high');
    expect(resolveReasoningEffort(supported, 'low')).toBe('low');
    expect(resolveReasoningEffort(supported, 'medium')).toBe('high');
    expect(resolveReasoningEffort(supported, 'unsupported-effort')).toBeNull();
  });

  it('缺省能力和缺省默认值都不会隐式选中第一个档位', () => {
    expect(resolveReasoningEffort({ type: 'unknown' }, 'high')).toBeNull();
    expect(resolveReasoningEffort({ type: 'unsupported' }, null)).toBeNull();
    expect(resolveReasoningEffort({ ...supported, defaultEffort: null }, null)).toBeNull();
  });

  it('原始目录能力不等于当前请求适配器已经支持调档', () => {
    expect(reasoningCapabilityForWireApi(supported, 'responses', 'deepseek')).toBe(supported);
    expect(reasoningCapabilityForWireApi(supported, 'messages', 'deepseek')).toBe(supported);
    expect(reasoningCapabilityForWireApi(supported, 'messages', 'custom')).toEqual({
      type: 'unsupported',
    });
  });

  it('只有开关的模型只保留显式关闭，不生成开启档位', () => {
    const toggle = { type: 'toggle', offEffort: 'none' } as const;
    expect(resolveReasoningEffort(toggle, 'none')).toBe('none');
    expect(resolveReasoningEffort(toggle, null)).toBeNull();
    expect(resolveReasoningEffort(toggle, 'high')).toBeNull();
  });
});
