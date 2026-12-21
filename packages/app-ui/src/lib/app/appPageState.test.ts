import type { AppServerTurn } from '@ririv/codex-api';
import { describe, expect, it } from 'vitest';
import { renderItemsFromSession } from '$lib/appServer/runtime/session-turns';
import { createSessionState } from '$lib/stores/sessionState';
import { SessionListView, type SessionSnapshot, type SessionStatePayload } from '$lib/types';
import { createAppPageState } from './appPageState.svelte';
import { fullSessionPublication } from '$lib/appServer/runtime/state-publication';

function turn(id: string, text: string, status: AppServerTurn['status']): AppServerTurn {
  return {
    id, clientTurnId: null, rootTurnId: null, itemsView: 'full', status, error: null,
    startedAt: null, completedAt: null, durationMs: null,
    items: [{
      type: 'userMessage', id: `${id}-message`, clientId: null,
      content: [{ type: 'text', text, text_elements: [] }],
    }],
  };
}

function sessionFor(threadId: string, parentThreadId: string | null = null) {
  return createSessionState({
    threadId, title: threadId, lastModified: '2026-12-02T00:00:00Z',
    parentThreadId, agentNickname: parentThreadId === null ? null : threadId, agentRole: null,
    canAcceptDirectInput: parentThreadId === null,
  });
}

function setup() {
  const history = turn('earlier', '历史', 'completed');
  const streaming = turn('latest', '片段', 'inProgress');
  const other = sessionFor('other');
  const current = {
    ...sessionFor('current'), turns: [history, streaming], agentTurnRunning: true,
  };
  const state: SessionSnapshot = { current, other };
  return { history, streaming, other, current, state, page: createAppPageState(state) };
}

describe('AppPageState', () => {
  it('连续流式发布保留历史对象身份和映射缓存，不更新侧栏或浮窗已读索引', () => {
    const { history, other, current, state, page } = setup();
    const original = renderItemsFromSession(page.current.current);
    const originalOverview = page.sessionOverview;
    const originalRead = page.replyReadSessions;

    for (let i = 1; i <= 25; i++) {
      const updated = {
        ...current,
        turns: [history, turn('latest', String(i), 'inProgress')],
      };
      page.publish({ current: updated, other }, {
        type: 'sessions', threadIds: ['current'],
      });

      const visible = page.current.current;
      expect(visible).toBe(updated);
      expect(page.current.other).toBe(other);
      expect(visible.turns[0]).toBe(history);
      const items = renderItemsFromSession(visible);
      expect(items[0]).toBe(original[0]);
      expect(items[1]).toMatchObject({ data: { content: String(i) } });
      expect(page.sessionOverview).toBe(originalOverview);
      expect(page.replyReadSessions).toBe(originalRead);
    }
  });

  it('仍然发布完成、改名和移除；会话发布不改变侧栏布局', () => {
    const { history, other, current, state, page } = setup();
    const originalOther = page.sessionOverview.other;
    const originalRead = page.replyReadSessions;
    expect(page.sessionListView).toBe(SessionListView.Tree);
    page.setSessionListView(SessionListView.Flat);
    expect(page.current).toBe(state);
    page.publish({
      other,
      current: {
        ...current, agentTurnRunning: false,
        turns: [history, turn('latest', '完成', 'completed')],
      },
    }, { type: 'sessions', threadIds: ['current'] });
    expect(page.sessionOverview.current.agentTurnRunning).toBe(false);
    expect(page.sessionOverview.other).toBe(originalOther);
    expect(page.replyReadSessions).not.toBe(originalRead);
    expect(page.replyReadSessions.current.turns).toEqual([{ id: 'latest', status: 'completed' }]);
    expect(page.sessionListView).toBe(SessionListView.Flat);

    page.publish({ other: { ...other, sessionItem: { ...other.sessionItem, title: '改名' } } }, fullSessionPublication);
    expect(page.sessionOverview.other.sessionItem.title).toBe('改名');
    expect(Object.keys(page.sessionOverview)).toEqual(['other']);
    expect(Object.keys(page.replyReadSessions)).toEqual(['other']);
    expect(page.sessionListView).toBe(SessionListView.Flat);
  });

  it('只读取标记变更的会话，子 Agent 正文更新不重建轨道摘要', () => {
    const { state } = setup();
    const child = {
      ...sessionFor('child', 'current'), agentTurnRunning: true,
      currentTurnId: 'active', turns: [turn('active', '首段', 'inProgress')],
      subagentReplyActivity: { turnId: 'active', itemIds: ['first'], latestOrder: 1 },
    };
    const initial = { ...state, child };
    const page = createAppPageState(initial);
    const original = page.subagentTrack;
    const sessions = {
      ...initial,
      child: { ...child, turns: [turn('active', '更多正文', 'inProgress')] },
      get other(): SessionStatePayload {
        throw new Error('局部发布不应读取未变化的会话');
      },
    };
    page.publish(sessions, { type: 'sessions', threadIds: ['child'] });
    expect(page.subagentTrack).toBe(original);

    const withNewReply = {
      ...initial,
      child: { ...child, subagentReplyActivity: { turnId: 'active', itemIds: ['first', 'second'], latestOrder: 2 } },
    };
    page.publish(withNewReply, { type: 'sessions', threadIds: ['child'] });
    expect(page.subagentTrack.child).toMatchObject({ status: 'running', replyOrder: 2 });
    const finished = { ...child, agentTurnRunning: false, turns: [turn('active', '结束', 'completed')] };
    page.publish(
      { ...initial, child: finished },
      { type: 'sessions', threadIds: ['child'] },
    );
    expect(page.subagentTrack.child.status).toBe('completed');
    page.publish({ ...state }, { type: 'sessions', threadIds: ['child'] });
    expect(page.subagentTrack).toEqual({});
    expect(page.sessionOverview.child).toBeUndefined();
  });
});
