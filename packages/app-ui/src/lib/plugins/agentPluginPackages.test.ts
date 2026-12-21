import { describe, expect, it, vi } from 'vitest';
import { MockBridgeImpl } from '$lib/bridge/mock';
import { mockWorkspaceDemoPlugin } from '$lib/bridge/mock/fixtures/workspaceDemoPlugin';
import { agentPluginPackages } from './agentPluginPackages';
import { mcpServerCatalogFor } from './mcpServerCatalog.svelte';

describe('Agent 插件目录', () => {
  it('审查不安装，确认后可启用、停用和卸载，不写入独立 MCP 配置', async () => {
    const mock = new MockBridgeImpl(() => {});
    const rpc = vi.fn((method: string, params?: Record<string, unknown>) =>
      mock.callV2(method, params),
    );
    const bridge = {
      rpc: rpc as Parameters<typeof agentPluginPackages>[0]['rpc'],
      mcpServerStatusList: (params: Parameters<typeof mock.mcpServerStatusList>[0]) => mock.mcpServerStatusList(params),
      configRead: () => mock.callV2('config/read'),
    };
    const packages = agentPluginPackages(bridge);
    const catalog = mcpServerCatalogFor(bridge as unknown as Parameters<typeof mcpServerCatalogFor>[0]);
    await catalog.ensureLoaded();
    const review = await packages.review('/mock/workspace-demo');
    const { id, skillName, manifest: { name } } = mockWorkspaceDemoPlugin;
    expect(review.mcp).toMatchObject({
      mcpServers: { [name]: { type: 'stdio', command: 'node' } },
    });
    expect(await packages.list()).toEqual([]);
    expect(rpc).not.toHaveBeenCalledWith('ext/pluginPackage/install', expect.anything());
    await packages.install(review);
    expect(catalog.state.type).toBe('idle');
    await catalog.ensureLoaded();
    expect(catalog.state.snapshot.servers.map((server) => server.name)).toContain(name);
    expect(await packages.list()).toEqual([{ id, name, enabled: true }]);
    expect((await mock.skillsList()).data.flatMap(({ skills }) => skills)).toContainEqual(
      expect.objectContaining({ pluginId: id, name: skillName }),
    );
    await packages.setEnabled(id, false);
    expect(catalog.state.type).toBe('idle');
    await catalog.ensureLoaded();
    expect(catalog.state.snapshot.servers.map((server) => server.name)).not.toContain(name);
    expect(await packages.list()).toEqual([{ id, name, enabled: false }]);
    expect((await mock.skillsList()).data.flatMap(({ skills }) => skills)).not.toContainEqual(
      expect.objectContaining({ pluginId: id }),
    );
    expect(rpc).toHaveBeenCalledWith('config/mcpServer/reload');
    expect(rpc.mock.calls.filter(([method]) => method === 'config/batchWrite')).toEqual([
      [
        'config/batchWrite',
        {
          edits: [
            {
              keyPath: `plugins.${JSON.stringify(id)}.enabled`,
              value: false,
              mergeStrategy: 'replace',
            },
          ],
          reloadUserConfig: true,
        },
      ],
    ]);
    await packages.uninstall(id);
    expect(catalog.state.type).toBe('idle');
    expect(await packages.list()).toEqual([]);
  });

  it('浏览器 Mock 预置示例包并真实展示 Skill 文档、MCP 工具和背景资源', async () => {
    const mock = new MockBridgeImpl(() => {}, () => {}, 'workspace-demo');
    const { id, manifest, skillPath, skillDocument } = mockWorkspaceDemoPlugin;
    const status = (await mock.mcpServerStatusList()).data.find((server) => server.name === manifest.name);
    expect(status?.tools).toHaveProperty('get_demo_workspace');
    expect((await mock.mcpServerStatusList()).data.find((server) => server.name === 'workspace-tips')?.tools)
      .toHaveProperty('get_demo_setup_tips');
    const skill = await mock.callV2('fs/readFile', { path: skillPath });
    expect(Buffer.from((skill as { dataBase64: string }).dataBase64, 'base64').toString('utf8')).toBe(skillDocument);
    const { background } = await mock.callV2('ext/pluginPackage/inspect', { pluginId: id, includeAsset: true }) as {
      background: { mimeType: string; base64: string };
    };
    expect(background.mimeType).toBe('image/jpeg');
    expect(Buffer.from(background.base64, 'base64').subarray(0, 3)).toEqual(Buffer.from([255, 216, 255]));
  });
});
