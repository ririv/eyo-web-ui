import { describe, expect, it, vi } from 'vitest';
import { createSessionState } from '../stores/sessionState';
import { BaseClient } from './base-client';

function clientWithSession() {
  const client = new BaseClient();
  client.sessionSnapshot = {
    'thread-1': createSessionState({
      threadId: 'thread-1',
      title: '测试会话',
      lastModified: '',
      cwd: '/workspace',
      parentThreadId: null,
      agentNickname: null,
      agentRole: null,
      canAcceptDirectInput: true,
    }),
  };
  return client;
}

describe('后台终端列表接线', () => {
  it('将 processId 用于停止，将 itemId 用于关联输出', async () => {
    const client = clientWithSession();
    const rpc = vi.spyOn(client, 'rpc').mockResolvedValue({
      data: [{ processId: '42', itemId: 'command-item', command: 'sleep 10' }],
      nextCursor: null,
    });

    await client.refreshBackgroundTerminals('thread-1');

    expect(rpc).toHaveBeenCalledWith('thread/backgroundTerminals/list', {
      threadId: 'thread-1',
      cursor: null,
      limit: null,
    });
    expect(client.sessionSnapshot?.['thread-1'].activeBackgroundTasks).toEqual([
      { id: '42', itemId: 'command-item', command: 'sleep 10', output: undefined },
    ]);
  });

  it('较早的列表响应不能覆盖更新的结果', async () => {
    const client = clientWithSession();
    let resolveOld!: (value: unknown) => void;
    vi.spyOn(client, 'rpc')
      .mockImplementationOnce(() => new Promise((resolve) => (resolveOld = resolve)))
      .mockResolvedValueOnce({ data: [], nextCursor: null });

    const oldRefresh = client.refreshBackgroundTerminals('thread-1');
    await client.refreshBackgroundTerminals('thread-1');
    resolveOld({
      data: [{ processId: '42', itemId: 'command-item', command: 'sleep 10' }],
      nextCursor: null,
    });
    await oldRefresh;

    expect(client.sessionSnapshot?.['thread-1'].activeBackgroundTasks).toEqual([]);
  });

  it('重复轮询不发布相同快照，进程自然退出时才更新', async () => {
    const client = clientWithSession();
    const running = { data: [{ processId: '42', itemId: 'item', command: 'sleep 10' }], nextCursor: null };
    vi.spyOn(client, 'rpc')
      .mockResolvedValueOnce(running)
      .mockResolvedValueOnce(running)
      .mockResolvedValueOnce({ data: [], nextCursor: null });

    await client.refreshBackgroundTerminals('thread-1');
    const first = client.sessionSnapshot;
    await client.refreshBackgroundTerminals('thread-1');
    expect(client.sessionSnapshot).toBe(first);
    await client.refreshBackgroundTerminals('thread-1');
    expect(client.sessionSnapshot?.['thread-1'].activeBackgroundTasks).toEqual([]);
  });
});
