import { expect, it, vi } from 'vitest';
import type { AppServerThread, AppServerThreadListResponse } from '@ririv/codex-api';
import { sessionItemFromThread } from './session-index';
import { createSubagentIndex } from './subagent-index';

const thread = (id: string, parentThreadId: string | null) => ({
  id, parentThreadId, name: id, preview: '', updatedAt: 1, cwd: '/workspace',
  agentNickname: parentThreadId ? id : null, agentRole: null, canAcceptDirectInput: true,
  source: parentThreadId === null ? 'cli' : {
    subAgent: { thread_spawn: {
      parent_thread_id: parentThreadId, depth: 1, agent_path: `/root/${id}`,
      agent_nickname: id, agent_role: null,
    } },
  },
}) as AppServerThread;

function harness() {
  const sessions = new Map([['root', thread('root', null)]]);
  const rpc = vi.fn();
  const readLiveState = vi.fn().mockResolvedValue(undefined);
  const index = createSubagentIndex({
    rpc, readLiveState,
    find: (id) => {
      const value = sessions.get(id);
      return value && sessionItemFromThread(value);
    },
    insert: (threads) => threads.forEach((thread) => sessions.set(thread.id, thread)),
  });
  return { index, sessions, rpc, readLiveState };
}

it('孙级创建先到达时读取上游父链，重复通知只查询一次', async () => {
  const { index, sessions, rpc, readLiveState } = harness();
  rpc.mockResolvedValueOnce({ thread: thread('grandchild', 'child') })
    .mockResolvedValueOnce({ thread: thread('child', 'root') });
  await Promise.all([
    index.discover('child', 'grandchild'),
    index.discover('child', 'grandchild'),
  ]);
  expect([...sessions.keys()]).toEqual(['root', 'child', 'grandchild']);
  expect(rpc.mock.calls).toEqual([
    ['thread/read', { threadId: 'grandchild', includeTurns: false }],
    ['thread/read', { threadId: 'child', includeTurns: false }],
  ]);
  expect(readLiveState.mock.calls).toEqual([['child'], ['grandchild']]);
});

it('从子会话分页查找整棵历史树，保留真实父链且不激活子线程', async () => {
  const { index, sessions, rpc, readLiveState } = harness();
  sessions.set('child', thread('child', 'root'));
  const page = (data: AppServerThread[], nextCursor: string | null): AppServerThreadListResponse =>
    ({ data, nextCursor, backwardsCursor: null, readStates: null });
  rpc.mockResolvedValueOnce(page([thread('grandchild', 'child'), thread('orphan', 'archived')], 'next'))
    .mockResolvedValueOnce(page([thread('other-child', 'root'), thread('child', 'root')], null));
  await index.refresh('child');
  for (const [call, cursor] of [[1, null], [2, 'next']] as const) {
    expect(rpc).toHaveBeenNthCalledWith(call, 'thread/list', {
      ancestorThreadId: 'root', cursor, limit: 100, archived: false, useStateDbOnly: true,
    });
  }
  expect(sessions.get('grandchild')?.parentThreadId).toBe('child');
  expect(sessions.get('other-child')?.parentThreadId).toBe('root');
  expect(sessions.has('orphan')).toBe(false);
  expect(readLiveState).not.toHaveBeenCalled();
});

it('冷启动直接打开上次停留的孙级会话，先建立完整父链', async () => {
  const { index, sessions, rpc } = harness();
  rpc.mockResolvedValueOnce({ thread: thread('grandchild', 'child') })
    .mockResolvedValueOnce({ thread: thread('child', 'root') });
  await index.ensure('grandchild');
  expect([...sessions.keys()]).toEqual(['root', 'child', 'grandchild']);
});
