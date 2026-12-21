import type {
  AppServerThread,
  AppServerThreadListParams,
  AppServerThreadListResponse,
  AppServerThreadStartResponse,
} from '@ririv/codex-api';
import type { ThreadSection } from '@ririv/codex-api/generated/v2/ThreadSection';
import {
  toProtocolConversationPermission,
  type ConversationPermissionMode,
} from '@ririv/codex-api-adapter';
import type { ThreadModelContext } from '../../../appServer/api/thread';
import type { SessionStatePayload } from '../../../types';

export function mockPermissionSnapshot(mode: ConversationPermissionMode) {
  const selection = toProtocolConversationPermission(mode);
  return {
    approvalPolicy: selection.approvalPolicy,
    approvalsReviewer: selection.approvalsReviewer,
    activePermissionProfile: { id: selection.permissions, extends: null },
    sandbox:
      mode === 'fullAccess'
        ? { type: 'dangerFullAccess' }
        : {
            type: 'workspaceWrite',
            writableRoots: [],
            networkAccess: false,
            excludeTmpdirEnvVar: false,
            excludeSlashTmp: false,
          },
  } satisfies Pick<
    AppServerThreadStartResponse,
    'approvalPolicy' | 'approvalsReviewer' | 'sandbox' | 'activePermissionProfile'
  >;
}

export function mockProtocolThread(
  session: SessionStatePayload,
  context: ThreadModelContext | undefined,
  section: ThreadSection | null,
): AppServerThread {
  const item = session.sessionItem;
  if (!context) throw new Error(`Mock 会话缺少模型快照: ${item.threadId}`);
  const updatedAtMs = Date.parse(item.lastModified);
  if (!Number.isFinite(updatedAtMs)) throw new Error(`无效 Mock 会话时间：${item.lastModified}`);
  const updatedAt = Math.floor(updatedAtMs / 1000);
  return {
    id: item.threadId,
    environments:
      item.primaryEnvironmentId === undefined
        ? null
        : item.primaryEnvironmentId === null
          ? []
          : [
              {
                environmentId: item.primaryEnvironmentId,
                cwd: item.cwd ?? '/mock/workspace',
                runtimeWorkspaceRoots: [item.cwd ?? '/mock/workspace'],
              },
            ],
    model: context.model,
    reasoningEffort: context.reasoningEffort,
    originator: 'mock',
    daybreakEnabled: null,
    daybreakProgramPropagationEnrolled: null,
    extra: null,
    sessionId: item.threadId,
    forkedFromId: null,
    attachedToThreadId: null,
    parentThreadId: item.parentThreadId,
    preview: item.title,
    ephemeral: false,
    section,
    sectionEnteredAt: section === null ? null : updatedAt,
    projectId: item.projectId ?? null,
    historyMode: 'paginated',
    modelProvider: context.modelProvider,
    createdAt: updatedAt,
    updatedAt,
    recencyAt: item.recency?.at ?? null,
    status: session.agentTurnRunning ? { type: 'active', activeFlags: [] } : { type: 'idle' },
    path: `/mock/${item.threadId}.jsonl`,
    cwd: item.cwd ?? '/mock/workspace',
    cliVersion: 'mock',
    source:
      item.parentThreadId === null
        ? 'cli'
        : {
            subAgent: {
              thread_spawn: {
                parent_thread_id: item.parentThreadId,
                depth: 1,
                agent_path: `/root/${item.threadId}`,
                agent_nickname: item.agentNickname,
                agent_role: item.agentRole,
              },
            },
          },
    canAcceptDirectInput: item.canAcceptDirectInput,
    threadSource: null,
    agentNickname: item.agentNickname,
    agentRole: item.agentRole,
    gitInfo: null,
    name: item.title,
    turns: [],
  };
}

export function listMockThreads(
  params: AppServerThreadListParams,
  source: Record<string, SessionStatePayload>,
  format: (session: SessionStatePayload) => AppServerThread,
): AppServerThreadListResponse {
  const cwdFilters =
    params.cwd === null || params.cwd === undefined
      ? null
      : new Set(Array.isArray(params.cwd) ? params.cwd : [params.cwd]);
  const belongsTo = (id: string, ancestor: string): boolean => {
    let parent = source[id]?.sessionItem.parentThreadId;
    while (parent) {
      if (parent === ancestor) return true;
      parent = source[parent]?.sessionItem.parentThreadId;
    }
    return false;
  };
  const threads = Object.values(source)
    .map(format)
    .filter((thread) =>
      params.ancestorThreadId != null
        ? belongsTo(thread.id, params.ancestorThreadId)
        : thread.parentThreadId === null,
    )
    .filter((thread) => cwdFilters === null || cwdFilters.has(thread.cwd))
    .filter((thread) => {
      const term = params.searchTerm;
      return term == null || thread.name?.includes(term) || thread.preview.includes(term);
    })
    .sort((left, right) => {
      const direction = params.sortDirection === 'asc' ? 1 : -1;
      if (params.sortKey === 'recency_at') {
        if (left.recencyAt === null) return right.recencyAt === null ? 0 : 1;
        if (right.recencyAt === null) return -1;
        return direction * (left.recencyAt - right.recencyAt);
      }
      if (params.sortKey === 'created_at') return direction * (left.createdAt - right.createdAt);
      return direction * (left.updatedAt - right.updatedAt);
    });
  if (params.cursor !== null && params.cursor !== undefined && !/^\d+$/.test(params.cursor)) {
    throw new Error('无效 Mock thread/list 游标');
  }
  const start =
    params.cursor === null || params.cursor === undefined ? 0 : Number.parseInt(params.cursor, 10);
  if (!Number.isSafeInteger(start) || start < 0) throw new Error('无效 Mock thread/list 游标');
  const limit = params.limit ?? 50;
  const data = threads.slice(start, start + limit);
  const next = start + data.length;
  return {
    data,
    nextCursor: next < threads.length ? String(next) : null,
    backwardsCursor: start > 0 ? String(Math.max(0, start - limit)) : null,
    readStates: null,
  };
}
