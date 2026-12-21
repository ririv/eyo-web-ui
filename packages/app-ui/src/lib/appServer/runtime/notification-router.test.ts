import { afterEach, describe, expect, it, vi } from 'vitest';
import { type SessionSnapshot } from '$lib/types';
import { createSessionState } from '$lib/stores/sessionState';
import { openAiCredentialsFor } from '$lib/settings/openAiCredentials.svelte';
import { chatGptLoginFor } from '../api/chatGptLogin.svelte';
import type { OpenAiCredentialStatus } from '$lib/settings/chatAccess';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import { setRootClient, type BridgeRuntimeClient } from './root-client';
import {
  flushBufferedV2Notifications,
  resetBufferedV2NotificationsForTests,
  routeV2Notification,
  runWhenRootClientReady,
} from './notification-router';

function emptyState(): SessionSnapshot {
  return {};
}

describe('v2 初始化通知缓冲', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setRootClient(null);
    resetBufferedV2NotificationsForTests();
  });

  it('账号通知无需等会话初始化，不发布 SessionSnapshot，也不会清掉另一条登录', async () => {
    const bridge = {
      sessionSnapshot: null,
      getSessionSnapshot: () => null,
      notify: vi.fn(),
      providerModelCatalog: vi.fn(),
      openAiCredentialStatus: vi.fn<() => Promise<OpenAiCredentialStatus>>()
        .mockResolvedValueOnce({ type: 'required' })
        .mockResolvedValue({ type: 'apiKey' }),
    };
    setRootClient(bridge as unknown as BridgeRuntimeClient);
    const credentials = openAiCredentialsFor(bridge);
    const login = chatGptLoginFor(bridge);
    const showError = vi.spyOn(sharedMessageStore, 'error').mockReturnValue(1);
    const flow = { type: 'browser', loginId: 'current', authUrl: 'https://example.invalid/authorize' } as const;
    await credentials.ensureLoaded();
    await login.start(async () => flow, (response) => response);
    routeV2Notification('account/updated', { authMode: 'apiKey' });
    routeV2Notification('account/login/completed', { loginId: 'other', success: false });
    await credentials.ensureLoaded();
    expect(credentials.status).toEqual({ type: 'apiKey' });
    expect(login.flow).toEqual(flow);
    expect(showError).not.toHaveBeenCalled();
    routeV2Notification('account/login/completed', { loginId: 'current', success: false });
    expect(login.flow.type).toBe('idle');
    expect(showError).toHaveBeenCalledTimes(1);
    expect(bridge.openAiCredentialStatus).toHaveBeenCalledTimes(2);
    expect(bridge.notify).not.toHaveBeenCalled();
  });

  it('服务端请求处理也等待首份 SessionSnapshot', () => {
    let state: SessionSnapshot | null = null;
    const effect = vi.fn();
    setRootClient({
      sessionSnapshot: null,
      getSessionSnapshot: () => state,
    } as unknown as BridgeRuntimeClient);

    runWhenRootClientReady(effect);
    expect(effect).not.toHaveBeenCalled();

    state = emptyState();
    flushBufferedV2Notifications();
    expect(effect).toHaveBeenCalledTimes(1);
  });

  it('根客户端就绪后按序重放后台会话通知，不改当前会话', () => {
    const session = (threadId: string) => createSessionState({
      threadId, title: threadId, lastModified: '', parentThreadId: null,
      agentNickname: null, agentRole: null, canAcceptDirectInput: true,
    });
    const current = session('current');
    const background = session('background');
    let state: SessionSnapshot | null = null;
    const notify = vi.fn((next: SessionSnapshot) => { state = next; });

    routeV2Notification('mcpServer/startupStatus/updated', {
      threadId: 'background', name: 'sample', status: 'starting',
    });
    setRootClient({
      navigation: { activeThreadId: 'current' }, getSessionSnapshot: () => state, notify,
    } as unknown as BridgeRuntimeClient);
    routeV2Notification('mcpServer/startupStatus/updated', {
      threadId: 'background', name: 'sample', status: 'ready',
    });
    flushBufferedV2Notifications();
    expect(notify).not.toHaveBeenCalled();

    state = { current, background };
    flushBufferedV2Notifications();
    expect(notify.mock.calls.map(([next]) => next.background.mcpStartupStatus?.sample))
      .toEqual([{ state: 'starting' }, { state: 'ready' }]);
    expect(notify.mock.calls.every(([next]) => next.current === current)).toBe(true);
  });

  it('账户额度推送不发布客户端快照，初始化期间收到也不会重放', () => {
    let state: SessionSnapshot | null = null;
    const notify = vi.fn();
    setRootClient({ getSessionSnapshot: () => state, notify } as unknown as BridgeRuntimeClient);
    const params = { rateLimits: { primary: { usedPercent: 32 } } };
    routeV2Notification('account/rateLimits/updated', params);
    state = emptyState();
    flushBufferedV2Notifications();
    routeV2Notification('account/rateLimits/updated', params);
    expect(notify).not.toHaveBeenCalled();
  });

  it('前台信号由已就绪的会话客户端处理，不重新启动桥接', () => {
    let state: SessionSnapshot | null = null;
    const bootstrap = vi.fn();
    const reconcileOnForeground = vi.fn(async () => {});
    setRootClient({
      getSessionSnapshot: () => state,
      bootstrap,
      reconcileOnForeground,
    } as unknown as BridgeRuntimeClient);

    routeV2Notification('host/appServerResumed', {});
    expect(reconcileOnForeground).not.toHaveBeenCalled();

    state = emptyState();
    flushBufferedV2Notifications();
    expect(reconcileOnForeground).toHaveBeenCalledOnce();
    expect(bootstrap).not.toHaveBeenCalled();
  });
});
