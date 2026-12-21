import type { JsonRpcId } from '@ririv/codex-api/jsonrpc';
import { interactionId } from '$lib/interactions';
import { withRootClient } from './root-client';
import { pendingApprovals, pendingUserInputs, pendingElicitations, pendingKey } from './pending';
import { RuntimeRenderEventType } from '$lib/types';
import { markInteractionCompleted } from './pending';

// 服务端解决请求不等于用户取消或提交成功，不能编造答案或完成原因。
export function resolveServerInteraction(threadId: string, requestId: JsonRpcId) {
  markInteractionCompleted(requestId);
  const prefix = `${threadId}:`;
  const approvals = new Set<string>();
  const inputs = new Set<string>();
  const elicitations = new Set<string>();
  for (const [key, entry] of pendingApprovals) {
    if (key.startsWith(prefix) && entry.id === requestId) {
      approvals.add(key);
      pendingApprovals.delete(key);
    }
  }
  for (const [key, id] of pendingUserInputs) {
    if (key.startsWith(prefix) && id === requestId) {
      inputs.add(key);
      pendingUserInputs.delete(key);
    }
  }
  for (const [key, id] of pendingElicitations) {
    if (key.startsWith(prefix) && id === requestId) {
      elicitations.add(key);
      pendingElicitations.delete(key);
    }
  }
  withRootClient((client) => {
    const state = client.getSessionSnapshot();
    const session = state?.[threadId];
    if (!state || !session) return;
    const pendingInteractions = session.pendingInteractions.filter((entry) => {
      const keys =
        entry.type === 'approval' ? approvals : entry.type === 'userInput' ? inputs : elicitations;
      return !keys.has(pendingKey(threadId, interactionId(entry)));
    });
    if (pendingInteractions.length === session.pendingInteractions.length && inputs.size === 0)
      return;
    client.replaceState({
      ...state,
      [threadId]: {
        ...session,
        pendingInteractions,
        runtimeRenderEvents: session.runtimeRenderEvents.map((event) =>
          event.type === RuntimeRenderEventType.RequestUserInput &&
          event.data.state.type === 'pending' &&
          inputs.has(pendingKey(threadId, event.data.id))
            ? { ...event, data: { ...event.data, state: { type: 'resolved' as const } } }
            : event,
        ),
      },
    }, { type: 'sessions', threadIds: [threadId] });
  });
}
