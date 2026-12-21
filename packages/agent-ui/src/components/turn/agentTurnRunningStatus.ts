export type AgentTurnRunningStatus =
  | { type: 'processing'; title: string | null }
  | { type: 'retrying'; message: string };

export type ReasoningSummaryPart = { index: number; text: string };

/** 新段尚未收到文字时，不把上一段冒充当前主题。 */
export function latestReasoningSummary(parts: readonly string[]): ReasoningSummaryPart | null {
  const text = parts.at(-1)?.trim();
  return text ? { index: parts.length - 1, text } : null;
}

export function reasoningSummaryStatusText(summary: string): string {
  // 状态栏是单行纯文本：去掉常见的加粗标记并合并空白，不再生成另一份摘要。
  return summary.replaceAll('**', '').replace(/\s+/g, ' ').trim();
}
