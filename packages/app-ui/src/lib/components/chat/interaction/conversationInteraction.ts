import type { PendingInteraction } from '@ririv/agent-ui';
import type { ConversationHostInteraction, HostApprovals } from '$lib/hostApprovals';
import type { SessionStatePayload } from '$lib/types';
import * as m from '$lib/paraglide/messages.js';

export type ConversationInteraction = PendingInteraction | ConversationHostInteraction;

/** 卡片身份与队列数量、表单内容无关；不同会话或请求类型不复用卡片。 */
export function conversationRequestCardKey(threadId: string, request: ConversationInteraction) {
  const id = 'requestId' in request.value ? request.value.requestId : request.value.id;
  return JSON.stringify([threadId, request.type, id]);
}

/** 宿主请求阻塞当前工具调用，优先于 app-server 队首；只投影当前会话的请求。 */
export function selectConversationInteraction(
  session: SessionStatePayload | null,
  host: HostApprovals,
): { request: ConversationInteraction; remaining: number } | null {
  if (!session) return null;
  const threadId = session.sessionItem.threadId;
  const hostRequests = host.pendingFor(threadId).filter((entry) => entry.value.request.threadId === threadId);
  const request = hostRequests[0] ?? session.pendingInteractions[0];
  return request
    ? {
        request,
        remaining: hostRequests.length + session.pendingInteractions.length - 1,
      }
    : null;
}

export function floatingInteractionLabel(request: ConversationInteraction): string {
  switch (request.type) {
    case 'userInput':
      return m.floating_chat_waiting_answer();
    case 'elicitation':
      return m.floating_chat_waiting_mcp();
    case 'ssh':
    case 'phoneControl':
    case 'approval':
      return m.floating_chat_waiting_approval();
  }
}
