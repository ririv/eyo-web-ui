import type { JsonRpcId, JsonRpcRequest } from '@ririv/codex-api/jsonrpc';
import { normalizeJsonRpcId } from '@ririv/codex-api/jsonrpc';
import type { PendingInteraction } from '@ririv/agent-ui';
import { hasPendingInteraction } from './root-client';
import {
  observeInteractionCompletions,
  pendingApprovals,
  pendingUserInputs,
  pendingElicitations,
  pendingKey,
} from './pending';
import { handleServerRequest } from './server-requests';

// 响应内嵌的是上游 ServerRequest 数据，不是带 jsonrpc 字段的传输信封。
export type InteractionRestoreResponse = { requests: Omit<JsonRpcRequest, 'jsonrpc'>[] };

function retainLiveInteraction(
  requestId: JsonRpcId,
  cachedId: JsonRpcId | undefined,
  threadId: string,
  type: PendingInteraction['type'],
  itemId: string,
) {
  // 有编号不代表已生成卡片：实时请求可能先于工作区会话挂载。只能补同一原请求，不能覆盖更新的。
  return (
    cachedId !== undefined &&
    (cachedId !== requestId || hasPendingInteraction(threadId, type, itemId))
  );
}

export async function restorePendingInteractions(
  threadIds: string[],
  load: (threadIds: string[]) => Promise<InteractionRestoreResponse>,
) {
  if (threadIds.length === 0) return;
  const observer = observeInteractionCompletions();
  try {
    const { requests } = await load(threadIds);
    for (const request of requests) {
      if (observer.completed.has(request.id)) continue;
      const params = request.params as Record<string, unknown>;
      const threadId = params.threadId as string;
      if (!threadIds.includes(threadId)) throw new Error('恢复请求不属于查询的会话');
      // 同一条目若已收到实时请求，不能再用查询快照覆盖它或重置填写内容。
      switch (request.method) {
        case 'item/commandExecution/requestApproval':
        case 'item/fileChange/requestApproval': {
          const itemId = (params.approvalId ?? params.itemId) as string;
          const cachedId = pendingApprovals.get(pendingKey(threadId, itemId))?.id;
          if (retainLiveInteraction(request.id, cachedId, threadId, 'approval', itemId)) continue;
          break;
        }
        case 'item/permissions/requestApproval': {
          const itemId = params.itemId as string;
          const cachedId = pendingApprovals.get(pendingKey(threadId, itemId))?.id;
          if (retainLiveInteraction(request.id, cachedId, threadId, 'approval', itemId)) continue;
          break;
        }
        case 'item/tool/requestUserInput': {
          const itemId = params.itemId as string;
          const cachedId = pendingUserInputs.get(pendingKey(threadId, itemId));
          if (retainLiveInteraction(request.id, cachedId, threadId, 'userInput', itemId)) continue;
          break;
        }
        case 'mcpServer/elicitation/request': {
          const itemId = normalizeJsonRpcId(request.id);
          const cachedId = pendingElicitations.get(pendingKey(threadId, itemId));
          if (retainLiveInteraction(request.id, cachedId, threadId, 'elicitation', itemId)) continue;
          break;
        }
        default:
          throw new Error(`不允许恢复非交互请求：${request.method}`);
      }
      handleServerRequest({ jsonrpc: '2.0', ...request }, () => {
        throw new Error('宿主返回了无效的恢复请求');
      });
    }
  } finally {
    observer.dispose();
  }
}
