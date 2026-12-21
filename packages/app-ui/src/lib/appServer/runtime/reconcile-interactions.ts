import type { JsonRpcId } from '@ririv/codex-api/jsonrpc';
import { rootClient } from './root-client';
import { pendingApprovals, pendingUserInputs, pendingElicitations } from './pending';
import { resolveServerInteraction } from './resolved-interactions';

// 应用宿主扩展，不是上游 app-server 接口。
export type InteractionReference = { threadId: string; requestId: JsonRpcId };
export type InteractionCheckResponse = { resolved: InteractionReference[] };

export async function reconcilePendingInteractions(
  check: (requests: InteractionReference[]) => Promise<InteractionCheckResponse>,
) {
  const threadIds = Object.keys(rootClient?.getSessionSnapshot() ?? {});
  const requests: InteractionReference[] = [];
  for (const threadId of threadIds) {
    const prefix = `${threadId}:`;
    const ids = new Set<JsonRpcId>();
    for (const [key, entry] of pendingApprovals) if (key.startsWith(prefix)) ids.add(entry.id);
    for (const [key, id] of pendingUserInputs) if (key.startsWith(prefix)) ids.add(id);
    for (const [key, id] of pendingElicitations) if (key.startsWith(prefix)) ids.add(id);
    for (const requestId of ids) requests.push({ threadId, requestId });
  }
  if (requests.length === 0) return;
  const { resolved } = await check(requests);
  // 只核对发起查询时的请求。等待期间同一 item 的新请求不能被旧结果清除。
  for (const reference of requests) {
    if (
      resolved.some(
        (item) => item.threadId === reference.threadId && item.requestId === reference.requestId,
      )
    ) {
      resolveServerInteraction(reference.threadId, reference.requestId);
    }
  }
}
