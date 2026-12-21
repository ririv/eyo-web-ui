import { afterEach, describe, expect, it, vi } from 'vitest';
import { finishMcpOauthLogin, mcpOauthLoginFor } from './mcpOauthLogin.svelte';
import { MockMcp } from '$lib/bridge/mock/settings/mcp';

function bridge() {
  return {
    mcpServerOauthLogin: vi.fn(async (name: string) => ({ authorizationUrl: `https://auth/${name}`, loginId: 'login-1' })),
    openPluginAuthorizationWindow: vi.fn().mockResolvedValue('external'),
  };
}

describe('mcpOauthLogin', () => {
  afterEach(() => vi.useRealTimers());

  it('打开授权页并只按同一次登录完成', async () => {
    const client = bridge();
    const login = mcpOauthLoginFor(client);
    await login.start('github');

    expect(client.openPluginAuthorizationWindow).toHaveBeenCalledWith('https://auth/github', { type: 'mcp', loginId: 'login-1' });
    expect(login.state('github')).toMatchObject({ type: 'waiting', loginId: 'login-1' });
    expect(finishMcpOauthLogin(client, { name: 'github', loginId: 'other', success: true })).toBe(false);
    expect(finishMcpOauthLogin(client, { name: 'github', loginId: 'login-1', success: false, error: 'denied' })).toBe(true);
    expect(login.state('github')).toEqual({ type: 'failed', error: 'denied' });
  });

  it('窗口关闭后能继续同一次登录，不重复向 MCP 请求授权地址', async () => {
    const client = bridge();
    client.openPluginAuthorizationWindow.mockResolvedValue('closed');
    const login = mcpOauthLoginFor(client);

    await login.start('github');
    expect(login.state('github')).toMatchObject({ type: 'closed', loginId: 'login-1' });
    await login.reopen('github');
    expect(client.mcpServerOauthLogin).toHaveBeenCalledTimes(1);
    expect(client.openPluginAuthorizationWindow).toHaveBeenCalledTimes(2);
    expect(client.openPluginAuthorizationWindow).toHaveBeenLastCalledWith('https://auth/github', { type: 'mcp', loginId: 'login-1' });
    expect(finishMcpOauthLogin(client, { name: 'github', loginId: 'login-1', success: true })).toBe(true);
    expect(login.state('github')).toEqual({ type: 'idle' });
  });

  it('同一次授权先成功时，晚到的关窗不会复活等待状态', async () => {
    const client = bridge();
    const closed = Promise.withResolvers<'closed'>();
    client.openPluginAuthorizationWindow.mockReturnValue(closed.promise);
    const login = mcpOauthLoginFor(client);
    const starting = login.start('github');
    await Promise.resolve();
    expect(login.state('github').type).toBe('presenting');

    expect(finishMcpOauthLogin(client, { name: 'github', loginId: 'login-1', success: true })).toBe(true);
    closed.resolve('closed');
    await starting;
    expect(login.state('github')).toEqual({ type: 'idle' });
  });

  it('登录地址到达前缓冲完成通知，只接受与响应相同的 ID', async () => {
    const client = bridge();
    const login = mcpOauthLoginFor(client);
    const starting = login.start('github');
    finishMcpOauthLogin(client, { name: 'github', loginId: 'previous', success: false });
    finishMcpOauthLogin(client, { name: 'github', loginId: 'login-1', success: true });
    await starting;
    expect(client.openPluginAuthorizationWindow).not.toHaveBeenCalled();
    expect(login.state('github')).toEqual({ type: 'idle' });
  });

  it('窗口打开失败时仍能重开同一次授权', async () => {
    const client = bridge();
    client.openPluginAuthorizationWindow.mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce('closed');
    const login = mcpOauthLoginFor(client);
    await login.start('github');
    expect(login.state('github')).toMatchObject({ type: 'windowFailed', loginId: 'login-1' });
    await login.reopen('github');
    expect(login.state('github')).toMatchObject({ type: 'closed', loginId: 'login-1' });
    expect(client.mcpServerOauthLogin).toHaveBeenCalledTimes(1);
  });

  it('没有发起登录时忽略完成通知', () => {
    expect(finishMcpOauthLogin(bridge(), { name: 'github', success: true })).toBe(false);
  });

  it('模拟服务器授权完成后推送通知并变为已登录', async () => {
    vi.useFakeTimers();
    const notify = vi.fn();
    const mcp = new MockMcp(notify);
    mcp.applyMcpConfigEdit({ keyPath: 'mcp_servers.github', value: { url: 'https://api.githubcopilot.com/mcp/', http_headers: {}, enabled: true } });
    const status = async () => (await mcp.mcpServerStatusList({ serverName: 'github' })).data[0]?.authStatus;

    expect(await status()).toBe('notLoggedIn');
    const { loginId } = await mcp.mcpServerOauthLogin('github');
    vi.advanceTimersByTime(1500);
    expect(notify).toHaveBeenCalledWith('mcpServer/oauthLogin/completed', expect.objectContaining({ name: 'github', loginId, success: true }));
    expect(await status()).toBe('oAuth');
  });
});
