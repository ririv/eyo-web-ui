// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialMockState } from '$lib/bridge/mock/fixtures/initialState';
import type { AppServerTurn } from '@ririv/codex-api';
import { ChatRenderItemType } from '@ririv/agent-ui';
import { type SessionSnapshot } from '$lib/types';
import { setRootClient } from '../root-client';
import { renderItemsFromSession, sessionAfterThreadResume } from '../session-turns';
import { handleConversationNotification } from './conversation';

vi.mock('$lib/stores/serverRetryStore.svelte', () => ({
  serverRetryStore: { clearTurn: vi.fn() },
}));

const threadId = 'mock-thread-id';
const item = { type: 'contextCompaction', id: 'compaction' } as const;
const turn: AppServerTurn = {
  id: 'compaction-turn',
  items: [],
  clientTurnId: null,
  rootTurnId: null,
  itemsView: 'full',
  status: 'inProgress',
  error: null,
  startedAt: 1,
  completedAt: null,
  durationMs: null,
};
let state: SessionSnapshot;

function notifyItem(method: 'item/started' | 'item/completed') {
  handleConversationNotification(method, { threadId, turnId: turn.id, item });
}

function notifyTurn(status: AppServerTurn['status']) {
  handleConversationNotification(status === 'inProgress' ? 'turn/started' : 'turn/completed', {
    threadId,
    turn: { ...turn, status },
  });
}

function statuses() {
  return renderItemsFromSession(state[threadId])
    .filter((entry) => entry.type === ChatRenderItemType.ContextCompaction)
    .map((entry) => entry.data.status);
}

beforeEach(() => {
  vi.useFakeTimers();
  state = createInitialMockState().sessions;
  state = {
    ...state,
    [threadId]: {
      ...state[threadId],
      turns: [],
      itemOverlays: {},
      turnOverlays: {},
      runtimeRenderEvents: [],
    },
  };
  setRootClient({
    navigation: { activeThreadId: null },
    replaceState: (next) => {
      state = next;
    },
    getSessionSnapshot: () => state,
    notify: (next) => {
      state = next;
    },
    sessionSnapshot: null,
    applyTurns: vi.fn(),
    bootstrap: vi.fn(),
    reconcileOnForeground: vi.fn(),
    rpc: vi.fn(),
    applyResumedThreadStatus: vi.fn(),
    refreshThreadTurns: vi.fn(),
    refreshBackgroundTerminals: vi.fn().mockResolvedValue(undefined),
    subagents: { ancestors: vi.fn(), discover: vi.fn(), ensure: vi.fn(), refresh: vi.fn() },
    upsertSessionItem: vi.fn(),
    removeSession: vi.fn(),
    sessionDeleted: vi.fn(),
    projectsChanged: vi.fn(),
    updateSessionProject: vi.fn(),
    updateSessionTitle: vi.fn(),
  });
});

afterEach(() => {
  setRootClient(null);
  vi.runAllTimers();
  vi.useRealTimers();
});

describe('轮次通知顺序', () => {
  it('完成先到时，迟到的开始通知不恢复运行态', () => {
    notifyTurn('completed');
    notifyTurn('inProgress');
    expect(state[threadId].turns).toMatchObject([{ id: turn.id, status: 'completed' }]);
    expect(state[threadId].agentTurnRunning).toBe(false);
    expect(state[threadId].currentTurnId).toBeNull();
  });

  it('旧轮次完成不清除新轮次的运行态', () => {
    notifyTurn('inProgress');
    handleConversationNotification('turn/started', {
      threadId,
      turn: { ...turn, id: 'new-turn' },
    });
    notifyTurn('completed');
    expect(state[threadId].agentTurnRunning).toBe(true);
    expect(state[threadId].currentTurnId).toBe('new-turn');
  });
});

describe('上下文压缩通知生命周期', () => {
  it('同一条事件由运行转为完成，重复开始不会倒退', () => {
    notifyTurn('inProgress');
    notifyItem('item/started');
    expect(statuses()).toEqual(['running']);
    notifyItem('item/completed');
    expect(statuses()).toEqual(['completed']);
    notifyItem('item/started');
    notifyTurn('failed');
    expect(statuses()).toEqual(['completed']);
  });

  it.each(['item/started', 'item/completed'] as const)('Turn 未到时保留 %s 阶段', (method) => {
    notifyItem(method);
    expect(statuses()).toEqual([]);
    notifyTurn('inProgress');
    expect(statuses()).toEqual([method === 'item/started' ? 'running' : 'completed']);
  });

  it('开始和完成都早于 Turn 到达时仍只产生一个已完成标记', () => {
    notifyItem('item/started');
    notifyItem('item/completed');
    notifyTurn('inProgress');
    expect(statuses()).toEqual(['completed']);
  });

  it.each([
    ['failed', 'failed'],
    ['interrupted', 'interrupted'],
    ['completed', 'interrupted'],
  ] as const)('Turn %s 不能把没有完成通知的压缩标为成功', (turnStatus, expected) => {
    notifyTurn('inProgress');
    notifyItem('item/started');
    notifyTurn(turnStatus);
    expect(statuses()).toEqual([expected]);
  });

  it('排队中的压缩遇到已中断 Turn 时不残留流光', () => {
    notifyItem('item/started');
    notifyTurn('interrupted');
    expect(statuses()).toEqual(['interrupted']);
  });

  it('恢复已停止的会话时结束残留压缩状态', () => {
    notifyTurn('inProgress');
    notifyItem('item/started');
    state = { ...state, [threadId]: sessionAfterThreadResume(state[threadId], { type: 'idle' }) };
    expect(statuses()).toEqual(['interrupted']);
  });

  it('由历史压缩记录重建的项明确显示已完成', () => {
    state[threadId].turns = [{ ...turn, status: 'interrupted', items: [item] }];
    expect(statuses()).toEqual(['completed']);
  });
});
