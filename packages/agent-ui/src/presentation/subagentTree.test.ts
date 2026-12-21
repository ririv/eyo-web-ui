import { describe, expect, it } from 'vitest';
import type { SubagentNode, SubagentStatus } from '../model/index.js';
import {
  countRunningSubagents,
  countSubagentTree,
  countWaitingSubagents,
  findActiveSubagent,
} from './subagentTree.js';

function node(
  threadId: string,
  status: SubagentStatus,
  startedAtMs: number | null = null,
  children: SubagentNode[] = [],
): SubagentNode {
  return { threadId, label: threadId, status, startedAtMs, children };
}

describe('子代理树统计', () => {
  it('递归统计总数、运行中与等待处理的子代理', () => {
    const tree = [
      node('a', 'running', null, [node('b', 'running'), node('c', 'waiting')]),
      node('d', 'completed'),
    ];

    expect(countSubagentTree(tree)).toBe(4);
    expect(countRunningSubagents(tree)).toBe(2);
    expect(countWaitingSubagents(tree)).toBe(1);
  });
});

describe('findActiveSubagent', () => {
  const idOf = (found: SubagentNode | null) => found?.threadId ?? null;

  it('运行中的子代理取最近开始的一个，包括嵌套的子代理', () => {
    const tree = [
      node('older', 'running', 1, [node('newest', 'running', 3)]),
      node('middle', 'running', 2),
    ];

    expect(idOf(findActiveSubagent(tree))).toBe('newest');
  });

  it('等待用户处理的优先于更晚开始的运行中子代理', () => {
    const tree = [{ ...node('running', 'running', 9), replyOrder: 5 }, node('waiting', 'waiting', 1)];

    expect(idOf(findActiveSubagent(tree))).toBe('waiting');
  });

  it('运行中的新回复按到达顺序优先，不受启动时间和已结束子代理的影响', () => {
    const tree = [
      { ...node('newest-start', 'running', 3), replyOrder: 1 },
      { ...node('newest-reply', 'running', 1), replyOrder: 2 },
      { ...node('completed', 'completed', 2), replyOrder: 3 },
    ];
    expect(idOf(findActiveSubagent(tree))).toBe('newest-reply');
  });

  it('开始时间缺失或相同时保持树序，全部结束时没有可展示的子代理', () => {
    expect(idOf(findActiveSubagent([node('first', 'running'), node('second', 'running')]))).toBe(
      'first',
    );
    expect(
      idOf(findActiveSubagent([node('first', 'running', 5), node('second', 'running', 5)])),
    ).toBe('first');
    expect(
      findActiveSubagent([node('done', 'completed', null, [node('nested', 'failed')])]),
    ).toBeNull();
  });
});
