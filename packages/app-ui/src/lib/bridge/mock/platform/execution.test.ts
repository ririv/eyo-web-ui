import { useMockBridgeTimers } from '../testSetup';
import { describe, expect, it } from 'vitest';
import { MockBridgeImpl } from '..';
import { SSH_STORAGE_METHOD } from '../../../executionProviders/sshStorageApi';
import type { ConnectedExecutionProvider } from '../../../appServer/api/execution-providers';
import { listExecutionEnvironmentChoices } from '../../../executionProviders/executionEnvironmentChoices';
import type { SshConnectionProfile } from '../../../executionProviders/sshConnectionProfile';
import { MOCK_PREVIEW_SSH_SYSTEMS } from './sshStorage';

describe('Mock · 执行环境、手机操控与 SSH', () => {
  it('由 RPC 提供稳定的单个示例配置', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const list = () =>
      bridge.callV2<Array<{ username: string }>>(SSH_STORAGE_METHOD, { type: 'listProfiles' });
    const profiles = await list();
    expect(profiles).toHaveLength(1);
    expect(profiles[0]?.username).toBe('demo');
    expect(await list()).toEqual(profiles);
  });

  it('为连接页提供三个稳定且已连接的 SSH 系统示例', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const seed = () => bridge.callV2<ConnectedExecutionProvider[]>(MOCK_PREVIEW_SSH_SYSTEMS);
    const connectedProviders = await seed();
    expect(await seed()).toEqual(connectedProviders);
    expect(connectedProviders.map(({ platformOs }) => platformOs).sort()).toEqual(['linux', 'macos', 'windows']);
    const profiles = await bridge.callV2<SshConnectionProfile[]>(SSH_STORAGE_METHOD, { type: 'listProfiles' });

    const sshChoices = listExecutionEnvironmentChoices({ profiles, connectedProviders, availableProviders: [] })
      .filter((choice) => choice.profile)
      .map(({ displayName, connected }) => ({ displayName, connected }));
    expect(sshChoices).toEqual([
      { displayName: 'macOS', connected: true },
      { displayName: 'Linux', connected: true },
      { displayName: 'Windows', connected: true },
    ]);
  });

  it('已保存密码演示可忘记及重开，不修改默认 SSH 配置的密码状态', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const storage = (type: 'passwordStatus' | 'forgetPassword', id: string) =>
      bridge.callV2(SSH_STORAGE_METHOD, { type, id });
    const seed = () =>
      bridge.callV2<{ profileId: string }>('i-mock/sshStorage/previewSavedPassword');
    const [demo] = await bridge.callV2<{ id: string }[]>(SSH_STORAGE_METHOD, {
      type: 'listProfiles',
    });
    const preview = await seed();
    expect(preview.profileId).not.toBe(demo.id);
    expect(await storage('passwordStatus', demo.id)).toEqual({ type: 'notSaved' });
    expect(await storage('passwordStatus', preview.profileId)).toEqual({ type: 'saved' });
    await storage('forgetPassword', preview.profileId);
    expect(await storage('passwordStatus', preview.profileId)).toEqual({ type: 'notSaved' });
    const reopened = await seed();
    expect(reopened.profileId).not.toBe(preview.profileId);
    expect(await storage('passwordStatus', reopened.profileId)).toEqual({ type: 'saved' });
    expect(
      await bridge.callV2<Array<{ id: string }>>(SSH_STORAGE_METHOD, {
        type: 'listProfiles',
      }),
    ).toMatchObject([{ id: demo.id }, { id: reopened.profileId }]);
  });

  it('列 SSH 环境目录时返回远端那棵树', async () => {
    const bridge = new MockBridgeImpl(
      () => {},
      () => {},
    );

    const listing = await bridge.callV2<{
      path: string;
      entries: { fileName: string }[];
    }>('ext/fs/readDirectory', { environmentId: 'ssh:demo-profile' });

    // 远端目录和本机目录必须明显不同，否则验证不了环境隔离。
    expect(listing.path).toBe('/Users/demo');
    expect(listing.entries.map((entry) => entry.fileName)).toContain('Proj');
  });

  describe('计时场景', () => {
    useMockBridgeTimers();

    it('本机环境查询和显式绑定使用同一个 Mock 工作目录', async () => {
      const bridge = new MockBridgeImpl(() => {});
      expect(await bridge.callV2('environment/info', { environmentId: 'local' })).toEqual({
        shell: { name: 'sh', path: '/system/bin/sh' },
        cwd: 'file:///sdcard/Folders',
      });
      const target = { environmentId: 'local', cwd: '/sdcard/Folders' };
      const { thread } = await bridge.threadStart({ cwd: target.cwd, environments: [target] });
      expect(thread.environments).toEqual([{ ...target, runtimeWorkspaceRoots: [target.cwd] }]);
    });

    it('手机控制 Mock 仅在收到同一会话的确认后启用对应身份', async () => {
      const bridge = new MockBridgeImpl(() => {});
      const threadId = bridge.getState().view.activeSessionId!;
      const method = 'i-platform/phoneControl/approval';
      const read = () => bridge.callV2('ext/interaction/restore', { threadIds: [threadId] });
      const status = () => bridge.callV2('i-platform/phoneControl/status', {});
      const { requestId } = await bridge.callV2<{ requestId: string }>(
        'i-mock/phoneControl/requestApproval',
        { threadId, source: 'shizuku', scenario: 'shizukuRoot' },
      );
      expect(await status()).toMatchObject({ privilegedSource: 'disabled', authorized: false });
      expect(await read()).toMatchObject({
        hostRequests: [
          {
            kind: 'phoneControlApproval',
            requestId,
            threadId,
            payload: { request: { type: 'shizuku', product: 'shizuku', identity: 'root' } },
          },
        ],
      });
      await expect(
        bridge.callV2(method, {
          type: 'decide',
          threadId: 'other',
          requestId,
          decision: 'accept',
        }),
      ).rejects.toThrow('请求已结束');
      await bridge.callV2(method, { type: 'decide', threadId, requestId, decision: 'accept' });
      expect(await status()).toMatchObject({
        privilegedSource: 'shizuku',
        authorized: true,
        shizuku: { type: 'connected', identity: 'root' },
      });
      expect(await read()).toMatchObject({ hostRequests: [] });
    });

    it.each(['accept', 'decline'] as const)(
      '普通 Shizuku 授权在会话内保持等待，直到 %s',
      async (decision) => {
        const bridge = new MockBridgeImpl(() => {});
        const threadId = bridge.getState().view.activeSessionId!;
        const method = 'i-platform/phoneControl/approval';
        const read = () => bridge.callV2('ext/interaction/restore', { threadIds: [threadId] });
        const status = () => bridge.callV2('i-platform/phoneControl/status', {});
        const { requestId } = await bridge.callV2<{ requestId: string }>(
          'i-mock/phoneControl/requestApproval',
          {
            threadId,
            source: 'shizuku',
            scenario: 'shizukuShell',
          },
        );
        const waiting = {
          hostRequests: [
            {
              kind: 'phoneControlApproval',
              requestId,
              threadId,
              payload: {
                request: { type: 'shizuku', threadId, product: 'shizuku', identity: 'shell' },
              },
            },
          ],
        };
        expect(await read()).toMatchObject(waiting);
        expect(await status()).toMatchObject({ privilegedSource: 'disabled', authorized: false });
        expect(await read()).toMatchObject(waiting);
        await bridge.callV2(method, { type: 'decide', threadId, requestId, decision });
        expect(await read()).toMatchObject({ hostRequests: [] });
        expect(await status()).toMatchObject(
          decision === 'accept'
            ? {
                privilegedSource: 'shizuku',
                authorized: true,
                shizuku: { type: 'connected', identity: 'shell' },
              }
            : {
                privilegedSource: 'disabled',
                authorized: false,
                shizuku: { type: 'permissionRequired', identity: 'shell' },
              },
        );
      },
    );

    it('SSH 连接 Mock 允许重复读取同一个确认，连接后才发布绑定', async () => {
      const bridge = new MockBridgeImpl(() => {});
      const threadId = bridge.getState().view.activeSessionId!;
      const previous = bridge.getState().sessions[threadId];
      const method = 'ext/executionEnvironment/approval';
      const { requestId } = await bridge.callV2<{ requestId: string }>(
        'i-mock/executionEnvironment/requestApproval',
        { threadId, target: 'ssh' },
      );
      const read = (id = threadId) =>
        bridge.callV2('ext/interaction/restore', { threadIds: [id] });
      const snapshot = await read();
      expect(snapshot).toMatchObject({
        hostRequests: [
          {
            kind: 'executionApproval',
            requestId,
            threadId,
            payload: { request: { type: 'connect' } },
          },
        ],
        executionBindings: [],
      });
      expect(await read()).toEqual(snapshot);
      expect(await read('other')).toMatchObject({ hostRequests: [] });
      const answer = {
        type: 'decide',
        threadId,
        requestId,
        decision: {
          type: 'connect',
          username: 'demo',
          authentication: { type: 'password', password: 'mock-password' },
        },
      };
      await bridge.callV2(method, answer);
      expect(await read()).toMatchObject({
        hostRequests: [],
        executionBindings: [
          { threadId, cwd: 'file:///Users/demo', provider: { displayName: 'Demo SSH' } },
        ],
      });
      await expect(bridge.callV2(method, answer)).rejects.toThrow('确认已结束');
      expect(bridge.getState().sessions[threadId].currentTurnId).toBe(previous.currentTurnId);
      expect(bridge.getState().sessions[threadId].agentTurnRunning).toBe(previous.agentTurnRunning);
    });
  });
});
