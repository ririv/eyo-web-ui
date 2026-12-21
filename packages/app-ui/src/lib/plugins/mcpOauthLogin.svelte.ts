import { SvelteMap } from 'svelte/reactivity';
import type { BridgeClient } from '$lib/appServer';

type OauthBridge = Pick<BridgeClient, 'mcpServerOauthLogin' | 'openPluginAuthorizationWindow'>;

type PendingLogin = { loginId: string | null; authorizationUrl: string };
type Starting = { type: 'starting'; completions: Map<string | null, McpOauthLoginCompleted> };

export type McpOauthLoginState =
  | { type: 'idle' }
  | Starting
  | (PendingLogin & { type: 'presenting' | 'waiting' | 'closed' })
  | (PendingLogin & { type: 'windowFailed'; error: string | null })
  | { type: 'failed'; error: string | null };

export interface McpOauthLoginCompleted {
  name: string;
  loginId?: string | null;
  success: boolean;
  error?: string | null;
}

function createMcpOauthLogin(bridge: OauthBridge) {
  const logins = new SvelteMap<string, McpOauthLoginState>();

  function applyCompletion(name: string, { success, error }: McpOauthLoginCompleted) {
    if (success) logins.delete(name);
    else logins.set(name, { type: 'failed', error: error ?? null });
  }

  async function openWindow(name: string, login: PendingLogin) {
    const presenting = { ...login, type: 'presenting' } as const;
    logins.set(name, presenting);
    try {
      const outcome = await bridge.openPluginAuthorizationWindow(login.authorizationUrl, {
        type: 'mcp', loginId: login.loginId ?? undefined,
      });
      // OAuth 完成和关窗可以任意顺序到达，旧窗口不得覆盖已经确认的结果。
      if (logins.get(name) !== presenting) return;
      logins.set(name, { ...login, type: outcome === 'closed' ? 'closed' : 'waiting' });
    } catch (error) {
      if (logins.get(name) === presenting) {
        logins.set(name, { ...login, type: 'windowFailed', error: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  async function start(name: string) {
    const current = logins.get(name);
    if (current && current.type !== 'failed') return;
    const starting: Starting = { type: 'starting', completions: new Map() };
    logins.set(name, starting);
    try {
      const { authorizationUrl, loginId } = await bridge.mcpServerOauthLogin(name);
      if (logins.get(name) !== starting) return;
      const completed = starting.completions.get(loginId ?? null);
      if (completed) applyCompletion(name, completed);
      else await openWindow(name, { authorizationUrl, loginId: loginId ?? null });
    } catch (error) {
      if (logins.get(name) === starting) {
        logins.set(name, { type: 'failed', error: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  return {
    state(name: string): McpOauthLoginState {
      return logins.get(name) ?? { type: 'idle' };
    },
    start,
    reopen(name: string) {
      const login = logins.get(name);
      if (login?.type === 'waiting' || login?.type === 'closed' || login?.type === 'windowFailed') {
        return openWindow(name, { loginId: login.loginId, authorizationUrl: login.authorizationUrl });
      }
    },
    /** 只结束仍在等待的同一次登录；返回是否由本次登录处理。 */
    finish(completed: McpOauthLoginCompleted) {
      const { name, loginId } = completed;
      const login = logins.get(name);
      if (login?.type === 'starting') {
        // 响应前不知道登录 ID；暂存通知，等响应给出 ID 后再判定归属。
        login.completions.set(loginId ?? null, completed);
        return true;
      }
      if (!login || !('loginId' in login) || login.loginId !== (loginId ?? null)) return false;
      applyCompletion(name, completed);
      return true;
    },
  };
}

const logins = new WeakMap<object, ReturnType<typeof createMcpOauthLogin>>();

export function mcpOauthLoginFor(bridge: OauthBridge) {
  let login = logins.get(bridge);
  if (!login) {
    login = createMcpOauthLogin(bridge);
    logins.set(bridge, login);
  }
  return login;
}

/** 通知路由只持有根客户端；没有发起过登录时无需处理。 */
export function finishMcpOauthLogin(bridge: object, completed: McpOauthLoginCompleted) {
  return logins.get(bridge)?.finish(completed) ?? false;
}
