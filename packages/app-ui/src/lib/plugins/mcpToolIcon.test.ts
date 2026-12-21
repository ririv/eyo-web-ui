import type { AppServerListMcpServerStatusResponse } from '@ririv/codex-api';
import { expect, it, vi } from 'vitest';
import { mockMcpServerIcons } from '../bridge/mock/fixtures/mcpServerIcons';
import { createMcpToolIconLoader } from './mcpToolIcon';

const scope = { threadId: 'current-thread' };
const filesystem = { name: 'filesystem', environmentId: 'local' };
const icon = mockMcpServerIcons.filesystem;

function status(environmentId: string | null): AppServerListMcpServerStatusResponse['data'][number] {
  return {
    ...filesystem,
    environmentId,
    httpOrigin: null,
    serverInfo: {
      name: filesystem.name, icons: [icon], version: '1',
      title: null, description: null, websiteUrl: null,
    },
    runtimeStatus: null,
    pluginId: null,
    serverCapabilities: null,
    toolListMeta: null,
    toolsError: null,
    tools: {},
    resources: [],
    resourceTemplates: [],
    authStatus: 'unsupported',
  };
}

it('同会话同服务的并行工具共用查询，按注册环境精确读取服务图标', async () => {
  const rpc = vi.fn(async () => ({ data: [status('local')], nextCursor: null }));
  const load = createMcpToolIconLoader(rpc);
  const pending = load(scope, filesystem, 'dark');
  expect(load(scope, filesystem, 'dark')).toBe(pending);
  expect(await pending).toBe(icon.src);
  expect(await load(scope, filesystem, 'dark')).toBe(icon.src);
  expect(rpc).toHaveBeenCalledExactlyOnceWith({
    threadId: 'current-thread', serverName: 'filesystem', environmentId: 'local', detail: 'toolsAndAuthOnly',
  });
  expect(await load(scope, { ...filesystem, environmentId: 'remote' }, 'dark')).toBeNull();
  await load({ threadId: 'other-thread' }, filesystem, 'dark');
  expect(rpc).toHaveBeenLastCalledWith(expect.objectContaining({ threadId: 'other-thread' }));
});

it('不缓存未注册或尚未返回图标的查询，下次调用可显示服务图标', async () => {
  const rpc = vi.fn()
    .mockResolvedValueOnce({ data: [], nextCursor: null })
    .mockResolvedValueOnce({ data: [status(null)], nextCursor: null });
  const load = createMcpToolIconLoader(rpc);
  const server = { ...filesystem, environmentId: null };
  expect(await load(scope, server, 'light')).toBeNull();
  expect(await load(scope, server, 'light')).toBe(icon.src);
  expect(rpc).toHaveBeenCalledTimes(2);
});
