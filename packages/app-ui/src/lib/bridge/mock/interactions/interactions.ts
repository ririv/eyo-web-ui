import type { AppServerPermissionsRequestApprovalParams } from '@ririv/codex-api';
import type { JsonRpcRequest } from '@ririv/codex-api/jsonrpc';
import { RuntimeRenderEventType, type SessionSnapshot } from '$lib/types';
import * as m from '$lib/paraglide/messages.js';

const mixedPermissionIdPrefix = 'mock-mixed-permissions:';

export function createMockPermissionsApprovalParams(
  threadId: string,
  variant: 'network' | 'mixed',
) {
  const id = crypto.randomUUID();
  return mockPermissionsApprovalParams(
    threadId,
    variant === 'mixed' ? mixedPermissionIdPrefix + id : id,
  );
}

// Mock ID 标记固定协议样本，恢复时不从卡片文案反推权限。
export function mockPermissionsApprovalParams(
  threadId: string,
  itemId: string,
): AppServerPermissionsRequestApprovalParams {
  const mixed = itemId.startsWith(mixedPermissionIdPrefix);
  return {
    threadId,
    itemId,
    turnId: 'mock-permissions-turn',
    startedAtMs: 1_700_000_000_000,
    cwd: '/sdcard/Folders',
    environmentId: 'local',
    reason: mixed ? m.mock_mixed_permissions_reason() : m.mock_network_approval_reason(),
    permissions: {
      network: { enabled: true },
      fileSystem: mixed
        ? {
            read: null,
            write: null,
            entries: [
              { access: 'read', path: { type: 'path', path: '/workspace/reference' } },
              { access: 'read', path: { type: 'path', path: '/workspace/data' } },
              { access: 'write', path: { type: 'path', path: '/workspace/output' } },
            ],
          }
        : null,
    },
  };
}

export function mockPendingInteractions(state: SessionSnapshot, threadIds: string[]): JsonRpcRequest[] {
  const requests: JsonRpcRequest[] = [];
  for (const threadId of threadIds) {
    const session = state[threadId];
    if (!session) continue;
    const turnId = session.currentTurnId;
    for (const entry of session.pendingInteractions) {
      const approval = entry.type === 'approval' ? entry.value : null;
      if (approval?.kind === 'permissions') {
        requests.push({
          jsonrpc: '2.0',
          id: approval.id,
          method: 'item/permissions/requestApproval',
          params: mockPermissionsApprovalParams(threadId, approval.id),
        });
      } else if (approval?.kind === 'patch') {
        requests.push({
          jsonrpc: '2.0',
          id: approval.id,
          method: 'item/fileChange/requestApproval',
          params: {
            threadId,
            turnId: approval.turnId,
            itemId: approval.id,
            startedAtMs: 1_700_000_000_000,
            reason: approval.reason,
            grantRoot: approval.grantRoot,
          },
        });
      } else if (approval) {
        requests.push({
          jsonrpc: '2.0',
          id: approval.id,
          method: 'item/commandExecution/requestApproval',
          params: {
            threadId,
            turnId,
            itemId: approval.id,
            command: approval.command,
            environmentId:
              approval.environment.type === 'identified'
                ? approval.environment.environmentId
                : null,
            cwd: approval.cwd,
            reason: approval.reason,
            ...(approval.networkHost
              ? {
                  networkApprovalContext: { host: approval.networkHost, protocol: 'https' },
                  availableDecisions: [
                    'accept',
                    {
                      applyNetworkPolicyAmendment: {
                        network_policy_amendment: { action: 'deny', host: approval.networkHost },
                      },
                    },
                    'decline',
                  ],
                }
              : {}),
          },
        });
      }
      const input = entry.type === 'userInput' ? entry.value : null;
      if (input) {
        const event = session.runtimeRenderEvents.find(
          (item) => item.type === RuntimeRenderEventType.RequestUserInput && item.data.id === input.id,
        );
        if (
          event?.type !== RuntimeRenderEventType.RequestUserInput ||
          event.placement.type !== 'beforeFinalReply'
        ) {
          throw new TypeError('Mock 待答请求缺少所属轮次');
        }
        requests.push({
          jsonrpc: '2.0',
          id: input.id,
          method: 'item/tool/requestUserInput',
          params: {
            threadId,
            turnId: event.placement.turnId,
            itemId: input.id,
            questions: input.questions,
            isBlocking: false,
            autoResolutionMs: null,
          },
        });
      }
      const elicitation = entry.type === 'elicitation' ? entry.value : null;
      if (elicitation)
        requests.push({
          jsonrpc: '2.0',
          id: elicitation.requestId,
          method: 'mcpServer/elicitation/request',
          params: {
            threadId,
            turnId,
            serverName: elicitation.serverName,
            message: elicitation.message,
            mode: elicitation.mode,
            requestedSchema: elicitation.schema,
            url: elicitation.url,
            _meta: elicitation.meta,
          },
        });
    }
  }
  return requests;
}
