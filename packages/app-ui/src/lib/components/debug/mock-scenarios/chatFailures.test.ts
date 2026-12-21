// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { BridgeClient } from '$lib/appServer';
import { MockAction } from '$lib/bridge/mock';
import { mockChatFailure, openMockComposerFailure, showMockChatFailure } from './chatFailures.svelte';

afterEach(() => {
  if (mockChatFailure.current) mockChatFailure.clear(mockChatFailure.current);
});

function demo() {
  const sessionItem = { canAcceptDirectInput: true, parentThreadId: null };
  const state = {
    demo: { sessionItem, pendingInteractions: [] as unknown[] },
    'mock-thread-id': { sessionItem, pendingInteractions: [] },
  };
  const navigation = { activeThreadId: 'demo' as string | null };
  const debugTrigger = vi.fn(() => {
    state.demo.pendingInteractions.unshift({ type: 'userInput', value: { id: 'question' } });
  });
  const rpc = vi.fn().mockResolvedValue({ threadId: 'cold-demo' });
  const loadInitialHistory = vi.fn();
  const openSession = vi.fn().mockResolvedValue(undefined);
  const bridge = {
    getSessionSnapshot: () => state,
    navigation,
    debugTrigger, rpc, loadInitialHistory, openSession,
    initialHistoryStatus: () => 'failed',
  } as unknown as BridgeClient;
  return { state, navigation, bridge, debugTrigger, rpc, loadInitialHistory, openSession };
}

it('发送失败直接就绪，不预置下一条草稿的失败', async () => {
  const { bridge, debugTrigger } = demo();
  await showMockChatFailure(bridge, 'send');
  expect(mockChatFailure.current).toEqual({ type: 'send', threadId: 'demo' });
  expect(debugTrigger).not.toHaveBeenCalled();
});

it('卡片预览插到队首，错误只绑定这张新卡片', async () => {
  const { bridge, state, debugTrigger } = demo();
  const old = { type: 'userInput', value: { id: 'old' } };
  state.demo.pendingInteractions.push(old);
  await showMockChatFailure(bridge, 'interaction');
  expect(debugTrigger).toHaveBeenCalledExactlyOnceWith(MockAction.UserInput, { placement: 'next' });
  expect(mockChatFailure.current).toEqual({ type: 'interaction', threadId: 'demo', requestId: 'question' });
  expect(state.demo.pendingInteractions[1]).toBe(old);
});

it('在独立会话执行首次加载，不重新读取正在看的会话', async () => {
  const { bridge, rpc, loadInitialHistory, openSession } = demo();
  openSession.mockRejectedValueOnce(new Error('模拟读取失败'));
  await showMockChatFailure(bridge, 'history');
  expect(rpc).toHaveBeenCalledExactlyOnceWith('i-mock/history/create-initial-failure');
  expect(openSession).toHaveBeenCalledExactlyOnceWith('cold-demo');
  expect(loadInitialHistory).not.toHaveBeenCalled();
  expect(mockChatFailure.current).toBeNull();
});

it.each(['edit-queue', 'continue', 'interrupt'] as const)(
  '输入操作失败 %s 在独立会话打开后主动请求预览',
  async (failure) => {
    const { navigation, bridge, rpc, openSession } = demo();
    const opening = Promise.withResolvers<void>();
    openSession.mockImplementationOnce(() => opening.promise);
    const preview = openMockComposerFailure(bridge, failure);
    await Promise.resolve();
    expect(rpc).toHaveBeenCalledExactlyOnceWith('i-mock/composer/prepare-failure', { failure });
    expect(mockChatFailure.current).toBeNull();
    navigation.activeThreadId = 'cold-demo';
    opening.resolve();
    await preview;
    expect(openSession).toHaveBeenCalledExactlyOnceWith('cold-demo');
    expect(mockChatFailure.current).toEqual({ type: 'composer', threadId: 'cold-demo', failure });
  },
);

it('输入操作失败预览不在用户刚切走的会话上触发', async () => {
  const { bridge } = demo();
  await openMockComposerFailure(bridge, 'interrupt');
  expect(mockChatFailure.current).toBeNull();
});
