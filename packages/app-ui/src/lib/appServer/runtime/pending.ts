import type { JsonRpcId } from '@ririv/codex-api/jsonrpc';
import { ApprovalKind } from '@ririv/agent-ui';

export const pendingReplies = new Map<
  string,
  {
    channel: 'backendWs' | 'backendPort' | 'port';
    resolve: (value: unknown) => void;
    reject: (reason?: unknown) => void;
  }
>();

export class BackendReplyLostError extends Error {
  constructor() {
    super('Backend connection closed before the request completed.');
    this.name = 'BackendReplyLostError';
  }
}

export function rejectBackendRepliesOnDisconnect(channel: 'backendWs' | 'backendPort') {
  for (const [key, reply] of pendingReplies) {
    if (reply.channel !== channel) continue;
    pendingReplies.delete(key);
    reply.reject(new BackendReplyLostError());
  }
}

export type PendingApprovalEntry =
  | {
      id: JsonRpcId;
      kind: typeof ApprovalKind.Exec | typeof ApprovalKind.Patch;
      responses: Record<string, unknown>;
    }
  | {
      id: JsonRpcId;
      kind: typeof ApprovalKind.Permissions;
      responses: Record<string, unknown>;
    };

/** 审批选项必须精确命中；未知选项不能自动变成允许执行。 */
export function approvalResponse(entry: PendingApprovalEntry, actionId: string): unknown {
  if (!Object.hasOwn(entry.responses, actionId)) {
    throw new Error('Unknown approval action');
  }
  return entry.responses[actionId];
}

export const pendingApprovals = new Map<string, PendingApprovalEntry>();
export const pendingUserInputs = new Map<string, JsonRpcId>();
export const pendingElicitations = new Map<string, JsonRpcId>();

// 只在恢复查询存续期间记录结束事件，不维护无限增长的历史 ID 集合。
const completionObservers = new Set<Set<JsonRpcId>>();

export function observeInteractionCompletions() {
  const completed = new Set<JsonRpcId>();
  completionObservers.add(completed);
  return { completed, dispose: () => completionObservers.delete(completed) };
}

export function markInteractionCompleted(id: JsonRpcId) {
  for (const observer of completionObservers) observer.add(id);
}

let jsonRpcIdCounter = 1;

export function nextJsonRpcId(): JsonRpcId {
  const id = jsonRpcIdCounter;
  jsonRpcIdCounter += 1;
  return id;
}

export function pendingKey(threadId: string, itemId: string) {
  return `${threadId}:${itemId}`;
}

export function respondPendingApproval(
  threadId: string,
  itemId: string,
  kind: ApprovalKind,
  send: (entry: PendingApprovalEntry) => void,
) {
  const key = pendingKey(threadId, itemId);
  const entry = pendingApprovals.get(key);
  if (!entry) return null;
  if (entry.kind !== kind) {
    throw new Error('Approval kind mismatch');
  }
  // 发送抛错时保留请求，用户可以重试；正常返回仅表示传输层接受，不代表服务端确认。
  send(entry);
  markInteractionCompleted(entry.id);
  pendingApprovals.delete(key);
  return entry;
}

export function respondPendingUserInput(
  threadId: string,
  itemId: string,
  send: (id: JsonRpcId) => void,
) {
  const key = pendingKey(threadId, itemId);
  const id = pendingUserInputs.get(key);
  if (id === undefined) return null;
  send(id);
  markInteractionCompleted(id);
  pendingUserInputs.delete(key);
  return id;
}

export function respondPendingElicitation(
  threadId: string,
  callId: string,
  send: (id: JsonRpcId) => void,
) {
  const key = pendingKey(threadId, callId);
  const id = pendingElicitations.get(key);
  if (id === undefined) return null;
  send(id);
  markInteractionCompleted(id);
  pendingElicitations.delete(key);
  return id;
}
