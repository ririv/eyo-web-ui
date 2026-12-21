import type { AppServerTurn } from '@ririv/codex-api';
import type { ContextCompactionStatus } from '@ririv/agent-ui';
import { sessionWithTurns } from '$lib/appServer/runtime/session-turns';
import type { MockScenarioContext } from '../scenarios';

const itemId = 'mock-compaction-state';
const turnId = 'mock-compaction-turn';

export function showCompactionState(ctx: MockScenarioContext, status: ContextCompactionStatus) {
  const state = ctx.getState();
  const activeId = state.view.activeSessionId;
  if (!activeId) return;
  const session = state.sessions[activeId];
  if (!session) return;

  // 这里模拟的是压缩提示，不是一次真实轮次的失败或中断。
  const now = Math.floor(Date.now() / 1000);
  const turn: AppServerTurn = {
    id: turnId,
    status: status === 'running' ? 'inProgress' : 'completed',
    items: [{ type: 'contextCompaction', id: itemId }],
    clientTurnId: null,
    rootTurnId: null,
    itemsView: 'full',
    error: null,
    startedAt: now,
    completedAt: status === 'running' ? null : now,
    durationMs: null,
  };
  const turns = session.turns.some((entry) => entry.id === turnId)
    ? session.turns.map((entry) => entry.id === turnId ? turn : entry)
    : [...session.turns, turn];
  ctx.updateSession(sessionWithTurns({
    ...session,
    itemOverlays: {
      ...session.itemOverlays,
      [itemId]: { ...session.itemOverlays[itemId], contextCompactionStatus: status },
    },
  }, turns));
}
