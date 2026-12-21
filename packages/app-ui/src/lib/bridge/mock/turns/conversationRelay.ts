import type { AppServerThreadItem, AppServerTurn } from '@ririv/codex-api';
import { randomId } from '@ririv/shared-kit';
import { sessionWithTurns, upsertTurn, upsertTurnItem } from '$lib/appServer/runtime/session-turns';
import * as m from '$lib/paraglide/messages.js';
import type { MockUiState } from '$lib/bridge/mock/state';
import type { MockNotify } from '../rpc';

type MockConversationHost = {
  getState(): MockUiState;
  replaceState(state: MockUiState): void;
  notify: MockNotify;
};

export const MOCK_CONVERSATION_RELAY_METHOD = 'mock/conversation/ask';

function startTurn(rootTurnId?: string): AppServerTurn {
  const id = randomId();
  return {
    id, clientTurnId: null, rootTurnId: rootTurnId ?? id, status: 'inProgress', items: [], itemsView: 'full',
    error: null, startedAt: Math.floor(Date.now() / 1000), completedAt: null, durationMs: null,
  };
}

function publishItem(
  host: MockConversationHost,
  threadId: string,
  turnId: string,
  item: AppServerThreadItem,
  method: 'item/started' | 'item/completed',
) {
  const state = host.getState();
  const session = state.sessions[threadId];
  host.replaceState({
    ...state,
    sessions: {
      ...state.sessions,
      [threadId]: sessionWithTurns(session, upsertTurnItem(session.turns, turnId, item)),
    },
  });
  host.notify(method, { threadId, turnId, item });
}

function finishTurn(host: MockConversationHost, threadId: string, turnId: string) {
  const turn = host.getState().sessions[threadId].turns.find(({ id }) => id === turnId);
  if (!turn) throw new Error('该 Mock 轮次不存在。');
  publish(host, threadId, {
    ...turn,
    status: 'completed',
    completedAt: Math.floor(Date.now() / 1000),
    durationMs: 350,
  });
}

function publish(host: MockConversationHost, threadId: string, turn: AppServerTurn) {
  const state = host.getState();
  const session = state.sessions[threadId];
  if (!session) throw new Error('该 Mock 会话不存在。');
  const running = turn.status === 'inProgress';
  host.replaceState({
    ...state,
    sessions: {
      ...state.sessions,
      [threadId]: {
        ...sessionWithTurns(session, upsertTurn(session.turns, turn)),
        agentTurnRunning: running,
        currentTurnId: running ? turn.id : null,
      },
    },
  });
  host.notify(running ? 'turn/started' : 'turn/completed', { threadId, turn });
}

function reply(text: string): AppServerThreadItem {
  return {
    type: 'agentMessage', id: randomId(), text, phase: 'final_answer',
    memoryCitation: null, moderation: null, delivery: null, questions: null,
  };
}

export async function runMockConversationRelay(host: MockConversationHost) {
  const state = host.getState();
  const sourceId = state.view.activeSessionId;
  if (!sourceId || !state.sessions[sourceId] || state.sessions[sourceId].agentTurnRunning) {
    throw new Error(m.mock_conversation_relay_idle_required());
  }
  const targetId = sourceId === 'old-thread' ? 'mock-thread-id' : 'old-thread';
  const target = state.sessions[targetId];
  if (!target || target.agentTurnRunning) throw new Error(m.mock_conversation_relay_idle_required());
  const question = m.mock_conversation_relay_question();
  const request = m.mock_conversation_relay_request({ title: target.sessionItem.title, question });
  const tool: Extract<AppServerThreadItem, { type: 'clientToolCall' }> = {
    type: 'clientToolCall', id: randomId(), namespace: null,
    tool: 'send_message_to_thread', arguments: { threadId: targetId, prompt: question },
    status: 'inProgress', contentItems: null, success: null, durationMs: null,
  };
  const turn = startTurn();
  publish(host, sourceId, turn);
  publishItem(host, sourceId, turn.id, {
    type: 'userMessage', id: randomId(), clientId: null,
    content: [{ type: 'text', text: request, text_elements: [] }],
  }, 'item/completed');
  publishItem(host, sourceId, turn.id, tool, 'item/started');
  const targetTurn = startTurn(turn.id);
  publish(host, targetId, targetTurn);
  const incoming: AppServerThreadItem = {
    type: 'functionCallOutput', id: randomId(), namespace: 'conversation',
    name: 'incoming_question', output: JSON.stringify({ fromThreadId: sourceId, question }),
  };
  publishItem(host, targetId, targetTurn.id, incoming, 'item/started');
  publishItem(host, targetId, targetTurn.id, incoming, 'item/completed');
  await new Promise<void>((resolve) => setTimeout(resolve, 350));
  const text = m.mock_conversation_relay_reply();
  publishItem(host, targetId, targetTurn.id, reply(text), 'item/completed');
  finishTurn(host, targetId, targetTurn.id);
  publishItem(host, sourceId, turn.id, {
    ...tool, status: 'completed', success: true, durationMs: 350,
    contentItems: [{ type: 'inputText', text: JSON.stringify({ threadId: targetId, reply: text }) }],
  }, 'item/completed');
  publishItem(host, sourceId, turn.id, reply(text), 'item/completed');
  finishTurn(host, sourceId, turn.id);
}
