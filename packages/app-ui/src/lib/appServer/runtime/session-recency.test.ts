import type { AppServerTurn } from '@ririv/codex-api';
import { afterEach, expect, it, vi } from 'vitest';
import { createSessionState } from '$lib/stores/sessionState';
import type { SessionListItem } from '$lib/types';
import { BaseClient } from '../base-client';
import { handleConversationNotification } from './notifications/conversation';
import { setRootClient } from './root-client';
import { compareSessionRecency } from './session-recency';

function item(threadId: string, at: number): SessionListItem {
  return {
    threadId, title: threadId, lastModified: '2026-12-01T00:00:00Z',
    recency: { at, source: 'server' },
    parentThreadId: null, agentNickname: null, agentRole: null, canAcceptDirectInput: true,
  };
}

function turn(id: string, startedAt: number): AppServerTurn {
  return {
    id, items: [], itemsView: 'full', status: 'inProgress', error: null,
    startedAt, clientTurnId: null, rootTurnId: null, completedAt: null, durationMs: null,
  };
}

function setup() {
  const client = new BaseClient();
  const a = item('a', 100);
  const b = item('b', 200);
  client.notify({ a: createSessionState(a), b: createSessionState(b) });
  setRootClient(Object.assign(client, { getSessionSnapshot: () => client.sessionSnapshot }));
  vi.spyOn(client, 'refreshBackgroundTerminals').mockResolvedValue(undefined);
  const order = () => Object.values(client.sessionSnapshot!)
    .map((entry) => entry.sessionItem)
    .sort((left, right) => compareSessionRecency(left, right, 'desc'))
    .map((entry) => entry.threadId);
  return { client, a, b, order };
}

afterEach(() => {
  setRootClient(null);
  vi.restoreAllMocks();
});

it('只打开旧会话不换顺序；新一轮开始才提到前面，结束与旧列表不再改动它', () => {
  const { client, a, b, order } = setup();
  client.navigation.begin('a').select('a');
  expect(order()).toEqual(['b', 'a']);

  const active = turn('new', 300);
  handleConversationNotification('turn/started', { threadId: 'a', turn: active });
  expect(order()).toEqual(['a', 'b']);
  handleConversationNotification('turn/completed', {
    threadId: 'a', turn: { ...active, status: 'completed', completedAt: 350 },
  });
  client.replaceWorkspaceSessionItems([a, b]);
  client.upsertSessionItem(a);
  client.notify({ a: createSessionState(a), b: createSessionState(b) });
  expect(client.sessionSnapshot?.a.sessionItem.recency?.at).toBe(300);
  expect(order()).toEqual(['a', 'b']);
});

it('同秒开始按收到顺序排列；迟到的重复通知和上一轮不能抢回第一位', () => {
  const { client, order } = setup();
  const first = turn('first', 300);
  client.applyStartedTurn('a', first);
  handleConversationNotification('turn/started', { threadId: 'b', turn: turn('second', 300) });
  expect(order()).toEqual(['b', 'a']);
  handleConversationNotification('turn/started', { threadId: 'a', turn: first });
  handleConversationNotification('turn/started', { threadId: 'a', turn: turn('earlier', 250) });
  expect(order()).toEqual(['b', 'a']);
});
