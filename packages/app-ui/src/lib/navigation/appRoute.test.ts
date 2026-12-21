import { describe, expect, it } from 'vitest';
import { BuildFeature, EXPERIMENTAL_FEATURES } from '../buildFeatures';
import { formatAppRoute, parseAppRoute, visibleAppRoute } from './appRoute';

describe('应用路由', () => {
  it('不再提供独立的项目选择路由', () => {
    expect(() => parseAppRoute('#/workspace')).toThrow('未知应用路由');
  });

  it('模型提供商详情可以直接打开并往返序列化', () => {
    const route = { type: 'settings', page: 'model-provider', providerId: 'deepseek' } as const;
    expect(parseAppRoute(formatAppRoute(route))).toEqual(route);
    expect(() => parseAppRoute('#/settings/model-provider/unknown')).toThrow('无效模型提供商路由');
  });

  it('SSH 连接编辑页可以新建或按配置 id 打开并往返序列化', () => {
    const created = { type: 'settings', page: 'ssh-connection', profileId: null } as const;
    const edited = { type: 'settings', page: 'ssh-connection', profileId: 'a/b' } as const;
    expect(formatAppRoute(created)).toBe('#/settings/execution/ssh');
    expect(parseAppRoute(formatAppRoute(created))).toEqual(created);
    expect(parseAppRoute(formatAppRoute(edited))).toEqual(edited);
    expect(() => parseAppRoute('#/settings/execution/ssh/')).toThrow('无效 SSH 连接路由');
  });

  it('解析并生成执行环境设置路由', () => {
    expect(parseAppRoute('#/settings/execution')).toEqual({
      type: 'settings',
      page: 'execution',
    });
    expect(formatAppRoute({ type: 'settings', page: 'execution' })).toBe('#/settings/execution');
  });

  it('第三方开源许可属于关于子页', () => {
    const route = { type: 'settings', page: 'third-party-licenses' } as const;
    expect(formatAppRoute(route)).toBe('#/settings/about/licenses');
    expect(parseAppRoute(formatAppRoute(route))).toEqual(route);
    expect(() => parseAppRoute('#/settings/about/licenses/unknown')).toThrow();
  });

  it('设备操控是一级设置，手机操控记录是它的子页', () => {
    expect(parseAppRoute('#/settings/device-use')).toEqual({ type: 'settings', page: 'device-use' });
    const route = { type: 'settings', page: 'phone-control-history' } as const;
    expect(formatAppRoute(route)).toBe('#/settings/device-use/phone-control-history');
    expect(parseAppRoute(formatAppRoute(route))).toEqual(route);
    expect(() => parseAppRoute('#/settings/system-permissions/phone-control-history')).toThrow();
  });

  it('解析并生成设置中的已归档会话路由', () => {
    expect(parseAppRoute('#/settings/archived')).toEqual({
      type: 'settings',
      page: 'archived',
    });
    expect(formatAppRoute({ type: 'settings', page: 'archived' })).toBe('#/settings/archived');
  });

  it('解析独立插件标签', () => {
    expect(parseAppRoute('#/plugins/mcp')).toEqual({
      type: 'plugins',
      tab: 'mcp',
      detail: null,
    });
  });

  it('未指定插件标签时进入发现页', () => {
    expect(parseAppRoute('#/plugins')).toEqual({
      type: 'plugins',
      tab: 'discover',
      detail: null,
    });
  });

  it('生成独立插件路由', () => {
    expect(formatAppRoute({ type: 'plugins', tab: 'apps', detail: null })).toBe('#/plugins/apps');
    const extensions = { type: 'plugins', tab: 'extensions', detail: null } as const;
    expect(formatAppRoute(extensions)).toBe('#/plugins/extensions');
    expect(parseAppRoute('#/plugins/extensions')).toEqual(extensions);
  });

  it('插件详情进入路由，含斜杠的 Skill 路径可往返', () => {
    const route = {
      type: 'plugins',
      tab: 'skills',
      detail: '/Users/me/.agents/skills/demo/SKILL.md',
    } as const;
    const hash = formatAppRoute(route);
    expect(hash.split('/')).toHaveLength(4);
    expect(parseAppRoute(hash)).toEqual(route);
  });

  it('MCP 编辑与新建路由可往返，空详情路由报错', () => {
    const createRoute = { type: 'plugins', tab: 'mcp', detail: 'new' } as const;
    const editRoute = { type: 'plugins', tab: 'mcp', detail: 'edit:github' } as const;
    expect(parseAppRoute(formatAppRoute(createRoute))).toEqual(createRoute);
    expect(parseAppRoute(formatAppRoute(editRoute))).toEqual(editRoute);
    expect(() => parseAppRoute('#/plugins/mcp/')).toThrow('无效插件详情路由');
  });

  it('安装的插件详情与内置插件详情拥有独立路由，正式构建可直达', () => {
    const hash = '#/plugins/apps/installed/demo%40infinity-local';
    const route = parseAppRoute(hash);
    expect(route).toEqual({ type: 'plugins', tab: 'apps', detail: 'demo@infinity-local', source: 'installed' });
    expect(formatAppRoute(visibleAppRoute(route, []))).toBe(hash);
  });

  it.each([
    ['#/plugins/apps/infinity.background-image/info', 'infinity.background-image', undefined],
    ['#/plugins/apps/installed/demo%40infinity-local/info', 'demo@infinity-local', 'installed'],
  ])('插件信息页有独立路由 %s', (hash, detail, source) => {
    const route = parseAppRoute(hash);
    expect(route).toEqual({ type: 'plugins', tab: 'apps', detail, page: 'info', ...(source ? { source } : {}) });
    expect(formatAppRoute(route)).toBe(hash);
    expect(formatAppRoute(visibleAppRoute(route, []))).toBe(source ? hash : '#/plugins/apps');
  });

  it.each([
    ['#/plugins/extensions/infinity.background-image', '#/plugins/extensions'],
    ['#/plugins/extensions/infinity.background-image/info', '#/plugins/extensions'],
    ['#/plugins/extensions/installed/demo%40infinity-local', '#/plugins/extensions/installed/demo%40infinity-local'],
    ['#/plugins/extensions/settings/general', '#/plugins/extensions'],
  ])('扩展设置路由保留自己的标签页 %s', (hash, releaseHash) => {
    const route = parseAppRoute(hash);
    expect(formatAppRoute(route)).toBe(hash);
    expect(formatAppRoute(visibleAppRoute(route, []))).toBe(releaseHash);
  });

  it.each([
    '#/plugins/extensions/dictionary',
    '#/plugins/extensions/dictionary/info',
  ])('词典详情同时要求实验功能和宿主能力：%s', (hash) => {
    const route = parseAppRoute(hash);
    expect(visibleAppRoute(route, [BuildFeature.Dictionary], { localDictionary: true })).toBe(route);
    expect(formatAppRoute(visibleAppRoute(route, [BuildFeature.ApplicationPlugins], { localDictionary: true })))
      .toBe('#/plugins/extensions');
    expect(formatAppRoute(visibleAppRoute(route, EXPERIMENTAL_FEATURES, { localDictionary: false })))
      .toBe('#/plugins/extensions');
  });

  it('拒绝设置内的旧插件路由', () => {
    expect(() => parseAppRoute('#/settings/plugins/skills')).toThrow('未知设置页路由');
  });

  it('显式开启插件包市场才可以直接进入市场', () => {
    const hash = '#/plugins/discover/market';
    const route = parseAppRoute(hash);
    expect(route).toEqual({ type: 'plugins', tab: 'discover', detail: 'market', page: 'marketplace' });
    expect(formatAppRoute(visibleAppRoute(route, []))).toBe('#/plugins/apps');
    expect(formatAppRoute(visibleAppRoute(route, [BuildFeature.PluginMarketplace]))).toBe(hash);
  });

  it.each([
    ['#/plugins/discover/market/local/%2Fdemo%2Fmarketplace.json/example', { type: 'local', path: '/demo/marketplace.json' }],
    ['#/plugins/discover/market/remote/test%2Fcatalog/example', { type: 'remote', name: 'test/catalog' }],
  ] as const)('市场插件详情用完整市场来源生成独立路由 %s', (hash, marketplace) => {
    const route = parseAppRoute(hash);
    expect(route).toEqual({
      type: 'plugins', tab: 'discover', detail: 'market', page: 'marketplacePlugin',
      reference: { marketplace, name: 'example' },
    });
    expect(formatAppRoute(visibleAppRoute(route, EXPERIMENTAL_FEATURES))).toBe('#/plugins/apps');
    expect(formatAppRoute(visibleAppRoute(route, [BuildFeature.PluginMarketplace]))).toBe(hash);
  });

  it.each([
    ['#/settings/model-provider/openai', '#/settings/model-provider/openai'],
    ['#/settings/model-provider/anthropic', '#/settings/models'],
    ['#/settings/model-provider/openai-api', '#/settings/model-provider/openai-api'],
    ['#/settings/model-provider/custom', '#/settings/model-provider/custom'],
    ['#/plugins/apps', '#/plugins/apps'],
    ['#/plugins/apps/app-package%3Agit', '#/plugins/apps'],
    ['#/plugins/skills', '#/plugins/skills'],
    ['#/plugins/mcp', '#/plugins/mcp'],
  ])('根据构建和调试偏好限制直达路由 %s', (source, hidden) => {
    const route = parseAppRoute(source);
    expect(formatAppRoute(visibleAppRoute(route, []))).toBe(hidden);
    expect(formatAppRoute(visibleAppRoute(route, [BuildFeature.RemoteCodexSsh]))).toBe(hidden);
    expect(formatAppRoute(visibleAppRoute(route, EXPERIMENTAL_FEATURES))).toBe(source);
  });
});
