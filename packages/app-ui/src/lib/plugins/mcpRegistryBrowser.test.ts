// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { MCP_REGISTRY_SOURCES_STORAGE_KEY } from '$lib/storageKeys';
import { mcpRegistryBrowserFor } from './mcpRegistryBrowser.svelte';

const name = 'example/shared';
const github = { sourceId: 'github', name };
const official = { sourceId: 'official', name };
type RegistryRpc = Parameters<typeof mcpRegistryBrowserFor>[0]['rpc'];

function page(title: string, url: string, nextCursor: string | null = null) {
  return {
    servers: [{ server: { name, title, remotes: [{ type: 'streamable-http', url }] } }],
    metadata: { nextCursor },
  };
}

afterEach(() => localStorage.removeItem(MCP_REGISTRY_SOURCES_STORAGE_KEY));

it('同名条目按市场保留各自的标题和连接，切换后仍能按原来源打开详情', async () => {
  const rpc = vi.fn<RegistryRpc>()
    .mockResolvedValueOnce(page('GitHub 版本', 'https://github.example/mcp'))
    .mockResolvedValueOnce(page('官方版本', 'https://official.example/mcp'));
  const browser = mcpRegistryBrowserFor({ rpc });
  await browser.reload();
  expect(browser.list).toMatchObject({ type: 'ready', sourceId: 'github' });
  browser.selectSource('official');
  await vi.waitFor(() => expect(browser.list).toMatchObject({ type: 'ready', sourceId: 'official' }));
  expect(browser.server(github)).toMatchObject({
    title: 'GitHub 版本', connections: [{ url: 'https://github.example/mcp' }],
  });
  expect(browser.server(official)).toMatchObject({
    title: '官方版本', connections: [{ url: 'https://official.example/mcp' }],
  });
});

it.each(['首屏', '翻页'] as const)('切源后迟到的%s响应不能写入任一来源的详情缓存', async (mode) => {
  const late = Promise.withResolvers<ReturnType<typeof page>>();
  const rpc = vi.fn<RegistryRpc>();
  if (mode === '翻页') {
    rpc.mockResolvedValueOnce(page('已接受的 GitHub 版本', 'https://original.example/mcp', 'next'));
  }
  rpc.mockReturnValueOnce(late.promise)
    .mockResolvedValueOnce(page('官方版本', 'https://official.example/mcp'));
  const browser = mcpRegistryBrowserFor({ rpc });
  if (mode === '翻页') await browser.reload();
  const pending = mode === '首屏' ? browser.reload() : browser.loadMore();
  browser.selectSource('official');
  await vi.waitFor(() => expect(browser.list).toMatchObject({
    type: 'ready', sourceId: 'official', servers: [{ name, title: '官方版本' }],
  }));
  late.resolve(page('迟到的 GitHub 版本', 'https://late.example/mcp'));
  await pending;

  expect(browser.server(official)?.title).toBe('官方版本');
  expect(browser.server(github)?.title).toBe(mode === '首屏' ? undefined : '已接受的 GitHub 版本');
  expect(browser.list).toMatchObject({ type: 'ready', sourceId: 'official' });
});
