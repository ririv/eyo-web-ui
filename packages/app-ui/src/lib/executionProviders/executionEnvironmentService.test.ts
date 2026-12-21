import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import type { BridgeClient } from '../appServer';
import type {
  ConnectedExecutionProvider,
  ConnectSshExecutionProviderRequest,
} from '../appServer/api/execution-providers';
import { MOCK_SSH_PROFILE, MockSshStorage } from '../bridge/mock/platform/sshStorage';
import { listConversationEnvironmentChoices } from './executionEnvironmentChoices';
import { testExecutionEnvironmentService } from './sshStorageTestSupport';
import { createSshExecutionEnvironmentResolver } from './sshExecutionEnvironmentResolver';

const profileInput = {
  displayName: '测试主机',
  host: 'host.test',
  port: 22,
  username: 'demo',
  authentication: { type: 'password' as const },
  hostKeyVerification: { type: 'firstUse' as const },
  mode: { type: 'direct' as const },
  connectTimeoutMs: 10_000,
  keepaliveIntervalMs: 30_000,
  keepaliveMax: 3,
};

describe('ExecutionEnvironmentService', () => {
  it('拖动顺序即时发布到设备选择器，重开仍生效，删除与新增不改动剩余顺序', async () => {
    const first = { ...MOCK_SSH_PROFILE, id: 'first' };
    const second = { ...MOCK_SSH_PROFILE, id: 'second' };
    const third = { ...MOCK_SSH_PROFILE, id: 'third' };
    const storage = new MockSshStorage([first, second, third]);
    const order = new Map<string, string>();
    const open = () => testExecutionEnvironmentService({} as BridgeClient, storage, order);
    const service = open();
    await service.listProfiles();
    service.reorderProfiles(['third', 'second', 'first']);
    const choices = listConversationEnvironmentChoices({
      profiles: get(service.profileSnapshot), connectedProviders: [], availableProviders: [],
    });
    expect(choices.map(({ environmentId }) => environmentId)).toEqual([
      'local', 'ssh:third', 'ssh:second', 'ssh:first',
    ]);
    const reopened = open();
    expect(await reopened.listProfiles()).toEqual([third, second, first]);
    await reopened.removeProfile(second.id);
    const added = await reopened.createProfile(profileInput);
    expect(await open().listProfiles()).toEqual([third, first, added]);
  });

  it('审批后的用户名写回已保存配置，不另建配置', async () => {
    const service = testExecutionEnvironmentService({} as BridgeClient);
    const original = await service.createProfile(profileInput);
    const confirmed = await service.confirmProfile({ type: 'saved', profile: original }, ' changed ');
    expect(confirmed.id).toBe(original.id);
    expect(confirmed.username).toBe('changed');
    expect(await service.listProfiles()).toEqual([confirmed]);
  });
  it('工作区解析已保存 SSH 只选择环境，不建立连接；本机显式返回本机选择', async () => {
    const bridge = {
      listConnectedExecutionProviders: () => [],
      listExecutionProviders: vi.fn(),
      connectSshExecutionProvider: vi.fn(),
    } as unknown as BridgeClient;
    const service = testExecutionEnvironmentService(bridge);
    await service.createProfile(profileInput);
    expect(await service.selectionFor('ssh:profile-id')).toEqual({
      environmentId: 'ssh:profile-id',
      displayName: '测试主机',
      reconnect: { type: 'manual' },
    });
    expect(await service.selectionFor(null)).toBeNull();
    expect(bridge.connectSshExecutionProvider).not.toHaveBeenCalled();
    expect(bridge.listExecutionProviders).not.toHaveBeenCalled();
  });

  it('工作区可以选择平台环境，失效的环境不回落到本机', async () => {
    const bridge = {
      listConnectedExecutionProviders: () => [],
      listExecutionProviders: vi.fn(async () => ({
        availability: 'available',
        providers: [{ id: 'termux-provider', environmentId: 'termux', displayName: 'Termux' }],
      })),
    } as unknown as BridgeClient;
    const service = testExecutionEnvironmentService(bridge);
    expect(await service.selectionFor('termux')).toEqual({
      environmentId: 'termux',
      displayName: 'Termux',
      reconnect: { type: 'platformProvider', providerId: 'termux-provider' },
    });
    await expect(service.selectionFor('ssh:removed')).rejects.toThrow('执行环境不可用');
  });

  beforeEach(() => {
    vi.stubGlobal('crypto', { randomUUID: () => 'profile-id' });
  });

  it('已信任且已保存密码的环境重连不打开 SSH 表单', async () => {
    const storage = new MockSshStorage();
    const bridge = {
      verifySshHost: storage.verifyHost.bind(storage),
      connectSshExecutionProvider: storage.connectSaved.bind(storage),
      connectConfiguredSsh: storage.connectConfigured.bind(storage),
      listConnectedExecutionProviders: () => [],
    } as unknown as BridgeClient;
    const service = testExecutionEnvironmentService(bridge, storage);
    const profile = await service.createProfile(profileInput);
    const selection = await service.selectionFor(`ssh:${profile.id}`);
    if (!selection) throw new Error('测试未选择 SSH 环境');
    const approval = { request: vi.fn(async () => ({ type: 'decline' as const })) };
    const resolve = createSshExecutionEnvironmentResolver(service, approval);
    await expect(resolve(selection)).rejects.toThrow();
    expect(approval.request).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      verification: expect.objectContaining({ type: 'confirmFirstUse' }),
      passwordStatus: { type: 'notSaved' },
    }));

    const verification = await service.inspectHost(profile);
    await service.connect(profile, { type: 'password', password: 'fixture-password', remember: true }, verification);
    approval.request.mockClear();
    await expect(resolve(selection)).resolves.toMatchObject({ environmentId: `ssh:${profile.id}` });
    expect(approval.request).not.toHaveBeenCalled();
  });

  it('通过宿主确认首次连接，后续复用已保存的指纹和活动连接', async () => {
    const connected: ConnectedExecutionProvider[] = [];
    const storage = new MockSshStorage();
    const connectSshExecutionProvider = vi.fn(async (request: ConnectSshExecutionProviderRequest) => {
      const provider = await storage.connectSaved(request);
      connected.push(provider);
      return provider;
    });
    const bridge = {
      verifySshHost: storage.verifyHost.bind(storage),
      connectSshExecutionProvider,
      listConnectedExecutionProviders: () => connected,
    } as unknown as BridgeClient;
    const first = testExecutionEnvironmentService(bridge, storage);
    const profile = await first.createProfile(profileInput);

    const firstPlan = await first.inspectHost(profile);
    expect(firstPlan.type).toBe('confirmFirstUse');
    await first.connect(profile, { type: 'password', password: 'secret' }, firstPlan);

    const second = testExecutionEnvironmentService(bridge, storage);
    const trustedPlan = await second.inspectHost(await second.profile(profile.id));
    expect(trustedPlan).toEqual({
      type: 'ready',
      verification: {
        type: 'sha256Fingerprint',
        fingerprint: 'SHA256:V1NFbW9ja1NzaEhvc3RLZXlGaW5nZXJwcmludA',
      },
    });
    expect(second.listConnected()).toHaveLength(1);
    expect(connectSshExecutionProvider).toHaveBeenCalledOnce();
    expect(connectSshExecutionProvider).toHaveBeenCalledWith(expect.objectContaining({
      profileId: profile.id,
      verification: firstPlan,
    }));
  });

  it('仅让网页知道密码状态，忘记密码后不能用旧引用重连', async () => {
    const storage = new MockSshStorage();
    const bridge = {
      verifySshHost: storage.verifyHost.bind(storage),
      connectSshExecutionProvider: storage.connectSaved.bind(storage),
    } as unknown as BridgeClient;
    const service = testExecutionEnvironmentService(bridge, storage);
    const profile = await service.createProfile(profileInput);
    expect(await service.passwordStatus(profile.id)).toEqual({ type: 'notSaved' });
    const verification = await service.inspectHost(profile);
    await service.connect(profile, { type: 'password', password: 'fixture-password', remember: true }, verification);
    expect(await service.passwordStatus(profile.id)).toEqual({ type: 'saved' });
    expect(JSON.stringify(await service.listProfiles())).not.toContain('fixture-password');
    const ready = await service.inspectHost(profile);
    await service.connect(profile, { type: 'savedPassword' }, ready);
    await service.forgetPassword(profile.id);
    expect(await service.passwordStatus(profile.id)).toEqual({ type: 'notSaved' });
    await expect(service.connect(profile, { type: 'savedPassword' }, ready)).rejects.toThrow('没有已保存的 SSH 密码');
  });

  it('宿主报告主机指纹冲突时不发送凭据', async () => {
    const host = { host: 'host.test', port: 22, algorithm: 'ssh-ed25519' };
    const trusted = { ...host, sha256Fingerprint: 'SHA256:first' };
    const observed = { ...host, sha256Fingerprint: 'SHA256:second' };
    const bridge = {
      verifySshHost: vi.fn(async () => ({ type: 'hostKeyChanged', observed, trusted })),
      connectSshExecutionProvider: vi.fn(async () => ({
        id: 'ssh:profile-id',
        displayName: '测试主机',
        environmentId: 'ssh:profile-id',
        shellName: 'sh',
        shellPath: '/bin/sh',
        cwd: '/home/demo',
        executorVersion: 'test',
        reconnect: { type: 'manual' as const },
      })),
      listConnectedExecutionProviders: () => [],
    } as unknown as BridgeClient;
    const service = testExecutionEnvironmentService(bridge);
    const profile = await service.createProfile(profileInput);
    const changed = await service.inspectHost(profile);
    expect(changed).toMatchObject({
      type: 'hostKeyChanged',
      trusted: { sha256Fingerprint: 'SHA256:first' },
      observed: { sha256Fingerprint: 'SHA256:second' },
    });
    await expect(
      service.connect(profile, { type: 'password', password: 'secret' }, changed),
    ).rejects.toThrow('SSH host identity changed');
    expect(bridge.connectSshExecutionProvider).not.toHaveBeenCalled();
  });
});
