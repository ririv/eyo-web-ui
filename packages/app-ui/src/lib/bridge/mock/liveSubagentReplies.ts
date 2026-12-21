import type { AppServerTurn } from '@ririv/codex-api';
import type { SessionStatePayload } from '$lib/types';
import { sessionWithTurns, upsertTurnItem } from '$lib/appServer/runtime/session-turns';
import { receiveSubagentReplyText, trackSubagentReply } from '$lib/appServer/runtime/subagent-reply-activity';

export function startMockSubagentTurn(session: SessionStatePayload, id: string, startedAtMs: number) {
  const turn: AppServerTurn = {
    id, clientTurnId: null, rootTurnId: null, status: 'inProgress', items: [], itemsView: 'full',
    error: null, startedAt: Math.floor(startedAtMs / 1000), completedAt: null, durationMs: null,
  };
  return sessionWithTurns(session, [...session.turns, turn]);
}

export function appendMockSubagentReply(
  session: SessionStatePayload, turnId: string, itemId: string, text: string,
) {
  const item = session.turns.at(-1)?.items.find(({ id }) => id === itemId);
  const observed = trackSubagentReply(session, receiveSubagentReplyText(turnId, itemId, text));
  return sessionWithTurns(observed, upsertTurnItem(session.turns, turnId, {
    type: 'agentMessage', id: itemId, phase: 'partial_answer',
    text: item?.type === 'agentMessage' ? item.text + text : text,
    memoryCitation: null, moderation: null, delivery: null, questions: null,
  }));
}

export function finishMockSubagentTurn(session: SessionStatePayload, turnId: string) {
  return sessionWithTurns(session, session.turns.map((turn) =>
    turn.id === turnId
      ? { ...turn, status: 'completed', completedAt: Math.floor(Date.now() / 1000) }
      : turn,
  ));
}
