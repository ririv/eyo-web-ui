import { describe, expect, it, vi } from 'vitest';
import { MockBridgeImpl } from '$lib/bridge/mock';
import { localMarketPluginRef, marketplacePluginRef, pluginMarketplace } from './pluginMarketplace';

function fixture() {
  const mock = new MockBridgeImpl(() => {});
  const rpc = vi.fn((method: string, params?: Record<string, unknown>) => mock.callV2(method, params));
  const api = pluginMarketplace({ rpc: rpc as Parameters<typeof pluginMarketplace>[0]['rpc'] });
  return { api, rpc };
}

describe('插件包市场', () => {
  it('区分同名插件的市场来源，浏览详情不安装', async () => {
    const { api, rpc } = fixture();
    const [original] = (await api.sources()).sources;
    await api.add('example/claude-market');
    const added = (await api.sources()).sources.find(({ name }) => name === 'added-market')!;
    expect(added.managed).toBe('git');
    const name = (await api.page(original.id, 'all', 1)).items[0].name;
    const first = localMarketPluginRef(original, name);
    const second = localMarketPluginRef(added, name);
    const detail = await api.read(second);
    expect(detail.hooks.map(({ eventName }) => eventName)).toEqual(['preToolUse']);
    expect(detail.summary.installed).toBe(false);
    expect(rpc).not.toHaveBeenCalledWith('plugin/install', expect.anything());

    await api.install(second);
    expect((await api.read(first)).summary.installed).toBe(false);
    expect((await api.read(second)).summary.enabled).toBe(true);
    expect((await api.installed()).marketplaces.flatMap(({ plugins }) => plugins.map(({ id }) => id)))
      .toEqual([detail.summary.id]);
    await api.setEnabled(detail.summary.id, false);
    expect((await api.read(second)).summary.enabled).toBe(false);
    await api.uninstall(detail.summary.id);
    expect((await api.read(second)).summary.installed).toBe(false);

    await api.upgrade(added.name);
    await api.remove(added.name);
    expect((await api.sources()).sources.some(({ id }) => id === added.id)).toBe(false);
    expect(rpc.mock.calls.some(([method]) => method === 'plugin/list')).toBe(false);
  });

  it('远程市场调用不会把市场名当作文件路径', async () => {
    const rpc = vi.fn().mockResolvedValue({ plugin: {} });
    const api = pluginMarketplace({ rpc });
    await api.read(marketplacePluginRef({ name: 'remote-market', path: null }, 'sample'));
    expect(rpc).toHaveBeenCalledWith('plugin/read', { remoteMarketplaceName: 'remote-market', pluginName: 'sample' });
  });

  it('关窗核对连接器时只刷新一次，并按应用 ID 翻页确认', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: [{ id: 'other', isAccessible: true }], nextCursor: 'page-2' })
      .mockResolvedValueOnce({ data: [{ id: 'target', isAccessible: true }], nextCursor: 'page-3' });
    await expect(pluginMarketplace({ rpc }).appIsAccessible('target')).resolves.toBe(true);
    expect(rpc.mock.calls).toEqual([
      ['app/list', { cursor: null, forceRefetch: true }],
      ['app/list', { cursor: 'page-2', forceRefetch: false }],
    ]);
  });

  it('应用还不可用时不把关窗当作授权成功', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ id: 'target', isAccessible: false }], nextCursor: null });
    await expect(pluginMarketplace({ rpc }).appIsAccessible('target')).resolves.toBe(false);
  });
});
