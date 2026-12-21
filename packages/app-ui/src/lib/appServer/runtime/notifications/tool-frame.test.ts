// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AppServerThreadItem } from '@ririv/codex-api';
import { createInitialMockState } from '$lib/bridge/mock/fixtures/initialState';
import type { SessionSnapshot } from '$lib/types';
import { setRootClient, type BridgeRuntimeClient } from '../root-client';
import { renderItemsFromSession } from '../session-turns';
import { flushConversationFrame, handleConversationNotification } from './conversation';
import { flushBufferedV2Notifications, routeV2Notification } from '../notification-router';
import { conversationPresentation } from '../conversationPresentation.svelte';

vi.mock('$lib/stores/serverRetryStore.svelte', () => ({
  serverRetryStore: { clearTurn: vi.fn() },
}));

const threadId = 'mock-running-thread-id';
type CommandItem = Extract<AppServerThreadItem, { type: 'commandExecution' }>;
let state: SessionSnapshot;
let turnId: string;
const publish = vi.fn((next: SessionSnapshot) => { state = next; });
const reconcileOnForeground = vi.fn<() => Promise<void>>();

function command(index: number): CommandItem {
  return {
    type: 'commandExecution', id: `parallel-${index}`, source: 'agent', status: 'inProgress',
    command: 'printf check', cwd: '/workspace', processId: null, pluginId: null, scriptPath: null,
    commandActions: [], aggregatedOutput: null, exitCode: null, durationMs: null,
  };
}

function send(method: string, params: Record<string, unknown>) {
  handleConversationNotification(method, { threadId, turnId, ...params });
}

function parallelItems() {
  return state[threadId].turns.find((turn) => turn.id === turnId)?.items
    .filter((item): item is CommandItem => item.type === 'commandExecution' && item.id.startsWith('parallel-'));
}

beforeEach(() => {
  vi.useFakeTimers();
  state = createInitialMockState().sessions;
  turnId = state[threadId].currentTurnId!;
  publish.mockClear();
  reconcileOnForeground.mockReset().mockResolvedValue(undefined);
  setRootClient({
    getSessionSnapshot: () => state,
    replaceState: publish,
    reconcileOnForeground,
    refreshBackgroundTerminals: vi.fn().mockResolvedValue(undefined),
  } as unknown as BridgeRuntimeClient);
});

it('后台和恢复期间不等待绘制帧，恢复后只按帧发布新增量', async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  reconcileOnForeground.mockReturnValue(promise);
  const item = { type: 'agentMessage', id: 'foreground-reply', text: '', phase: 'final_answer' };
  const sendDelta = (delta: string) => send('item/agentMessage/delta', { itemId: item.id, delta });
  const content = () => state[threadId].turns.find((turn) => turn.id === turnId)?.items
    .find((entry) => entry.id === item.id);

  send('item/started', { item });
  sendDelta('离开前。');
  routeV2Notification('host/appServerBackgrounded', {});
  expect(content()).toMatchObject({ text: '离开前。' });
  sendDelta('后台。');
  expect(content()).toMatchObject({ text: '离开前。后台。' });
  routeV2Notification('host/appServerResumed', {});
  expect(conversationPresentation.motion).toBe('instant');
  sendDelta('核对期间。');
  expect(content()).toMatchObject({ text: '离开前。后台。核对期间。' });

  resolve();
  await vi.waitFor(() => expect(conversationPresentation.motion).toBe('live'));
  sendDelta('前台。');
  expect(content()).toMatchObject({ text: '离开前。后台。核对期间。' });
  vi.advanceTimersToNextFrame();
  expect(content()).toMatchObject({ text: '离开前。后台。核对期间。前台。' });
});

afterEach(() => {
  flushConversationFrame();
  setRootClient(null);
  vi.runAllTimers();
  vi.useRealTimers();
});

it('后台已经完成的正文恢复时只保留最终文本，不重放已收到的增量', async () => {
  const item = { type: 'agentMessage', id: 'completed-while-away', text: '', phase: 'final_answer' };
  routeV2Notification('host/appServerBackgrounded', {});
  send('item/started', { item });
  send('item/agentMessage/delta', { itemId: item.id, delta: '第一段。' });
  send('item/completed', { item: { ...item, text: '第一段。\n\n第二段。' } });
  const reply = () => renderItemsFromSession(state[threadId]).find(({ data }) => data.id === item.id);
  expect(reply()?.data).toMatchObject({ content: '第一段。\n\n第二段。', isStreaming: false });

  publish.mockClear();
  routeV2Notification('host/appServerResumed', {});
  await vi.waitFor(() => expect(conversationPresentation.motion).toBe('live'));
  vi.advanceTimersToNextFrame();
  expect(publish).not.toHaveBeenCalled();
  expect(reply()?.data).toMatchObject({ content: '第一段。\n\n第二段。', isStreaming: false });
});

it('WebView 初始化时按端口顺序消费积压事件，不把后台回复排入动画帧', async () => {
  const restored = Promise.withResolvers<void>();
  reconcileOnForeground.mockReturnValue(restored.promise);
  let attached = false;
  setRootClient({
    getSessionSnapshot: () => attached ? state : null,
    replaceState: publish,
    reconcileOnForeground,
  } as unknown as BridgeRuntimeClient);
  const item = { type: 'agentMessage', id: 'reattached-reply', text: '', phase: 'final_answer' };
  const receive = (method: string, params: Record<string, unknown> = {}) =>
    routeV2Notification(method, { threadId, turnId, ...params });
  receive('host/appServerBackgrounded');
  receive('item/started', { item });
  receive('item/agentMessage/delta', { itemId: item.id, delta: '后台生成。' });
  receive('host/appServerResumed');
  receive('item/agentMessage/delta', { itemId: item.id, delta: '核对期间继续。' });
  expect(publish).not.toHaveBeenCalled();

  attached = true;
  flushBufferedV2Notifications();
  expect(reconcileOnForeground).toHaveBeenCalledOnce();
  expect(conversationPresentation.motion).toBe('instant');
  const answer = () => renderItemsFromSession(state[threadId]).find(({ data }) => data.id === item.id);
  expect(answer()?.data).toMatchObject({ content: '后台生成。核对期间继续。', isStreaming: true });

  restored.resolve();
  await vi.waitFor(() => expect(conversationPresentation.motion).toBe('live'));
  publish.mockClear();
  vi.advanceTimersToNextFrame();
  expect(publish).not.toHaveBeenCalled();
});

it('两批工具各自在同一帧发布，保留接收顺序，先完成的独立更新', () => {
  const items = Array.from({ length: 10 }, (_, index) => command(index));
  for (const item of items.slice(0, 6)) send('item/started', { item });
  expect(publish).not.toHaveBeenCalled();
  vi.advanceTimersToNextFrame();
  expect(publish).toHaveBeenCalledTimes(1);
  expect(parallelItems()?.map(({ id }) => id)).toEqual(items.slice(0, 6).map(({ id }) => id));
  for (const item of items.slice(6)) send('item/started', { item });
  send('item/completed', { item: { ...items[4], status: 'completed', exitCode: 0 } });
  vi.advanceTimersToNextFrame();
  expect(publish).toHaveBeenCalledTimes(2);
  expect(parallelItems()?.map(({ id }) => id)).toEqual(items.map(({ id }) => id));
  expect(parallelItems()?.filter(({ status }) => status === 'completed').map(({ id }) => id))
    .toEqual([items[4].id]);
});

it('同帧内的输出按事件顺序处理，完成快照不叠加旧增量', () => {
  const item = command(0);
  send('item/started', { item });
  send('item/commandExecution/outputDelta', { itemId: item.id, delta: '第一个输出' });
  send('item/completed', { item: { ...item, status: 'completed', aggregatedOutput: '最终输出' } });
  vi.advanceTimersToNextFrame();
  expect(publish).toHaveBeenCalledTimes(1);
  expect(parallelItems()).toMatchObject([{ status: 'completed', aggregatedOutput: '最终输出' }]);
});

it('网络搜索即使已有搜索动作，仍按自己的开始与完成通知启停，不跟随并行工具或整轮', () => {
  const search: AppServerThreadItem = {
    id: 'parallel-search', type: 'webSearch', query: 'Svelte',
    action: { type: 'search', query: 'Svelte', queries: null }, results: null,
  };
  const other = command(0);
  const activeToolIds = () => renderItemsFromSession(state[threadId])
    .filter(({ activity }) => activity === 'running').map(({ data }) => data.id);

  send('item/started', { item: search });
  send('item/started', { item: other });
  vi.advanceTimersToNextFrame();
  expect(activeToolIds()).toEqual([search.id, other.id]);

  send('item/completed', { item: search });
  vi.advanceTimersToNextFrame();
  expect(activeToolIds()).toEqual([other.id]);
  expect(state[threadId].agentTurnRunning).toBe(true);

  const turn = state[threadId].turns.find(({ id }) => id === turnId)!;
  send('turn/completed', { turn: { ...turn, status: 'interrupted' } });
  expect(activeToolIds()).toEqual([]);
  expect(state[threadId].turnOverlays[turnId]?.toolLifecycle).toBeUndefined();
});

it('轮次结束先发布排队的工具事件，再标记轮次完成', () => {
  const turn = state[threadId].turns.find(({ id }) => id === turnId)!;
  const item = command(0);
  send('item/started', { item });
  send('turn/completed', { turn: { ...turn, status: 'completed', items: [] } });
  expect(publish.mock.calls[0][0][threadId].agentTurnRunning).toBe(true);
  expect(publish.mock.calls[0][0][threadId].turns.find(({ id }) => id === turnId)?.items)
    .toContainEqual(item);
  expect(state[threadId].agentTurnRunning).toBe(false);
  vi.advanceTimersToNextFrame();
  expect(publish).toHaveBeenCalledTimes(2);
});
