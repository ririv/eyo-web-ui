import { serverRetryStore } from '$lib/stores/serverRetryStore.svelte';

const TURN_PROGRESS_METHODS = new Set([
  'hook/started',
  'hook/completed',
  'item/started',
  'item/completed',
  'item/agentMessage/delta',
  'item/reasoning/summaryPartAdded',
  'item/reasoning/textDelta',
  'item/reasoning/summaryTextDelta',
  'item/commandExecution/outputDelta',
  'item/fileChange/patchUpdated',
  'item/mcpToolCall/progress',
  'item/plan/delta',
  'item/autoApprovalReview/started',
  'item/autoApprovalReview/completed',
  'turn/plan/updated',
]);

/**
 * 同一轮次在重试错误之后再次产生事件，说明响应流已经恢复。
 * 协议当前没有独立的“重连成功”通知，因此用明确列出的轮次进展事件结束重试状态；
 * 不使用任意全局通知，避免其它会话的活动误清当前轮次。
 */
export function clearServerRetryOnTurnProgress(method: string, params: Record<string, unknown>) {
  if (!TURN_PROGRESS_METHODS.has(method)) return;
  if (typeof params.threadId !== 'string' || typeof params.turnId !== 'string') return;
  serverRetryStore.clearTurn(params.threadId, params.turnId);
}
