import { describe, expect, it } from 'vitest';
import type { AppServerTurn } from '@ririv/codex-api';
import { renderItemsFromSession, userMessageTurnIds } from './session-turns';
import { createMockSession } from '$lib/bridge/mock/fixtures/session';

function turn(turnId: string, messageId: string): AppServerTurn {
  return {
    id: turnId,
    items: [{ type: 'userMessage', id: messageId, clientId: null, content: [] }],
    clientTurnId: null,
    rootTurnId: null,
    itemsView: 'full',
    status: 'completed',
    error: null,
    startedAt: null,
    completedAt: null,
    durationMs: null,
  };
}

describe('userMessageTurnIds', () => {
  it('按协议 turn id 定位用户消息，而不是根据可见顺序推算', () => {
    const ids = userMessageTurnIds([turn('turn-a', 'message-a'), turn('turn-c', 'message-c')]);

    expect(ids.get('message-a')).toBe('turn-a');
    expect(ids.get('message-c')).toBe('turn-c');
  });
});

describe('renderItemsFromSession', () => {
  it('流式更新其它轮次时复用未改变的历史轮次映射', () => {
    const historyTurn = turn('history', 'history-user');
    const activeTurn = turn('active', 'active-user');
    const session = {
      ...createMockSession(
        'thread',
        '测试',
        '刚刚',
        [],
        undefined,
        { type: 'root' },
        { type: 'none' },
      ),
      turns: [historyTurn, activeTurn],
    };
    const first = renderItemsFromSession(session);
    const second = renderItemsFromSession({
      ...session,
      turns: [historyTurn, { ...activeTurn, items: [...activeTurn.items] }],
    });

    expect(second[0]).toBe(first[0]);
    expect(second[1]).not.toBe(first[1]);
  });
});
