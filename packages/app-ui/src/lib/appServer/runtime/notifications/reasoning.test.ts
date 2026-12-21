// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialMockState } from '$lib/bridge/mock/fixtures/initialState';
import { startMockSubagentTurn } from '$lib/bridge/mock/liveSubagentReplies';
import { ChatRenderItemType, type ChatRenderItem } from '@ririv/agent-ui';
import { type SessionSnapshot } from '$lib/types';
import { activeTurnRunningStatus } from '../agentTurnStatus';
import { renderItemsFromSession, sessionWithTurns } from '../session-turns';
import { setRootClient } from '../root-client';
import { handleConversationNotification } from './conversation';

vi.mock('$lib/stores/serverRetryStore.svelte', () => ({
  serverRetryStore: { clearTurn: vi.fn() },
}));

const threadId = 'mock-running-thread-id';
let state: SessionSnapshot;
type ReasoningRenderItem = Extract<ChatRenderItem, { type: typeof ChatRenderItemType.Reasoning }>;
type AgentMessageRenderItem = Extract<
  ChatRenderItem,
  { type: typeof ChatRenderItemType.AgentMessage }
>;

function reasoningRenderItem(itemId: string): ReasoningRenderItem | undefined {
  return renderItemsFromSession(state[threadId]).find(
    (entry): entry is ReasoningRenderItem =>
      entry.type === ChatRenderItemType.Reasoning && entry.data.id === itemId,
  );
}

function send(method: string, extra: Record<string, unknown>) {
  handleConversationNotification(method, {
    threadId,
    turnId: state[threadId].currentTurnId,
    itemId: 'running-reasoning-1',
    ...extra,
  });
  vi.advanceTimersByTime(20);
}
beforeEach(() => {
  vi.useFakeTimers();
  state = createInitialMockState().sessions;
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

describe('摘要的实时通知', () => {
  it('只按子代理新回复的首段排序，交错续写和同条回复完成不改变顺序', () => {
    const first = 'agent-thread-1';
    const second = 'agent-thread-2';
    for (const id of [first, second]) {
      state = { ...state, [id]: startMockSubagentTurn(state[id], `turn-${id}`, 1_000) };
      handleConversationNotification('item/started', {
        threadId: id, turnId: `turn-${id}`, item: { type: 'agentMessage', id: 'answer', text: '' },
      });
    }
    const delta = (id: string, text: string) =>
      handleConversationNotification('item/agentMessage/delta', {
        threadId: id, turnId: `turn-${id}`, itemId: 'answer', delta: text,
      });
    const order = (id: string) => state[id].subagentReplyActivity?.latestOrder;
    delta(first, ' ');
    vi.advanceTimersByTime(20);
    expect(order(first)).toBeUndefined();

    delta(first, '第一条回复');
    delta(second, '第二条回复');
    delta(first, '。第一条的续写');
    vi.advanceTimersByTime(20);
    expect(order(second)).toBeGreaterThan(order(first)!);
    const firstOrder = order(first);

    handleConversationNotification('item/completed', {
      threadId: first, turnId: `turn-${first}`,
      item: { type: 'agentMessage', id: 'answer', text: '第一条回复完成。' },
    });
    expect(order(first)).toBe(firstOrder);
    handleConversationNotification('item/completed', {
      threadId: first, turnId: `turn-${first}`,
      item: { type: 'agentMessage', id: 'new-answer', text: '无需流式增量的新回复。' },
    });
    expect(order(first)).toBeGreaterThan(order(second)!);
  });
  it('以 item 生命周期标记正在流式输出的推理正文', () => {
    const turnId = state[threadId].currentTurnId!;
    const item = {
      type: 'reasoning',
      id: 'streaming-reasoning',
      summary: [],
      content: [],
    } as const;
    handleConversationNotification('item/started', { threadId, turnId, item });
    const startedAtMs = Date.now();
    let rendered = reasoningRenderItem(item.id);
    expect(rendered?.data.isStreaming).toBe(true);
    expect(rendered?.data.timing).toEqual({ type: 'running', startedAtMs });

    handleConversationNotification('item/reasoning/textDelta', {
      threadId,
      turnId,
      itemId: item.id,
      contentIndex: 0,
      delta: '正在检查',
    });
    vi.advanceTimersByTime(20);
    rendered = reasoningRenderItem(item.id);
    expect(rendered?.data).toMatchObject({
      content: '正在检查',
      isStreaming: true,
      timing: { type: 'running', startedAtMs },
    });

    vi.advanceTimersByTime(3_000);
    handleConversationNotification('item/completed', {
      threadId,
      turnId,
      item: { ...item, content: ['正在检查'] },
    });
    rendered = reasoningRenderItem(item.id);
    expect(rendered?.data.isStreaming).toBe(false);
    expect(rendered?.data.timing).toEqual({ type: 'finished', durationMs: 3_020 });
    vi.advanceTimersByTime(5_000);
    expect(reasoningRenderItem(item.id)?.data.timing).toEqual({ type: 'finished', durationMs: 3_020 });
  });

  it('思考完成时以事件时间戳为准，重新读取历史且没有内存计时仍得到同一耗时', () => {
    const item = { type: 'reasoning', id: 'saved', summary: ['检查'], content: [], startedAtMs: 1_000 };
    send('item/started', { item });
    vi.advanceTimersByTime(500);
    send('item/completed', { item: { ...item, completedAtMs: 4_250 } });
    const expected = { isStreaming: false, timing: { type: 'finished', durationMs: 3_250 } };
    expect(reasoningRenderItem(item.id)?.data).toMatchObject(expected);

    const turn = state[threadId].turns.at(-1)!;
    state = {
      ...state,
      [threadId]: sessionWithTurns(
        { ...state[threadId], turns: [], itemOverlays: {} },
        [{ ...structuredClone(turn), status: 'completed', durationMs: 12_000 }],
      ),
    };
    expect(reasoningRenderItem(item.id)?.data).toMatchObject(expected);
  });

  it('中断轮次未发出 item/completed 时结束计时，不给未观察到开始的历史事件猜测耗时', () => {
    const turnId = state[threadId].currentTurnId!;
    const item = { type: 'reasoning', id: 'interrupted-reasoning', summary: ['检查'], content: [] };
    handleConversationNotification('item/started', { threadId, turnId, item });
    const turn = state[threadId].turns.find((entry) => entry.id === turnId)!;
    const history = { ...item, id: 'unknown-start', completedAtMs: 8_000 };
    const unfinished = { ...item, id: 'unknown-end', startedAtMs: 1_000 };
    vi.advanceTimersByTime(2_000);
    handleConversationNotification('turn/completed', {
      threadId,
      turn: { ...turn, items: [...turn.items, history, unfinished], status: 'interrupted' },
    });
    expect(reasoningRenderItem(item.id)?.data).toMatchObject({
      isStreaming: false,
      timing: { type: 'finished', durationMs: 2_000 },
    });
    expect(reasoningRenderItem(history.id)?.data.timing).toBeUndefined();
    expect(reasoningRenderItem(unfinished.id)?.data.timing).toBeUndefined();
  });

  it('助手正文同样按 item 生命周期标记流式输出', () => {
    const turnId = state[threadId].currentTurnId!;
    const item = {
      type: 'agentMessage',
      id: 'streaming-answer',
      text: '',
    } as const;
    const answer = () =>
      renderItemsFromSession(state[threadId]).find(
        (entry): entry is AgentMessageRenderItem =>
          entry.type === ChatRenderItemType.AgentMessage && entry.data.id === item.id,
      );
    handleConversationNotification('item/started', { threadId, turnId, item });
    handleConversationNotification('item/agentMessage/delta', {
      threadId,
      turnId,
      itemId: item.id,
      delta: '已进入 Echo',
    });
    vi.advanceTimersByTime(20);
    expect(answer()?.data).toMatchObject({
      content: '已进入 Echo',
      isStreaming: true,
    });

    handleConversationNotification('item/completed', {
      threadId,
      turnId,
      item: { ...item, text: '已进入 Echo 的聊天窗口。' },
    });
    expect(answer()?.data.isStreaming).toBe(false);
  });

  it('早于 item/started 的增量只拼接一次', () => {
    const turnId = state[threadId].currentTurnId!;
    const item = { type: 'agentMessage', id: 'early-delta-answer', text: '' } as const;
    const content = () =>
      renderItemsFromSession(state[threadId]).find(
        (entry): entry is AgentMessageRenderItem =>
          entry.type === ChatRenderItemType.AgentMessage && entry.data.id === item.id,
      )?.data.content;
    handleConversationNotification('item/agentMessage/delta', {
      threadId,
      turnId,
      itemId: item.id,
      delta: '我再',
    });
    handleConversationNotification('item/started', { threadId, turnId, item });
    expect(content()).toBe('我再');

    handleConversationNotification('item/completed', {
      threadId,
      turnId,
      item: { ...item, text: '我再检查一次。' },
    });
    expect(content()).toBe('我再检查一次。');
  });

  it('摘要和正文增量各自更新，且不改变运行状态', () => {
    const details = () =>
      renderItemsFromSession(state[threadId])
        .filter((item) => item.type === ChatRenderItemType.Reasoning)
        .map((item) => item.data.content);
    const before = details();
    send('item/reasoning/summaryPartAdded', { summaryIndex: 1 });
    expect(reasoningRenderItem('running-reasoning-1')?.data.summary?.at(-1)).toBe('');
    send('item/reasoning/summaryTextDelta', { summaryIndex: 1, delta: '检查' });
    send('item/reasoning/summaryTextDelta', { summaryIndex: 1, delta: '布局' });
    expect(reasoningRenderItem('running-reasoning-1')?.data.summary?.at(-1)).toBe('检查布局');
    expect(details()).toEqual(before);
    send('item/reasoning/textDelta', {
      contentIndex: 0,
      delta: '\n补充正文。',
    });
    expect(details()).toEqual([before[0] + '\n补充正文。']);
    expect(activeTurnRunningStatus(state[threadId], null)).toEqual({
      type: 'processing',
      title: null,
    });
  });
  it('本轮结束后仍保留思考摘要', () => {
    const turn = state[threadId].turns.at(-1)!;
    const summary = reasoningRenderItem('running-reasoning-1')?.data.summary;
    expect(summary).toBeTruthy();
    send('turn/completed', { turn: { ...turn, status: 'completed' } });
    expect(reasoningRenderItem('running-reasoning-1')?.data.summary).toEqual(summary);
  });
});
