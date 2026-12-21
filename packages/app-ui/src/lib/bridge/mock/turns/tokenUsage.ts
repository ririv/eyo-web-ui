import type { ConversationTokenUsage } from '@ririv/codex-api-adapter';

// 每档提供原始用量，让界面自行计算剩余量和颜色。
export const mockContextUsagePresets = {
  normal: { percent: 28, totalTokens: 96_000 },
  warning: { percent: 20, totalTokens: 104_800 },
  critical: { percent: 10, totalTokens: 116_400 },
  withoutBreakdown: { percent: 28, totalTokens: 96_000 },
  contextTotalOnly: { percent: 28, totalTokens: 96_000 },
} as const;

export type MockContextUsagePreset = keyof typeof mockContextUsagePresets;

export function isMockContextUsagePreset(value: unknown): value is MockContextUsagePreset {
  return typeof value === 'string' && Object.hasOwn(mockContextUsagePresets, value);
}

export function mockTokenUsage(preset: MockContextUsagePreset): ConversationTokenUsage {
  const { totalTokens } = mockContextUsagePresets[preset];
  const outputTokens = 14_000;
  return {
    total: {
      totalTokens: 300_000,
      inputTokens: 250_000,
      cachedInputTokens: 75_000,
      cacheWriteInputTokens: 8_000,
      outputTokens: 50_000,
      reasoningOutputTokens: 6_000,
    },
    last: {
      totalTokens,
      inputTokens: preset === 'contextTotalOnly' ? 0 : totalTokens - outputTokens,
      cachedInputTokens: preset === 'contextTotalOnly' ? 0 : 18_000,
      cacheWriteInputTokens: preset === 'contextTotalOnly' || preset === 'withoutBreakdown' ? 0 : 3_000,
      outputTokens: preset === 'contextTotalOnly' ? 0 : outputTokens,
      reasoningOutputTokens: preset === 'contextTotalOnly' || preset === 'withoutBreakdown' ? 0 : 2_000,
    },
    modelContextWindow: 128_000,
  };
}
