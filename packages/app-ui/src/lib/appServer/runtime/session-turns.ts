import type { AppServerThreadItem, AppServerThreadStatus, AppServerTurn } from '@ririv/codex-api';
import { ChatRenderItemType, type ChatRenderItem } from '@ririv/agent-ui';
import {
  type SessionStatePayload,
  type RuntimeRenderEvent,
  RuntimeRenderEventType,
  type ThreadItemOverlay,
  type TurnOverlay,
} from '$lib/types';
import { mapUserMessageToRenderItem, mapV2TurnToRenderItems, userMessageRenderId } from './protocol-mapping';
import { hasSteeredMessage, type SteeredMessage } from './steering-messages';
import { settleCompactionsInTurns } from './context-compaction';
import { settleReasoningTimings } from './reasoning-timing';
import { applyToolLifecycle, settleToolLifecycle } from './tool-lifecycle';
import { applyModelBoundaryAtTurnStart } from './model-switch-notice';
import { sessionWithStartedTurnRecency } from './session-recency';

function turnItemKey(item: AppServerThreadItem): string {
  return item.id;
}

function sameTurnItemIdentity(
  current: AppServerThreadItem,
  incoming: AppServerThreadItem,
): boolean {
  if (turnItemKey(current) === turnItemKey(incoming)) return true;
  return (
    current.type === 'userMessage' &&
    incoming.type === 'userMessage' &&
    current.clientId !== null &&
    current.clientId === incoming.clientId
  );
}

function renderItemFromRuntimeRenderEvent(event: RuntimeRenderEvent): ChatRenderItem {
  switch (event.type) {
    case RuntimeRenderEventType.HookRun:
      return { type: ChatRenderItemType.HookRun, data: event.data };
    case RuntimeRenderEventType.GuardianReview:
      return { type: ChatRenderItemType.GuardianReview, data: event.data };
    case RuntimeRenderEventType.PlanUpdate:
      return { type: ChatRenderItemType.PlanUpdate, data: event.data };
    case RuntimeRenderEventType.RequestUserInput:
      return { type: ChatRenderItemType.RequestUserInput, data: event.data };
    case RuntimeRenderEventType.ModelSwitch:
      return { type: ChatRenderItemType.ModelSwitch, data: event.data };
  }
}

function renderItemsFromTurnOverlay(overlay: TurnOverlay | undefined): ChatRenderItem[] {
  if (!overlay) return [];
  const items: ChatRenderItem[] = [];
  if (overlay.planUpdate) {
    items.push({
      type: ChatRenderItemType.PlanUpdate,
      data: overlay.planUpdate,
    });
  }
  for (const hookRun of overlay.hookRuns ?? []) {
    items.push({ type: ChatRenderItemType.HookRun, data: hookRun });
  }
  return items;
}

function applyItemOverlay(
  item: ChatRenderItem,
  overlay: ThreadItemOverlay | undefined,
  turnRunning: boolean,
): ChatRenderItem {
  if (!overlay) return item;
  // 中断的轮次可能收不到 item/completed，只认运行中轮次的流式阶段。
  const isStreaming = turnRunning && overlay.streamLifecycle?.type === 'streaming';
  if (item.type === ChatRenderItemType.Reasoning && overlay.streamLifecycle) {
    // 通知到达时间受网络和恢复前台影响，不能覆盖服务端已经记录的实际耗时。
    if (item.data.timing?.type === 'finished') return item;
    return { ...item, data: { ...item.data, isStreaming, timing: overlay.reasoningTiming } };
  }
  if (item.type === ChatRenderItemType.AgentMessage && overlay.streamLifecycle) {
    return { ...item, data: { ...item.data, isStreaming } };
  }
  if (item.type === ChatRenderItemType.ContextCompaction && overlay.contextCompactionStatus) {
    return {
      ...item,
      data: { ...item.data, status: overlay.contextCompactionStatus },
    };
  }
  if (
    item.type === ChatRenderItemType.McpToolCall &&
    item.data.state.type === 'running' &&
    overlay.mcpProgressMessage
  ) {
    return {
      ...item,
      data: {
        ...item.data,
        state: { type: 'running', progressMessage: overlay.mcpProgressMessage },
      },
    };
  }
  if (
    (item.type === ChatRenderItemType.Exec ||
      item.type === ChatRenderItemType.FileChange ||
      item.type === ChatRenderItemType.McpToolCall ||
      item.type === ChatRenderItemType.CollabToolCall) &&
    overlay.guardianReview
  ) {
    return {
      ...item,
      data: { ...item.data, guardianReview: overlay.guardianReview },
    } as ChatRenderItem;
  }
  return item;
}

// 协议轮次发布后以新对象表达变更；未变的历史轮次可以复用映射结果。
// WeakMap 不持有已卸载会话的轮次，避免长对话流式更新时反复转换整段历史。
const mappedTurnItems = new WeakMap<AppServerTurn, ChatRenderItem[]>();

function renderItemsFromTurn(turn: AppServerTurn): ChatRenderItem[] {
  const cached = mappedTurnItems.get(turn);
  if (cached) return cached;
  const items = mapV2TurnToRenderItems(turn);
  mappedTurnItems.set(turn, items);
  return items;
}

export function renderItemsFromSession(
  session: SessionStatePayload,
  steeredMessages: readonly SteeredMessage[] = [],
): ChatRenderItem[] {
  const steersByTurn = new Map<string, SteeredMessage[]>();
  for (const message of steeredMessages) {
    const group = steersByTurn.get(message.turnId);
    if (group) group.push(message);
    else steersByTurn.set(message.turnId, [message]);
  }
  const modelSwitches = new Map<string, ChatRenderItem[]>();
  const beforeFinalReplies = new Map<string, ChatRenderItem[]>();
  const trailingEvents: ChatRenderItem[] = [];
  for (const event of session.runtimeRenderEvents) {
    const item = renderItemFromRuntimeRenderEvent(event);
    if (
      (event.type === RuntimeRenderEventType.GuardianReview ||
        event.type === RuntimeRenderEventType.RequestUserInput) &&
      event.placement.type === 'beforeFinalReply'
    ) {
      const turnId = event.placement.turnId;
      const placed = { ...item, turnId };
      const group = beforeFinalReplies.get(turnId);
      if (group) group.push(placed);
      else beforeFinalReplies.set(turnId, [placed]);
      continue;
    }
    if (event.type !== RuntimeRenderEventType.ModelSwitch) {
      trailingEvents.push(item);
      continue;
    }
    const anchor = event.data.beforeTurnId;
    const group = modelSwitches.get(anchor);
    if (group) group.push(item);
    else modelSwitches.set(anchor, [item]);
  }
  const mergedItems = session.turns.flatMap((turn) => {
    const turnOverlay = session.turnOverlays[turn.id];
    const items = renderItemsFromTurn(turn).map((item) =>
      applyToolLifecycle(
        applyItemOverlay(item, session.itemOverlays[item.data.id], turn.status === 'inProgress'),
        turnOverlay, turn.status,
      ),
    );
    const activity = beforeFinalReplies.get(turn.id);
    if (activity) {
      const finalReply = items.findIndex(
        (item) => item.type === ChatRenderItemType.AgentMessage && item.data.phase === 'final_answer',
      );
      items.splice(finalReply === -1 ? items.length : finalReply, 0, ...activity);
    }
    // 只在展示层插入尚未收到正式事件的消息；不创建轮次，也不写入会话历史。
    const steerBubbles = (steersByTurn.get(turn.id) ?? []).flatMap(({ item }) => {
      if (hasSteeredMessage(turn, item.clientId)) return [];
      const bubble = mapUserMessageToRenderItem(item, turn.startedAt);
      return [{
        ...bubble,
        turnId: turn.id,
        data: turn.status === 'inProgress' ? bubble.data : { ...bubble.data, delivery: 'steer-unconfirmed' as const },
      }];
    });
    return [
      ...(modelSwitches.get(turn.id) ?? []),
      ...items,
      ...renderItemsFromTurnOverlay(turnOverlay).map(
        (item) => ({ ...item, turnId: turn.id }),
      ),
      ...steerBubbles,
    ];
  });
  return [...mergedItems, ...trailingEvents];
}

export function sessionWithStartedTurn(session: SessionStatePayload, turn: AppServerTurn): SessionStatePayload {
  const updated = applyModelBoundaryAtTurnStart(sessionWithStartedTurnRecency(session, turn), turn.id);
  return sessionWithTurns(updated, upsertTurn(session.turns, turn));
}

/** 建立用户消息展示项与所属协议 turn 的精确对应关系。 */
export function userMessageTurnIds(turns: AppServerTurn[]): ReadonlyMap<string, string> {
  const result = new Map<string, string>();
  for (const turn of turns) {
    for (const item of turn.items) {
      if (item.type === 'userMessage') result.set(userMessageRenderId(item), turn.id);
    }
  }
  return result;
}

export function sessionWithTurns(
  session: SessionStatePayload,
  turns: AppServerTurn[],
): SessionStatePayload {
  const latestTurn = turns.at(-1);
  const activeTurn = latestTurn?.status === 'inProgress' ? latestTurn : undefined;

  return {
    ...session,
    turns,
    itemOverlays: settleReasoningTimings(
      settleCompactionsInTurns(session.itemOverlays, turns, session.turns), turns, session.turns,
    ),
    agentTurnRunning: activeTurn !== undefined,
    currentTurnId: activeTurn?.id ?? null,
    currentTurnStartedAtMs: activeTurn?.startedAt == null ? null : activeTurn.startedAt * 1000,
  };
}

export function sessionAfterThreadResume(
  session: SessionStatePayload,
  status: AppServerThreadStatus,
): SessionStatePayload {
  if (status.type === 'active') return session;
  const latestTurn = session.turns.at(-1);
  if (latestTurn?.status !== 'inProgress') {
    return {
      ...session,
      agentTurnRunning: false,
      currentTurnId: null,
      currentTurnStartedAtMs: null,
    };
  }
  const turns = [
    ...session.turns.slice(0, -1),
    {
      ...latestTurn,
      status: 'interrupted' as const,
      items: latestTurn.items.map((item) => {
        if (item.type !== 'clientToolCall' || item.status !== 'inProgress') return item;
        return {
          ...item,
          status: 'failed' as const,
          success: false,
        };
      }),
    },
  ];
  return sessionWithTurns({ ...session, turnOverlays: settleToolLifecycle(session.turnOverlays, latestTurn.id) }, turns);
}

export function upsertRuntimeRenderEvent(
  events: RuntimeRenderEvent[],
  event: RuntimeRenderEvent,
): RuntimeRenderEvent[] {
  const eventKey = `${event.type}:${event.data.id}`;
  const index = events.findIndex(
    (candidate) => `${candidate.type}:${candidate.data.id}` === eventKey,
  );
  if (index === -1) return [...events, event];
  const nextEvents = [...events];
  nextEvents[index] = event;
  return nextEvents;
}

export function removeRuntimeRenderEvent(
  events: RuntimeRenderEvent[],
  type: RuntimeRenderEvent['type'],
  id: string,
): RuntimeRenderEvent[] {
  return events.filter((event) => !(event.type === type && event.data.id === id));
}

export function mergeTurnsById(
  existingTurns: AppServerTurn[],
  incomingTurns: AppServerTurn[],
): AppServerTurn[] {
  const seen = new Set<string>();
  return [...existingTurns, ...incomingTurns]
    .reverse()
    .filter((turn) => {
      if (seen.has(turn.id)) return false;
      seen.add(turn.id);
      return true;
    })
    .reverse();
}

export function prependTurnsById(
  existingTurns: AppServerTurn[],
  incomingTurns: AppServerTurn[],
): AppServerTurn[] {
  const existingIds = new Set(existingTurns.map((turn) => turn.id));
  return [...incomingTurns.filter((turn) => !existingIds.has(turn.id)), ...existingTurns];
}

export function upsertTurn(turns: AppServerTurn[], turn: AppServerTurn): AppServerTurn[] {
  const index = turns.findIndex((candidate) => candidate.id === turn.id);
  if (index === -1) return [...turns, turn];
  const nextTurns = [...turns];
  nextTurns[index] = mergeTurnLifecycle(nextTurns[index], turn);
  return nextTurns;
}

function mergeTurnLifecycle(current: AppServerTurn, incoming: AppServerTurn): AppServerTurn {
  const items = [...current.items];
  const staleStart = current.status !== 'inProgress' && incoming.status === 'inProgress';
  for (const item of incoming.items) {
    const index = items.findIndex((currentItem) => sameTurnItemIdentity(currentItem, item));
    if (index === -1) items.push(item);
    else if (!staleStart) items[index] = mergeThreadItemLifecycle(items[index], item);
  }
  return {
    ...current,
    ...(staleStart ? {} : incoming),
    items,
    itemsView: !staleStart && incoming.items.length > 0 ? incoming.itemsView : current.itemsView,
  };
}

function mergeThreadItemLifecycle(
  current: AppServerThreadItem,
  incoming: AppServerThreadItem,
): AppServerThreadItem {
  if (current.type !== incoming.type) return incoming;
  switch (incoming.type) {
    case 'agentMessage': {
      const currentItem = current as Extract<AppServerThreadItem, { type: 'agentMessage' }>;
      return {
        ...currentItem,
        ...incoming,
        text: incoming.text.length > 0 ? incoming.text : currentItem.text,
      };
    }
    case 'reasoning': {
      const currentItem = current as Extract<AppServerThreadItem, { type: 'reasoning' }>;
      return {
        ...currentItem,
        ...incoming,
        summary: incoming.summary.length > 0 ? incoming.summary : currentItem.summary,
        content: incoming.content.length > 0 ? incoming.content : currentItem.content,
      };
    }
    case 'commandExecution': {
      const currentItem = current as Extract<AppServerThreadItem, { type: 'commandExecution' }>;
      return {
        ...currentItem,
        ...incoming,
        aggregatedOutput: incoming.aggregatedOutput ?? currentItem.aggregatedOutput,
      };
    }
    case 'fileChange': {
      const currentItem = current as Extract<AppServerThreadItem, { type: 'fileChange' }>;
      return {
        ...currentItem,
        ...incoming,
        changes: incoming.changes.length > 0 ? incoming.changes : currentItem.changes,
      };
    }
    case 'userMessage': {
      const currentItem = current as Extract<AppServerThreadItem, { type: 'userMessage' }>;
      return {
        ...currentItem,
        ...incoming,
        content: incoming.content.length > 0 ? incoming.content : currentItem.content,
      };
    }
    case 'webSearch': {
      const currentItem = current as Extract<AppServerThreadItem, { type: 'webSearch' }>;
      return {
        ...currentItem,
        ...incoming,
        query: incoming.query.length > 0 ? incoming.query : currentItem.query,
        action: incoming.action ?? currentItem.action,
        results: incoming.results ?? currentItem.results,
      };
    }
    default:
      return incoming;
  }
}

export function upsertTurnItem(
  turns: AppServerTurn[],
  turnId: string,
  item: AppServerThreadItem,
): AppServerTurn[] {
  const turnIndex = turns.findIndex((turn) => turn.id === turnId);
  if (turnIndex === -1) {
    console.warn(
      `[Bridge] received item for unknown turn thread turnId=${turnId} itemId=${item.id}`,
    );
    return turns;
  }
  const turn = turns[turnIndex];
  const itemIndex = turn.items.findIndex((candidate) => sameTurnItemIdentity(candidate, item));
  const nextItems = [...turn.items];
  if (itemIndex === -1) nextItems.push(item);
  else nextItems[itemIndex] = mergeThreadItemLifecycle(nextItems[itemIndex], item);
  const nextTurns = [...turns];
  nextTurns[turnIndex] = { ...turn, items: nextItems };
  return nextTurns;
}

export function patchTurnItem(
  turns: AppServerTurn[],
  turnId: string,
  itemId: string,
  patch: (item: AppServerThreadItem) => AppServerThreadItem,
): { turns: AppServerTurn[]; applied: boolean } {
  const turnIndex = turns.findIndex((turn) => turn.id === turnId);
  if (turnIndex === -1) return { turns, applied: false };
  const turn = turns[turnIndex];
  const itemIndex = turn.items.findIndex((item) => item.id === itemId);
  if (itemIndex === -1) return { turns, applied: false };
  const nextItems = [...turn.items];
  nextItems[itemIndex] = patch(nextItems[itemIndex]);
  const nextTurns = [...turns];
  nextTurns[turnIndex] = { ...turn, items: nextItems };
  return { turns: nextTurns, applied: true };
}
