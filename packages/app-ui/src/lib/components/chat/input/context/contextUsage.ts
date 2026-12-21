import type { ConversationTokenUsage, TokenUsageBreakdown } from '@ririv/codex-api-adapter';
import * as m from '$lib/paraglide/messages.js';

export type ContextUsagePlacement = 'composer' | 'session-menu';

// 与 Codex 的上下文比例口径一致：估算系统提示词、固定工具说明和压缩预留。
const BASELINE_TOKENS = 12_000;

export function formatTokensCompact(value: number) {
  const safeValue = Math.max(0, value);
  if (safeValue === 0) return '0';
  if (safeValue < 1_000) return String(safeValue);

  const units = [
    { value: 1_000_000_000_000, suffix: 'T' },
    { value: 1_000_000_000, suffix: 'B' },
    { value: 1_000_000, suffix: 'M' },
    { value: 1_000, suffix: 'K' },
  ];
  const unit = units.find((candidate) => safeValue >= candidate.value) ?? units[units.length - 1];
  const scaled = safeValue / unit.value;
  const decimals = scaled < 10 ? 2 : scaled < 100 ? 1 : 0;
  return `${Number(scaled.toFixed(decimals))}${unit.suffix}`;
}

function remainingPercent(usedTokens: number, windowSize: number | null) {
  if (windowSize == null) return null;
  if (windowSize <= BASELINE_TOKENS) return 0;

  const effectiveWindow = windowSize - BASELINE_TOKENS;
  const used = Math.max(0, usedTokens - BASELINE_TOKENS);
  const remaining = Math.max(0, effectiveWindow - used);
  return Math.round(Math.max(0, Math.min(100, (remaining / effectiveWindow) * 100)));
}

export function describeContextUsage({ last, modelContextWindow }: ConversationTokenUsage) {
  const percent = remainingPercent(last.totalTokens, modelContextWindow);
  const title = percent === null
    ? m.context_usage_used({ tokens: formatTokensCompact(last.totalTokens) })
    : m.context_usage_left({ percent });
  return { percent, title };
}

export function describeRecentTokenBreakdown(last: TokenUsageBreakdown) {
  // Codex 压缩后可能只给出上下文总量，输入和输出字段并非实测的零。
  if (last.totalTokens > 0 && last.inputTokens === 0 && last.outputTokens === 0) {
    return { type: 'totalOnly' } as const;
  }
  // Codex 的协议把未报告的细分项和显式零合并为同一个值，不能据此断言供应商报告了零。
  return {
    type: 'breakdown',
    input: last.inputTokens,
    output: last.outputTokens,
    cacheHit: last.cachedInputTokens > 0 ? last.cachedInputTokens : null,
    cacheWrite: last.cacheWriteInputTokens > 0 ? last.cacheWriteInputTokens : null,
    reasoning: last.reasoningOutputTokens > 0 ? last.reasoningOutputTokens : null,
  } as const;
}
