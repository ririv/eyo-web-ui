// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { beforeEach, expect, it, vi } from 'vitest';
import * as features from '$lib/developmentFeatures';
import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
import { MockBridgeImpl } from '$lib/bridge/mock';
import { mockWorkspaceDemoPlugin } from '$lib/bridge/mock/fixtures/workspaceDemoPlugin';
import { agentPluginPackages } from '$lib/plugins/agentPluginPackages';
import type { PluginMarketPage } from '$lib/plugins/pluginMarketplace';
import { appView } from '$lib/stores/appState.svelte';
import { dialogStore } from '$lib/stores/dialogStore.svelte';
import { APP_HEADER_SAFE_AREA_CLASS } from '$lib/styles/appControls';
import * as m from '$lib/paraglide/messages.js';
import PluginsView from './PluginsView.svelte';

beforeEach(() => {
  const enabled = vi.spyOn(features, 'isFeatureEnabled')
    .mockImplementation((feature) => feature === features.BuildFeature.PluginMarketplace);
  return () => enabled.mockRestore();
});

it('关闭插件包市场时发现页只浏览和搜索 MCP，不请求市场目录或同步状态', async () => {
  vi.mocked(features.isFeatureEnabled).mockReturnValue(false);
  const mock = new MockBridgeImpl(() => {});
  const rpc = vi.fn(mock.callV2.bind(mock));
  const target = document.body.appendChild(document.createElement('div'));
  appView.switchToPlugins();
  const view = mount(PluginsView, {
    target,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc }]]),
    props: {
      layout: 'split', appPlugins: [], appPluginsAvailable: false, onToggleAppPlugin: vi.fn(),
      onConfigureAppPlugin: async () => true, visualLayerOrderGroups: [], onMoveVisualLayer: vi.fn(),
    },
  });
  try {
    expect(target.querySelector('#plugins-discover-packages')).toBeNull();
    expect(target.querySelector('#plugins-discover-mcp')).not.toBeNull();
    const input = target.querySelector('input')!;
    input.value = 'github';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => expect(rpc.mock.calls.some(([method, params]) =>
      method === 'ext/mcpRegistry/list' && params?.search === 'github')).toBe(true));
    expect(rpc.mock.calls.map(([method]) => method).filter((name) =>
      /^(ext\/pluginMarketplace\/|marketplace\/|plugin\/)/.test(name))).toEqual([]);
  } finally {
    await unmount(view);
    target.remove();
    appView.switchToChat();
  }
});

it('市场条目进入独立页面，安装后返回并保留市场搜索', async () => {
  const mock = new MockBridgeImpl(() => {});
  const target = document.body.appendChild(document.createElement('div'));
  appView.openPluginMarketplace();
  const view = mount(PluginsView, {
    target,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc: mock.callV2.bind(mock) }]]),
    props: {
      layout: 'split',
      appPlugins: [],
      appPluginsAvailable: false,
      onToggleAppPlugin: vi.fn(),
      onConfigureAppPlugin: async () => true,
      visualLayerOrderGroups: [],
      onMoveVisualLayer: vi.fn(),
    },
  });
  const button = (text: string) => [...target.querySelectorAll('button')].find((node) => node.textContent?.includes(text));
  const detail = () => target.querySelector('article');
  const search = () => target.querySelector<HTMLInputElement>('input');
  const name = 'market-workspace-demo';
  try {
    await vi.waitFor(() => expect(button(name)).toBeDefined());
    search()!.value = 'workspace-demo';
    search()!.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    // 搜索走后端 plugin/search，结果到达后才会隐藏不匹配的插件。
    await vi.waitFor(() => {
      expect(button('Release Notes')).toBeUndefined();
      expect(button(name)).toBeDefined();
    });
    button(name)!.click();
    await vi.waitFor(() => expect(detail()?.querySelector('h1')?.textContent).toBe(name));
    expect(window.location.hash).toMatch(/^#\/plugins\/discover\/market\/local\//);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const marketLink = target.querySelector('nav a[href="#/plugins/discover/market"]');
    expect(marketLink?.textContent).toContain(m.plugins_market_title());
    const install = button(m.plugins_market_install())!;
    expect(install.textContent?.trim()).toBe(m.plugins_market_install());
    expect(install.querySelector('svg.lucide-plus[aria-hidden="true"]')).not.toBeNull();
    expect(detail()?.querySelector('header')?.contains(install)).toBe(true);
    expect(install.closest('.overlay-scrollbar-target')).toBeNull();
    install.click();
    await vi.waitFor(() => expect(button(m.plugins_market_disable())).toBeDefined());
    expect(appView.navigateUp()).toBe(true);
    await vi.waitFor(() => expect(button(name)?.parentElement?.textContent).toContain(m.plugins_market_installed()));
    expect(search()?.value).toBe('workspace-demo');
  } finally {
    await unmount(view);
    target.remove();
    appView.switchToChat();
  }
});

it('Skills 切走再切回不会重显骨架；卸载插件后保留旧列表直到新数据到达', async () => {
  const mock = new MockBridgeImpl(() => {});
  type SkillsResponse = Awaited<ReturnType<BridgeClient['skillsList']>>;
  const first = Promise.withResolvers<SkillsResponse>();
  const refreshed = Promise.withResolvers<SkillsResponse>();
  const skillsList = vi
    .fn(() => first.promise)
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(refreshed.promise);
  const bridge = {
    skillsList,
    rpc: mock.callV2.bind(mock),
    fsReadFile: (params: Parameters<BridgeClient['fsReadFile']>[0]) =>
      mock.callV2('fs/readFile', params),
    mcpServerStatusList: mock.mcpServerStatusList.bind(mock),
    configRead: () => mock.callV2('config/read'),
  };
  const packages = agentPluginPackages(bridge);
  await packages.install(await packages.review('/mock/workspace-demo'));
  const target = document.body.appendChild(document.createElement('div'));
  // jsdom 没有可视区域；这里验证列表与标题布局，不触发技能文档的懒加载。
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    disconnect() {}
  });
  appView.switchToPlugins('skills');
  const view = mount(PluginsView, {
    target,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    props: {
      layout: 'split',
      appPlugins: [],
      appPluginsAvailable: false,
      onToggleAppPlugin: vi.fn(),
      onConfigureAppPlugin: async () => true,
      visualLayerOrderGroups: [],
      onMoveVisualLayer: vi.fn(),
    },
  });
  const chooseTab = (label: string) => {
    const button = [...target.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (tab) => tab.textContent?.trim() === label,
    )!;
    button.click();
    flushSync();
  };
  const list = () => target.querySelector(`section[aria-label="${m.plugins_tabs_skills()}"]`)!;
  const skeleton = () => list().querySelector('.animate-pulse');
  const rows = () => list().querySelectorAll('button[aria-label]');
  try {
    flushSync();
    // 同样是双栏，插件页直接贴着屏幕顶部，不能跟随设置浮窗去掉安全区。
    expect(target.querySelector('header')?.classList.contains(APP_HEADER_SAFE_AREA_CLASS)).toBe(true);
    const tabs = target.querySelector('[role="tablist"]');
    expect(skeleton()).not.toBeNull();
    chooseTab(m.plugins_tabs_mcp());
    expect(target.querySelector('[role="tablist"]')).toBe(tabs);
    const mcpList = target.querySelector(`section[aria-label="${m.plugins_tabs_mcp()}"]`);
    expect(mcpList).not.toBeNull();
    expect(mcpList?.contains(target.querySelector('input'))).toBe(false);
    expect(list()).toBeNull();
    chooseTab(m.plugins_tabs_skills());
    expect(skillsList).toHaveBeenCalledTimes(1);

    first.resolve(await mock.skillsList());
    await vi.waitFor(() => expect(rows().length).toBeGreaterThan(0));
    const before = rows().length;
    chooseTab(m.plugins_tabs_mcp());
    chooseTab(m.plugins_tabs_skills());
    expect(skeleton()).toBeNull();
    expect(rows()).toHaveLength(before);
    expect(skillsList).toHaveBeenCalledTimes(1);

    chooseTab(m.plugins_tabs_mcp());
    await packages.uninstall(mockWorkspaceDemoPlugin.id);
    chooseTab(m.plugins_tabs_skills());
    expect(skillsList).toHaveBeenCalledTimes(2);
    expect(skeleton()).toBeNull();
    expect(rows()).toHaveLength(before);
    refreshed.resolve(await mock.skillsList());
    await vi.waitFor(() => expect(rows().length).toBeLessThan(before));
  } finally {
    await unmount(view);
    vi.unstubAllGlobals();
    target.remove();
    appView.switchToChat();
  }
});

it('官方市场失败后允许重试，同步期间只读状态，完成后自动重载发现列表', async () => {
  const mock = new MockBridgeImpl(() => {});
  mock.setPluginScenario('market', 'error');
  const rpc = vi.fn(mock.callV2.bind(mock));
  const count = (name: string) => rpc.mock.calls.filter(([method]) => method === 'ext/pluginMarketplace/' + name).length;
  const target = document.body.appendChild(document.createElement('div'));
  appView.switchToPlugins();
  const view = mount(PluginsView, {
    target,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc }]]),
    props: {
      layout: 'split', appPlugins: [], appPluginsAvailable: false, onToggleAppPlugin: vi.fn(),
      onConfigureAppPlugin: async () => true, visualLayerOrderGroups: [], onMoveVisualLayer: vi.fn(),
    },
  });
  try {
    await vi.waitFor(() => expect(target.textContent).toContain(m.plugins_market_sync_failed()));
    const retry = [...target.querySelectorAll('button')].find((item) =>
      item.textContent?.trim() === m.plugins_market_sync_retry())!;
    retry.click();
    retry.click();
    await vi.waitFor(() => expect(target.textContent).toContain(m.plugins_market_sync_checking()));
    expect(count('retrySync')).toBe(1);
    expect(target.textContent).not.toContain(m.plugins_discover_market_guide());
    await vi.waitFor(() => expect(target.textContent).toContain(m.plugins_market_sync_downloading()), { timeout: 2500 });
    await vi.waitFor(() => expect(target.textContent).toContain(m.plugins_market_sync_updating()), { timeout: 2500 });
    expect(count('sources')).toBe(1);
    await vi.waitFor(() => expect(target.textContent).toContain('Release Notes'), { timeout: 2500 });
    expect(count('sources')).toBe(2);
    expect(count('page')).toBe(1);
    expect(target.textContent).not.toContain(m.plugins_market_sync_updating());
  } finally {
    await unmount(view);
    target.remove();
    appView.switchToChat();
  }
}, 10000);

it('插件首页默认进入发现页，只列出未安装的市场插件，没有市场时引导添加', async () => {
  const mock = new MockBridgeImpl(() => {});
  await mock.callV2('plugin/install', {
    marketplacePath: '/mock/marketplaces/claude-demo/.claude-plugin/marketplace.json', pluginName: 'release-notes',
  });
  const target = document.body.appendChild(document.createElement('div'));
  const rpc = vi.fn(mock.callV2.bind(mock));
  appView.switchToPlugins();
  const mountView = () => mount(PluginsView, {
    target,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc }]]),
    props: {
      layout: 'split', appPlugins: [], appPluginsAvailable: false, onToggleAppPlugin: vi.fn(),
      onConfigureAppPlugin: async () => true, visualLayerOrderGroups: [], onMoveVisualLayer: vi.fn(),
    },
  });
  const packages = () => [...target.querySelectorAll(`section[aria-label="${m.plugins_tabs_apps()}"] button`)]
    .map((node) => node.textContent ?? '');
  let view = mountView();
  try {
    expect(window.location.hash).toBe('#/plugins/discover');
    await vi.waitFor(() => expect(packages()).toHaveLength(6));
    expect(packages().some((text) => text.includes('Release Notes'))).toBe(false);
    expect(rpc.mock.calls.filter(([method]) => method === 'ext/pluginMarketplace/page')).toEqual([
      ['ext/pluginMarketplace/page', {
        marketplaceId: '/mock/marketplaces/claude-demo/.claude-plugin/marketplace.json',
        filter: 'uninstalled', limit: 6, cursor: null,
      }],
    ]);
    expect(rpc.mock.calls.some(([method]) => method === 'plugin/list')).toBe(false);
    await unmount(view);
    mock.setPluginScenario('market', 'empty');
    view = mountView();
    await vi.waitFor(() => expect(target.textContent).toContain(m.plugins_discover_market_guide()));
  } finally {
    await unmount(view);
    target.remove();
    appView.switchToChat();
  }
});

it('添加市场期间跨页显示进度，失败后可重新提交并刷新列表', async () => {
  const mock = new MockBridgeImpl(() => {});
  mock.setPluginScenario('market', 'empty');
  const first = Promise.withResolvers<never>();
  const add = vi.fn().mockReturnValueOnce(first.promise)
    .mockImplementation((params) => mock.callV2('marketplace/add', params));
  const rpc = (method: string, params?: Record<string, unknown>) =>
    method === 'marketplace/add' ? add(params) : mock.callV2(method, params);
  const bridge = {
    rpc,
    configRead: () => mock.callV2('config/read'),
    mcpServerStatusList: mock.mcpServerStatusList.bind(mock),
  };
  const target = document.body.appendChild(document.createElement('div'));
  appView.switchToPlugins('discover');
  const view = mount(PluginsView, {
    target,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    props: {
      layout: 'stacked', appPlugins: [], appPluginsAvailable: false, onToggleAppPlugin: vi.fn(),
      onConfigureAppPlugin: async () => true, visualLayerOrderGroups: [], onMoveVisualLayer: vi.fn(),
    },
  });
  const front = () => target.querySelector(appView.pluginMarketplacePage?.type === 'list'
    ? '[data-page-stack-entry]:not([data-page-stack-entry="list"])'
    : '[data-page-stack-entry="list"]')!;
  const repository = () => [...front().querySelectorAll('button')]
    .find((button) => button.textContent?.includes(m.plugins_market_add_repository()));
  const submit = (value: string) => {
    repository()!.click();
    const confirm = dialogStore.options!.onConfirm;
    dialogStore.close();
    confirm(value);
    flushSync();
    return confirm;
  };
  try {
    await vi.waitFor(() => expect(repository()).toBeDefined());
    const confirm = submit(' openai/plugins ');
    expect(target.textContent).toContain(m.plugins_market_adding());
    expect(repository()?.disabled).toBe(true);
    confirm('duplicate');
    expect(add).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith({ source: 'openai/plugins' });
    appView.openPluginMarketplace();
    await vi.waitFor(() => expect(front().querySelector<HTMLButtonElement>(
      `button[aria-label="${m.plugins_market_add()}"]`,
    )?.disabled).toBe(true));
    expect(front().textContent).toContain(m.plugins_market_adding());
    first.reject(new Error('marketplace `openai-curated` is reserved and cannot be added from this source'));
    await vi.waitFor(() => expect(front().textContent).toContain(m.plugins_market_reserved_curated()));
    expect(front().textContent).not.toContain(m.plugins_market_adding());
    appView.switchToPlugins('discover');
    await vi.waitFor(() => expect(repository()?.disabled).toBe(false));
    submit('example/market');
    expect(front().textContent).not.toContain(m.plugins_market_reserved_curated());
    await vi.waitFor(() => expect(front().textContent).toContain('market-workspace-demo'));
    expect(front().textContent).not.toContain(m.plugins_market_adding());
  } finally {
    dialogStore.close();
    await unmount(view);
    target.remove();
    appView.switchToChat();
  }
});

it('插件市场只请求当前市场，滚动续页，忽略切源后迟到的结果', async () => {
  const mock = new MockBridgeImpl(() => {});
  const target = document.body.appendChild(document.createElement('div'));
  const teamPath = '/mock/marketplaces/team-tools/.claude-plugin/marketplace.json';
  const delayedTeam = Promise.withResolvers<PluginMarketPage>();
  let delayFirstTeam = true;
  const rpc = vi.fn((method: string, params?: Record<string, unknown>) => {
    if (method === 'ext/pluginMarketplace/page' && params?.marketplaceId === teamPath && delayFirstTeam) {
      delayFirstTeam = false;
      return delayedTeam.promise;
    }
    return mock.callV2(method, params);
  });
  let enterViewport: (() => void) | undefined;
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) {
      enterViewport = () => callback([{
        isIntersecting: true,
      } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    }
    observe() {}
    disconnect() { enterViewport = undefined; }
  });
  appView.openPluginMarketplace();
  const view = mount(PluginsView, {
    target,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc }]]),
    props: {
      layout: 'stacked',
      appPlugins: [], appPluginsAvailable: false, onToggleAppPlugin: vi.fn(),
      onConfigureAppPlugin: async () => true, visualLayerOrderGroups: [], onMoveVisualLayer: vi.fn(),
    },
  });
  const select = (name: string) => {
    [...target.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((button) => button.textContent?.trim() === name)!.click();
    flushSync();
  };
  const rows = (name: string) => target.querySelectorAll(`section[aria-label="${name}"] button`);
  try {
    await vi.waitFor(() => expect(rows('Claude Market Demo')).toHaveLength(7));
    const calls = () => rpc.mock.calls.filter(([method]) => method === 'ext/pluginMarketplace/page');
    expect(calls()).toHaveLength(1);
    select('Team Tools');
    await vi.waitFor(() => expect(calls()).toHaveLength(2));
    select('Anthropic Official');
    await vi.waitFor(() => expect(rows('Anthropic Official')).toHaveLength(4));
    delayedTeam.resolve(await mock.callV2<PluginMarketPage>('ext/pluginMarketplace/page', {
      marketplaceId: teamPath, filter: 'all', limit: 30, cursor: null,
    }));
    await delayedTeam.promise;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(rows('Anthropic Official')).toHaveLength(4);
    expect(rows('Team Tools')).toHaveLength(0);

    select('Team Tools');
    await vi.waitFor(() => expect(rows('Team Tools')).toHaveLength(30));
    await vi.waitFor(() => expect(enterViewport).toBeDefined());
    enterViewport!();
    await vi.waitFor(() => expect(rows('Team Tools')).toHaveLength(37));
    expect(calls().at(-1)?.[1]).toMatchObject({
      marketplaceId: teamPath, filter: 'all', limit: 30, cursor: { marketplaceId: teamPath },
    });
    expect(rpc.mock.calls.some(([method]) => method === 'plugin/list')).toBe(false);
  } finally {
    await unmount(view);
    vi.unstubAllGlobals();
    target.remove();
    appView.switchToChat();
  }
});
