import type { AppServerTurn } from '@ririv/codex-api';
import type { SessionListItem, SessionRecency, SessionStatePayload } from '$lib/types';

let receivedTurnOrder = 0;

function compareRecency(a: SessionRecency, b: SessionRecency) {
  return a.at - b.at ||
    (a.source === 'turn' ? a.order : 0) - (b.source === 'turn' ? b.order : 0);
}

export function compareSessionRecency(a: SessionListItem, b: SessionListItem, direction: 'asc' | 'desc') {
  if (!a.recency) return b.recency ? 1 : 0;
  if (!b.recency) return -1;
  return direction === 'desc' ? compareRecency(b.recency, a.recency) : compareRecency(a.recency, b.recency);
}

export function preserveSessionRecency(previous: SessionListItem, incoming: SessionListItem): SessionListItem {
  const { recency } = previous;
  return recency && (!incoming.recency || compareRecency(recency, incoming.recency) > 0)
    ? { ...incoming, recency }
    : incoming;
}

export function sessionWithStartedTurnRecency(session: SessionStatePayload, turn: AppServerTurn): SessionStatePayload {
  const startedAt = turn.startedAt;
  const previous = session.sessionItem.recency;
  if (startedAt == null || (previous && startedAt < previous.at)) return session;
  // 发送回执和通知可能报告同一轮，不重复提到同秒内其它会话的前面。
  if (previous?.source === 'turn' && (previous.turnId === turn.id ||
    (startedAt === previous.at && session.turns.some((known) =>
      known.id === turn.id && known.startedAt === startedAt)))) return session;
  return {
    ...session,
    sessionItem: {
      ...session.sessionItem,
      recency: { at: startedAt, source: 'turn', turnId: turn.id, order: ++receivedTurnOrder },
    },
  };
}
