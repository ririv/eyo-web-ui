// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appView } from './appState.svelte';
import * as features from '../developmentFeatures';

/**
 * 转场方向由路由深度推导，这里只钉住「从哪去哪 → 什么方向」这层约定，
 * 具体的动画表现由 viewTransition 负责。
 */
beforeEach(() => {
  window.location.hash = '';
  appView.switchToChat();
});

describe('视图切换方向', () => {
  it('启用实验功能后，移动端词典可从扩展列表、书签和返回栈进入', ({ onTestFinished }) => {
    const enabled = vi.spyOn(features, 'isFeatureEnabled')
      .mockImplementation((feature) => feature === features.BuildFeature.Dictionary);
    onTestFinished(() => enabled.mockRestore());
    const detail = '#/plugins/extensions/dictionary';
    const disconnect = appView.connectLocation({ localDictionary: true });
    try {
      appView.switchToPlugins('extensions');
      appView.openPluginPackage('dictionary', 'builtIn', 'extensions');
      expect(window.location.hash).toBe(detail);
      expect(appView.pluginPackageDetail?.id).toBe('dictionary');
      appView.navigateUp();
      expect(window.location.hash).toBe('#/plugins/extensions');
      traverseTo(detail, false);
      expect(appView.pluginPackageDetail?.id).toBe('dictionary');
    } finally {
      disconnect();
    }

    const disconnectDesktop = appView.connectLocation({ localDictionary: false });
    try {
      expect(window.location.hash).toBe('#/plugins/extensions');
      expect(appView.pluginPackageDetail).toBeNull();
    } finally {
      disconnectDesktop();
    }
  });

  function traverseTo(hash: string, hasUAVisualTransition: boolean) {
    window.history.replaceState(null, '', hash);
    const event = new PopStateEvent('popstate');
    // jsdom 尚未实现这个标准字段；只模拟浏览器报告，不冒充真实边缘手势。
    Object.defineProperty(event, 'hasUAVisualTransition', { value: hasUAVisualTransition });
    window.dispatchEvent(event);
  }

  it('浏览器已完成的返回不再交给应用播放动画，hashchange 回声保持该归属', () => {
    const disconnect = appView.connectLocation();
    try {
      appView.switchToSettings();
      traverseTo('#/chat', true);
      expect(appView.current).toBe('chat');
      expect(appView.navDirection).toBe('backward');
      expect(appView.navigationAnimation).toBe('browser');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      expect(appView.navigationAnimation).toBe('browser');

      appView.switchToSettings();
      expect(appView.navigationAnimation).toBe('app');
      appView.navigateUp();
      expect(appView.navigationAnimation).toBe('app');
      expect(appView.navDirection).toBe('backward');
    } finally {
      disconnect();
    }
  });

  it('没有浏览器动画的历史返回仍由应用转场', () => {
    const disconnect = appView.connectLocation();
    try {
      appView.switchToSettings();
      traverseTo('#/chat', false);
      expect(appView.current).toBe('chat');
      expect(appView.navigationAnimation).toBe('app');
      expect(appView.navDirection).toBe('backward');
    } finally {
      disconnect();
    }
  });

  it('同路由浮层哨兵的 popstate 不改变页面转场归属', () => {
    const disconnect = appView.connectLocation();
    try {
      appView.selectSettingsPage('models');
      traverseTo('#/settings/models', true);
      expect(appView.navigationAnimation).toBe('app');
    } finally {
      disconnect();
    }
  });

  it('设置子页与插件详情同层返回也保留浏览器动画归属', () => {
    const disconnect = appView.connectLocation();
    try {
      appView.openModelProvider('deepseek');
      traverseTo('#/settings/models', true);
      expect(appView.modelSettingsLocation).toEqual({ type: 'list' });
      expect(appView.navigationAnimation).toBe('browser');
      appView.openPluginDetail('mcp', 'test');
      traverseTo('#/plugins/mcp', true);
      expect(appView.pluginDetail).toBeNull();
      expect(appView.navigationAnimation).toBe('browser');
    } finally {
      disconnect();
    }
  });

  it('解除连接后不再响应 popstate', () => {
    const disconnect = appView.connectLocation();
    appView.switchToSettings();
    disconnect();
    traverseTo('#/chat', true);
    expect(appView.current).toBe('settings');
  });

  it('提供商详情属于模型设置，返回列表后清除详情选择', () => {
    appView.openModelProvider('deepseek');
    expect(appView.settingsPage).toBe('models');
    expect(appView.modelSettingsLocation).toEqual({ type: 'detail', providerId: 'deepseek' });
    expect(window.location.hash).toBe('#/settings/model-provider/deepseek');
    appView.selectSettingsPage('models');
    expect(appView.modelSettingsLocation).toEqual({ type: 'list' });
    expect(window.location.hash).toBe('#/settings/models');
  });

  it('SSH 编辑页属于执行环境设置，返回上一级回到执行环境列表', () => {
    appView.selectSettingsPage('execution');
    appView.openSshConnection('demo');
    expect(appView.settingsPage).toBe('execution');
    expect(appView.sshConnection).toEqual({ profileId: 'demo' });
    expect(appView.navigateUp()).toBe(true);
    expect(appView.sshConnection).toBeNull();
    expect(window.location.hash).toBe('#/settings/execution');
  });

  it('从聊天进入设置是前进', () => {
    appView.switchToSettings();
    expect(appView.navDirection).toBe('forward');
  });

  it('从设置回到聊天是后退', () => {
    appView.switchToSettings();
    appView.switchToChat();
    expect(appView.navDirection).toBe('backward');
  });

  it('设置和插件列表同层，互跳没有前进后退语义', () => {
    appView.switchToPlugins();
    appView.switchToSettings();
    expect(appView.navDirection).toBe('none');
  });

  it('同一路由的 hashchange 回声不覆盖程序内导航方向', () => {
    const disconnect = appView.connectLocation();
    try {
      appView.switchToSettings();
      expect(appView.navDirection).toBe('forward');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      expect(appView.navDirection).toBe('forward');
    } finally {
      disconnect();
    }
  });

  it('停在原地也不产生方向', () => {
    appView.switchToSettings();
    appView.switchToSettings();
    expect(appView.navDirection).toBe('none');
  });
});

describe('按页面层级返回', () => {
  function stubSplitLayout(matches: boolean) {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches, media: query }));
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('从会话直接进模型设置，详情先回模型列表，再回原会话', () => {
    stubSplitLayout(false);
    appView.openConversationLink('origin');
    appView.selectSettingsPage('models');
    appView.openModelProvider('deepseek');
    expect(appView.navigateUp()).toBe(true);
    expect(window.location.hash).toBe('#/settings/models');
    expect(appView.navigateUp()).toBe(true);
    expect(window.location.hash).toBe('#/chat/origin');
    expect(appView.navDirection).toBe('backward');
  });

  it('从插件详情直进设置子页，返回原插件而不是设置列表', () => {
    stubSplitLayout(false);
    appView.switchToPlugins('skills');
    appView.openPluginDetail('skills', 'skill-a');
    const origin = window.location.hash;
    appView.openModelProvider('deepseek');
    expect(appView.navDirection).toBe('forward');
    expect(appView.navigateUp()).toBe(true);
    expect(window.location.hash).toBe(origin);
    expect(appView.navDirection).toBe('backward');
  });

  it('移动端从模型连接详情逐级回到聊天，不会再回到刚离开的子页', () => {
    stubSplitLayout(false);
    appView.switchToSettings();
    appView.selectSettingsPage('models');
    appView.openModelProvider('deepseek');

    expect(appView.navigateUp()).toBe(true);
    expect(window.location.hash).toBe('#/settings/models');
    expect(appView.navigateUp()).toBe(true);
    expect(window.location.hash).toBe('#/settings');
    expect(appView.navigateUp()).toBe(true);
    expect(appView.current).toBe('chat');
    expect(appView.navigateUp()).toBe(false);
  });

  it('桌面端设置是两栏，设置页的上一级直接是聊天', () => {
    stubSplitLayout(true);
    appView.selectSettingsPage('appearance');
    expect(appView.navigateUp()).toBe(true);
    expect(appView.current).toBe('chat');
  });

  it('插件页先退出详情，再回到聊天', () => {
    stubSplitLayout(false);
    appView.switchToPlugins('skills');
    appView.openPluginDetail('skills', 'skill-a');

    expect(appView.navigateUp()).toBe(true);
    expect(appView.pluginDetail).toBeNull();
    expect(appView.navigateUp()).toBe(true);
    expect(appView.current).toBe('chat');
    expect(window.location.hash).toBe('#/chat');
  });

  it('MCP 新建页返回 MCP 列表', () => {
    appView.switchToPlugins('mcp');
    appView.openPluginDetail('mcp', 'new');
    expect(window.location.hash).toBe('#/plugins/mcp/new');
    expect(appView.navigateUp()).toBe(true);
    expect(appView.pluginDetail).toBeNull();
    expect(window.location.hash).toBe('#/plugins/mcp');
  });

  it('关闭市场时书签和应用内导航都进入已安装插件页', () => {
    window.history.replaceState(null, '', '#/plugins/discover/market/remote/demo/example');
    const disconnect = appView.connectLocation();
    try {
      expect(window.location.hash).toBe('#/plugins/apps');
      appView.switchToChat();
      appView.openPluginMarketplace();
      expect(window.location.hash).toBe('#/plugins/apps');
      expect(appView.pluginMarketplacePage).toBeNull();
    } finally {
      disconnect();
    }
  });

  it('市场插件详情返回市场列表，再回到发现页', ({ onTestFinished }) => {
    const enabled = vi.spyOn(features, 'isFeatureEnabled')
      .mockImplementation((feature) => feature === features.BuildFeature.PluginMarketplace);
    onTestFinished(() => enabled.mockRestore());
    const reference = { marketplace: { type: 'remote', name: 'demo' }, name: 'example' } as const;
    appView.openMarketplacePlugin(reference);
    expect(appView.pluginMarketplacePage).toEqual({ type: 'detail', reference });
    expect(appView.pluginPackageDetail).toBeNull();
    expect(appView.navigateUp()).toBe(true);
    expect(window.location.hash).toBe('#/plugins/discover/market');
    expect(appView.pluginMarketplacePage).toEqual({ type: 'list' });
    expect(appView.navigateUp()).toBe(true);
    expect(window.location.hash).toBe('#/plugins/discover');
  });

  it('MCP 市场服务页逐级返回 MCP 市场和发现页', () => {
    appView.openPluginDetail('discover', 'registry:github:demo');
    expect(appView.navigateUp()).toBe(true);
    expect(window.location.hash).toBe('#/plugins/discover/registry');
    expect(appView.navigateUp()).toBe(true);
    expect(window.location.hash).toBe('#/plugins/discover');
  });

  it('MCP 编辑页逐级返回该服务详情和 MCP 列表', () => {
    appView.switchToPlugins('mcp');
    appView.openPluginDetail('mcp', 'edit:filesystem');
    expect(appView.navigateUp()).toBe(true);
    expect(window.location.hash).toBe('#/plugins/mcp/server%3Afilesystem');
    expect(appView.navigateUp()).toBe(true);
    expect(window.location.hash).toBe('#/plugins/mcp');
  });
});
