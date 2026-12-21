import type {
  AppServerAgentMessageDeltaNotification,
  AppServerCommandExecutionOutputDeltaNotification,
  AppServerFileChangePatchUpdatedNotification,
  AppServerHookCompletedNotification,
  AppServerHookStartedNotification,
  AppServerItemCompletedNotification,
  AppServerItemGuardianApprovalReviewCompletedNotification,
  AppServerItemGuardianApprovalReviewStartedNotification,
  AppServerItemStartedNotification,
  AppServerMcpToolCallProgressNotification,
  AppServerPlanDeltaNotification,
  AppServerReasoningSummaryTextDeltaNotification,
  AppServerReasoningSummaryPartAddedNotification,
  AppServerReasoningTextDeltaNotification,
  AppServerThreadItem,
  AppServerThread,
  AppServerThreadStatus,
  AppServerThreadTokenUsage,
  AppServerTurnCompletedNotification,
  AppServerTurnPlanUpdatedNotification,
  AppServerTurnStartedNotification,
} from '@ririv/codex-api';
import { toConversationTokenUsage } from '@ririv/codex-api-adapter';
import { type GuardianReviewItem, type HookRunItem, type PlanUpdate } from '@ririv/agent-ui';
import {
  RuntimeRenderEventType,
  type ThreadItemOverlay,
  type TurnOverlay,
  type SessionStatePayload,
} from '$lib/types';
import { serverRetryStore } from '$lib/stores/serverRetryStore.svelte';
import { safeErrorKind } from '@ririv/shared-kit';
import { rootClient, withRootClient } from '../root-client';
import { mapPlanStatus } from '../protocol-mapping';
import {
  patchTurnItem,
  removeRuntimeRenderEvent,
  sessionWithTurns,
  upsertRuntimeRenderEvent,
  upsertTurn,
  sessionWithStartedTurn,
  upsertTurnItem,
} from '../session-turns';
import { createConversationFrameBatcher, type UpdateConversationSession } from './conversationFrameBatcher';
import { conversationPresentation } from '../conversationPresentation.svelte';
import { replaceClientSessions } from '../state-publication';
import { clearServerRetryOnTurnProgress } from './server-retry';
import { sessionWithCompactionLifecycle } from '../context-compaction';
import { sessionItemFromThread } from '../session-index';
import { receiveSubagentReplyText, trackSubagentReply } from '../subagent-reply-activity';
import { settleToolLifecycle, toolItemTypes, withToolLifecycle } from '../tool-lifecycle';
import { recordReasoningTiming } from '../reasoning-timing';

const deltaBuffer = new Map<
  string,
  { timer: number; queue: Array<{ method: string; delta: unknown; message?: unknown }> }
>();
const pendingTurnItems = new Map<string, { timer: number; items: AppServerThreadItem[] }>();
const conversationFrameBatcher = createConversationFrameBatcher({
  getClient: () => rootClient,
  requestFrame: (callback) => window.requestAnimationFrame(callback),
  cancelFrame: (handle) => window.cancelAnimationFrame(handle),
});

function refreshBackgroundTerminals(threadId: string) {
  withRootClient((client) => {
    void client.refreshBackgroundTerminals(threadId).catch((error) => {
      console.error('后台终端列表刷新失败', safeErrorKind(error));
    });
  });
}

function isFrameBatchedTextDelta(method: string) {
  return (
    method === 'item/agentMessage/delta' ||
    method === 'item/reasoning/textDelta' ||
    method === 'item/reasoning/summaryTextDelta'
  );
}

function isFrameBatchedToolNotification(method: string, params: Record<string, unknown>) {
  if (method === 'item/started' || method === 'item/completed') {
    const item = params.item as AppServerThreadItem | undefined;
    return item != null && (item.type === 'functionCallOutput' || toolItemTypes.has(item.type));
  }
  return method === 'item/commandExecution/outputDelta' ||
    method === 'item/fileChange/patchUpdated' ||
    method === 'item/mcpToolCall/progress';
}

/** 改写 item 内容的增量；item/completed 携带最终内容，不能再叠加。 */
function isItemContentDelta(method: string) {
  return (
    isFrameBatchedTextDelta(method) ||
    method === 'item/reasoning/summaryPartAdded' ||
    method === 'item/commandExecution/outputDelta' ||
    method === 'item/fileChange/patchUpdated' ||
    method === 'item/plan/delta'
  );
}

function turnBufferKey(threadId: string, turnId: string) {
  return `${threadId}:${turnId}`;
}

function queueTurnItem(threadId: string, turnId: string, item: AppServerThreadItem) {
  const key = turnBufferKey(threadId, turnId);
  let entry = pendingTurnItems.get(key);
  if (!entry) {
    entry = {
      items: [],
      // 5分钟超时清理，防止如果 turn/started 永远不到导致内存泄漏。
      timer: window.setTimeout(() => pendingTurnItems.delete(key), 5 * 60 * 1000),
    };
    pendingTurnItems.set(key, entry);
  }
  entry.items.push(item);
}

function applyPendingTurnItems(
  session: SessionStatePayload,
  threadId: string,
  turnId: string,
) {
  const key = turnBufferKey(threadId, turnId);
  const entry = pendingTurnItems.get(key);
  if (!entry) return session;
  let turns = session.turns;
  for (const item of entry.items) {
    turns = upsertTurnItem(turns, turnId, item);
  }
  window.clearTimeout(entry.timer);
  pendingTurnItems.delete(key);
  return sessionWithTurns(session, turns);
}

function appendIndexedValue(values: string[], index: number, delta: string): string[] {
  const nextValues = [...values];
  while (nextValues.length <= index) nextValues.push('');
  nextValues[index] = `${nextValues[index] ?? ''}${delta}`;
  return nextValues;
}

function patchThreadItemByDelta(
  item: AppServerThreadItem,
  method: string,
  delta: unknown,
  message?: unknown,
): AppServerThreadItem {
  if (method === 'item/agentMessage/delta' && item.type === 'agentMessage') {
    return { ...item, text: `${item.text}${delta as string}` };
  }
  if (method === 'item/reasoning/textDelta' && item.type === 'reasoning') {
    const notification = message as AppServerReasoningTextDeltaNotification | undefined;
    return {
      ...item,
      content: appendIndexedValue(item.content, notification?.contentIndex ?? 0, delta as string),
    };
  }
  if (method === 'item/reasoning/summaryTextDelta' && item.type === 'reasoning') {
    const notification = message as AppServerReasoningSummaryTextDeltaNotification | undefined;
    return {
      ...item,
      summary: appendIndexedValue(item.summary, notification?.summaryIndex ?? 0, delta as string),
    };
  }
  if (method === 'item/reasoning/summaryPartAdded' && item.type === 'reasoning') {
    const notification = message as AppServerReasoningSummaryPartAddedNotification;
    return { ...item, summary: appendIndexedValue(item.summary, notification.summaryIndex, '') };
  }
  if (method === 'item/commandExecution/outputDelta' && item.type === 'commandExecution') {
    return { ...item, aggregatedOutput: `${item.aggregatedOutput ?? ''}${delta as string}` };
  }
  if (method === 'item/fileChange/patchUpdated' && item.type === 'fileChange') {
    const notification = delta as AppServerFileChangePatchUpdatedNotification;
    // 上游每次给出完整的已解析补丁，不拼接上一份快照。
    return { ...item, changes: notification.changes };
  }
  if (method === 'item/plan/delta' && item.type === 'plan') {
    return { ...item, text: `${item.text}${delta as string}` };
  }
  return item;
}

function guardianReviewFromNotification(
  notification:
    | AppServerItemGuardianApprovalReviewStartedNotification
    | AppServerItemGuardianApprovalReviewCompletedNotification,
): GuardianReviewItem {
  return {
    id: notification.reviewId,
    status: notification.review.status,
    action: notification.action,
    rationale: notification.review.rationale,
  };
}

function hookRunFromNotification(
  notification: AppServerHookStartedNotification | AppServerHookCompletedNotification,
): HookRunItem {
  const run = notification.run;
  return {
    id: run.id,
    eventName: run.eventName,
    status: run.status,
    statusMessage: run.statusMessage,
    entries: run.entries,
  };
}

function upsertHookRun(hookRuns: HookRunItem[] | undefined, hookRun: HookRunItem): HookRunItem[] {
  const current = hookRuns ?? [];
  const index = current.findIndex((candidate) => candidate.id === hookRun.id);
  if (index === -1) return [...current, hookRun];
  const next = [...current];
  next[index] = hookRun;
  return next;
}

function removeHookRun(hookRuns: HookRunItem[] | undefined, hookRunId: string): HookRunItem[] {
  return (hookRuns ?? []).filter((candidate) => candidate.id !== hookRunId);
}

export function flushConversationFrame() {
  conversationFrameBatcher.flush();
}

const updateSessionImmediately: UpdateConversationSession = (threadId, updater) => {
  withRootClient((client) => {
    const state = client.getSessionSnapshot();
    const current = state?.[threadId];
    if (!state || !current) return;
    replaceClientSessions(client, state, [[threadId, updater(current)]]);
  });
};

export function handleConversationNotification(method: string, params: Record<string, unknown>) {
  if (conversationPresentation.motion === 'instant') {
    // 后台 WebView 不一定推进动画帧；数据不能等恢复绘制才写入。
    flushConversationFrame();
    return applyConversationNotification(method, params, updateSessionImmediately);
  }
  if (typeof params.threadId === 'string' && isFrameBatchedToolNotification(method, params)) {
    conversationFrameBatcher.queueEffect((updateSession) => {
      applyConversationNotification(method, params, updateSession);
    });
    return true;
  }
  if (!isFrameBatchedTextDelta(method)) flushConversationFrame();
  return applyConversationNotification(method, params, updateSessionImmediately);
}

function applyConversationNotification(
  method: string,
  params: Record<string, unknown>,
  updateSession: UpdateConversationSession,
) {

  if (method === 'project/changed') {
    withRootClient((client) => client.projectsChanged());
    return true;
  }
  if (method === 'thread/project/updated' && typeof params.threadId === 'string'
      && (typeof params.projectId === 'string' || params.projectId === null)) {
    const { threadId, projectId } = params;
    withRootClient((client) => client.updateSessionProject(threadId, projectId));
    return true;
  }

  if (method === 'thread/started') {
    const thread = params.thread as AppServerThread;
    withRootClient((client) => client.upsertSessionItem(sessionItemFromThread(thread)));
    return true;
  }

  const threadId = params.threadId as string | undefined;
  if (!threadId) return false;

  clearServerRetryOnTurnProgress(method, params);

  const updateItemOverlay = (
    tid: string,
    itemId: string,
    updater: (overlay: ThreadItemOverlay) => ThreadItemOverlay,
  ) => {
    updateSession(tid, (session) => {
      const currentOverlay = session.itemOverlays[itemId] ?? {};
      return {
        ...session,
        itemOverlays: {
          ...session.itemOverlays,
          [itemId]: updater(currentOverlay),
        },
      };
    });
  };

  const updateTurnOverlay = (
    tid: string,
    turnId: string,
    updater: (overlay: TurnOverlay) => TurnOverlay,
  ) => {
    updateSession(tid, (session) => {
      const currentOverlay = session.turnOverlays[turnId] ?? {};
      return {
        ...session,
        turnOverlays: {
          ...session.turnOverlays,
          [turnId]: updater(currentOverlay),
        },
      };
    });
  };

  const updateTurnItem = (
    tid: string,
    turnId: string,
    itemId: string,
    methodStr: string,
    deltaVal: unknown,
    patcher: (item: AppServerThreadItem) => AppServerThreadItem,
    messageVal?: unknown,
    batchInAnimationFrame = false,
    replyArrival?: ReturnType<typeof receiveSubagentReplyText>,
  ) => {
    const patchSession = (session: SessionStatePayload) => {
      const result = patchTurnItem(session.turns, turnId, itemId, patcher);
      const observed = trackSubagentReply(session, replyArrival);
      return {
        session: result.applied ? sessionWithTurns(observed, result.turns) : observed,
        applied: result.applied,
      };
    };
    if (batchInAnimationFrame && conversationPresentation.motion === 'live') {
      const itemExists = rootClient?.getSessionSnapshot()?.[tid]?.turns.some(
        (turn) => turn.id === turnId && turn.items.some((item) => item.id === itemId),
      );
      if (itemExists) {
        conversationFrameBatcher.queue(tid, (session) => patchSession(session).session);
        return;
      }
    }

    let applied = false;
    updateSession(tid, (session) => {
      const result = patchSession(session);
      applied ||= result.applied;
      return result.session;
    });
    if (!applied) {
      const bufferKey = `${tid}:${itemId}`;
      let entry = deltaBuffer.get(bufferKey);
      if (!entry) {
        entry = {
          queue: [],
          // 5分钟超时清理，防止如果 item/started 永远不到导致内存泄漏。
          timer: window.setTimeout(() => deltaBuffer.delete(bufferKey), 5 * 60 * 1000),
        };
        deltaBuffer.set(bufferKey, entry);
      }
      entry.queue.push({ method: methodStr, delta: deltaVal, message: messageVal });
    }
  };

  if (method === 'thread/tokenUsage/updated') {
    updateSession(threadId, (s) => ({
      ...s,
      tokenUsage: toConversationTokenUsage(params.tokenUsage as AppServerThreadTokenUsage),
    }));
    return true;
  } else if (method === 'hook/started' || method === 'hook/completed') {
    const notification = params as
      | AppServerHookStartedNotification
      | AppServerHookCompletedNotification;
    const hookRun = hookRunFromNotification(notification);
    const shouldPersistCompleted = hookRun.status !== 'completed' || hookRun.entries.length > 0;

    if (notification.turnId) {
      updateTurnOverlay(threadId, notification.turnId, (overlay) => ({
        ...overlay,
        hookRuns: shouldPersistCompleted
          ? upsertHookRun(overlay.hookRuns, hookRun)
          : removeHookRun(overlay.hookRuns, hookRun.id),
      }));
    } else {
      const event = { type: RuntimeRenderEventType.HookRun, data: hookRun } as const;
      updateSession(threadId, (session) => {
        if (method === 'hook/completed' && !shouldPersistCompleted) {
          return {
            ...session,
            runtimeRenderEvents: removeRuntimeRenderEvent(
              session.runtimeRenderEvents,
              RuntimeRenderEventType.HookRun,
              hookRun.id,
            ),
          };
        }
        return {
          ...session,
          runtimeRenderEvents: upsertRuntimeRenderEvent(session.runtimeRenderEvents, event),
        };
      });
    }
    return true;
  } else if (method === 'item/completed' || method === 'item/started') {
    const notification = params as unknown as
      | AppServerItemStartedNotification
      | AppServerItemCompletedNotification;
    let threadItem = notification.item as AppServerThreadItem;
    const replyArrival = threadItem.type === 'agentMessage'
      ? receiveSubagentReplyText(notification.turnId, threadItem.id, threadItem.text)
      : undefined;
    if (method === 'item/completed' && threadItem.type === 'subAgentActivity' &&
        threadItem.kind === 'started') {
      const childId = threadItem.agentThreadId;
      withRootClient((client) => {
        void client.subagents.discover(threadId, childId).catch((error) =>
          console.error('读取新派生的子 Agent 失败', safeErrorKind(error)),
        );
      });
    }
    const bufferKey = `${threadId}:${threadItem.id}`;
    const entry = deltaBuffer.get(bufferKey);
    if (entry) {
      entry.queue.forEach((queued) => {
        if (method === 'item/completed' && isItemContentDelta(queued.method)) return;
        threadItem = patchThreadItemByDelta(
          threadItem,
          queued.method,
          queued.delta,
          queued.message,
        );
      });
    }

    let turnItemApplied = false;
    updateSession(threadId, (session) => {
      session = trackSubagentReply(session, replyArrival);
      // 先保留阶段，即使所属 Turn 尚未到达、事件需要排队，也不能丢失 started/completed。
      if (threadItem.type === 'contextCompaction') {
        session = sessionWithCompactionLifecycle(session, threadItem.id, method);
      }
      if (toolItemTypes.has(threadItem.type)) {
        session = withToolLifecycle(session, notification.turnId, threadItem.id, method);
      }
      if (threadItem.type === 'reasoning' || threadItem.type === 'agentMessage') {
        const overlay = session.itemOverlays[threadItem.id];
        const started = method === 'item/started';
        const reasoningTiming = threadItem.type === 'reasoning' &&
          overlay?.streamLifecycle?.type !== 'completed'
          ? recordReasoningTiming(overlay?.reasoningTiming, started ? 'started' : 'completed', Date.now())
          : undefined;
        session = {
          ...session,
          itemOverlays: {
            ...session.itemOverlays,
            [threadItem.id]: {
              ...overlay,
              ...(reasoningTiming ? { reasoningTiming } : {}),
              streamLifecycle:
                started && (threadItem.type !== 'reasoning' || overlay?.streamLifecycle?.type !== 'completed')
                  ? { type: 'streaming' }
                  : { type: 'completed' },
            },
          },
        };
      }
      const turns = upsertTurnItem(session.turns, notification.turnId, threadItem);
      if (turns === session.turns) return session;
      turnItemApplied = true;
      return sessionWithTurns(session, turns);
    });
    if (method === 'item/completed' && threadItem.type === 'commandExecution') {
      refreshBackgroundTerminals(threadId);
    }
    if (!turnItemApplied) {
      queueTurnItem(threadId, notification.turnId, threadItem);
      return true;
    }

    if (entry) {
      entry.queue.forEach((queued) => {
        if (queued.method === 'item/mcpToolCall/progress') {
          updateItemOverlay(threadId, threadItem.id, (overlay) => ({
            ...overlay,
            mcpProgressMessage: queued.message as string,
          }));
        } else if (
          queued.method === 'item/autoApprovalReview/started' ||
          queued.method === 'item/autoApprovalReview/completed'
        ) {
          const review = guardianReviewFromNotification(
            queued.delta as
              | AppServerItemGuardianApprovalReviewStartedNotification
              | AppServerItemGuardianApprovalReviewCompletedNotification,
          );
          updateItemOverlay(threadId, threadItem.id, (overlay) => ({
            ...overlay,
            guardianReview: review,
          }));
        }
      });
      // 内容增量在 started 上消费一次，completed 自身携带最终结果。
      entry.queue = entry.queue.filter((queued) => !isItemContentDelta(queued.method));
      if (method === 'item/completed' || entry.queue.length === 0) {
        window.clearTimeout(entry.timer);
        deltaBuffer.delete(bufferKey);
      }
    }
    return true;
  } else if (method === 'turn/plan/updated') {
    const notification = params as unknown as AppServerTurnPlanUpdatedNotification;
    const turnId = notification.turnId;
    const planUpdate: PlanUpdate = {
      id: turnId,
      explanation: notification.explanation ?? undefined,
      steps: notification.plan.map((s) => ({ text: s.step, status: mapPlanStatus(s.status) })),
    };
    updateTurnOverlay(threadId, turnId, (overlay) => ({ ...overlay, planUpdate }));
    return true;
  } else if (method === 'turn/started') {
    const notification = params as unknown as AppServerTurnStartedNotification;
    const turnId = notification.turn.id;
    updateSession(threadId, (s) =>
      applyPendingTurnItems(
        sessionWithStartedTurn(s, notification.turn),
        threadId,
        turnId,
      ),
    );
    return true;
  } else if (method === 'turn/completed') {
    const notification = params as unknown as AppServerTurnCompletedNotification;
    serverRetryStore.clearTurn(threadId, notification.turn.id);
    updateSession(threadId, (s) =>
      applyPendingTurnItems(
        sessionWithTurns({ ...s, turnOverlays: settleToolLifecycle(s.turnOverlays, notification.turn.id) },
          upsertTurn(s.turns, notification.turn)),
        threadId,
        notification.turn.id,
      ),
    );
    refreshBackgroundTerminals(threadId);
    return true;
  } else if (method === 'item/agentMessage/delta') {
    const notification = params as unknown as AppServerAgentMessageDeltaNotification;
    updateTurnItem(
      threadId,
      notification.turnId,
      notification.itemId,
      method,
      notification.delta,
      (item) => patchThreadItemByDelta(item, method, notification.delta),
      undefined,
      true,
      receiveSubagentReplyText(notification.turnId, notification.itemId, notification.delta),
    );
    return true;
  } else if (method === 'item/reasoning/summaryPartAdded') {
    const notification = params as unknown as AppServerReasoningSummaryPartAddedNotification;
    // 段落边界同样参与状态更新，避免新段落等待文字时还显示上一段摘要。
    updateTurnItem(
      threadId,
      notification.turnId,
      notification.itemId,
      method,
      '',
      (item) => patchThreadItemByDelta(item, method, '', notification),
      notification,
    );
    return true;
  } else if (
    method === 'item/reasoning/textDelta' ||
    method === 'item/reasoning/summaryTextDelta'
  ) {
    const notification = params as unknown as
      | AppServerReasoningTextDeltaNotification
      | AppServerReasoningSummaryTextDeltaNotification;
    updateTurnItem(
      threadId,
      notification.turnId,
      notification.itemId,
      method,
      notification.delta,
      (item) => patchThreadItemByDelta(item, method, notification.delta, notification),
      notification,
      true,
    );
    return true;
  } else if (method === 'item/commandExecution/outputDelta') {
    const notification = params as unknown as AppServerCommandExecutionOutputDeltaNotification;
    updateTurnItem(
      threadId,
      notification.turnId,
      notification.itemId,
      method,
      notification.delta,
      (item) => patchThreadItemByDelta(item, method, notification.delta),
    );
    return true;
  } else if (method === 'item/fileChange/patchUpdated') {
    const notification = params as unknown as AppServerFileChangePatchUpdatedNotification;
    updateTurnItem(
      threadId,
      notification.turnId,
      notification.itemId,
      method,
      notification,
      (item) => patchThreadItemByDelta(item, method, notification),
    );
    return true;
  } else if (method === 'item/mcpToolCall/progress') {
    const notification = params as unknown as AppServerMcpToolCallProgressNotification;
    updateItemOverlay(threadId, notification.itemId, (overlay) => ({
      ...overlay,
      mcpProgressMessage: notification.message,
    }));
    return true;
  } else if (method === 'item/plan/delta') {
    const notification = params as unknown as AppServerPlanDeltaNotification;
    updateTurnItem(
      threadId,
      notification.turnId,
      notification.itemId,
      method,
      notification.delta,
      (item) => patchThreadItemByDelta(item, method, notification.delta),
    );
    return true;
  } else if (
    method === 'item/autoApprovalReview/started' ||
    method === 'item/autoApprovalReview/completed'
  ) {
    const notification = params as unknown as
      | AppServerItemGuardianApprovalReviewStartedNotification
      | AppServerItemGuardianApprovalReviewCompletedNotification;
    const guardianReview = guardianReviewFromNotification(notification);
    if (notification.targetItemId) {
      updateItemOverlay(threadId, notification.targetItemId, (overlay) => ({
        ...overlay,
        guardianReview,
      }));
    } else {
      const event = {
        type: RuntimeRenderEventType.GuardianReview,
        data: guardianReview,
        placement: { type: 'beforeFinalReply', turnId: notification.turnId },
      } as const;
      updateSession(threadId, (session) => {
        return {
          ...session,
          runtimeRenderEvents: upsertRuntimeRenderEvent(session.runtimeRenderEvents, event),
        };
      });
    }
    return true;
  } else if (method === 'thread/archived' || method === 'thread/deleted') {
    withRootClient((client) => {
      if (method === 'thread/deleted') client.sessionDeleted(threadId);
      else client.removeSession(threadId);
    });
    return true;
  } else if (method === 'thread/unarchived') {
    withRootClient((client) => {
      void client
        .rpc<{ thread: AppServerThread }>('thread/read', { threadId, includeTurns: false })
        .then((response) => client.upsertSessionItem(sessionItemFromThread(response.thread)))
        .catch((error) =>
          console.error(`读取取消归档会话失败 threadId=${threadId}`, safeErrorKind(error)),
        );
    });
    return true;
  } else if (method === 'thread/section/changed') {
    // 通知只带分区 id，是否为置顶分区要读线程上的分区外观判断。
    withRootClient((client) => {
      void client
        .rpc<{ thread: AppServerThread }>('thread/read', { threadId, includeTurns: false })
        .then((response) => client.upsertSessionItem(sessionItemFromThread(response.thread)))
        .catch((error) =>
          console.error(`刷新会话分区失败 threadId=${threadId}`, safeErrorKind(error)),
        );
    });
    return true;
  } else if (method === 'thread/name/updated') {
    if (typeof params.threadName === 'string') {
      withRootClient((client) => client.updateSessionTitle(threadId, params.threadName as string));
    } else {
      withRootClient((client) => {
        void client
          .rpc<{ thread: AppServerThread }>('thread/read', { threadId, includeTurns: false })
          .then((response) => client.upsertSessionItem(sessionItemFromThread(response.thread)))
          .catch((error) =>
            console.error(`刷新会话标题失败 threadId=${threadId}`, safeErrorKind(error)),
          );
      });
    }
    return true;
  } else if (method === 'thread/status/changed') {
    withRootClient((client) =>
      client.applyResumedThreadStatus(threadId, params.status as AppServerThreadStatus),
    );
    return true;
  }

  return false;
}
