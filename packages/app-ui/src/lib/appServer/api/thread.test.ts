import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  AppServerThread, AppServerThreadResumeResponse, AppServerThreadStartParams,
} from '@ririv/codex-api';
import { BaseClient } from '../base-client';
import { createThreadApi as createApi } from './thread';
import { agentViewport } from '$lib/viewport/agentViewport.svelte';
import { transport } from '../runtime/dispatcher';
import { createSessionState } from '$lib/stores/sessionState';
import { sessionItemFromThread } from '../runtime/session-index';
import type { ThreadModelContext } from './thread';

vi.mock('$lib/paraglide/messages.js', () => ({
  chat_new_chat: () => '新会话',
  model_selector_update_unconfirmed: () => '未确认模型设置',
  sidebar_pinned_sessions: () => '置顶',
}));

function createThreadApi(client: BaseClient) {
  return createApi(client);
}

afterEach(() => {
  vi.restoreAllMocks();
  agentViewport.state = { type: 'unavailable' };
});

function thread(id: string, cwd: string): AppServerThread {
  return {
    id,
    name: id,
    preview: '',
    updatedAt: 1_778_000_000,
    cwd,
    parentThreadId: null,
    agentNickname: null,
    agentRole: null,
    canAcceptDirectInput: true,
    status: { type: 'idle' },
  } as AppServerThread;
}

function resumed(thread: AppServerThread): AppServerThreadResumeResponse {
  return {
    thread, cwd: thread.cwd, runtimeWorkspaceRoots: [thread.cwd], instructionSources: [],
    model: 'model', modelProvider: 'provider', serviceTier: null, reasoningEffort: null,
    disabledPluginIds: [], collaborationMode: null, multiAgentMode: 'explicitRequestOnly',
    approvalPolicy: 'on-request', approvalsReviewer: 'user',
    activePermissionProfile: { id: ':workspace', extends: null },
    sandbox: {
      type: 'workspaceWrite', writableRoots: [], networkAccess: false,
      excludeTmpdirEnvVar: false, excludeSlashTmp: false,
    },
    initialTurnsPage: null, turnsBackwardsCursor: null, itemsBackwardsCursor: null,
  };
}

const context: ThreadModelContext = {
  model: 'old-model',
  modelProvider: 'old-provider',
  serviceTier: 'default',
  reasoningEffort: 'medium',
  collaborationMode: {
    mode: 'plan',
    settings: {
      model: 'old-model',
      reasoning_effort: 'medium',
      developer_instructions: '保留模式指令',
    },
  },
};

describe('会话置顶', () => {
  function sectionRpc(client: BaseClient, sections: unknown[]) {
    return vi.spyOn(client, 'rpc').mockImplementation(async (method: string) => {
      if (method === 'threadSection/list') return { data: sections, nextCursor: null };
      if (method === 'threadSection/create') return { section: { id: 'created', name: '置顶', appearance: null } };
      return {};
    });
  }

  it('没有置顶分区时只创建一次，取消置顶移出分区', async () => {
    const client = new BaseClient();
    const rpc = sectionRpc(client, [{ id: 'other', name: '其他', appearance: null }]);
    const api = createThreadApi(client);

    await api.threadSetPinned('a', true);
    await api.threadSetPinned('b', true);
    await api.threadSetPinned('a', false);

    expect(rpc.mock.calls.map(([method]) => method).filter((method) => method.startsWith('threadSection/')))
      .toEqual(['threadSection/list', 'threadSection/create']);
    expect(rpc).toHaveBeenCalledWith('threadSection/create', {
      name: '置顶', appearance: { icon: 'pin', color: null },
    });
    expect(rpc.mock.calls.filter(([method]) => method === 'thread/section/move').map(([, params]) => params))
      .toEqual([
        { threadId: 'a', sectionId: 'created' },
        { threadId: 'b', sectionId: 'created' },
        { threadId: 'a', sectionId: null },
      ]);
  });

  it('按图标标记复用已改名的置顶分区，移动失败后重新查找', async () => {
    const client = new BaseClient();
    const rpc = sectionRpc(client, [{ id: 'pinned', name: '常用', appearance: { icon: 'pin', color: null } }]);
    rpc.mockImplementationOnce(async () => ({
      data: [{ id: 'pinned', name: '常用', appearance: { icon: 'pin', color: null } }], nextCursor: null,
    })).mockRejectedValueOnce(new Error('分区已删除'));
    const api = createThreadApi(client);

    await expect(api.threadSetPinned('a', true)).rejects.toThrow('分区已删除');
    await api.threadSetPinned('a', true);

    expect(rpc.mock.calls.map(([method]) => method)).toEqual([
      'threadSection/list', 'thread/section/move', 'threadSection/list', 'thread/section/move',
    ]);
    expect(rpc).toHaveBeenLastCalledWith('thread/section/move', { threadId: 'a', sectionId: 'pinned' });
  });
});

describe('发送回执核对', () => {
  it('分页查找队列中的原消息，命中后不再请求历史', async () => {
    const client = new BaseClient();
    const rpc = vi.spyOn(client, 'rpc')
      .mockResolvedValueOnce({ data: [{ clientUserMessageId: 'other' }], nextCursor: 'queue-2' })
      .mockResolvedValueOnce({ data: [{ clientUserMessageId: 'original' }], nextCursor: null });

    await expect(createThreadApi(client).checkConversationMessageDelivery('thread', 'original'))
      .resolves.toBe('accepted');
    expect(rpc.mock.calls).toEqual([
      ['thread/queue/list', { threadId: 'thread', cursor: null, limit: 100 }],
      ['thread/queue/list', { threadId: 'thread', cursor: 'queue-2', limit: 100 }],
    ]);
  });

  it('队列未命中时按用户消息 ID 核对历史，不写入本地时间线', async () => {
    const client = new BaseClient();
    const rpc = vi.spyOn(client, 'rpc')
      .mockResolvedValueOnce({ data: [], nextCursor: null })
      .mockResolvedValueOnce({
        data: [{ items: [{ type: 'userMessage', id: 'original', clientId: 'other' }] }],
        nextCursor: 'history-2',
      })
      .mockResolvedValueOnce({
        data: [{ items: [{ type: 'userMessage', id: 'server-item', clientId: 'original' }] }],
        nextCursor: null,
      });
    const apply = vi.spyOn(client, 'applyStartedTurn');

    await expect(createThreadApi(client).checkConversationMessageDelivery('thread', 'original'))
      .resolves.toBe('accepted');
    expect(rpc).toHaveBeenNthCalledWith(3, 'thread/turns/list', {
      threadId: 'thread', cursor: 'history-2', limit: 50, sortDirection: 'desc', itemsView: 'full',
    });
    expect(apply).not.toHaveBeenCalled();
  });
});

describe('会话恢复', () => {
  it.each([
    { parentId: null, repeat: false },
    { parentId: 'parent', repeat: false },
    { parentId: 'parent', repeat: true },
  ])('模型读取等到目标恢复但不等历史（父会话 $parentId，重复打开 $repeat）', async ({ parentId, repeat }) => {
    const client = new BaseClient();
    const target = { ...thread('target', '/workspace'), parentThreadId: parentId };
    const parent = thread('parent', '/workspace');
    client.sessionSnapshot = {
      target: createSessionState(sessionItemFromThread(target)),
      parent: createSessionState(sessionItemFromThread(parent)),
    };
    const parentResume = Promise.withResolvers<AppServerThreadResumeResponse>();
    const targetResume = Promise.withResolvers<AppServerThreadResumeResponse>();
    const history = Promise.withResolvers<{ data: []; nextCursor: null; backwardsCursor: null }>();
    const resume = vi.spyOn(transport, 'loadSession').mockImplementation((id) =>
      id === parent.id ? parentResume.promise : targetResume.promise,
    );
    const rpc = vi.spyOn(client, 'rpc').mockImplementation(async (method) => {
      if (method === 'ext/thread/modelContext') return context;
      if (method === 'thread/turns/list') return history.promise;
      if (method === 'ext/interaction/restore') return { requests: [] };
      return { data: [], nextCursor: null };
    });
    const api = createThreadApi(client);
    let modelRead: Promise<ThreadModelContext> | undefined;
    client.navigation.subscribe((id) => { if (id) modelRead = api.threadModelContext(id); });
    const opened = [api.openSession(target.id)];
    if (repeat) opened.push(api.openSession(target.id));
    expect(client.navigation.activeThreadId).toBe(target.id);
    if (parentId) {
      await vi.waitFor(() => expect(resume).toHaveBeenCalledWith(parentId));
      expect(resume).not.toHaveBeenCalledWith(target.id);
      expect(rpc).not.toHaveBeenCalledWith('ext/thread/modelContext', { threadId: target.id });
      parentResume.resolve(resumed(parent));
    }
    await vi.waitFor(() => expect(resume).toHaveBeenCalledWith(target.id));
    expect(rpc).not.toHaveBeenCalledWith('ext/thread/modelContext', { threadId: target.id });
    targetResume.resolve(resumed(target));
    await expect(modelRead).resolves.toEqual(context);
    history.resolve({ data: [], nextCursor: null, backwardsCursor: null });
    await Promise.all(opened);
    expect(resume.mock.calls.filter(([id]) => id === target.id)).toHaveLength(1);
  });

  it('宿主恢复失败时向等待中的模型读取报告原错误，不再查询未恢复的会话', async () => {
    const client = new BaseClient();
    const target = thread('target', '/workspace');
    client.sessionSnapshot = { target: createSessionState(sessionItemFromThread(target)) };
    const rpc = vi.spyOn(client, 'rpc').mockResolvedValue({ data: [], nextCursor: null });
    const failure = new Error('线程恢复失败');
    vi.spyOn(transport, 'loadSession').mockRejectedValue(failure);
    const api = createThreadApi(client);
    const opened = api.openSession(target.id);
    const modelRead = api.threadModelContext(target.id);
    await Promise.all([expect(modelRead).rejects.toBe(failure), expect(opened).rejects.toBe(failure)]);
    expect(rpc).not.toHaveBeenCalledWith('ext/thread/modelContext', { threadId: target.id });
  });

  it('Mock 确认恢复但不返回线程响应时仍可读取模型', async () => {
    const client = new BaseClient();
    const target = thread('target', '/workspace');
    client.sessionSnapshot = { target: createSessionState(sessionItemFromThread(target)) };
    vi.spyOn(transport, 'loadSession').mockResolvedValue(undefined);
    const rpc = vi.spyOn(client, 'rpc').mockImplementation(async (method) =>
      method === 'ext/thread/modelContext' ? context : { data: [], nextCursor: null },
    );
    const api = createThreadApi(client);
    const opened = api.openSession(target.id);
    await expect(api.threadModelContext(target.id)).resolves.toBe(context);
    expect(rpc).toHaveBeenCalledWith('ext/thread/modelContext', { threadId: target.id });
    await opened;
  });

  it('恢复前已切走时取消旧会话的模型读取，不访问宿主', async () => {
    const client = new BaseClient();
    const target = thread('target', '/workspace');
    client.sessionSnapshot = { target: createSessionState(sessionItemFromThread(target)) };
    const resume = vi.spyOn(transport, 'loadSession');
    const rpc = vi.spyOn(client, 'rpc');
    const api = createThreadApi(client);
    const opened = api.openSession(target.id);
    const modelRead = api.threadModelContext(target.id);
    client.navigation.openDraft();
    await expect(modelRead).rejects.toMatchObject({ name: 'AbortError' });
    await opened;
    expect(resume).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('冷启动直接打开孙级会话时，自根向下恢复而不切换到父会话', async () => {
    const client = new BaseClient();
    const root = thread('root', '/workspace');
    const child = (
      id: string, parentThreadId: string, agentPath: string,
    ): AppServerThread => ({
      ...thread(id, '/workspace'),
      parentThreadId,
      agentNickname: id,
      canAcceptDirectInput: false,
      source: { subAgent: { thread_spawn: {
        parent_thread_id: parentThreadId, depth: 1, agent_path: agentPath,
        agent_nickname: id, agent_role: null,
      } } },
    });
    const parent = child('child', root.id, '/root/child');
    const target = child('grandchild', parent.id, '/root/child/grandchild');
    const records = new Map([root, parent, target].map((thread) => [thread.id, thread]));
    client.sessionSnapshot = { [root.id]: createSessionState(sessionItemFromThread(root)) };
    const activated: Array<string | null> = [];
    client.navigation.subscribe((threadId) => activated.push(threadId));
    const sequence: string[] = [];
    vi.spyOn(client, 'rpc').mockImplementation(async (method, params) => {
      switch (method) {
        case 'thread/read': return { thread: records.get(String(params?.threadId)) };
        case 'thread/loaded/list': return { data: [], nextCursor: null };
        case 'thread/turns/list':
          sequence.push(`read-history:${params?.threadId}`);
          return { data: [], nextCursor: null, backwardsCursor: null };
        case 'thread/list':
        case 'thread/backgroundTerminals/list':
          return { data: [], nextCursor: null };
        case 'ext/interaction/restore': return { requests: [] };
        default: throw new Error(method);
      }
    });
    vi.spyOn(transport, 'loadSession').mockImplementation(async (id) => {
      sequence.push(`resume:${id}`);
      return resumed(records.get(id)!);
    });

    await createThreadApi(client).openSession(target.id);

    expect(sequence.slice(0, 2)).toEqual(['resume:root', 'resume:child']);
    expect(sequence.slice(2).sort()).toEqual(['read-history:grandchild', 'resume:grandchild']);
    expect(activated).toEqual([target.id]);
    expect(client.sessionSnapshot?.[target.id]?.sessionItem.canAcceptDirectInput).toBe(false);
  });

  it('只读线程不会发送轮次、插话或添加队列', async () => {
    const client = new BaseClient();
    const target = {
      ...thread('child', '/workspace'), parentThreadId: 'parent',
      canAcceptDirectInput: false, agentNickname: '界面检查',
    };
    client.sessionSnapshot = { [target.id]: createSessionState(sessionItemFromThread(target)) };
    const rpc = vi.spyOn(client, 'rpc');
    const bridge = createThreadApi(client);
    const input = [{ type: 'text' as const, text: '测试', text_elements: [] }];
    await expect(bridge.turnStart({ threadId: target.id, input })).rejects.toThrow('不能直接发消息');
    await expect(bridge.turnSteer(target.id, 'running', input)).rejects.toThrow('不能直接发消息');
    await expect(bridge.threadQueueAdd({ threadId: target.id, input, clientUserMessageId: 'draft' }))
      .rejects.toThrow('不能直接发消息');
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(['old-provider', 'another-provider'])('统一由宿主选择模型：%s', async (modelProvider) => {
    const client = new BaseClient();
    const selection = {
      threadId: 'thread',
      model: 'new-model',
      modelProvider,
      serviceTier: null,
      reasoningEffort: null,
    };
    const pending = { ...context, next: { type: 'pending', selection } };
    const rpc = vi.spyOn(client, 'rpc').mockResolvedValue(pending);
    const result = await createThreadApi(client).selectThreadModelConfiguration(selection);
    expect(result).toEqual(pending);
    expect(rpc).toHaveBeenCalledExactlyOnceWith('ext/thread/selectModel', selection);
  });

  it('后端线程已加载时仍为当前连接执行轻量 resume', async () => {
    const client = new BaseClient();
    const restored = thread('loaded-thread', '/workspace');
    client.sessionSnapshot = {
      [restored.id]: createSessionState({
        threadId: restored.id,
        title: restored.name ?? '',
        lastModified: '',
        cwd: restored.cwd,
        parentThreadId: null,
        agentNickname: null,
        agentRole: null,
        canAcceptDirectInput: true,
      }),
    };
    const rpc = vi.spyOn(client, 'rpc').mockImplementation(async (method) =>
      method === 'ext/interaction/restore'
        ? { requests: [] }
        : { data: [], nextCursor: null, backwardsCursor: null },
    );
    const listLoaded = vi.spyOn(transport, 'listLoadedSessions').mockResolvedValue([restored.id]);
    const resume = vi.spyOn(transport, 'loadSession').mockResolvedValue(resumed(restored));

    await createThreadApi(client).openSession(restored.id);

    expect(listLoaded).not.toHaveBeenCalled();
    expect(resume).toHaveBeenCalledWith(restored.id);
    expect(client.sessionSnapshot?.[restored.id].permissionMode).toBe('requestApproval');
    expect(rpc).toHaveBeenCalledWith('ext/interaction/restore', { threadIds: [restored.id] });
  });

  it('浮窗加载和发送不替换主界面当前会话，显式打开时才选中', async () => {
    const client = new BaseClient();
    client.sessionSnapshot = {};
    client.navigation.begin().select('main');
    const target = thread('assistant', '/workspace');
    const api = createThreadApi(client);
    client.upsertSessionItem({
      threadId: target.id, title: target.id, lastModified: '', cwd: target.cwd,
      parentThreadId: null, agentNickname: null, agentRole: null, canAcceptDirectInput: true,
    });
    agentViewport.applyHostNotification({ threadId: null, mode: 'full', workspaceThreadIds: [] });
    const rpc = vi.spyOn(client, 'rpc').mockImplementation(async (method) => {
      if (method === 'turn/start')
        return { turn: { id: 'floating-turn', items: [], itemsView: 'full', status: 'inProgress' } };
      if (method === 'ext/interaction/restore') return { requests: [] };
      return { data: [], nextCursor: null, backwardsCursor: null };
    });
    const resume = vi.spyOn(transport, 'loadSession').mockResolvedValue(resumed(target));

    await api.loadSession(target.id);
    await api.turnStart({ threadId: target.id, input: [] });
    await api.turnSteer(target.id, 'floating-turn', []);
    expect(resume).toHaveBeenCalledWith(target.id);
    expect(client.sessionSnapshot?.[target.id]?.turns.at(-1)?.id).toBe('floating-turn');
    expect(client.navigation.activeThreadId).toBe('main');
    expect(rpc.mock.calls.some(([method]) => method === 'i-platform/workspace/thread/select')).toBe(false);

    await api.openSession(target.id);
    expect(client.navigation.activeThreadId).toBe(target.id);
    expect(rpc.mock.calls.some(([method]) => method === 'i-platform/workspace/thread/select')).toBe(false);
  });

  it('先点的未知会话晚返回时只加入缓存，不抢回后来选中的会话', async () => {
    const client = new BaseClient();
    const first = thread('first', '/workspace');
    const second = thread('second', '/workspace');
    client.sessionSnapshot = { second: createSessionState(sessionItemFromThread(second)) };
    const discovery = Promise.withResolvers<void>();
    vi.spyOn(client.subagents, 'ensure').mockImplementation(async () => {
      await discovery.promise;
      client.upsertSessionItem(sessionItemFromThread(first));
    });
    vi.spyOn(client, 'rpc').mockImplementation(async (method) =>
      method === 'ext/interaction/restore' ? { requests: [] }
        : { data: [], nextCursor: null, backwardsCursor: null },
    );
    const resume = vi.spyOn(transport, 'loadSession').mockResolvedValue(resumed(second));
    const api = createThreadApi(client);
    const selection = vi.fn();
    client.navigation.subscribe(selection);

    const pending = api.openSession(first.id);
    await api.openSession(second.id);
    discovery.resolve();
    await pending;

    expect(client.sessionSnapshot?.[first.id]).toBeDefined();
    expect(client.navigation.activeThreadId).toBe(second.id);
    expect(selection.mock.calls).toEqual([[second.id, 'web']]);
    expect(resume).toHaveBeenCalledExactlyOnceWith(second.id);
  });
});

describe('工作区会话查询', () => {
  it('不按本机 cwd 过滤远端会话，读取全部分页', async () => {
    const client = new BaseClient();
    const rpc = vi.spyOn(client, 'rpc').mockImplementation(async (_method, params) => {
      const cursor = params?.cursor;
      return cursor === null
        ? { data: [thread('one', '/one')], nextCursor: 'next', backwardsCursor: null }
        : { data: [thread('two', '/two')], nextCursor: null, backwardsCursor: null };
    });
    const api = createThreadApi(client);

    const items = await api.listSessionItems();

    expect(rpc).toHaveBeenNthCalledWith(
      1,
      'thread/list',
      expect.objectContaining({ cursor: null, sortKey: 'recency_at', useStateDbOnly: true }),
    );
    expect(rpc).toHaveBeenNthCalledWith(
      2,
      'thread/list',
      expect.objectContaining({ cursor: 'next', useStateDbOnly: true }),
    );
    expect(items.map((item) => ({ threadId: item.threadId, cwd: item.cwd }))).toEqual([
      { threadId: 'one', cwd: '/one' },
      { threadId: 'two', cwd: '/two' },
    ]);
    for (const [, params] of rpc.mock.calls) expect(params).not.toHaveProperty('cwd');
  });

  it('没有配置工作区也能读取未知来源会话', async () => {
    const client = new BaseClient();
    const rpc = vi.spyOn(client, 'rpc').mockResolvedValue({ data: [], nextCursor: null });

    await expect(createThreadApi(client).listSessionItems()).resolves.toEqual([]);
    expect(rpc).toHaveBeenCalledOnce();
  });
});

describe('删除会话的副屏清理', () => {
  it('Android 宿主可用时在后端删除后清理对应副屏工作区', async () => {
    agentViewport.applyHostNotification({
      threadId: null,
      mode: 'full',
      workspaceThreadIds: ['thread-1'],
    });
    const client = new BaseClient();
    const rpc = vi.spyOn(client, 'rpc').mockResolvedValue(undefined);

    await createThreadApi(client).deleteSession('thread-1');

    expect(rpc).toHaveBeenNthCalledWith(1, 'thread/delete', { threadId: 'thread-1' });
    expect(rpc).toHaveBeenNthCalledWith(2, 'i-platform/workspace/thread/remove', {
      threadId: 'thread-1',
    });
  });

  it('没有 Android 宿主时只删除后端会话', async () => {
    const client = new BaseClient();
    const rpc = vi.spyOn(client, 'rpc').mockResolvedValue(undefined);

    await createThreadApi(client).deleteSession('thread-1');

    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith('thread/delete', { threadId: 'thread-1' });
  });

  it('删除请求失败时不从本地移除会话，也不清理副屏', async () => {
    agentViewport.applyHostNotification({
      threadId: null,
      mode: 'full',
      workspaceThreadIds: ['thread-1'],
    });
    const client = new BaseClient();
    const failure = new Error('删除请求被拒绝');
    const rpc = vi.spyOn(client, 'rpc').mockRejectedValue(failure);
    const removed = vi.spyOn(client, 'sessionDeleted');

    await expect(createThreadApi(client).deleteSession('thread-1')).rejects.toBe(failure);
    expect(rpc).toHaveBeenCalledExactlyOnceWith('thread/delete', { threadId: 'thread-1' });
    expect(removed).not.toHaveBeenCalled();
  });
});

describe('会话选择的副屏同步', () => {
  it('进入新会话草稿态只发布页面选择，不在客户端重复调用副屏', () => {
    agentViewport.applyHostNotification({ threadId: null, mode: 'full', workspaceThreadIds: [] });
    const client = new BaseClient();
    client.navigation.begin().select('thread-1');
    const rpc = vi.spyOn(client, 'rpc').mockResolvedValue(undefined);
    const selection = vi.fn();
    client.navigation.subscribe(selection);

    client.navigation.openDraft();

    expect(selection).toHaveBeenCalledExactlyOnceWith(null, 'web');
    expect(rpc).not.toHaveBeenCalled();
  });
});
