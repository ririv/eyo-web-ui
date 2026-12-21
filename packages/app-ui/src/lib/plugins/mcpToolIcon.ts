import type { McpToolIconScope, McpToolIconServer } from '@ririv/agent-ui';
import type { AppServerListMcpServerStatusParams, AppServerListMcpServerStatusResponse } from '@ririv/codex-api';
import type { ThemeScheme } from '@ririv/theme-runtime';
import { loadMcpServerIcon } from './mcpServerIcon';

export function createMcpToolIconLoader(
  listStatus: (params: AppServerListMcpServerStatusParams) => Promise<AppServerListMcpServerStatusResponse>,
) {
  const conversations = new WeakMap<McpToolIconScope, Map<string, Promise<string | null>>>();

  return (scope: McpToolIconScope, server: McpToolIconServer, scheme: ThemeScheme) => {
    let icons = conversations.get(scope);
    if (!icons) {
      icons = new Map();
      conversations.set(scope, icons);
    }
    const cache = icons;
    const key = JSON.stringify([server.name, server.environmentId, scheme]);
    const existing = cache.get(key);
    if (existing) return existing;

    const pending = listStatus({
      threadId: scope.threadId,
      serverName: server.name,
      environmentId: server.environmentId,
      detail: 'toolsAndAuthOnly',
    }).then(({ data }) => {
      // 同名服务可注册在不同环境；没有精确匹配就保持通用图标。
      const status = data.find((status) => status.name === server.name
        && (status.environmentId ?? null) === server.environmentId);
      return status ? loadMcpServerIcon(status, scheme, new AbortController().signal) : null;
    }).catch(() => null).then((url) => {
      // 尚未初始化的服务不能把「没图标」缓存到整个会话。
      if (!url) cache.delete(key);
      return url;
    });
    cache.set(key, pending);
    return pending;
  };
}
