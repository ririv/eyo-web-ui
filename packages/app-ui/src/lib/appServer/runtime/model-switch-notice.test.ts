import { describe, expect, it, vi } from 'vitest';
import { ChatRenderItemType } from '@ririv/agent-ui';
import { deepseekColorIconUrl } from '@ririv/icons';
import type { AppServerTurn } from '@ririv/codex-api';
import { createSessionState } from '$lib/stores/sessionState';
import type { SessionSnapshot } from '$lib/types';
import type { SessionPublication } from './state-publication';
import { recordConfirmedThreadModel, withConfirmedThreadModel } from './model-switch-notice';
import { renderItemsFromSession, sessionWithStartedTurn } from './session-turns';

const modelA = { modelProvider: 'first', model: 'a' };
const modelB = { modelProvider: 'second', model: 'b' };
const selection = { ...modelB, threadId: 't', reasoningEffort: null, serviceTier: null };

function createTurn(id: string, status: AppServerTurn['status'] = 'completed'): AppServerTurn {
  return {
    id, itemsView: 'full', error: null, status, startedAt: null,
    completedAt: null, durationMs: null, clientTurnId: null, rootTurnId: null,
    items: [{ type: 'userMessage', id: `item-${id}`, clientId: null, content: [] }],
  };
}

function session() {
  return {
    ...createSessionState({
      threadId: 't', title: '', lastModified: '', parentThreadId: null, agentNickname: null, agentRole: null, canAcceptDirectInput: true,
    }),
    turns: [createTurn('first')],
  };
}

describe('模型切换提示', () => {
  it('直接更新传入客户端中的目标会话，不需要按数字编号查找客户端', () => {
    const other = session();
    const target = withConfirmedThreadModel(session(), modelA, 'A');
    const state: SessionSnapshot = { t: target, other };
    const replaceState = vi.fn<(next: SessionSnapshot, publication: SessionPublication) => void>();
    recordConfirmedThreadModel({ getSessionSnapshot: () => state, replaceState }, 't', selection, 'B');
    const [next, publication] = replaceState.mock.calls[0];
    expect(publication).toEqual({ type: 'sessions', threadIds: ['t'] });
    expect(next.t.runtimeRenderEvents).toEqual([]);
    expect(next.t.modelBoundary).toMatchObject({ type: 'awaitingTurn', modelName: 'B' });
    expect(next.other).toBe(other);
  });

  it('首次读取和相同模型的后续快照都不插入提示', () => {
    const baselined = withConfirmedThreadModel(session(), modelA, 'A');
    expect(baselined.runtimeRenderEvents).toEqual([]);
    expect(withConfirmedThreadModel(baselined, modelA, 'A')).toBe(baselined);
  });

  it.each(['pending', 'applying', 'failed'] as const)('%s 不当作已经切换', (type) => {
    const before = withConfirmedThreadModel(session(), modelA, 'A');
    expect(withConfirmedThreadModel(before, { ...modelA, next: { type, selection } }, 'B')).toBe(before);
  });

  it('连续切换不发消息不显示提示，只在新模型真正开始的一轮前显示最后一次切换', () => {
    const before = withConfirmedThreadModel(session(), modelA, 'A');
    const staged = withConfirmedThreadModel(before, modelB, 'Bee');
    const modelC = { model: 'c', modelProvider: 'third' };
    const changed = withConfirmedThreadModel(staged, modelC, 'Cee');
    expect(withConfirmedThreadModel(changed, modelC, 'Cee')).toBe(changed);
    expect(renderItemsFromSession(changed).map((item) => item.type)).toEqual([ChatRenderItemType.UserMessage]);
    const second = createTurn('second', 'inProgress');
    const started = sessionWithStartedTurn(changed, second);
    const items = renderItemsFromSession(started);
    expect(items.map((item) => item.type)).toEqual([
      ChatRenderItemType.UserMessage, ChatRenderItemType.ModelSwitch, ChatRenderItemType.UserMessage,
    ]);
    expect(items[1]?.data).toMatchObject({ modelName: 'Cee' });
    const next = sessionWithStartedTurn(started, createTurn('third', 'inProgress'));
    expect(next.runtimeRenderEvents).toEqual(started.runtimeRenderEvents);
    // 历史分页没加载旧轮次时，分割线仍跟着新轮次。
    expect(renderItemsFromSession({ ...next, turns: next.turns.slice(1) })[0]?.type).toBe(ChatRenderItemType.ModelSwitch);
  });

  it('没发消息就切回原模型，不显示分割线', () => {
    const before = withConfirmedThreadModel(session(), modelA, 'A');
    const back = withConfirmedThreadModel(withConfirmedThreadModel(before, modelB, 'B'), modelA, 'A');
    expect(sessionWithStartedTurn(back, createTurn('second', 'inProgress')).runtimeRenderEvents).toEqual([]);
  });

  it('旧轮次的迟到通知不会提前消费下一次模型切换', () => {
    const before = withConfirmedThreadModel(session(), modelA, 'A');
    const switched = withConfirmedThreadModel(before, modelB, 'B');
    const replayed = sessionWithStartedTurn(switched, createTurn('first', 'inProgress'));
    expect(replayed.runtimeRenderEvents).toEqual([]);
    expect(replayed.modelBoundary).toBe(switched.modelBoundary);
    const started = sessionWithStartedTurn(replayed, createTurn('second', 'inProgress'));
    expect(started.runtimeRenderEvents).toMatchObject([{ data: { beforeTurnId: 'second' } }]);
  });

  it('空对话在首轮之前切换，不生成无历史可分隔的提示', () => {
    const before = withConfirmedThreadModel({ ...session(), turns: [] }, modelA, 'A');
    const switched = withConfirmedThreadModel(before, modelB, 'B');
    const started = sessionWithStartedTurn(switched, createTurn('first', 'inProgress'));
    expect(started.runtimeRenderEvents).toEqual([]);
    expect(started.modelBoundary).toEqual({ type: 'unchanged', model: modelB });
  });

  it('不同供应商有相同的模型 ID 时仍属于切换', () => {
    const before = withConfirmedThreadModel(session(), modelA, 'A');
    const changed = withConfirmedThreadModel(before, { model: 'a', modelProvider: 'second' }, 'A');
    expect(sessionWithStartedTurn(changed, createTurn('second', 'inProgress')).runtimeRenderEvents)
      .toMatchObject([{ data: { modelName: 'A' } }]);
  });

  it('显示目标供应商的彩色图标', () => {
    const before = withConfirmedThreadModel(session(), modelA, 'A');
    const changed = withConfirmedThreadModel(before, { ...modelB, modelProvider: 'deepseek' }, 'DeepSeek');
    expect(sessionWithStartedTurn(changed, createTurn('second', 'inProgress')).runtimeRenderEvents)
      .toMatchObject([{ data: { icon: { type: 'image', src: deepseekColorIconUrl } } }]);
  });
});
