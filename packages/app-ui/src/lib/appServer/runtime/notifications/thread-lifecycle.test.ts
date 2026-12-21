// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppServerThread } from '@ririv/codex-api';
import type { BridgeRuntimeClient } from '../root-client';
import { setRootClient } from '../root-client';
import { handleConversationNotification } from './conversation';
import { handleGlobalNotification } from './global';

function thread(id: string): AppServerThread {
  return {
    id,
    name: '测试会话',
    preview: '',
    updatedAt: 1_778_000_000,
    cwd: '/workspace',
    parentThreadId: null,
    agentNickname: null,
    agentRole: null,
    canAcceptDirectInput: true,
  } as AppServerThread;
}

let client: BridgeRuntimeClient;

beforeEach(() => {
  client = {
    navigation: { activeThreadId: null },
    replaceState: vi.fn(),
    notify: vi.fn(),
    applyTurns: vi.fn(),
    bootstrap: vi.fn(),
    reconcileOnForeground: vi.fn(),
    rpc: vi.fn(),
    applyResumedThreadStatus: vi.fn(),
    refreshThreadTurns: vi.fn(),
    refreshBackgroundTerminals: vi.fn().mockResolvedValue(undefined),
    subagents: { ancestors: vi.fn(), discover: vi.fn().mockResolvedValue(undefined), ensure: vi.fn(), refresh: vi.fn() },
    upsertSessionItem: vi.fn(),
    removeSession: vi.fn(),
    sessionDeleted: vi.fn(),
    projectsChanged: vi.fn(),
    updateSessionProject: vi.fn(),
    updateSessionTitle: vi.fn(),
    sessionSnapshot: null,
    getSessionSnapshot: vi.fn(() => null),
  };
  setRootClient(client);
});

afterEach(() => {
  setRootClient(null);
});

describe('标准线程生命周期通知', () => {
  it('V2 派生活动发现子线程，接收完成事件不重复建立索引', () => {
    const item = {
      type: 'subAgentActivity',
      id: 'create-child',
      kind: 'started',
      agentThreadId: 'child',
      agentPath: '/root/child',
      model: null,
      reasoningEffort: null,
    };
    handleConversationNotification('item/completed', { threadId: 'parent', turnId: 'turn', item });
    handleConversationNotification('item/completed', {
      threadId: 'parent', turnId: 'turn', item: { ...item, id: 'complete-child', kind: 'completed' },
    });
    expect(client.subagents.discover).toHaveBeenCalledExactlyOnceWith('parent', 'child');
  });

  it('直接用 thread/started 的 Thread 建立侧栏索引', () => {
    expect(handleConversationNotification('thread/started', { thread: thread('new') })).toBe(true);
    expect(client.upsertSessionItem).toHaveBeenCalledWith(
      expect.objectContaining({ threadId: 'new', title: '测试会话', cwd: '/workspace' }),
    );
  });

  it('归档、删除、改名和状态变化不再请求整份 SessionSnapshot', () => {
    expect(handleConversationNotification('thread/archived', { threadId: 'one' })).toBe(true);
    expect(handleConversationNotification('thread/deleted', { threadId: 'two' })).toBe(true);
    expect(
      handleConversationNotification('thread/name/updated', {
        threadId: 'three',
        threadName: '新标题',
      }),
    ).toBe(true);
    const status = { type: 'idle' } as const;
    expect(
      handleConversationNotification('thread/status/changed', { threadId: 'four', status }),
    ).toBe(true);

    expect(client.removeSession).toHaveBeenNthCalledWith(1, 'one');
    expect(client.removeSession).toHaveBeenCalledOnce();
    expect(client.sessionDeleted).toHaveBeenCalledWith('two');
    expect(client.updateSessionTitle).toHaveBeenCalledWith('three', '新标题');
    expect(client.applyResumedThreadStatus).toHaveBeenCalledWith('four', status);
  });

  it('取消归档只按 threadId 读取对应线程', async () => {
    vi.mocked(client.rpc).mockResolvedValue({ thread: thread('restored') });

    expect(handleConversationNotification('thread/unarchived', { threadId: 'restored' })).toBe(
      true,
    );

    await vi.waitFor(() => {
      expect(client.rpc).toHaveBeenCalledWith('thread/read', {
        threadId: 'restored',
        includeTurns: false,
      });
      expect(client.upsertSessionItem).toHaveBeenCalledWith(
        expect.objectContaining({ threadId: 'restored' }),
      );
    });
  });

  it('回退通知只刷新目标线程正文', async () => {
    vi.mocked(client.refreshThreadTurns).mockResolvedValue(undefined);

    expect(handleGlobalNotification('thread/reverted', { threadId: 'reverted' })).toBe(true);

    await vi.waitFor(() => {
      expect(client.refreshThreadTurns).toHaveBeenCalledWith('reverted');
    });
  });

  it('不将未消费的命令和实时事件正文写入控制台', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});

    expect(handleGlobalNotification('command/exec/outputDelta', { delta: 'private-output' })).toBe(
      true,
    );
    expect(
      handleGlobalNotification('thread/realtime/outputAudio/delta', { data: 'private-audio' }),
    ).toBe(true);
    expect(
      handleGlobalNotification('rawResponseItem/completed', { item: 'private-response' }),
    ).toBe(true);
    expect(info).not.toHaveBeenCalled();

    info.mockRestore();
  });
});
