import { describe, expect, it } from 'vitest';
import { createSessionState } from '../stores/sessionState';
import { subagentStatus } from './subagentStatus';
import type { AppServerTurn } from '@ririv/codex-api';

function session(status?: AppServerTurn['status']) {
  const value = createSessionState({
    threadId: 'child',
    title: '检查',
    lastModified: '',
    parentThreadId: 'root',
    agentNickname: '检查',
    agentRole: null,
    canAcceptDirectInput: true,
  });
  if (status)
    value.turns = [
      {
        id: 'turn',
        items: [],
        clientTurnId: null,
        rootTurnId: null,
        itemsView: 'full',
        status,
        error: null,
        startedAt: null,
        completedAt: null,
        durationMs: null,
      },
    ];
  return value;
}

describe('子代理导航状态', () => {
  it.each(['completed', 'failed', 'interrupted'] as const)('保留真实终态 %s', (status) => {
    expect(subagentStatus(session(status))).toBe(status);
  });
  it('没有历史不能当成完成', () => {
    expect(subagentStatus(session())).toBe('unknown');
  });
  it('新一轮运行覆盖上一轮失败，待处理优先于运行', () => {
    const value = session('failed');
    value.agentTurnRunning = true;
    expect(subagentStatus(value)).toBe('running');
    value.pendingInteractions = [{ type: 'userInput', value: { id: 'request', questions: [] } }];
    expect(subagentStatus(value)).toBe('waiting');
  });
});
