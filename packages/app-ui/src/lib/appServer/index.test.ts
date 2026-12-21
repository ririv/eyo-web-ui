import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createConversationUiApi, createRootBridgeClient } from '.';
import type { ThreadApi } from './api/thread';
import { setRootClient } from './runtime/root-client';
import { createExecutionEnvironmentSelections } from './runtime/execution-environments.svelte';
import { createVolatileExecutionEnvironmentSelectionRepository } from '../executionProviders/executionEnvironmentSelectionRepository';
import type { AppServerCollaborationMode, AppServerThread, AppServerThreadStartParams } from '@ririv/codex-api';
import { handleConversationNotification } from './runtime/notifications/conversation';
import { routeV2Notification } from './runtime/notification-router';
import { createInitialMockState } from '$lib/bridge/mock/fixtures';

const manualPermissions = {
  approvalPolicy: 'on-request',
  approvalsReviewer: 'user',
  activePermissionProfile: { id: ':workspace', extends: null },
  sandbox: {
    type: 'workspaceWrite', writableRoots: [], networkAccess: false,
    excludeTmpdirEnvVar: false, excludeSlashTmp: false,
  },
};

const collaborationMode: AppServerCollaborationMode = {
  mode: 'default',
  settings: { model: 'deepseek-flash', reasoning_effort: 'high', developer_instructions: null },
};
const readDefaultModelContext = async () => ({ collaborationMode });

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
});

afterEach(() => {
  setRootClient(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function createSelections() {
  return createExecutionEnvironmentSelections(
    createVolatileExecutionEnvironmentSelectionRepository(),
  );
}

describe('createRootBridgeClient', () => {
  it('历史读取按会话去重，并只在手动重试成功后移除失败状态', async () => {
    const client = createRootBridgeClient();
    const request = Promise.withResolvers<never>();
    const rpc = vi.spyOn(client, 'rpc').mockReturnValueOnce(request.promise)
      .mockResolvedValueOnce({ data: [], nextCursor: null, backwardsCursor: null });
    const first = client.loadInitialHistory('history-thread');
    expect(client.loadInitialHistory('history-thread')).toBe(first);
    expect(client.initialHistoryStatus('history-thread')).toBe('loading');
    expect(client.initialHistoryStatus('other-thread')).toBe('idle');
    request.reject(new Error('history temporarily unavailable'));
    await expect(first).rejects.toThrow('history temporarily unavailable');
    expect(client.initialHistoryStatus('history-thread')).toBe('failed');
    expect(rpc).toHaveBeenCalledOnce();
    await client.loadInitialHistory('history-thread');
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(client.initialHistoryStatus('history-thread')).toBe('ready');
  });

  it('回退成功后的历史刷新失败不需要用户再次回退', async () => {
    const client = createRootBridgeClient();
    const response = { thread: { id: 'history-thread' } };
    const rpc = vi.spyOn(client, 'rpc')
      .mockResolvedValueOnce(response)
      .mockRejectedValueOnce(new Error('history temporarily unavailable'))
      .mockResolvedValueOnce({ data: [], nextCursor: null, backwardsCursor: null });
    await expect(client.threadRevert('history-thread', 'turn-2')).resolves.toBe(response);
    expect(client.initialHistoryStatus('history-thread')).toBe('failed');
    await client.loadInitialHistory('history-thread');
    expect(client.initialHistoryStatus('history-thread')).toBe('ready');
    expect(rpc.mock.calls.map(([method]) => method)).toEqual([
      'thread/revert', 'thread/turns/list', 'thread/turns/list',
    ]);
  });

  it('删除通知清理执行环境选择', async () => {
    const client = createRootBridgeClient();
    vi.spyOn(client, 'rpc').mockResolvedValue({
      ...manualPermissions,
      thread: {
        id: 'origin-thread',
        cwd: '/host/default',
        updatedAt: 0,
        parentThreadId: null,
        agentNickname: null,
        agentRole: null,
        canAcceptDirectInput: true,
        name: '测试',
      } as AppServerThread,
    });
    await client.threadStart({
      environments: [{ environmentId: 'ssh:one', cwd: '/remote/work' }],
    } as AppServerThreadStartParams);
    client.selectExecutionEnvironment(
      { type: 'thread', threadId: 'origin-thread' },
      {
        environmentId: 'ssh:two',
        displayName: '另一台机器',
        reconnect: { type: 'manual' },
      },
    );
    handleConversationNotification('thread/deleted', { threadId: 'origin-thread' });
    expect(
      client.selectedExecutionEnvironment({ type: 'thread', threadId: 'origin-thread' }),
    ).toBeNull();
  });

  it('复用根客户端时重新安装当前业务 API', () => {
    const first = createRootBridgeClient();
    delete (first as { providerModelCatalog?: unknown }).providerModelCatalog;

    const reused = createRootBridgeClient();

    expect(reused).toBe(first);
    expect(reused.providerModelCatalog).toBeTypeOf('function');
  });

  it('从宿主取得独立会话目录，创建和首轮发送都绑定同一目录', async () => {
    const client = createRootBridgeClient();
    vi.spyOn(client, 'getPlatformOs').mockReturnValue('android');
    const cwd = '/android/chat-workspaces/new-task';
    const prepared = { type: 'ready', environmentId: 'local', cwd, runtimeWorkspaceRoots: [cwd] };
    const rpc = vi.spyOn(client, 'rpc').mockImplementation(async (method) => {
      if (method === 'i-platform/termux/prepareSession') return { installed: false };
      if (method === 'ext/executionEnvironment/prepare') return prepared;
      if (method === 'ext/thread/modelContext') return readDefaultModelContext();
      if (method === 'thread/start') {
        return {
          ...manualPermissions,
          thread: {
            id: 'new-local',
            cwd,
            name: '测试',
            updatedAt: 0,
            parentThreadId: null,
            agentNickname: null,
            agentRole: null,
            canAcceptDirectInput: true,
          },
        };
      }
      if (method === 'turn/start') {
        return { turn: { id: 'new-turn', items: [], itemsView: 'full', status: 'inProgress' } };
      }
      throw new Error(`意外的 RPC：${method}`);
    });
    const target = await client.prepareConversationTarget(null);
    await client.startConversation(
      { model: 'gpt-5.5', modelProvider: 'openai', serviceTier: null },
      target,
    );
    await client.submitConversationTurn({
      threadId: 'new-local',
      input: [{ type: 'text', text: 'pwd' }],
      mode: 'chat',
    });

    const environments = [{ environmentId: 'local', cwd, runtimeWorkspaceRoots: [cwd] }];
    expect(rpc.mock.calls).toEqual([
      ['ext/executionEnvironment/prepare', { type: 'localStandalone' }],
      ['i-platform/termux/prepareSession'],
      ['thread/start', expect.objectContaining({
        cwd, environments, permissions: ':workspace', approvalPolicy: 'on-request', approvalsReviewer: 'user',
      })],
      [
        'ext/executionEnvironment/prepare',
        { type: 'localThread', threadId: 'new-local' },
      ],
      ['ext/thread/modelContext', { threadId: 'new-local' }],
      ['turn/start', expect.objectContaining({ environments })],
    ]);
  });

  it('会话权限通过上游更新，不凭请求回执假定权限已生效', async () => {
    const client = createRootBridgeClient();
    client.replaceState(createInitialMockState().sessions);
    const threadId = 'mock-thread-id';
    const mode = () => client.getSessionSnapshot()?.[threadId]?.permissionMode;
    const rpc = vi.spyOn(client, 'rpc').mockResolvedValue({});
    expect(mode()).toBe('requestApproval');

    await client.setThreadPermissionMode(threadId, 'fullAccess');
    expect(rpc).toHaveBeenCalledExactlyOnceWith('thread/settings/update', {
      threadId, permissions: ':danger-full-access', approvalPolicy: 'never', approvalsReviewer: 'user',
    });
    expect(mode()).toBe('requestApproval');

    routeV2Notification('thread/settings/updated', {
      threadId,
      threadSettings: {
        approvalPolicy: 'never', approvalsReviewer: 'user',
        activePermissionProfile: { id: ':danger-full-access', extends: null },
        sandboxPolicy: { type: 'dangerFullAccess' },
      },
    });
    expect(mode()).toBe('fullAccess');
  });
});

describe('会话执行环境', () => {
  const remote = {
    environmentId: 'ssh:mac',
    displayName: '开发机',
    reconnect: { type: 'manual' as const },
  };
  const remoteWorkspace = {
    cwd: 'file:///Users/demo/project',
    runtimeWorkspaceRoots: ['file:///Users/demo/project'] as [string],
  };
  const protocolRemote = { environmentId: remote.environmentId, ...remoteWorkspace };
  const protocolLocal = {
    environmentId: 'local',
    cwd: '/local/work',
    runtimeWorkspaceRoots: ['/local/work'] as [string],
  };
  const localWorkspaces = {
    prepareLocalExecutionWorkspace: vi.fn(async () => protocolLocal),
    retainLocalExecutionWorkspace: vi.fn(),
  };

  function createApi(thread: Partial<ThreadApi>, environments = createSelections()) {
    // 工作目录来自连接结果，所以由准备阶段补上，而不是从选择里读出来。
    return createConversationUiApi(
      { threadModelContext: readDefaultModelContext, ...thread } as ThreadApi,
      environments,
      async (destination) => {
        const selection = environments.selected(destination);
        return selection ? { ...selection, ...remoteWorkspace } : null;
      },
      vi.fn(),
      localWorkspaces,
    );
  }

  it('当前线程的下一轮显式携带已选择的远端环境', async () => {
    const turnStart = vi.fn(async () => undefined);
    const environments = createSelections();
    environments.select({ type: 'thread', threadId: 'thread-1' }, remote);
    const api = createApi({ turnStart } as unknown as ThreadApi, environments);

    await api.submitConversationTurn({
      threadId: 'thread-1',
      input: [{ type: 'text', text: 'pwd' }],
      mode: 'chat',
    });

    expect(turnStart).toHaveBeenCalledWith({
      threadId: 'thread-1',
      input: [{ type: 'text', text: 'pwd', text_elements: [] }],
      environments: [protocolRemote],
    });
  });

  it('开启计划和退出计划使用同一个模型，继续生成不切换模式', async () => {
    let mode = collaborationMode.mode;
    const threadModelContext = vi.fn(async () => ({ collaborationMode: { ...collaborationMode, mode } }));
    const turnStart = vi.fn(async (params: Parameters<ThreadApi['turnStart']>[0]) => {
      if (params.collaborationMode) mode = params.collaborationMode.mode;
    });
    const api = createApi({ threadModelContext, turnStart } as unknown as ThreadApi);
    const submission = { threadId: 'thread-1', input: [{ type: 'text' as const, text: '任务' }] };
    await api.submitConversationTurn({ ...submission, mode: 'plan' });
    await api.continueConversationTurn('thread-1');
    await api.submitConversationTurn({ ...submission, mode: 'chat' });
    expect(threadModelContext.mock.calls).toEqual([['thread-1'], ['thread-1']]);
    expect(turnStart.mock.calls.map(([params]) => params.collaborationMode)).toEqual([
      { ...collaborationMode, mode: 'plan' }, undefined, collaborationMode,
    ]);
  });

  it('模型切换未完成时不会用旧模型开启计划', async () => {
    const turnStart = vi.fn(async () => undefined);
    const api = createApi({
      turnStart,
      threadModelContext: async () => ({
        collaborationMode,
        next: { type: 'applying', selection: { model: 'gpt-5.5' } },
      }),
    } as unknown as ThreadApi);
    await expect(api.submitConversationTurn({
      threadId: 'thread-1', input: [{ type: 'text', text: '先规划' }], mode: 'plan',
    })).rejects.toThrow('请先完成下一轮模型切换');
    expect(turnStart).not.toHaveBeenCalled();
  });

  it('下一线程从创建开始使用远端环境并保留给后续轮次', async () => {
    const threadStart = vi.fn(async () => ({ thread: { id: 'thread-new' } }));
    const turnStart = vi.fn(async () => undefined);
    const environments = createSelections();
    environments.select({ type: 'nextThread' }, remote);
    const api = createApi({ threadStart, turnStart } as unknown as ThreadApi, environments);

    const target = await api.prepareConversationTarget(null);
    await api.startConversation(
      {
        model: 'gpt-5.5',
        modelProvider: 'openai',
        serviceTier: null,
      },
      target,
    );
    await api.continueConversationTurn('thread-new');

    expect(threadStart).toHaveBeenCalledWith(
      expect.objectContaining({
        environments: [protocolRemote], permissions: ':workspace', approvalPolicy: 'on-request', approvalsReviewer: 'user',
      }),
    );
    expect(turnStart).toHaveBeenCalledWith({
      threadId: 'thread-new',
      input: [],
      environments: [protocolRemote],
    });
  });

  it('本机轮次显式绑定本机，不会关闭全部执行环境', async () => {
    const turnStart = vi.fn(async () => undefined);
    const selections = createSelections();
    selections.clear({ type: 'thread', threadId: 'thread-local' });
    const api = createApi({ turnStart } as unknown as ThreadApi, selections);

    await api.submitConversationTurn({
      threadId: 'thread-local',
      input: [{ type: 'text', text: 'pwd' }],
      mode: 'chat',
    });

    expect(turnStart).toHaveBeenCalledWith({
      threadId: 'thread-local',
      input: [{ type: 'text', text: 'pwd', text_elements: [] }],
      environments: [protocolLocal],
    });
  });

  it.each(['submit', 'continue'] as const)(
    'SSH 切回本机后 %s 不沿用远端环境，再切回 SSH 正常生效',
    async (action) => {
      const turnStart = vi.fn(async () => undefined);
      const selections = createSelections();
      const destination = { type: 'thread', threadId: 'switch-thread' } as const;
      const api = createApi({ turnStart } as unknown as ThreadApi, selections);
      const send = () =>
        action === 'continue'
          ? api.continueConversationTurn(destination.threadId)
          : api.submitConversationTurn({
              threadId: destination.threadId,
              input: [{ type: 'text', text: 'pwd' }],
              mode: 'chat',
            });

      selections.select(destination, remote);
      await send();
      expect(turnStart).toHaveBeenLastCalledWith(
        expect.objectContaining({ environments: [protocolRemote] }),
      );

      selections.clear(destination);
      await send();
      await send();
      for (const call of turnStart.mock.calls.slice(1)) {
        expect(call).toEqual([expect.objectContaining({ environments: [protocolLocal] })]);
      }

      selections.select(destination, remote);
      await send();
      expect(turnStart).toHaveBeenLastCalledWith(
        expect.objectContaining({ environments: [protocolRemote] }),
      );
    },
  );

  it('环境恢复失败时不会启动本机轮次', async () => {
    const turnStart = vi.fn(async () => undefined);
    const environments = createSelections();
    environments.select({ type: 'thread', threadId: 'thread-1' }, remote);
    const failure = new Error('开发机需要重新连接');
    const api = createConversationUiApi(
      { turnStart } as unknown as ThreadApi,
      environments,
      async () => {
        throw failure;
      },
      vi.fn(),
      localWorkspaces,
    );

    await expect(
      api.submitConversationTurn({
        threadId: 'thread-1',
        input: [{ type: 'text', text: 'pwd' }],
        mode: 'chat',
      }),
    ).rejects.toBe(failure);
    expect(turnStart).not.toHaveBeenCalled();
  });
});

describe('待切换环境与排队边界', () => {
  const remote = {
    environmentId: 'ssh:linux',
    displayName: 'Linux',
    reconnect: { type: 'manual' as const },
  };
  const input = [{ type: 'text' as const, text: 'pwd' }];
  function setup(turnStart: () => Promise<void> = vi.fn(async () => undefined)) {
    const selections = createSelections();
    const threadQueueAdd = vi.fn(async () => ({}));
    const turnSteer = vi.fn(async () => ({ turnId: 'turn' }));
    const api = createConversationUiApi(
      { turnStart, threadQueueAdd, turnSteer, threadModelContext: readDefaultModelContext } as unknown as ThreadApi,
      selections,
      async () => {
        const selection = selections.forThread('thread');
        return selection ? { ...selection, cwd: '/work', runtimeWorkspaceRoots: ['/work'] } : null;
      },
      vi.fn(),
      {
        prepareLocalExecutionWorkspace: vi.fn(async () => ({
          environmentId: 'local',
          cwd: '/local/work',
          runtimeWorkspaceRoots: ['/local/work'] as [string],
        })),
        retainLocalExecutionWorkspace: vi.fn(),
      },
    );
    return { selections, api, threadQueueAdd, turnSteer };
  }

  it('无前端记录时发送和继续沿用服务端环境，不写成本机', async () => {
    const start = vi.fn(async () => undefined);
    const { api, selections, turnSteer } = setup(start);
    await api.submitConversationTurn({ threadId: 'thread', input, mode: 'chat' });
    await api.continueConversationTurn('thread');
    expect(start).toHaveBeenCalledTimes(2);
    for (const [params] of start.mock.calls as unknown as [Record<string, unknown>][]) {
      expect(params).not.toHaveProperty('environments');
    }
    expect(selections.threadState('thread')).toEqual({ type: 'unknown' });
    await api.steerConversationTurn({ threadId: 'thread', expectedTurnId: 'turn', input });
    expect(turnSteer).toHaveBeenCalledWith('thread', 'turn', expect.any(Array), expect.any(String));
  });

  it('插队成功回执才添加消息，被拒绝的请求不进消息流', async () => {
    const { api, turnSteer } = setup();
    const session = createInitialMockState().sessions['mock-running-thread-id'];
    const threadId = session.sessionItem.threadId;
    const expectedTurnId = session.turns.at(-1)!.id;
    const ack = Promise.withResolvers<{ turnId: string }>();
    turnSteer.mockReturnValueOnce(ack.promise).mockRejectedValueOnce(new Error('轮次过期'));
    const pending = api.steerConversationTurn({ threadId, expectedTurnId, clientUserMessageId: 'received', input });
    expect(api.steeringMessages.forThread(threadId)).toEqual([]);

    ack.resolve({ turnId: expectedTurnId });
    await pending;
    await expect(api.steerConversationTurn({ threadId, expectedTurnId, clientUserMessageId: 'rejected', input }))
      .rejects.toThrow('轮次过期');
    expect(api.steeringMessages.forThread(threadId)).toMatchObject([
      { turnId: expectedTurnId, item: { type: 'userMessage', clientId: 'received', content: input } },
    ]);
  });

  it('切换后不能将新消息排入旧环境，也不能追加到旧轮次', () => {
    const { selections, api, threadQueueAdd, turnSteer } = setup();
    selections.select({ type: 'thread', threadId: 'thread' }, remote);
    expect(() => api.queueConversationTurn('thread', input)).toThrow();
    expect(() =>
      api.steerConversationTurn({ threadId: 'thread', expectedTurnId: 'turn', input }),
    ).toThrow();
    expect(threadQueueAdd).not.toHaveBeenCalled();
    expect(turnSteer).not.toHaveBeenCalled();
  });

  it('无前端记录的排队请求仍交给服务端，原错误不被环境检查替换', async () => {
    const { api, selections, threadQueueAdd } = setup();
    const failure = new Error('queue unavailable');
    threadQueueAdd.mockRejectedValueOnce(failure);
    await expect(api.queueConversationTurn('thread', input)).rejects.toBe(failure);
    expect(threadQueueAdd).toHaveBeenCalled();
    expect(selections.threadState('thread')).toEqual({ type: 'unknown' });
  });

  it('沿用环境失败不重试成本机，也不创建本机选择记录', async () => {
    const failure = new Error('remote disconnected');
    const start = vi.fn().mockRejectedValue(failure);
    const { api, selections } = setup(start);
    await expect(api.continueConversationTurn('thread')).rejects.toBe(failure);
    expect(start).toHaveBeenCalledTimes(1);
    expect(start.mock.calls[0][0]).not.toHaveProperty('environments');
    expect(selections.threadState('thread')).toEqual({ type: 'unknown' });
  });

  it('普通发送成功后才确认环境，失败时保留待切换', async () => {
    const start = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(undefined);
    const { selections, api } = setup(start);
    selections.select({ type: 'thread', threadId: 'thread' }, remote);
    const submission = { threadId: 'thread', input, mode: 'chat' as const };
    await expect(api.submitConversationTurn(submission)).rejects.toThrow('offline');
    expect(selections.threadState('thread').type).toBe('pending');
    await api.submitConversationTurn(submission);
    expect(selections.threadState('thread').type).toBe('applied');
    selections.clear({ type: 'thread', threadId: 'thread' });
    expect(() => api.queueConversationTurn('thread', input)).toThrow();
  });

  it('发送期间的新选择不能被旧请求的成功响应覆盖', async () => {
    let finish!: () => void;
    const { selections, api } = setup(
      vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      ),
    );
    selections.select({ type: 'thread', threadId: 'thread' }, remote);
    const sending = api.submitConversationTurn({ threadId: 'thread', input, mode: 'chat' });
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    selections.clear({ type: 'thread', threadId: 'thread' });
    finish();
    await sending;
    expect(selections.threadState('thread')).toEqual({ type: 'pending', selection: null });
  });
});
