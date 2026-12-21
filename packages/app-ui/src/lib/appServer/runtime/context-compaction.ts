import type { AppServerTurn } from '@ririv/codex-api';
import type { SessionStatePayload } from '$lib/types';

export function sessionWithCompactionLifecycle(
  session: SessionStatePayload,
  itemId: string,
  method: 'item/started' | 'item/completed',
): SessionStatePayload {
  const overlay = session.itemOverlays[itemId] ?? {};
  // 完成后的重复开始通知不能重新点亮流光；新的压缩应使用新的事件 ID。
  if (method === 'item/started' && overlay.contextCompactionStatus) return session;
  return {
    ...session,
    itemOverlays: {
      ...session.itemOverlays,
      [itemId]: {
        ...overlay,
        contextCompactionStatus: method === 'item/started' ? 'running' : 'completed',
      },
    },
  };
}

export function settleCompactionsInTurns(
  overlays: SessionStatePayload['itemOverlays'],
  turns: AppServerTurn[],
  previousTurns: AppServerTurn[],
): SessionStatePayload['itemOverlays'] {
  let next = overlays;
  for (const [index, turn] of turns.entries()) {
    // 流式文字更新也会经过 sessionWithTurns，不重复扫描未变化的历史轮次。
    if (turn.status === 'inProgress' || turn === previousTurns[index]) continue;
    for (const item of turn.items) {
      if (item.type !== 'contextCompaction' || next[item.id]?.contextCompactionStatus !== 'running')
        continue;
      if (next === overlays) next = { ...overlays };
      // Turn 结束不等于压缩成功：只有 item/completed 能确认成功。
      next[item.id] = {
        ...next[item.id],
        contextCompactionStatus: turn.status === 'failed' ? 'failed' : 'interrupted',
      };
    }
  }
  return next;
}
