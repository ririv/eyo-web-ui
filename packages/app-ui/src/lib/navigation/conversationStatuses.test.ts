import { describe, expect, it } from 'vitest';
import { createSessionState } from '$lib/stores/sessionState';
import { observeConversationStatuses, projectConversationStatuses } from './conversationStatuses.svelte';

function session(id: string, parentThreadId: string | null = null) {
  return createSessionState({
    threadId: id,
    title: id,
    parentThreadId,
    agentNickname: null,
    agentRole: null,
    canAcceptDirectInput: null,
    lastModified: '',
  });
}

describe('会话行状态与筛选', () => {
  it('子会话的待处理优先，筛选仍保留运行和未读事实', () => {
    const root = session('root');
    const child = {
      ...session('child', 'root'),
      agentTurnRunning: true,
      pendingInteractions: [{ type: 'userInput' as const, value: { id: 'req', questions: [] } }],
    };
    const status = projectConversationStatuses({ root, child }, new Set(['root']));
    expect(status.statusFor('root')).toBe('pending');
    expect(status.statusFor('child')).toBe('pending');
    expect([...status.rootIdsByStatus.running]).toEqual(['root']);
    expect([...status.rootIdsByStatus.unread]).toEqual(['root']);
  });

  it('运行中的行不显示旧未读，完成后再显示未读', () => {
    const root = session('root');
    const unread = new Set(['root']);
    expect(projectConversationStatuses({ root: { ...root, agentTurnRunning: true } }, unread).statusFor('root')).toBe('running');
    expect(projectConversationStatuses({ root }, unread).statusFor('root')).toBe('unread');
    expect(projectConversationStatuses({ root }, new Set()).statusFor('root')).toBe('none');
  });

  it('根会话先显示生成点阵，生成结束但终端仍在运行时切换图标且不增加筛选计数', () => {
    const root = {
      ...session('root'),
      activeBackgroundTasks: [{ id: 'root-terminal', command: 'test' }],
    };
    const child = {
      ...session('child', 'root'),
      agentTurnRunning: true,
      activeBackgroundTasks: [{ id: 'child-terminal', command: 'test' }],
    };
    const active = projectConversationStatuses({ root, child }, new Set());
    expect(active.badgeFor('root')).toEqual({ type: 'running', activity: { type: 'agent' } });
    expect([...active.rootIdsByStatus.running]).toEqual(['root']);

    const terminalOnly = projectConversationStatuses({
      root,
      child: { ...child, agentTurnRunning: false },
    }, new Set());
    expect(terminalOnly.badgeFor('root')).toEqual({
      type: 'running', activity: { type: 'terminal', count: 2 },
    });
    expect(terminalOnly.badgeFor('child')).toEqual({
      type: 'running', activity: { type: 'terminal', count: 1 },
    });
    expect([...terminalOnly.rootIdsByStatus.running]).toEqual(['root']);
  });

  it('只将未选中会话观察到的运行结束标为未读，选择后清除', () => {
    const a = session('a');
    const b = session('b');
    const idle = { a, b };
    const running = observeConversationStatuses({ running: new Set(), unread: new Set() }, {
      a: { ...a, agentTurnRunning: true },
      b: { ...b, agentTurnRunning: true },
    }, 'b');
    const completed = observeConversationStatuses(running, idle, 'b');
    expect([...completed.unread]).toEqual(['a']);
    const selected = observeConversationStatuses(completed, idle, 'a');
    expect([...selected.unread]).toEqual([]);
  });
});
