import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BridgeClient } from '$lib/appServer';
import { MockSshStorage } from '$lib/bridge/mock/platform/sshStorage';
import * as developmentFeatures from '$lib/developmentFeatures';
import { testExecutionEnvironmentService } from '$lib/executionProviders/sshStorageTestSupport';
import { SshConnectionEditor } from './sshConnectionEditor.svelte';

describe('SshConnectionEditor', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('未启用远端 Codex 时保留配置但不能测试，直到用户明确改用直接 SSH', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'profile-id' });
    const enabled = vi.spyOn(developmentFeatures, 'isFeatureEnabled')
      .mockImplementation((feature) => feature === developmentFeatures.BuildFeature.RemoteCodexSsh);
    const verifySshHost = vi.fn();
    const editor = createEditor(createBridge({ verifySshHost }));
    editor.host = 'mac.local';
    editor.username = 'demo';
    editor.password = 'secret';
    editor.setExecutionMode('codexExecServer');
    await editor.saveProfile();

    enabled.mockReturnValue(false);
    editor.loadProfile(editor.profiles[0]);
    editor.password = 'secret';
    expect(editor.executionMode).toBe('codexExecServer');
    expect(editor.canTestConnection).toBe(false);
    await editor.testConnection();
    expect(verifySshHost).not.toHaveBeenCalled();

    editor.setExecutionMode('direct');
    await editor.saveProfile();
    expect(editor.profiles[0].mode).toEqual({ type: 'direct' });
    expect(editor.canTestConnection).toBe(true);
  });

  it('持久化 SSH 远程桌面端口，并能显式关闭自动连接', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'profile-id' });
    const storage = new MockSshStorage();
    const editor = createEditor(createBridge(), storage);
    editor.host = 'linux.local';
    editor.username = 'demo';
    editor.setAutoRemoteDesktop(true);
    expect(editor.remoteDesktop).toEqual({ type: 'enabled', port: '5900', macScreenSharingAuth: 'reuseSshPassword' });
    editor.setReuseSshPasswordForMac(false);
    editor.setRemoteDesktopPort('65536');
    expect(editor.profileCanSave).toBe(false);
    editor.setRemoteDesktopPort('5901');
    await editor.saveProfile();
    const restored = createEditor(createBridge(), storage);
    await vi.waitFor(() => expect(restored.profiles).toHaveLength(1));
    restored.loadProfile(restored.profiles[0]);
    expect(restored.remoteDesktop).toEqual({ type: 'enabled', port: '5901', macScreenSharingAuth: 'prompt' });
    restored.setAutoRemoteDesktop(false);
    await restored.saveProfile();
    expect(restored.profiles[0].remoteDesktopPort).toBeUndefined();
    expect(restored.profiles[0].macScreenSharingAuth).toBe('prompt');

    restored.createProfile();
    expect(restored.remoteDesktop).toEqual({ type: 'disabled', macScreenSharingAuth: 'reuseSshPassword' });
  });

  it('保存配置与连接测试保持为两个独立操作', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'profile-id' });
    const verifySshHost = vi.fn(async () => ({
      type: 'confirmFirstUse' as const,
      observed: {
        host: 'mac.local',
        port: 22,
        algorithm: 'ssh-ed25519',
        sha256Fingerprint: 'SHA256:host',
      },
    }));
    const connectSshExecutionProvider = vi.fn(async () => ({
      id: 'ssh:profile-id',
      displayName: '我的 Mac',
      environmentId: 'ssh:profile-id',
      shellName: 'zsh',
      shellPath: '/bin/zsh',
      cwd: 'file:///Users/demo',
      executorVersion: '1.0.0',
      reconnect: { type: 'manual' as const },
    }));
    const editor = createEditor(
      createBridge({ verifySshHost, connectSshExecutionProvider }),
    );

    editor.displayName = '我的 Mac';
    editor.host = 'mac.local';
    editor.username = 'demo';
    editor.password = 'secret';
    editor.resetConnectionState();
    await editor.saveProfile();

    expect(editor.connectionState).toEqual({ type: 'saved' });
    expect(editor.canTestConnection).toBe(true);
    expect(verifySshHost).not.toHaveBeenCalled();
    expect(connectSshExecutionProvider).not.toHaveBeenCalled();

    await editor.testConnection();

    expect(editor.connectionState.type).toBe('awaitingHostConfirmation');
    expect(verifySshHost).toHaveBeenCalledOnce();
    expect(connectSshExecutionProvider).not.toHaveBeenCalled();

    await editor.confirmObservedHost();

    expect(editor.connectionState.type).toBe('connected');
    expect(connectSshExecutionProvider).toHaveBeenCalledOnce();
    expect(editor.connectedProviders).toHaveLength(1);
    expect(editor.password).toBe('');
  });

  it('重新打开已保存配置时不恢复凭据或活动连接', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'profile-id' });
    const storage = new MockSshStorage();
    const first = createEditor(createBridge(), storage);
    first.displayName = '我的 Mac';
    first.host = 'mac.local';
    first.username = 'demo';
    first.password = 'secret';
    first.resetConnectionState();
    await first.saveProfile();

    const restored = createEditor(createBridge(), storage);

    await vi.waitFor(() => expect(restored.profiles).toHaveLength(1));
    expect(restored.editingProfileId).toBeNull();
    expect(restored.password).toBe('');
    expect(restored.connectedProviders).toEqual([]);
    expect(restored.canTestConnection).toBe(false);
  });

  it('未填写名称时使用 SSH 目标标识连接', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'profile-id' });
    const connectSshExecutionProvider = vi.fn(async () => ({
      id: 'ssh:profile-id',
      displayName: 'demo@mac.local:22',
      environmentId: 'ssh:profile-id',
      shellName: 'zsh',
      shellPath: '/bin/zsh',
      cwd: 'file:///Users/demo',
      executorVersion: '1.0.0',
      reconnect: { type: 'manual' as const },
    }));
    const editor = createEditor(
      createBridge({
        verifySshHost: vi.fn(async () => ({
          type: 'ready' as const,
          verification: { type: 'sha256Fingerprint' as const, fingerprint: 'SHA256:host' },
        })),
        connectSshExecutionProvider,
      }),
    );

    editor.host = 'mac.local';
    editor.username = 'demo';
    editor.password = 'secret';
    editor.verificationMethod = 'sha256Fingerprint';
    editor.fingerprint = 'SHA256:host';
    editor.resetConnectionState();

    expect(editor.profileCanSave).toBe(true);
    await editor.saveProfile();
    await editor.testConnection();

    expect(editor.profiles[0].displayName).toBeUndefined();
    expect(connectSshExecutionProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        profileId: 'profile-id',
        profile: expect.objectContaining({ host: 'mac.local', username: 'demo' }),
      }),
    );
  });

  it('删除新会话记住的配置后回落到本机', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'profile-id' });
    const selectLocalExecutionEnvironment = vi.fn();
    const editor = createEditor(
      createBridge({
        selectLocalExecutionEnvironment,
        selectedExecutionEnvironment: () => ({
          environmentId: 'ssh:profile-id',
          displayName: '测试连接',
          reconnect: { type: 'manual' },
        }),
      }),
      );

    editor.host = 'mac.local';
    editor.username = 'demo';
    editor.resetConnectionState();
    await editor.saveProfile();

    await editor.removeProfile(editor.profiles[0]);

    // 不回落的话，下一个会话会连向一个已经不存在的 profile。
    expect(selectLocalExecutionEnvironment).toHaveBeenCalledWith({ type: 'nextThread' });
    expect(editor.profiles).toHaveLength(0);
    expect(editor.sshFormOpen).toBe(false);
  });

  it('编辑器与列表互斥，编辑中不存在列表选中态', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'profile-id' });
    const editor = createEditor(createBridge());

    editor.host = 'mac.local';
    editor.username = 'demo';
    editor.resetConnectionState();
    await editor.saveProfile();

    editor.loadProfile(editor.profiles[0]);
    expect(editor.view).toEqual({ type: 'editor', profileId: 'profile-id' });

    // view 是和值：进入编辑器后，「列表」这个视图就不存在了，列表里的选中行
    // 自然也无从渲染。这正是「编辑 A 的同时选中 B」无法发生的原因。
    expect(editor.view.type === 'list').toBe(false);

    editor.closeEditor();
    expect(editor.view).toEqual({ type: 'list' });
    // 凭据是页面内存态，离开编辑器即丢弃。
    expect(editor.password).toBe('');
  });
});

function createBridge(overrides: Partial<BridgeClient> = {}): BridgeClient {
  return {
    getPlatformOs: () => 'android',
    listConnectedExecutionProviders: () => [],
    listExecutionProviders: async () => ({ availability: 'available', providers: [] }),
    selectedExecutionEnvironment: () => null,
    selectExecutionProvider: () => {},
    selectExecutionEnvironment: () => {},
    selectLocalExecutionEnvironment: () => {},
    ...overrides,
  } as unknown as BridgeClient;
}

function createEditor(bridge: BridgeClient, storage?: MockSshStorage) {
  return new SshConnectionEditor(bridge, testExecutionEnvironmentService(bridge, storage));
}
