import { describe, expect, it, vi } from 'vitest';
import { createThreadExecutionWorkspaceRepository } from '$lib/executionProviders/threadExecutionWorkspaceRepository';
import type { BaseClient } from '../base-client';
import {
  ExecutionEnvironmentUnavailableError,
  createExecutionProvidersApi,
  sshExecutionProviderId,
  type ConnectSshExecutionProviderRequest,
} from './execution-providers';
import { createExecutionEnvironmentSelections } from '../runtime/execution-environments.svelte';
import { createVolatileExecutionEnvironmentSelectionRepository } from '$lib/executionProviders/executionEnvironmentSelectionRepository';

function memoryWorkspaces() {
  const values = new Map<string, string>();
  return createThreadExecutionWorkspaceRepository({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  });
}

const PREPARE = 'ext/executionEnvironment/prepare';
const TERMUX = {
  environmentId: 'local:termux',
  displayName: 'Termux',
  reconnect: { type: 'platformProvider' as const, providerId: 'local:termux' },
};
const SSH = {
  environmentId: 'ssh:mac',
  displayName: '开发机',
  reconnect: { type: 'manual' as const },
};
const next = { type: 'nextThread' } as const;
const destination = { type: 'thread', threadId: 'thread' } as const;
const defaultWorkspace = { type: 'default' };
const pathWorkspace = (path: string) => ({ type: 'path', path });
const ready = (environmentId: string, cwd: string) => ({
  type: 'ready',
  environmentId,
  cwd,
  runtimeWorkspaceRoots: [cwd],
});

function createApi(rpc = vi.fn(), workspaceRepository = memoryWorkspaces(), platform = 'ios') {
  const selections = createExecutionEnvironmentSelections(
    createVolatileExecutionEnvironmentSelectionRepository(),
  );
  const updateSessionEnvironmentConnection = vi.fn();
  return {
    api: createExecutionProvidersApi(
      { rpc, getPlatformOs: () => platform, updateSessionExecutionEnvironment: vi.fn(), updateSessionEnvironmentConnection } as unknown as BaseClient,
      selections,
      workspaceRepository,
    ),
    selections,
    updateSessionEnvironmentConnection,
  };
}

function connectionRequest(environmentId: string): ConnectSshExecutionProviderRequest {
  const verification = { type: 'sha256Fingerprint' as const, fingerprint: 'SHA256:abc' };
  return {
    profileId: environmentId.slice('ssh:'.length),
    profile: {
      displayName: environmentId,
      host: 'mac.local',
      port: 22,
      username: 'agent',
      authentication: { type: 'password' },
      hostKeyVerification: verification,
      mode: { type: 'direct' },
      connectTimeoutMs: 10_000,
      keepaliveIntervalMs: 30_000,
      keepaliveMax: 3,
    },
    authentication: { type: 'password', password: 'secret' },
    verification: { type: 'ready', verification },
  };
}

describe('执行 Provider API', () => {
  it('本机附件只允许发往明确的本机环境，切换时以当前选择为准', () => {
    const { api, selections } = createApi();
    expect(api.usesLocalExecutionEnvironment(next)).toBe(true);
    expect(api.usesLocalExecutionEnvironment(destination)).toBe(false);
    selections.select(next, SSH);
    expect(api.usesLocalExecutionEnvironment(next)).toBe(false);
    selections.clear(destination);
    expect(api.usesLocalExecutionEnvironment(destination)).toBe(true);
    selections.select(destination, SSH);
    expect(api.usesLocalExecutionEnvironment(destination)).toBe(false);
  });

  it('可以准备同机执行器而不选择新会话环境', async () => {
    const rpc = vi.fn().mockResolvedValue(ready(TERMUX.environmentId, '/termux/home'));
    const { api, selections } = createApi(rpc);
    await api.prepareOnDeviceExecutor({
      id: TERMUX.reconnect.providerId,
      environmentId: TERMUX.environmentId,
      displayName: TERMUX.displayName,
    });
    expect(rpc).toHaveBeenCalledExactlyOnceWith(PREPARE, {
      type: 'platformProvider',
      environmentId: TERMUX.environmentId,
      providerId: TERMUX.reconnect.providerId,
      workspace: defaultWorkspace,
    });
    expect(selections.forNextThread()).toBeNull();
  });

  it('只投影宿主已确认的环境绑定，不从网页重新发布绑定', async () => {
    const rpc = vi.fn();
    const workspaces = memoryWorkspaces();
    const { api, selections } = createApi(rpc, workspaces);
    const provider = {
      id: 'ssh:test',
      environmentId: 'ssh:test',
      displayName: 'SSH',
      cwd: 'file:///home/test',
      shellName: 'sh',
      shellPath: '/bin/sh',
      executorVersion: 'test',
      reconnect: { type: 'manual' as const },
    };
    expect(selections.threadState('thread').type).toBe('unknown');
    expect(workspaces.get('thread')).toBeNull();
    api.applyHostExecutionBinding('thread', 'file:///home/test', provider);
    expect(api.listConnectedExecutionProviders()).toEqual([provider]);
    expect(selections.threadState('thread')).toMatchObject({
      type: 'applied',
      selection: { environmentId: 'ssh:test' },
    });
    expect(workspaces.get('thread')).toEqual({
      environmentId: 'ssh:test',
      cwd: '/home/test',
    });
    api.applyHostExecutionBinding('thread', 'file:///app', null);
    expect(rpc).not.toHaveBeenCalled();
    expect(selections.threadState('thread')).toEqual({
      type: 'applied',
      selection: null,
    });
    expect(workspaces.get('thread')).toEqual({ environmentId: 'local', cwd: '/app' });
    rpc.mockResolvedValueOnce(ready('local', '/current/app'));
    await expect(
      api.prepareLocalExecutionWorkspace({ type: 'localThread', threadId: 'thread' }),
    ).resolves.toMatchObject({ cwd: '/current/app' });
    expect(rpc).toHaveBeenCalledWith(PREPARE, { type: 'localThread', threadId: 'thread' });
  });

  it('区分新独立会话、本机显式目录和已有本机会话的目录', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce(ready('local', '/host/chat-workspaces/new-task'))
      .mockResolvedValueOnce(ready('local', '/host/selected'))
      .mockResolvedValueOnce(ready('local', '/host/project'));
    const { api } = createApi(rpc);
    await expect(
      api.prepareLocalExecutionWorkspace({ type: 'newStandalone' }),
    ).resolves.toMatchObject({ cwd: '/host/chat-workspaces/new-task' });
    await expect(
      api.prepareLocalExecutionWorkspace({ type: 'newProject', cwd: '/host/selected' }),
    ).resolves.toMatchObject({ cwd: '/host/selected' });
    await expect(
      api.prepareLocalExecutionWorkspace({ type: 'localThread', threadId: 'existing' }),
    ).resolves.toMatchObject({ cwd: '/host/project' });
    expect(rpc.mock.calls).toEqual([
      [PREPARE, { type: 'localStandalone' }],
      [PREPARE, { type: 'local', workspace: pathWorkspace('/host/selected') }],
      [PREPARE, { type: 'localThread', threadId: 'existing' }],
    ]);
  });

  it('Android 本机新会话检查授权，补连不阻塞发送、不重复连接、不替换工作目录', async () => {
    const connecting = Promise.withResolvers<ReturnType<typeof ready>>();
    const rpc = vi.fn(async (method, target) => {
      if (method === 'i-platform/termux/prepareSession') {
        return { installed: true, permission: { state: 'granted' }, externalApps: { state: 'unverified' } };
      }
      if (target.type === 'platformProvider') return connecting.promise;
      return ready('local', '/project');
    });
    const { api } = createApi(rpc, memoryWorkspaces(), 'android');
    await expect(api.prepareLocalExecutionWorkspace({ type: 'newProject', cwd: '/project' }))
      .resolves.toEqual({ environmentId: 'local', cwd: '/project', runtimeWorkspaceRoots: ['/project'] });
    await api.prepareLocalExecutionWorkspace({ type: 'newStandalone' });
    await api.prepareLocalExecutionWorkspace({ type: 'localThread', threadId: 'existing' });
    expect(rpc.mock.calls).toEqual([
      [PREPARE, { type: 'local', workspace: pathWorkspace('/project') }],
      ['i-platform/termux/prepareSession'],
      [PREPARE, { type: 'platformProvider', providerId: 'local:termux', environmentId: 'local:termux', workspace: defaultWorkspace }],
      [PREPARE, { type: 'localStandalone' }],
      ['i-platform/termux/prepareSession'],
      [PREPARE, { type: 'localThread', threadId: 'existing' }],
    ]);
    connecting.resolve(ready('local:termux', '/home'));
  });

  it('Android 拒绝授权不补连，SSH 新会话不检查 Termux', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce(ready('local', '/local'))
      .mockResolvedValueOnce({ installed: true, permission: { state: 'missing', grant: 'dialog' }, externalApps: { state: 'unverified' } })
      .mockResolvedValueOnce(ready('ssh:mac', '/remote'));
    const { api, selections } = createApi(rpc, memoryWorkspaces(), 'android');
    await expect(api.prepareLocalExecutionWorkspace({ type: 'newStandalone' }))
      .resolves.toEqual({ environmentId: 'local', cwd: '/local', runtimeWorkspaceRoots: ['/local'] });
    selections.select(next, SSH);
    await expect(api.prepareExecutionEnvironment(next)).resolves.toMatchObject({ environmentId: 'ssh:mac' });
    expect(rpc.mock.calls).toEqual([
      [PREPARE, { type: 'localStandalone' }],
      ['i-platform/termux/prepareSession'],
      [PREPARE, { type: 'ssh', environmentId: 'ssh:mac', workspace: defaultWorkspace }],
    ]);
  });

  it('切回本机时不传远端目录，本机不可用就明确失败', async () => {
    const rpc = vi.fn().mockResolvedValue({ type: 'unavailable', reason: '本机不可用' });
    const workspaces = memoryWorkspaces();
    workspaces.set('thread', { environmentId: 'ssh:mac', cwd: '/remote/project' });
    const { api } = createApi(rpc, workspaces);
    await expect(
      api.prepareLocalExecutionWorkspace({ type: 'switchToLocal', threadId: 'thread' }),
    ).rejects.toThrow('本机不可用');
    expect(rpc.mock.calls).toEqual([[PREPARE, { type: 'local', workspace: defaultWorkspace }]]);
  });

  it('宿主要求 SSH 凭据时才打开确认，取消不清除用户选择', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ type: 'needsSshCredentials' });
    const { api, selections } = createApi(rpc);
    selections.select(destination, SSH);
    const reconnect = vi.fn(async () => {
      throw new Error('用户取消');
    });
    api.setManualExecutionEnvironmentResolver(reconnect);

    await expect(api.prepareExecutionEnvironment(destination)).rejects.toThrow('用户取消');
    expect(reconnect).toHaveBeenCalledExactlyOnceWith(SSH);
    expect(api.selectedExecutionEnvironment(destination)).toEqual(SSH);
    expect(rpc).toHaveBeenCalledOnce();
  });

  it('已有会话连接外部环境时记录连接中，成功清空、失败保留原因', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce(ready(TERMUX.environmentId, '/home/project'))
      .mockResolvedValueOnce({ type: 'unavailable', reason: '设备已离线' });
    const { api, selections, updateSessionEnvironmentConnection } = createApi(rpc);
    selections.select(destination, TERMUX);

    await api.prepareExecutionEnvironment(destination);
    expect(updateSessionEnvironmentConnection.mock.calls).toEqual([
      ['thread', { state: 'connecting', environmentId: 'local:termux', name: 'Termux' }],
      ['thread', null],
    ]);

    updateSessionEnvironmentConnection.mockClear();
    await expect(api.prepareExecutionEnvironment(destination)).rejects.toThrow('设备已离线');
    expect(updateSessionEnvironmentConnection.mock.calls).toEqual([
      ['thread', { state: 'connecting', environmentId: 'local:termux', name: 'Termux' }],
      ['thread', { state: 'failed', environmentId: 'local:termux', name: 'Termux', error: expect.stringContaining('设备已离线') }],
    ]);
  });

  it('手动重连失败只写回会话状态；会话已不用外部环境时清掉残留状态', async () => {
    const rpc = vi.fn().mockResolvedValue({ type: 'unavailable', reason: '设备已离线' });
    const { api, selections, updateSessionEnvironmentConnection } = createApi(rpc);
    selections.select(destination, TERMUX);

    await expect(api.reconnectThreadExecutionEnvironment('thread')).resolves.toBeUndefined();
    expect(updateSessionEnvironmentConnection).toHaveBeenLastCalledWith('thread', expect.objectContaining({ state: 'failed' }));

    updateSessionEnvironmentConnection.mockClear();
    await api.reconnectThreadExecutionEnvironment('other-thread');
    expect(updateSessionEnvironmentConnection.mock.calls).toEqual([['other-thread', null]]);
    expect(rpc).toHaveBeenCalledOnce();
  });

  it('新会话没有会话状态可写，不记录连接状态', async () => {
    const rpc = vi.fn().mockResolvedValue(ready(TERMUX.environmentId, '/home/project'));
    const { api, selections, updateSessionEnvironmentConnection } = createApi(rpc);
    selections.select(next, TERMUX);
    await api.prepareExecutionEnvironment(next);
    expect(updateSessionEnvironmentConnection).not.toHaveBeenCalled();
  });

  it('通信错误不弹出凭据窗口，也不重复调用', async () => {
    const rpc = vi.fn().mockRejectedValue(new Error('bridge disconnected'));
    const { api, selections } = createApi(rpc);
    selections.select(next, SSH);
    const reconnect = vi.fn();
    api.setManualExecutionEnvironmentResolver(reconnect);
    await expect(api.prepareExecutionEnvironment(next)).rejects.toThrow('bridge disconnected');
    expect(reconnect).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledOnce();
  });

  it('发送保留已保存的目录，浏览失败不改掉选中的环境和目录', async () => {
    const rpc = vi.fn().mockResolvedValue(ready(TERMUX.environmentId, '/home/project'));
    const repository = memoryWorkspaces();
    const { api, selections } = createApi(rpc, repository);
    selections.select(next, TERMUX);
    const binding = await api.prepareExecutionEnvironment(next, '/home/project');
    if (!binding) throw new Error('测试环境未准备好');
    selections.bindNextThread('thread', binding);
    api.retainThreadExecutionWorkspace('thread', binding);

    const restarted = createApi(rpc, repository);
    restarted.selections.select(destination, TERMUX);
    await expect(restarted.api.prepareExecutionEnvironment(destination)).resolves.toEqual(binding);
    rpc.mockResolvedValueOnce({
      type: 'directoryUnavailable',
      path: '/home/project',
      reason: '目录已删除',
    });
    await expect(
      restarted.api.browseExternalWorkingDirectory(TERMUX, '/home/project'),
    ).rejects.toThrow(
      '目录已删除',
    );
    expect(repository.get('thread')).toEqual({
      environmentId: TERMUX.environmentId,
      cwd: '/home/project',
    });
    expect(rpc.mock.calls).toEqual(
      [
        pathWorkspace('/home/project'),
        pathWorkspace('/home/project'),
        { type: 'browse', path: '/home/project' },
      ].map((workspace) => [
        PREPARE,
        {
          type: 'platformProvider',
          environmentId: TERMUX.environmentId,
          providerId: TERMUX.reconnect.providerId,
          workspace,
        },
      ]),
    );
    api.selectLocalExecutionEnvironment(destination);
    await expect(api.prepareExecutionEnvironment(destination)).resolves.toBeNull();
    expect(repository.get('thread')).toBeNull();
  });

  it('通过宿主接口取得完整 SSH 主机验证计划，不发送用户凭据', async () => {
    const rpc = vi.fn().mockResolvedValue({
      type: 'confirmFirstUse',
      observed: {
        host: 'mac.local',
        port: 22,
        algorithm: 'ssh-ed25519',
        sha256Fingerprint: 'SHA256:abc',
      },
    });
    const { api } = createApi(rpc);
    const request = {
      host: 'mac.local',
      port: 22,
      connectTimeoutMs: 10_000,
      hostKeyVerification: { type: 'firstUse' as const },
    };

    await expect(api.verifySshHost(request)).resolves.toMatchObject({ type: 'confirmFirstUse' });
    expect(rpc).toHaveBeenCalledWith('ext/ssh/verifyHost', request);
  });

  it('一次调用向 Rust 提交已保存的 SSH 配置和用户确认，不改变环境选择', async () => {
    const rpc = vi.fn(async () => ({ environmentId: 'ssh:test', reconnect: { type: 'manual' } }));
    const { api } = createApi(rpc);
    const request = connectionRequest('ssh:test');
    request.profile.mode = {
      type: 'codexExecServer',
      remoteCommand: 'codex exec-server --listen stdio',
    };

    await api.connectSshExecutionProvider(request);

    expect(rpc.mock.calls).toEqual([['ext/ssh/connect', request]]);
    expect(api.selectedExecutionEnvironment({ type: 'nextThread' })).toBeNull();
  });

  it('发现只读候选，使用时交给宿主连接明确选中的平台环境', async () => {
    const candidate = {
      id: 'local:termux',
      displayName: 'Termux',
      environmentId: 'local:termux',
    };
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ availability: 'available', providers: [candidate] })
      .mockResolvedValueOnce(ready(candidate.environmentId, '/data/data/com.termux/files/home'));
    const { api } = createApi(rpc);
    await expect(api.listExecutionProviders()).resolves.toEqual({
      availability: 'available',
      providers: [candidate],
    });
    api.selectExecutionEnvironment(next, TERMUX);
    expect(rpc).toHaveBeenCalledExactlyOnceWith('ext/executionEnvironment/platformProviders');
    await expect(api.prepareExecutionEnvironment(next)).resolves.toMatchObject({
      ...TERMUX,
      cwd: '/data/data/com.termux/files/home',
    });
    expect(rpc).toHaveBeenLastCalledWith(PREPARE, {
      type: 'platformProvider',
      environmentId: candidate.environmentId,
      providerId: candidate.id,
      workspace: defaultWorkspace,
    });
  });

  it('浏览远端目录使用宿主准备时返回的列表，不再读第二次目录', async () => {
    const listing = { path: '/home/projects', parent: '/home', entries: [] };
    const rpc = vi.fn().mockResolvedValue({
      type: 'directory',
      environmentId: TERMUX.environmentId,
      listing,
    });
    const { api } = createApi(rpc);
    await expect(api.browseExternalWorkingDirectory(TERMUX, listing.path)).resolves.toEqual(
      listing,
    );
    expect(rpc).toHaveBeenCalledExactlyOnceWith(PREPARE, {
      type: 'platformProvider',
      environmentId: TERMUX.environmentId,
      providerId: TERMUX.reconnect.providerId,
      workspace: { type: 'browse', path: listing.path },
    });
  });

  it('配置 ID 生成稳定内部环境 id', () => {
    expect(sshExecutionProviderId('profile id')).toBe('ssh:profile%20id');
  });

  it('把连接成功的 SSH 环境显式选择给目标线程', () => {
    const { api, selections } = createApi();

    api.selectExecutionProvider(
      { type: 'thread', threadId: 'thread-1' },
      {
        id: 'ssh:mac',
        displayName: '开发机',
        environmentId: 'ssh:mac',
        shellName: 'zsh',
        shellPath: '/bin/zsh',
        cwd: 'file:///Users/demo/project',
        platformOs: 'macos',
        executorVersion: '1.0.0',
        reconnect: { type: 'manual' },
      },
    );

    // 只记录选择意图，cwd 属于这一次连接，不跟着选择存下来。
    expect(selections.forThread('thread-1')).toEqual({
      environmentId: 'ssh:mac',
      displayName: '开发机',
      reconnect: { type: 'manual' },
    });
  });

  it('同时记录多个已连接 SSH 环境', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ environmentId: 'ssh:one', reconnect: { type: 'manual' } })
      .mockResolvedValueOnce({ environmentId: 'ssh:two', reconnect: { type: 'manual' } });
    const { api } = createApi(rpc);

    await api.connectSshExecutionProvider(connectionRequest('ssh:one'));
    await api.connectSshExecutionProvider(connectionRequest('ssh:two'));

    expect(api.listConnectedExecutionProviders()).toEqual([
      { environmentId: 'ssh:one', reconnect: { type: 'manual' } },
      { environmentId: 'ssh:two', reconnect: { type: 'manual' } },
    ]);
  });

  it('宿主无法准备目标目录时不沿用其它环境', async () => {
    const rpc = vi.fn().mockResolvedValue({
      type: 'unavailable',
      reason: '执行环境未返回工作目录',
    });
    const { api, selections } = createApi(rpc);
    selections.select(next, TERMUX);
    await expect(api.prepareExecutionEnvironment(next)).rejects.toThrow('执行环境未返回工作目录');
    expect(rpc).toHaveBeenCalledOnce();
  });

  it('选择未连接的环境不需要先连上去', () => {
    const rpc = vi.fn();
    const { api, selections } = createApi(rpc);

    api.selectExecutionEnvironment(
      { type: 'nextThread' },
      { environmentId: 'ssh:mac', displayName: '开发机', reconnect: { type: 'manual' } },
    );

    expect(selections.forNextThread()).toEqual({
      environmentId: 'ssh:mac',
      displayName: '开发机',
      reconnect: { type: 'manual' },
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('SSH 连接后用同一个目标复查，使用宿主校验返回的目录', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ type: 'needsSshCredentials' })
      .mockResolvedValueOnce(ready(SSH.environmentId, '/verified/project'));
    const { api, selections } = createApi(rpc);
    const resolve = vi.fn().mockResolvedValue({ ...SSH, cwd: '/not-verified' });
    api.setManualExecutionEnvironmentResolver(resolve);
    selections.select(next, SSH);

    await expect(api.prepareExecutionEnvironment(next, '/chosen/project')).resolves.toEqual({
      ...SSH,
      cwd: '/verified/project',
      runtimeWorkspaceRoots: ['/verified/project'],
    });
    expect(resolve).toHaveBeenCalledExactlyOnceWith(SSH);
    expect(rpc.mock.calls).toEqual(
      Array(2).fill([
        PREPARE,
        {
          type: 'ssh',
          environmentId: SSH.environmentId,
          workspace: pathWorkspace('/chosen/project'),
        },
      ]),
    );
  });

  it('复查失败不会重复弹出 SSH 凭据窗口', async () => {
    const rpc = vi.fn().mockResolvedValue({ type: 'needsSshCredentials' });
    const { api, selections } = createApi(rpc);
    const resolve = vi.fn().mockResolvedValue({ ...SSH });
    api.setManualExecutionEnvironmentResolver(resolve);
    selections.select(next, SSH);
    await expect(api.prepareExecutionEnvironment(next)).rejects.toBeInstanceOf(
      ExecutionEnvironmentUnavailableError,
    );
    expect(resolve).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('可以为下一会话显式切回本机环境', () => {
    const { api, selections } = createApi();
    const provider = {
      id: 'ssh:mac',
      displayName: '开发机',
      environmentId: 'ssh:mac',
      shellName: 'zsh',
      shellPath: '/bin/zsh',
      cwd: '/Users/demo/project',
      executorVersion: '1.0.0',
      reconnect: { type: 'manual' as const },
    };

    api.selectExecutionProvider({ type: 'nextThread' }, provider);
    api.selectLocalExecutionEnvironment({ type: 'nextThread' });

    expect(selections.forNextThread()).toBeNull();
    expect(api.selectedExecutionEnvironment({ type: 'nextThread' })).toBeNull();
  });

  it('平台返回不同环境时不发送，也不回落本机', async () => {
    const rpc = vi.fn().mockResolvedValue(ready('local', '/local'));
    const { api, selections } = createApi(rpc);
    selections.select(destination, TERMUX);
    await expect(api.prepareExecutionEnvironment(destination)).rejects.toThrow('不同的执行环境');
    expect(rpc).toHaveBeenCalledOnce();
  });

  it('没有注册连接方式时不会隐式回落本机', async () => {
    const { api, selections } = createApi(
      vi.fn().mockResolvedValue({ type: 'needsSshCredentials' }),
    );
    selections.select(destination, SSH);

    // 断言错误类型而不是文案：文案会随界面语言变化。
    await expect(api.prepareExecutionEnvironment(destination)).rejects.toBeInstanceOf(
      ExecutionEnvironmentUnavailableError,
    );
  });
});
