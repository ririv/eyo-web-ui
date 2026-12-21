import { randomId, safeErrorKind } from '@ririv/shared-kit';
import { trackMessageDelivery } from './message-delivery';
import { SvelteMap } from 'svelte/reactivity';
import type { BaseClient } from '../base-client';
import { transport } from '../runtime/dispatcher';
import {
  createThreadApi as createCodexThreadApi,
  type AppServerThreadTurnsListParams,
  type AppServerThreadForkParams,
  type AppServerThreadListParams,
  type AppServerThreadLoadedListResponse,
  type AppServerThreadResumeResponse,
  type AppServerThreadQueueAddParams,
  type AppServerThreadQueueDeleteParams,
  type AppServerThreadQueueListParams,
  type AppServerThreadQueueReorderParams,
  type AppServerThreadQueueStartParams,
  type AppServerThreadQueueUpdateParams,
  type AppServerThreadStartParams,
  type AppServerThreadStartResponse,
  type AppServerTurnStartParams,
  type AppServerUserInput,
} from '@ririv/codex-api';
import {
  conversationPermissionFromHost,
  toProtocolConversationPermission,
  type ConversationPermissionMode,
  type ReasoningEffort,
} from '@ririv/codex-api-adapter';
import type { ThreadSettingsUpdateResponse } from '@ririv/codex-api/generated/v2/ThreadSettingsUpdateResponse';
import type { ApprovalKind } from '@ririv/agent-ui';
import type { SessionListItem } from '$lib/types';
import { agentViewport } from '$lib/viewport/agentViewport.svelte';
import {
  isPinnedSection,
  PINNED_SECTION_ICON,
  sessionEnvironmentFromThread,
  sessionItemFromThread,
} from '../runtime/session-index';
import * as m from '$lib/paraglide/messages.js';
import type { CollaborationMode } from '@ririv/codex-api/generated/CollaborationMode';
import { allowsDirectInput } from '$lib/subagents/directInput';
import type { ThreadSelectionSource } from '$lib/navigation/threadSelection.svelte';
import { applyThreadPermissions } from '../runtime/conversation-permissions';

export type ThreadModelSelection = {
  threadId: string;
  model: string;
  modelProvider: string;
  /** 必须显式传递；null 清除线程档位，而不是恢复历史值。 */
  serviceTier: string | null;
  reasoningEffort: ReasoningEffort | null;
};

export type InitialHistoryStatus = 'idle' | 'loading' | 'ready' | 'failed';

type ThreadOpening =
  | { type: 'resumed'; response: AppServerThreadResumeResponse | undefined }
  | { type: 'cancelled' };

/** 未产生首条消息的草稿线程暂时没有历史，不是读取失败。 */
function isUnmaterializedThreadHistoryError(error: unknown) {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
  const message = typeof error === 'object' && error !== null && 'message' in error
    ? String(error.message) : String(error);
  return message.includes('thread/turns/list is unavailable before first user message') ||
    (Number(code) === -32602 && message === 'Thread not found');
}

export type ThreadModelContext = {
  model: string;
  modelProvider: string;
  reasoningEffort: ReasoningEffort | null;
  serviceTier: string | null;
  collaborationMode: CollaborationMode;
  next?: { type: 'pending' | 'applying' | 'failed'; selection: ThreadModelSelection } | null;
};

export function createThreadApi(client: BaseClient) {
  const codex = createCodexThreadApi(client);

  const initialHistory = new SvelteMap<string, InitialHistoryStatus>();
  const pendingHistory = new Map<string, ReturnType<typeof codex.threadTurnsList>>();
  const loadInitialHistory = (threadId: string, limit?: number) => {
    const existing = pendingHistory.get(threadId);
    if (existing) return existing;
    const params: AppServerThreadTurnsListParams = {
      threadId,
      cursor: null,
      limit: limit ?? null,
      sortDirection: 'desc',
      itemsView: 'full',
    };
    initialHistory.set(threadId, 'loading');
    const request = codex.threadTurnsList(params).then((response) => {
      const turns = [...response.data].reverse();
      client.replaceTurns({
        threadId,
        turns,
        nextCursor: response.nextCursor,
        hasMoreHistory: response.nextCursor !== null,
      });
      initialHistory.set(threadId, 'ready');
      return response;
    }).catch((error: unknown) => {
      initialHistory.set(threadId, isUnmaterializedThreadHistoryError(error) ? 'ready' : 'failed');
      throw error;
    }).finally(() => {
      pendingHistory.delete(threadId);
    });
    pendingHistory.set(threadId, request);
    return request;
  };

  /** 首次置顶时才查找或创建保留分区；失败后下次重新解析，避免沿用已被其他客户端删除的分区。 */
  let pinnedSectionId: Promise<string> | null = null;
  const resolvePinnedSectionId = async () => {
    let cursor: string | null = null;
    do {
      const page = await codex.threadSectionList({ cursor, limit: 100 });
      const existing = page.data.find(isPinnedSection);
      if (existing) return existing.id;
      cursor = page.nextCursor;
    } while (cursor !== null);
    const { section } = await codex.threadSectionCreate({
      name: m.sidebar_pinned_sessions(),
      appearance: { icon: PINNED_SECTION_ICON, color: null },
    });
    return section.id;
  };

  const pendingResumes = new Map<string, Promise<AppServerThreadResumeResponse | undefined>>();
  const openingThreads = new Map<string, Promise<ThreadOpening>>();

  async function waitForThreadResume(id: string) {
    const opening = openingThreads.get(id);
    if (opening) {
      if ((await opening).type === 'cancelled') throw new DOMException('会话切换已取消', 'AbortError');
    } else {
      await pendingResumes.get(id);
    }
  }

  function resumeThread(id: string) {
    const existing = pendingResumes.get(id);
    if (existing) return existing;
    const startedAt = performance.now();
    const pending = transport.loadSession(id).then((response) => {
      console.info(
        `[Bridge] thread resume ready threadId=${id} durationMs=${Math.round(performance.now() - startedAt)}`,
      );
      if (response) {
        client.applyResumedThreadStatus(id, response.thread.status, {
          canAcceptDirectInput: response.thread.canAcceptDirectInput,
          ...sessionEnvironmentFromThread(response.thread),
        });
        applyThreadPermissions(client, id, conversationPermissionFromHost(response));
      }
      return response;
    }).catch((error) => {
      console.error(`[Bridge] thread resume failed threadId=${id}`, safeErrorKind(error));
      throw error;
    }).finally(() => pendingResumes.delete(id));
    pendingResumes.set(id, pending);
    return pending;
  }

  async function loadedThreadIds() {
    const ids = new Set<string>();
    let cursor: string | null = null;
    do {
      const page: AppServerThreadLoadedListResponse = await client.rpc('thread/loaded/list', {
        cursor, limit: 100,
      });
      for (const id of page.data) ids.add(id);
      cursor = page.nextCursor;
    } while (cursor !== null);
    return ids;
  }

  const assertDirectInput = (id: string) => {
    const item = client.sessionSnapshot?.[id]?.sessionItem;
    if (item && !allowsDirectInput(item)) throw new Error('子 Agent 由父会话管理，不能直接发消息');
  };

  const upsertStartedThread = (thread: AppServerThreadStartResponse['thread']) => {
    client.upsertSessionItem(sessionItemFromThread(thread));
  };

  async function resumeAncestors(id: string, isCurrent: () => boolean) {
    const ancestors = client.subagents.ancestors(id);
    if (ancestors.length > 0) {
      const loaded = await loadedThreadIds();
      for (const parentId of ancestors) {
        if (!isCurrent()) return;
        if (!loaded.has(parentId)) await resumeThread(parentId);
      }
    }
  }

  async function loadSession(id: string, request?: ReturnType<BaseClient['navigation']['begin']>) {
    const isCurrent = () => !request || request.isCurrent();
    if (!client.sessionSnapshot?.[id]) await client.subagents.ensure(id);
    if (!isCurrent()) return;

    // 同一会话被重复打开不会再次触发选中事件，之前已经在等的读取仍需完成。
    const stillNeeded = () => isCurrent() || client.navigation.activeThreadId === id;
    const ancestorsReady = resumeAncestors(id, stillNeeded);
    const resumePromise = ancestorsReady.then(async (): Promise<ThreadOpening> => stillNeeded()
      ? { type: 'resumed', response: await resumeThread(id) }
      : { type: 'cancelled' })
      .finally(() => {
        if (openingThreads.get(id) === resumePromise) openingThreads.delete(id);
      });
    // 选中会话就会触发模型读取。先登记包含父会话在内的恢复过程，但不让模型读取等待聊天历史。
    openingThreads.set(id, resumePromise);
    if (client.sessionSnapshot?.[id]) request?.select(id);

    const historyPromise = ancestorsReady.then(async () => {
      if (!stillNeeded()) return;
      const historyStartedAt = performance.now();
      try {
        const response = await loadInitialHistory(id);
        console.info(
          `[Bridge] thread history ready threadId=${id} durationMs=${Math.round(performance.now() - historyStartedAt)}`,
        );
        return response;
      } catch (error) {
        console.error(
          `[Bridge] thread history failed threadId=${id} durationMs=${Math.round(performance.now() - historyStartedAt)}`,
          safeErrorKind(error),
        );
        throw error;
      }
    });

    return Promise.allSettled([historyPromise, resumePromise]).then(
      async ([historyResult, resumeResult]) => {
        if (historyResult.status === 'rejected') throw historyResult.reason;
        if (resumeResult.status === 'rejected') throw resumeResult.reason;
        if (!historyResult.value || resumeResult.value.type === 'cancelled') return;
        // 启动时的索引未必包含其它工作区会话；打开会话后再核对原请求。
        await Promise.all([
          client.refreshBackgroundTerminals(id),
          client.subagents.refresh(id),
          resumeResult.value.response && client.sessionSnapshot?.[id]
            ? client.restoreThreadInteractions([id])
            : Promise.resolve(),
        ]);
        return historyResult.value;
      },
    );
  }

  return {
    sendMessage(threadId: string, text: string) {
      assertDirectInput(threadId);
      transport.sendMessage(threadId, text);
    },

    approveCommand(threadId: string, id: string, kind: ApprovalKind, actionId?: string) {
      transport.approveCommand(threadId, id, kind, actionId);
    },

    denyCommand(threadId: string, id: string, kind: ApprovalKind) {
      transport.denyCommand(threadId, id, kind);
    },

    createNewSession(path?: string) {
      return transport.createNewSession(path).then((response) => {
        const thread =
          response && typeof response === 'object' && 'thread' in response
            ? (response as AppServerThreadStartResponse).thread
            : null;
        if (thread) {
          upsertStartedThread(thread);
          applyThreadPermissions(client, thread.id, conversationPermissionFromHost(response as AppServerThreadStartResponse));
        }
        return response;
      });
    },

    threadStart(params: AppServerThreadStartParams) {
      return codex
        .threadStart(params)
        .then((response) => {
          upsertStartedThread(response.thread);
          applyThreadPermissions(client, response.thread.id, conversationPermissionFromHost(response));
          return response;
        });
    },

    async setThreadPermissionMode(threadId: string, mode: ConversationPermissionMode) {
      await waitForThreadResume(threadId);
      assertDirectInput(threadId);
      return client.rpc<ThreadSettingsUpdateResponse>('thread/settings/update', {
        threadId,
        ...toProtocolConversationPermission(mode),
      });
    },

    threadList(params: AppServerThreadListParams) {
      return codex.threadList(params);
    },

    async listSessionItems() {
      const items: SessionListItem[] = [];
      let cursor: string | null = null;
      do {
        const response = await codex.threadList({
          cursor,
          limit: 100,
          sortKey: 'recency_at',
          sortDirection: 'desc',
          archived: false,
          useStateDbOnly: true,
        });
        items.push(...response.data.map(sessionItemFromThread));
        cursor = response.nextCursor;
      } while (cursor !== null);
      return items;
    },

    /** 宿主协调下一轮生效和队列准入，界面不负责重载或自动启动。 */
    async selectThreadModelConfiguration(
      params: ThreadModelSelection,
    ): Promise<ThreadModelContext> {
      await waitForThreadResume(params.threadId);
      return client.rpc<ThreadModelContext>('ext/thread/selectModel', params);
    },

    async threadModelContext(threadId: string) {
      await waitForThreadResume(threadId);
      return client.rpc<ThreadModelContext>('ext/thread/modelContext', { threadId });
    },

    async deleteSession(id: string) {
      const response = await codex.threadDelete(id);
      initialHistory.delete(id);
      client.sessionDeleted(id);
      agentViewport.removeThread(id);
      if (agentViewport.state.type === 'available') {
        await client.rpc('i-platform/workspace/thread/remove', { threadId: id });
      }
      return response;
    },

    /** 后台载入只更新缓存，不改变页面。 */
    loadSession(id: string) {
      return loadSession(id);
    },

    /** 仅显式打开会话才改变页面选择。 */
    openSession(id: string, source?: ThreadSelectionSource) {
      return loadSession(id, client.navigation.begin(id, source));
    },

    loadHistory(threadId: string, beforeCursor: string, limit?: number) {
      const params: AppServerThreadTurnsListParams = {
        threadId,
        cursor: beforeCursor,
        limit: limit ?? null,
        sortDirection: 'desc',
        itemsView: 'full',
      };
      return codex.threadTurnsList(params).then((response) => {
        const turns = [...response.data].reverse();
        client.applyTurns({
          threadId,
          turns,
          nextCursor: response.nextCursor,
          hasMoreHistory: response.nextCursor !== null,
        });
        return response;
      });
    },

    loadInitialHistory(threadId: string, limit?: number) {
      return loadInitialHistory(threadId, limit);
    },

    initialHistoryStatus(threadId: string): InitialHistoryStatus {
      return initialHistory.get(threadId) ?? 'idle';
    },

    async turnStart(params: AppServerTurnStartParams) {
      assertDirectInput(params.threadId);
      const clientUserMessageId =
        params.input.length > 0 ? (params.clientUserMessageId ?? randomId()) : null;
      const request = {
        ...params,
        clientUserMessageId,
      };
      const responsePromise = codex.turnStart(request);
      return (clientUserMessageId ? trackMessageDelivery(responsePromise) : responsePromise).then((response) => {
        // turn/start 的响应就是已被后端接受的标准 Turn；不能依赖随后通知来建立运行态。
        const turn =
          clientUserMessageId &&
          !response.turn.items.some(
            (item) => item.type === 'userMessage' && item.clientId === clientUserMessageId,
          )
            ? {
                ...response.turn,
                itemsView: 'full' as const,
                items: [
                  {
                    type: 'userMessage' as const,
                    id: clientUserMessageId,
                    clientId: clientUserMessageId,
                    content: params.input,
                  },
                  ...response.turn.items,
                ],
              }
            : response.turn;
        client.applyStartedTurn(params.threadId, turn);
        return { ...response, turn };
      });
    },

    async turnSteer(
      threadId: string,
      expectedTurnId: string,
      input: AppServerUserInput[],
      clientUserMessageId?: string,
    ) {
      assertDirectInput(threadId);
      const request = codex.turnSteer({
        threadId,
        expectedTurnId,
        input,
        ...(clientUserMessageId ? { clientUserMessageId } : {}),
      });
      return clientUserMessageId ? trackMessageDelivery(request) : request;
    },

    async checkConversationMessageDelivery(
      threadId: string,
      clientUserMessageId: string,
    ): Promise<'accepted' | 'not-found'> {
      let cursor: string | null = null;
      // 先读队列，再读历史；这样核对期间出队的消息仍可以在历史中找到。
      do {
        const page: Awaited<ReturnType<typeof codex.threadQueueList>> =
          await codex.threadQueueList({ threadId, cursor, limit: 100 });
        if (page.data.some((entry) => entry.clientUserMessageId === clientUserMessageId)) return 'accepted';
        cursor = page.nextCursor;
      } while (cursor !== null);

      do {
        const page: Awaited<ReturnType<typeof codex.threadTurnsList>> = await codex.threadTurnsList({
          threadId, cursor, limit: 50, sortDirection: 'desc', itemsView: 'full',
        });
        const accepted = page.data.some((turn) => turn.items.some(
          (item) => item.type === 'userMessage' && item.clientId === clientUserMessageId,
        ));
        if (accepted) return 'accepted';
        cursor = page.nextCursor;
      } while (cursor !== null);
      return 'not-found';
    },

    turnInterrupt(threadId: string, turnId: string) {
      return codex.turnInterrupt(threadId, turnId);
    },

    threadFork(params: AppServerThreadForkParams) {
      return codex.threadFork(params).then((response) => {
        upsertStartedThread(response.thread);
        applyThreadPermissions(client, response.thread.id, conversationPermissionFromHost(response));
        return response;
      });
    },

    threadArchive(threadId: string) {
      return codex.threadArchive(threadId).then((response) => {
        client.removeSession(threadId);
        return response;
      });
    },

    threadSetName(threadId: string, name: string) {
      return codex.threadSetName(threadId, name).then((response) => {
        client.updateSessionTitle(threadId, name);
        return response;
      });
    },

    async threadSetPinned(threadId: string, pinned: boolean) {
      try {
        const sectionId = pinned ? await (pinnedSectionId ??= resolvePinnedSectionId()) : null;
        await codex.threadSectionMove({ threadId, sectionId });
      } catch (error) {
        pinnedSectionId = null;
        throw error;
      }
      client.setSessionPinned(threadId, pinned);
    },

    threadUnarchive(threadId: string) {
      return codex.threadUnarchive(threadId).then((response) => {
        client.upsertSessionItem(sessionItemFromThread(response.thread));
        return response;
      });
    },

    threadCompactStart(threadId: string) {
      return codex.threadCompactStart(threadId);
    },

    threadRevert(threadId: string, beforeTurnId: string) {
      return codex.threadRevert(threadId, beforeTurnId).then(async (response) => {
        try {
          await loadInitialHistory(threadId);
        } catch (error) {
          // 回退已经成功；刷新失败由历史区反馈，不能再把同一次回退交给编辑重试。
          console.error('回退后刷新会话历史失败', safeErrorKind(error));
        }
        return response;
      });
    },

    async threadQueueAdd(params: AppServerThreadQueueAddParams) {
      assertDirectInput(params.threadId);
      return trackMessageDelivery(codex.threadQueueAdd(params));
    },

    threadQueueList(params: AppServerThreadQueueListParams) {
      return codex.threadQueueList(params);
    },

    async threadQueueUpdate(params: AppServerThreadQueueUpdateParams) {
      assertDirectInput(params.threadId);
      return codex.threadQueueUpdate(params);
    },

    threadQueueDelete(params: AppServerThreadQueueDeleteParams) {
      return codex.threadQueueDelete(params);
    },

    threadQueueReorder(params: AppServerThreadQueueReorderParams) {
      return codex.threadQueueReorder(params);
    },

    async threadQueueStart(params: AppServerThreadQueueStartParams) {
      assertDirectInput(params.threadId);
      return codex.threadQueueStart(params);
    },

    threadBackgroundTerminalsClean(threadId: string) {
      return codex.threadBackgroundTerminalsClean(threadId);
    },

    threadBackgroundTerminalsTerminate(threadId: string, processId: string) {
      return codex.threadBackgroundTerminalsTerminate(threadId, processId);
    },

    collaborationModeList() {
      return codex.collaborationModeList();
    },

    threadUnsubscribe(threadId: string) {
      return codex.threadUnsubscribe(threadId);
    },

    threadRealtimeStart(threadId: string) {
      return codex.threadRealtimeStart(threadId);
    },

    threadRealtimeAppendText(threadId: string, text: string) {
      return codex.threadRealtimeAppendText(threadId, text);
    },

    threadRealtimeStop(threadId: string) {
      return codex.threadRealtimeStop(threadId);
    },
  };
}

export type ThreadApi = ReturnType<typeof createThreadApi>;
