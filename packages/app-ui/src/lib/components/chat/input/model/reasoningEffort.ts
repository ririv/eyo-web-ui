import type { ReasoningEffort } from '@ririv/codex-api-adapter';
import * as m from '$lib/paraglide/messages.js';

/** 「默认」标记的是档位本身，不区分当前值是手动选择还是自动采用。 */
export function isDefaultReasoningEffort(
  effort: ReasoningEffort | null,
  defaultEffort: ReasoningEffort | null,
) {
  return effort !== null && effort === defaultEffort;
}

export function describeReasoningEffort(
  effort: ReasoningEffort | null,
  defaultEffort: ReasoningEffort | null,
): string {
  if (effort === null) return m.model_selector_reasoning_unset();
  const label = reasoningEffortLabel(effort);
  return isDefaultReasoningEffort(effort, defaultEffort)
    ? m.model_selector_reasoning_default_label({ effort: label })
    : label;
}

const localizedLabels: Record<string, () => string> = {
  none: m.reasoning_effort_none,
  minimal: m.reasoning_effort_minimal,
  low: m.reasoning_effort_low,
  medium: m.reasoning_effort_medium,
  high: m.reasoning_effort_high,
  xhigh: m.reasoning_effort_xhigh,
  max: m.reasoning_effort_max,
  ultra: m.reasoning_effort_ultra,
};

/** 将开放的协议 ID 转成界面标签；未知 ID 按协议原值明确展示。 */
export function reasoningEffortLabel(effort: ReasoningEffort): string {
  return localizedLabels[effort]?.() ?? effort;
}
