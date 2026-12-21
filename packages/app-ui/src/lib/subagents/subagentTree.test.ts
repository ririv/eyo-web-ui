import { describe, expect, it } from 'vitest';
import { countSubagentTree } from '@ririv/agent-ui';
import { buildSubagentTree, projectSubagentTrack, type SubagentTrackIndex } from './subagentTree';
import type { SessionStatePayload } from '../types';

function session(threadId: string, parentThreadId: string | null, lastModified: string) {
  return {
    sessionItem: {
      threadId,
      parentThreadId,
      lastModified,
      title: threadId,
      agentNickname: parentThreadId === null ? null : threadId,
      agentRole: parentThreadId === null ? null : '测试代理',
      canAcceptDirectInput: parentThreadId === null,
    },
    agentTurnRunning: false,
    currentTurnId: null,
    currentTurnStartedAtMs: null,
    pendingInteractions: [],
    turns: [],
  } as unknown as SessionStatePayload;
}

function track(sessions: Record<string, SessionStatePayload>): SubagentTrackIndex {
  return Object.fromEntries(Object.entries(sessions).flatMap(([id, session]) => {
    const entry = projectSubagentTrack(session, undefined);
    return entry ? [[id, entry] as const] : [];
  }));
}

describe('buildSubagentTree', () => {
  it('构建完整后代树，活动更新不改变同级节点顺序', () => {
    const sessions = {
      root: session('root', null, '1'),
      older: session('older', 'root', '2'),
      newer: session('newer', 'root', '3'),
      nested: session('nested', 'newer', '4'),
    };

    const tree = buildSubagentTree('root', track(sessions));

    expect(tree.map((node) => node.threadId)).toEqual(['newer', 'older']);
    expect(tree[0]?.children[0]?.threadId).toBe('nested');
    expect(countSubagentTree(tree)).toBe(3);
    sessions.older.sessionItem.lastModified = '9';
    expect(buildSubagentTree('root', track(sessions)).map((node) => node.threadId)).toEqual([
      'newer',
      'older',
    ]);
  });

  it('从会话派生展示状态与开始时间', () => {
    const child = session('child', 'root', '2');
    child.agentTurnRunning = true;
    child.currentTurnStartedAtMs = 42;

    const [node] = buildSubagentTree('root', track({ root: session('root', null, '1'), child }));

    expect(node).toMatchObject({ threadId: 'child', status: 'running', startedAtMs: 42 });
    expect(node?.label).toBeTruthy();
  });

  it('拒绝循环的子代理关系', () => {
    const sessions = {
      root: session('root', 'nested', '1'),
      nested: session('nested', 'root', '2'),
    };

    expect(() => buildSubagentTree('root', track(sessions))).toThrow('子 Agent 会话树存在循环');
  });

  it('只使用当前轮次的回复顺序', () => {
    const child = session('child', 'root', '2');
    child.agentTurnRunning = true;
    child.currentTurnId = 'current';
    const sessions = { root: session('root', null, '1'), child };
    child.subagentReplyActivity = { turnId: 'prior', itemIds: ['answer'], latestOrder: 3 };
    expect(buildSubagentTree('root', track(sessions))[0]?.replyOrder).toBeUndefined();

    child.subagentReplyActivity = { turnId: 'current', itemIds: ['answer'], latestOrder: 4 };
    expect(buildSubagentTree('root', track(sessions))[0]?.replyOrder).toBe(4);
  });
});
