import type { AppServerThread, AppServerThreadTurnsListResponse, AppServerTurn } from '@ririv/codex-api';
import type { ThreadSearchParams } from '@ririv/codex-api/generated/v2/ThreadSearchParams';
import type { AppServerThreadSearchResponse } from '@ririv/codex-api';
import type {
  ThreadSearchPartial,
  ThreadSearchRequest,
} from '../../../appServer/runtime/thread-search';
import { McpServerState, type SessionStatePayload } from '../../../types';
import type { MockUiState } from '$lib/bridge/mock/state';
import { mockPatchFromRenderItems, mockRenderItems } from '../fixtures';
import type { MockNotify } from '../rpc';

type InitialReadDemo =
  | { stage: 'beforeFailure'; turns: AppServerTurn[] }
  | { stage: 'beforeRetry'; turns: AppServerTurn[] };

export class MockThreadHistory {
  // 历史夹具单独保存，防止 Mock 的状态同步在读取成功前把正文发给界面。
  private readonly initialReadDemos = new Map<string, InitialReadDemo>();

  prepareInitialReadFailure(threadId: string, turns: AppServerTurn[]) {
    this.initialReadDemos.set(threadId, { stage: 'beforeFailure', turns });
  }

  constructor(
    private readonly getState: () => MockUiState,
    private readonly replaceState: (state: MockUiState) => void,
    private readonly notifyListeners: (state: MockUiState) => void,
    private readonly notifyV2Listeners: MockNotify,
    private readonly mockThread: (session: SessionStatePayload) => AppServerThread,
  ) {}

  private get state() {
    return this.getState();
  }

  private set state(state: MockUiState) {
    this.replaceState(state);
  }

  async threadCompactStart(threadId: string) {
    const session = this.state.sessions[threadId];
    if (!session) return;
    this.state = {
      ...this.state,
      sessions: {
        ...this.state.sessions,
        [threadId]: {
          ...session,
          ...mockPatchFromRenderItems(mockRenderItems(session).slice(-2)),
        },
      },
    };
    this.notifyListeners(this.state);
  }

  /** 通过 app-server v2 的稳定通知恢复不属于 ThreadItem 的会话状态。 */
  private replaySessionNotifications(threadId: string, session: SessionStatePayload) {
    for (const turn of session.turns) {
      const overlay = session.turnOverlays[turn.id];
      for (const hookRun of overlay?.hookRuns ?? []) {
        this.notifyV2Listeners(hookRun.status === 'running' ? 'hook/started' : 'hook/completed', {
          threadId,
          turnId: turn.id,
          run: hookRun,
        });
      }
    }

    for (let index = session.turns.length - 1; index >= 0; index -= 1) {
      const turn = session.turns[index];
      const planUpdate = session.turnOverlays[turn.id]?.planUpdate;
      if (!planUpdate) continue;
      this.notifyV2Listeners('turn/plan/updated', {
        threadId,
        turnId: turn.id,
        explanation: planUpdate.explanation ?? null,
        plan: planUpdate.steps.map((step) => ({
          step: step.text,
          status: step.status,
        })),
      });
      break;
    }

    const latestTurn = session.turns.at(-1);
    if (latestTurn && session.tokenUsage) {
      this.notifyV2Listeners('thread/tokenUsage/updated', {
        threadId,
        turnId: latestTurn.id,
        tokenUsage: session.tokenUsage,
      });
    }

    for (const [name, status] of Object.entries(session.mcpStartupStatus ?? {})) {
      this.notifyV2Listeners('mcpServer/startupStatus/updated', {
        threadId,
        name,
        status: status.state,
        ...(status.state === McpServerState.Failed ? { error: status.error } : {}),
      });
    }
  }

  async threadTurnsList(
    params?: Record<string, unknown>,
  ): Promise<AppServerThreadTurnsListResponse> {
    const threadId = typeof params?.threadId === 'string' ? params.threadId : null;
    let session = threadId ? this.state.sessions[threadId] : null;
    if (threadId && !session) {
      throw new Error(`Mock 会话不存在: ${threadId}`);
    }
    if (threadId && session && (params?.cursor === null || params?.cursor === undefined)) {
      const demo = this.initialReadDemos.get(threadId);
      if (demo?.stage === 'beforeFailure') {
        this.initialReadDemos.set(threadId, { stage: 'beforeRetry', turns: demo.turns });
        throw new Error('模拟读取会话历史失败');
      }
      if (demo?.stage === 'beforeRetry') {
        this.initialReadDemos.delete(threadId);
        session = { ...session, turns: [...demo.turns, ...session.turns] };
        this.state = { ...this.state, sessions: { ...this.state.sessions, [threadId]: session } };
      }
      this.replaySessionNotifications(threadId, session);
      return {
        data: [...session.turns].reverse(),
        nextCursor: session.historyCursor,
        backwardsCursor: null,
      };
    }
    if (threadId?.startsWith('agent-thread-')) {
      if (!session) {
        throw new Error(`Mock 子 Agent 会话不存在: ${threadId}`);
      }
      return {
        data: [...session.turns].reverse(),
        nextCursor: null,
        backwardsCursor: null,
      };
    }
    const pageSize = Number(params?.limit ?? 8);
    const safePageSize = Number.isFinite(pageSize) && pageSize > 0 ? pageSize : 8;
    const page = this.readMockHistoryPage(params?.cursor);
    const data = Array.from({ length: safePageSize }, (_, index) => {
      const turnNumber = page * safePageSize + index + 1;
      const id = `mock-history-${page}-${index}`;
      return {
        id: `mock-history-turn-${turnNumber}`,
        status: 'completed' as const,
        error: null,
        startedAt: 1_775_000_000 + turnNumber * 60,
        completedAt: 1_775_000_010 + turnNumber * 60,
        durationMs: 10_000,
        clientTurnId: null,
        rootTurnId: null,
        itemsView: 'full' as const,
        items: [
          {
            type: 'userMessage' as const,
            id: `${id}-user`,
            clientId: null,
            content: [
              {
                type: 'text' as const,
                text: `历史问题 ${turnNumber}：这里用于测试向上滑动加载更早消息。`,
                text_elements: [],
              },
            ],
          },
          {
            type: 'agentMessage' as const,
            moderation: null,
            id: `${id}-agent`,
            text: `这是第 ${turnNumber} 条历史回复。加载完成后，当前阅读位置应该保持稳定。`,
            phase: null,
            memoryCitation: null,
            delivery: null,
            questions: null,
          },
        ],
      };
    }).reverse();
    const nextPage = page + 1;
    await new Promise((resolve) => window.setTimeout(resolve, 350));
    return {
      data,
      nextCursor:
        nextPage >= 3
          ? null
          : JSON.stringify({ turnId: `mock-history-page-${nextPage}`, includeAnchor: false }),
      backwardsCursor: JSON.stringify({ turnId: `mock-history-page-${page}`, includeAnchor: true }),
    };
  }

  private readMockHistoryPage(cursor: unknown): number {
    if (typeof cursor !== 'string') return 0;
    try {
      const parsed = JSON.parse(cursor) as { turnId?: unknown };
      if (typeof parsed.turnId !== 'string') return 0;
      const match = parsed.turnId.match(/mock-history-page-(\d+)/);
      return match ? Number(match[1]) : 0;
    } catch {
      return 0;
    }
  }

  async threadRevert(threadId: string, beforeTurnId: string) {
    const session = this.state.sessions[threadId];
    if (!session) return { thread: null };
    const cutIndex = session.turns.findIndex((turn) => turn.id === beforeTurnId);
    if (cutIndex < 0) throw new Error(`Unknown turn: ${beforeTurnId}`);
    const turns = session.turns.slice(0, cutIndex);
    const retainedTurnIds = new Set(turns.map((turn) => turn.id));
    const retainedItemIds = new Set(turns.flatMap((turn) => turn.items.map((item) => item.id)));
    this.state = {
      ...this.state,
      sessions: {
        ...this.state.sessions,
        [threadId]: {
          ...session,
          turns,
          turnOverlays: Object.fromEntries(
            Object.entries(session.turnOverlays).filter(([turnId]) => retainedTurnIds.has(turnId)),
          ),
          itemOverlays: Object.fromEntries(
            Object.entries(session.itemOverlays).filter(([itemId]) => retainedItemIds.has(itemId)),
          ),
          runtimeRenderEvents: [],
          agentTurnRunning: false,
          currentTurnId: null,
          currentTurnStartedAtMs: null,
        },
      },
    };
    this.notifyListeners(this.state);
    return { thread: this.state.sessions[threadId] };
  }

  startThreadSearch(
    params: ThreadSearchParams,
    onPartial: ThreadSearchPartial,
  ): ThreadSearchRequest {
    const query = params.searchTerm.trim().toLocaleLowerCase();
    const offset = params.cursor == null ? 0 : Number(params.cursor);
    const limit = params.limit ?? 24;
    const rows = Object.values(this.state.sessions)
      .flatMap((session) => {
        if (session.sessionItem.parentThreadId !== null || !query) return [];
        const texts = session.turns.flatMap((turn) =>
          turn.items.flatMap((item) => {
            if (item.type === 'agentMessage') return [item.text];
            if (item.type === 'userMessage')
              return item.content.flatMap((part) => (part.type === 'text' ? [part.text] : []));
            return [];
          }),
        );
        const match = texts.find((text) => text.toLocaleLowerCase().includes(query));
        if (!match) return [];
        const hit = match.toLocaleLowerCase().indexOf(query);
        const start = Math.max(0, hit - 28);
        const end = Math.min(match.length, hit + query.length + 70);
        const snippet = `${start > 0 ? '…' : ''}${match.slice(start, end)}${end < match.length ? '…' : ''}`;
        return [{ thread: this.mockThread(session), snippet }];
      })
      .sort(
        (a, b) => b.thread.updatedAt - a.thread.updatedAt || a.thread.id.localeCompare(b.thread.id),
      );
    const data = rows.slice(offset, offset + limit);
    const nextCursor = offset + data.length < rows.length ? String(offset + data.length) : null;
    let rejectSearch!: (reason: unknown) => void;
    const batch = setTimeout(() => {
      if (data.length > 0) onPartial(data.slice(0, 2));
    }, 120);
    let done!: ReturnType<typeof setTimeout>;
    const result = new Promise<AppServerThreadSearchResponse>((resolve, reject) => {
      rejectSearch = reject;
      done = setTimeout(() => resolve({ data, nextCursor, backwardsCursor: null }), 400);
    });
    return {
      result,
      async cancel() {
        clearTimeout(batch);
        clearTimeout(done);
        rejectSearch(new Error('Mock 会话搜索已取消'));
      },
    };
  }
}
