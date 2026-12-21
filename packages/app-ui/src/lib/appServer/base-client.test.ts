import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppServerThread } from '@ririv/codex-api';
import { createSessionState } from '../stores/sessionState';
import { RuntimeRenderEventType, type SessionListItem, type SessionSnapshot } from '../types';
import { BaseClient, defaultWorkspaceFromCodexHome } from './base-client';
import { transport } from './runtime/dispatcher';

afterEach(() => {
  vi.restoreAllMocks();
});

function sessionItem(threadId: string, cwd: string): SessionListItem {
  return {
    threadId,
    title: threadId,
    lastModified: '2026-09-09T00:00:00Z',
    cwd,
    parentThreadId: null,
    agentNickname: null,
    agentRole: null,
    canAcceptDirectInput: true,
  };
}

function hostState(...items: SessionListItem[]): SessionSnapshot {
  return Object.fromEntries(items.map((item) => [item.threadId, createSessionState(item)]));
}

describe('BaseClient 工作区会话索引', () => {
  it('未加载不发布，已加载的空快照仍会全量发布给新订阅者', () => {
    const client = new BaseClient();
    const listener = vi.fn();
    client.subscribe(listener);
    expect(client.sessionSnapshot).toBeNull();
    expect(listener).not.toHaveBeenCalled();

    client.notify({});
    expect(client.sessionSnapshot).toEqual({});
    expect(listener).toHaveBeenCalledExactlyOnceWith({}, { type: 'snapshot' });

    const lateListener = vi.fn();
    client.subscribe(lateListener);
    expect(lateListener).toHaveBeenCalledExactlyOnceWith({}, { type: 'snapshot' });
  });

  it('删除通知取消仍在查找、尚未进入缓存的会话选择', () => {
    const client = new BaseClient();
    client.notify(hostState(sessionItem('other', '/workspace')));
    client.navigation.begin('other').select('other');
    const pending = client.navigation.begin('unknown');

    client.sessionDeleted('unknown');
    pending.select('unknown');

    expect(client.navigation.activeThreadId).toBe('other');
  });

  it('订阅先收到全量，随后只标记改名或移除的会话', () => {
    const client = new BaseClient();
    const state = hostState(sessionItem('thread', '/workspace'), sessionItem('other', '/workspace'));
    client.notify(state);
    client.navigation.begin().select('thread');
    const listener = vi.fn();
    client.subscribe(listener);
    expect(listener).toHaveBeenLastCalledWith(client.sessionSnapshot, { type: 'snapshot' });

    client.updateSessionTitle('thread', '改名');
    expect(listener).toHaveBeenLastCalledWith(client.sessionSnapshot, { type: 'sessions', threadIds: ['thread'] });
    expect(client.sessionSnapshot?.other).toBe(state.other);

    client.removeSession('thread');
    expect(listener).toHaveBeenLastCalledWith(client.sessionSnapshot, { type: 'sessions', threadIds: ['thread'] });
    expect(client.navigation.activeThreadId).toBeNull();
    expect(client.sessionSnapshot?.thread).toBeUndefined();
  });

  it('完整会话快照保留前端已确认的模型和切换提示', () => {
    const client = new BaseClient();
    const state = hostState(sessionItem('thread', '/workspace'));
    const session = state.thread;
    session.turns.push({
      id: 'turn', items: [], itemsView: 'full', status: 'completed', error: null,
      startedAt: null, completedAt: null, durationMs: null, clientTurnId: null, rootTurnId: null,
    });
    client.notify(state);
    const modelBoundary = {
      type: 'awaitingTurn' as const, previous: { model: 'deepseek-flash', modelProvider: 'deepseek' },
      model: { model: 'gpt-5.2', modelProvider: 'openai' }, modelName: 'GPT-5.2', lastTurnId: 'turn',
    };
    const event = {
      type: RuntimeRenderEventType.ModelSwitch,
      data: { id: 'model-changed', modelName: 'DeepSeek Flash', icon: null, beforeTurnId: 'turn' },
    };
    client.replaceState({ thread: { ...session, modelBoundary, runtimeRenderEvents: [event] } });

    client.notify(state);
    client.notify(client.sessionSnapshot!);
    expect(client.sessionSnapshot?.thread).toMatchObject({
      modelBoundary,
      runtimeRenderEvents: [event],
    });
  });

  it('重连空快照不丢弃尚无历史轮次但仍有效的待回复卡片', () => {
    const client = new BaseClient();
    const item = sessionItem('thread', '/workspace');
    const state = hostState(item);
    const pending = { id: 'input', questions: [] };
    state.thread.pendingInteractions.push({
      type: 'userInput',
      value: pending,
    });
    client.notify(state);
    client.notify(hostState(item));
    expect(
      client.sessionSnapshot?.thread.pendingInteractions.find(
        (entry) => entry.type === 'userInput',
      )?.value ?? null,
    ).toBe(pending);
  });
  it('已确认的请求结束不被历史加载中的快照合并恢复', () => {
    const client = new BaseClient();
    const state = hostState(sessionItem('thread', '/workspace'));
    state.thread.isLoading = true;
    state.thread.pendingInteractions.push({
      type: 'userInput',
      value: { id: 'input', questions: [] },
    });
    client.notify(state);
    client.replaceState({
      thread: { ...state.thread, pendingInteractions: [] },
    });
    expect(
      client.sessionSnapshot?.thread.pendingInteractions.find(
        (entry) => entry.type === 'userInput',
      )?.value ?? null,
    ).toBeNull();
  });
  it('将按 cwd 查询的工作区会话合入宿主状态并跨快照保留', () => {
    const client = new BaseClient();
    const defaultItem = sessionItem('default', '/default');
    const workspaceItem = sessionItem('workspace', '/workspace');

    client.notify(hostState());
    client.upsertSessionItem(defaultItem);
    client.replaceWorkspaceSessionItems([workspaceItem]);
    client.notify(client.sessionSnapshot!);

    expect(Object.keys(client.sessionSnapshot ?? {}).sort()).toEqual([
      'default',
      'workspace',
    ]);
  });

  it('刷新工作区列表时移除旧查询结果，但保留宿主已有会话', () => {
    const client = new BaseClient();
    const sharedItem = sessionItem('shared', '/workspace');
    const workspaceOnlyItem = sessionItem('workspace-only', '/workspace');

    client.notify(hostState());
    client.upsertSessionItem(sharedItem);
    client.replaceWorkspaceSessionItems([sharedItem, workspaceOnlyItem]);
    client.notify(client.sessionSnapshot!);
    client.replaceWorkspaceSessionItems([]);

    expect(Object.keys(client.sessionSnapshot ?? {})).toEqual(['shared']);
  });
});

function protocolThread(threadId: string, cwd: string): AppServerThread {
  return {
    id: threadId,
    name: threadId,
    preview: '',
    status: { type: 'idle' },
    updatedAt: 1_778_000_000,
    cwd,
    parentThreadId: null,
    agentNickname: null,
    agentRole: null,
    canAcceptDirectInput: true,
  } as AppServerThread;
}

describe('app-server v2 启动状态', () => {
  it('从 codexHome 推导跨平台默认工作区', () => {
    expect(defaultWorkspaceFromCodexHome('/data/user/0/app/files/.codex')).toBe(
      '/data/user/0/app/files/workspace',
    );
    expect(defaultWorkspaceFromCodexHome('C:\\Users\\Infinity\\.codex')).toBe(
      'C:\\Users\\Infinity\\workspace',
    );
    expect(defaultWorkspaceFromCodexHome('/.codex')).toBe('/workspace');
  });

  it('启动只分页建立会话索引，保持新会话草稿态且不自动打开历史', async () => {
    const client = new BaseClient();
    const defaultThread = protocolThread('default', '/data/app/workspace');
    const rpc = vi.spyOn(client, 'rpc').mockImplementation(async (method, params) => {
      if (method === 'ext/client/attach') {
        return {
          userAgent: 'test',
          codexHome: '/data/app/.codex',
          platformFamily: 'unix',
          platformOs: 'android',
        };
      }
      if (method === 'ext/appUiTools/register') return null;
      if (method === 'thread/list') {
        return params?.cursor === null
          ? { data: [defaultThread], nextCursor: 'next', backwardsCursor: null }
          : { data: [], nextCursor: null, backwardsCursor: null };
      }
      if (method === 'thread/turns/list')
        return { data: [], nextCursor: null, backwardsCursor: null };
      if (method === 'ext/interaction/restore') return { requests: [] };
      throw new Error(`未处理测试 RPC：${method}`);
    });

    const state = await client.bootstrap();

    expect(client.getCodexHome()).toBe('/data/app/.codex');
    expect(client.getPlatformOs()).toBe('android');
    expect(rpc).toHaveBeenCalledWith(
      'ext/client/attach',
      expect.objectContaining({ clientInfo: expect.objectContaining({ name: 'app-ui' }) }),
    );
    expect(rpc).not.toHaveBeenCalledWith('initialize', expect.anything());
    expect(rpc).toHaveBeenCalledWith('ext/appUiTools/register', { tools: [] });
    expect(rpc).toHaveBeenCalledWith(
      'thread/list',
      expect.objectContaining({ cwd: '/data/app/workspace', cursor: null }),
    );
    expect(rpc.mock.calls.map(([method]) => method)).toEqual([
      'ext/client/attach',
      'ext/appUiTools/register',
      'thread/list',
      'thread/list',
      'ext/interaction/restore',
    ]);
    expect(Object.keys(state)).toEqual(['default']);
    expect(client.navigation.activeThreadId).toBeNull();
    expect(state.default.turns).toEqual([]);
  });
});
