import { describe, expect, it, vi } from 'vitest';
import { conversationQueueRefreshKey, createConversationQueue } from './conversationQueue.svelte';
import type { BridgeClient } from '$lib/appServer';
import type { QueuedConversationTurn } from '@ririv/codex-api-adapter';

const entry = (id: string) =>
  ({ id, input: [{ type: 'text', text: id }], clientUserMessageId: id }) as QueuedConversationTurn;

it('删除的迟到响应不覆盖切换后的会话', async () => {
  const pending = Promise.withResolvers<{ deleted: boolean }>();
  const queue = createConversationQueue({
    listQueuedConversationTurns: async (id: string) => [entry(id)],
    deleteQueuedConversationTurn: () => pending.promise,
  } as unknown as BridgeClient);
  await queue.refresh('a');
  const removing = queue.remove('a', 'a');
  await queue.refresh('b');
  pending.resolve({ deleted: true });
  await removing;
  expect(queue.entriesFor('b').map((value) => value.id)).toEqual(['b']);
});

it('刷新等待同一会话的编辑完成，不能读取编辑前的旧数据', async () => {
  const pending = Promise.withResolvers<QueuedConversationTurn>();
  const list = vi
    .fn()
    .mockResolvedValueOnce([entry('a')])
    .mockResolvedValueOnce([entry('updated')]);
  const queue = createConversationQueue({
    listQueuedConversationTurns: list,
    updateQueuedConversationTurn: () => pending.promise,
  } as unknown as BridgeClient);
  await queue.refresh('thread');
  const updating = queue.update('thread', 'a', []);
  const refreshing = queue.refresh('thread');
  await Promise.resolve();
  expect(list).toHaveBeenCalledTimes(1);
  pending.resolve(entry('updated'));
  await Promise.all([updating, refreshing]);
  expect(queue.entriesFor('thread')[0].id).toBe('updated');
});

describe('conversationQueueRefreshKey', () => {
  it('流式内容更新时保持不变', () => {
    const before = conversationQueueRefreshKey('thread-1', true, 'turn-1');
    const after = conversationQueueRefreshKey('thread-1', true, 'turn-1');

    expect(after).toBe(before);
  });

  it('会话或轮次边界变化时生成新键', () => {
    const idle = conversationQueueRefreshKey('thread-1', false, null);
    const running = conversationQueueRefreshKey('thread-1', true, 'turn-1');
    const completed = conversationQueueRefreshKey('thread-1', false, null);
    const otherThread = conversationQueueRefreshKey('thread-2', false, null);

    expect(running).not.toBe(idle);
    expect(completed).toBe(idle);
    expect(otherThread).not.toBe(idle);
  });

  it('未选择会话时不生成刷新键', () => {
    expect(conversationQueueRefreshKey(null, false, null)).toBeNull();
  });
});
