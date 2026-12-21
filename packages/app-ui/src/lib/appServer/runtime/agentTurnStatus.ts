import type { SessionStatePayload } from '$lib/types';
import type { ServerRetrySignal } from '$lib/stores/serverRetryStore.svelte';

import type { AgentTurnRunningStatus } from '@ririv/agent-ui';

export function activeTurnRunningStatus(
  session: SessionStatePayload,
  retrySignal: ServerRetrySignal | null,
): AgentTurnRunningStatus | null {
  // 待用户处理的请求由卡片呈现，不继续显示运行或重试。
  if (!session.agentTurnRunning || session.pendingInteractions.length > 0) return null;
  if (
    retrySignal?.threadId === session.sessionItem.threadId &&
    retrySignal.turnId === session.currentTurnId
  ) {
    return { type: 'retrying', message: retrySignal.message };
  }
  return { type: 'processing', title: null };
}
