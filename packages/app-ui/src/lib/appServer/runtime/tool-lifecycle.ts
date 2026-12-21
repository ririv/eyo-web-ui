import type { AppServerThreadItem, AppServerTurn } from '@ririv/codex-api';
import type { ChatRenderItem } from '@ririv/agent-ui';
import type { SessionStatePayload, TurnOverlay } from '$lib/types';

// 这些是有独立调用生命周期的工具项；询问、消息和计划不属于工具执行。
export const toolItemTypes: ReadonlySet<AppServerThreadItem['type']> = new Set([
  'commandExecution', 'fileChange', 'mcpToolCall', 'clientToolCall', 'collabAgentToolCall',
  'webSearch', 'imageGeneration', 'imageView', 'sleep',
]);

export function withToolLifecycle(
  session: SessionStatePayload,
  turnId: string,
  itemId: string,
  method: 'item/started' | 'item/completed',
): SessionStatePayload {
  const turn = session.turns.findLast((entry) => entry.id === turnId);
  if (turn && turn.status !== 'inProgress') return session;
  const overlay = session.turnOverlays[turnId];
  const previous = overlay?.toolLifecycle?.[itemId];
  const next = method === 'item/started' ? 'running' : 'completed';
  if (previous === next || previous === 'completed') return session;
  return {
    ...session,
    turnOverlays: {
      ...session.turnOverlays,
      [turnId]: { ...overlay, toolLifecycle: { ...overlay?.toolLifecycle, [itemId]: next } },
    },
  };
}

export function settleToolLifecycle(
  overlays: SessionStatePayload['turnOverlays'],
  turnId: string,
): SessionStatePayload['turnOverlays'] {
  const overlay = overlays[turnId];
  if (!overlay?.toolLifecycle) return overlays;
  const { toolLifecycle: _, ...rest } = overlay;
  return { ...overlays, [turnId]: rest };
}

export function applyToolLifecycle(
  item: ChatRenderItem,
  overlay: TurnOverlay | undefined,
  turnStatus: AppServerTurn['status'],
): ChatRenderItem {
  const lifecycle = overlay?.toolLifecycle?.[item.data.id];
  // 轮次可能被中断，工具不一定有自己的结束通知；这里只停止动效，不把它当作成功。
  return lifecycle === 'running' && turnStatus === 'inProgress'
    ? { ...item, activity: 'running' }
    : item;
}
