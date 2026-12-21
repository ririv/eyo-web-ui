import { describe, expect, it } from 'vitest';
import { createSessionState } from '../stores/sessionState';
import { buildThreadBreadcrumbs } from './threadBreadcrumbs';

describe('buildThreadBreadcrumbs', () => {
  it('按父线程关系生成可导航的多层 Agent 路径', () => {
    const root = createSessionState({
      threadId: 'root',
      title: 'Fibonacci Calculation',
      lastModified: '刚刚',
      parentThreadId: null,
      agentNickname: null,
      agentRole: null,
      canAcceptDirectInput: true,
    });
    const child = createSessionState({
      threadId: 'child',
      title: '子 Agent · 界面检查',
      lastModified: '刚刚',
      parentThreadId: 'root',
      agentNickname: '界面检查',
      agentRole: '审查 Agent',
      canAcceptDirectInput: false,
    });
    const grandchild = createSessionState({
      threadId: 'grandchild',
      title: '子 Agent · 审批核对',
      lastModified: '刚刚',
      parentThreadId: 'child',
      agentNickname: '审批核对',
      agentRole: '复核 Agent',
      canAcceptDirectInput: false,
    });

    expect(buildThreadBreadcrumbs('grandchild', { root, child, grandchild })).toEqual([
      { type: 'ancestor', threadId: 'root', label: 'Fibonacci Calculation' },
      { type: 'ancestor', threadId: 'child', label: '界面检查' },
      { type: 'current', threadId: 'grandchild', label: '审批核对' },
    ]);
  });

  it('父会话缺失时明确报错', () => {
    const child = createSessionState({
      threadId: 'child',
      title: '子 Agent',
      lastModified: '刚刚',
      parentThreadId: 'missing',
      agentNickname: '界面检查',
      agentRole: null,
      canAcceptDirectInput: true,
    });

    expect(() => buildThreadBreadcrumbs('child', { child })).toThrow('缺少父会话');
  });
});
