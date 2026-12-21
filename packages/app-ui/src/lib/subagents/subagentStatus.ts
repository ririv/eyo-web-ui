import type { SubagentStatus } from '@ririv/agent-ui';
import type { SessionStatePayload } from '../types';

/** 只使用已知的轮次终态，未加载历史不代表已完成。 */
export function subagentStatus(session: SessionStatePayload): SubagentStatus {
  if (session.pendingInteractions.length > 0) return 'waiting';
  if (session.agentTurnRunning) return 'running';
  const status = session.turns.at(-1)?.status;
  switch (status) {
    case 'completed':
    case 'failed':
    case 'interrupted':
      return status;
    default:
      return 'unknown';
  }
}
