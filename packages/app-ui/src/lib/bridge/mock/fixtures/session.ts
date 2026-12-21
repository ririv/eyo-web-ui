import { type ChatRenderItem } from '@ririv/agent-ui';
import { McpServerState, type SessionStatePayload } from '$lib/types';
import { mockPatchFromRenderItems } from './renderItems';
import { mockTokenUsage } from '../turns/tokenUsage';

type MockSessionHistory = { type: 'none' } | { type: 'paged'; cursor: string };

export type MockThreadRelation =
  | { type: 'root' }
  | {
      type: 'subAgent';
      parentThreadId: string;
      agentNickname: string;
      agentRole: string | null;
    };

export function createMockSession(
  id: string,
  title: string,
  lastModified: string,
  renderItems: ChatRenderItem[] = [],
  cwd: string | undefined,
  relation: MockThreadRelation,
  history: MockSessionHistory,
): SessionStatePayload {
  const timestamp = (
    lastModified === 'Yesterday' ? Date.now() - 86_400_000
      : lastModified === 'Just now' || lastModified === '刚刚' ? Date.now()
      : Date.parse(lastModified)
  );
  if (!Number.isFinite(timestamp)) throw new Error(`无效 Mock 会话时间：${lastModified}`);
  const relationFields =
    relation.type === 'root'
      ? { parentThreadId: null, agentNickname: null, agentRole: null, canAcceptDirectInput: true }
      : {
          parentThreadId: relation.parentThreadId,
          agentNickname: relation.agentNickname,
          agentRole: relation.agentRole,
          canAcceptDirectInput: false,
        };
  return {
    sessionItem: {
      threadId: id, title, cwd, ...relationFields,
      lastModified: new Date(timestamp).toISOString(),
      recency: { at: Math.floor(timestamp / 1000), source: 'server' },
    },
    permissionMode: 'requestApproval',
    ...mockPatchFromRenderItems(renderItems),
    hasMoreHistory: history.type === 'paged',
    historyCursor: history.type === 'paged' ? history.cursor : null,
    agentTurnRunning: false,
    currentTurnId: null,
    currentTurnStartedAtMs: null,
    mcpStartupStatus: {
      filesystem: { state: McpServerState.Ready },
      search: { state: McpServerState.Starting },
    },
    activeBackgroundTasks: [],
    pendingInteractions: [],
    tokenUsage: mockTokenUsage('normal'),
  };
}
