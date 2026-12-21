import { expect, it } from 'vitest';
import { formatAppRoute, parseAppRoute, type AppRoute } from './appRoute';
import { mcpPluginDetailKey, parseMcpPluginPage } from './mcpPluginPage';

it('不同市场的同名服务有不同详情链接，并能还原带端口和路径的来源 ID', () => {
  const name = 'example/shared';
  const builtinKey = mcpPluginDetailKey({ type: 'registry-server', sourceId: 'official', name });
  const mirror = { type: 'registry-server', sourceId: 'custom:http://localhost:8080/mcp%20catalog', name } as const;
  const mirrorKey = mcpPluginDetailKey(mirror);
  expect(mirrorKey).not.toBe(builtinKey);
  const route: AppRoute = { type: 'plugins', tab: 'mcp', detail: mirrorKey };
  const restored = parseAppRoute(formatAppRoute(route));
  expect(restored).toEqual(route);
  expect(parseMcpPluginPage(restored.type === 'plugins' ? restored.detail : null)).toEqual(mirror);
  expect(parseMcpPluginPage(builtinKey)).toEqual({ type: 'registry-server', sourceId: 'official', name });
});
