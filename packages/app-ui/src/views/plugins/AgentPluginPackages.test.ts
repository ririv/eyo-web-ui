// @vitest-environment jsdom
import { mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import { MockBridgeImpl } from '$lib/bridge/mock';
import { mockWorkspaceDemoPlugin } from '$lib/bridge/mock/fixtures/workspaceDemoPlugin';
import * as m from '$lib/paraglide/messages.js';
import { writable } from 'svelte/store';
import { AppPluginCapability } from '@ririv/app-plugin-runtime';
import { hookEventLabel } from '@ririv/agent-ui';
import { filePreviewPluginManifest } from '@ririv/plugin-file-preview/manifest';
import { imagePreviewManifest } from '@ririv/plugin-image-preview/manifest';
import { AGENT_PLUGIN_BACKGROUND_CONTEXT } from '$lib/plugins/agentPluginBackground';
import { appView } from '$lib/stores/appState.svelte';
import AppPluginsTab from './AgentPluginPackages.test.svelte';

vi.mock('$lib/plugins/applicationPluginContext', () => ({
  useApplicationPlugins: () => ({
    getState: () => ({ type: 'ready', operation: { type: 'idle' } }),
    subscribe: () => () => {},
  }),
}));

it('已安装插件区分声明、宿主信任和停用，不混入另一市场的同名插件', async () => {
  const mock = new MockBridgeImpl(() => {});
  const name = 'market-workspace-demo';
  await mock.callV2('marketplace/add', { source: '/mock/other-market' });
  for (const market of ['claude-demo', 'added-market']) {
    await mock.callV2('plugin/install', {
      marketplacePath: `/mock/marketplaces/${market}/.claude-plugin/marketplace.json`,
      pluginName: name,
    });
  }
  const id = `${name}@claude-demo`;
  appView.openPluginPackage(id, 'installed', 'apps');
  const target = document.body.appendChild(document.createElement('div'));
  const component = mount(AppPluginsTab, {
    target,
    context: new Map<symbol, unknown>([
      [BRIDGE_CONTEXT_KEY, { rpc: mock.callV2.bind(mock) }],
      [AGENT_PLUGIN_BACKGROUND_CONTEXT, { ...writable({ type: 'none' }), refresh: async () => {} }],
    ]),
    props: {
      get detail() { return appView.pluginPackageDetail; },
      plugins: [], available: true, showBuiltIn: false, onDetailTitle: vi.fn(),
      onToggle: vi.fn(), onConfigure: async () => true,
    },
  });
  const section = () => target.querySelector(`section[aria-label="${m.plugins_market_hooks()}"]`);
  const declaration = m.plugins_package_hook_declared({ events: hookEventLabel('preToolUse') });
  try {
    await vi.waitFor(() => expect(section()?.textContent).toContain(m.plugins_package_hook_untrusted()));
    expect(section()?.textContent).toContain(declaration);
    expect(section()?.textContent).toContain('echo claude-demo');
    expect(section()?.textContent).not.toContain('echo added-market');
    target.querySelector<HTMLButtonElement>('article [role="switch"]')!.click();
    await vi.waitFor(() => expect(section()?.textContent).toContain(m.plugins_package_hook_plugin_disabled()));
    expect(section()?.textContent).toContain(declaration);
    expect(section()?.textContent).not.toContain(m.plugins_package_hook_untrusted());
    expect(section()?.textContent).not.toContain('echo claude-demo');
  } finally {
    await unmount(component);
    appView.switchToPlugins('apps');
    target.remove();
  }
});

it.each(['cancel', 'confirm'] as const)('审查后选择 %s 才决定是否安装', async (action) => {
  const mock = new MockBridgeImpl(() => {});
  const { name, description, author } = mockWorkspaceDemoPlugin.manifest;
  const encodedId = encodeURIComponent(mockWorkspaceDemoPlugin.id);
  appView.switchToPlugins('apps');
  const rpc = vi.fn((method: string, params?: Record<string, unknown>) =>
    mock.callV2(method, params),
  );
  const target = document.createElement('div');
  document.body.append(target);
  const component = mount(AppPluginsTab, {
    target,
    context: new Map<symbol, unknown>([
      [BRIDGE_CONTEXT_KEY, { rpc, pickDirectory: async () => '/mock/workspace-demo' }],
      [AGENT_PLUGIN_BACKGROUND_CONTEXT, { ...writable({ type: 'none' }), refresh: async () => {} }],
    ]),
    props: {
      get detail() { return appView.pluginPackageDetail; },
      onDetailTitle: vi.fn(),
      plugins: [{
        id: filePreviewPluginManifest.id,
        name: 'Built-in example',
        version: '1',
        description: 'Built-in description',
        icon: { mount() {} },
        configuration: [{
          type: 'boolean',
          key: 'showLabel',
          label: 'Show label',
          description: 'Show a label in the app',
          value: true,
        }],
        capabilities: [],
        providedServices: [],
        activation: 'enabled',
        state: { type: 'active', version: '1' },
      }, {
        id: imagePreviewManifest.id,
        name: 'Built-in extension',
        version: '1',
        description: 'Extension description',
        icon: { mount() {} },
        configuration: [{
          type: 'boolean',
          key: 'extensionOption',
          label: 'Extension option',
          description: 'Configuration only on the extension page',
          value: true,
        }],
        capabilities: [AppPluginCapability.UiSlots],
        providedServices: [],
        activation: 'disabled',
        state: { type: 'inactive' },
      }],
      get tab() { return appView.activePluginTab === 'extensions' ? 'extensions' : 'apps'; },
      showBuiltIn: true,
      available: true,
      onToggle: vi.fn(),
      onConfigure: async () => true,
    },
  });
  const button = (root: ParentNode, title: string) =>
    [...root.querySelectorAll('button')].find(
      (element) => element.title === title || element.textContent?.trim() === title,
    );
  const select = () => button(target, m.plugins_add());
  const review = () =>
    [...document.querySelectorAll('[role="dialog"]')].findLast(
      (element) => element.getAttribute('aria-label') === m.plugins_agent_packages_review(),
    );
  const showInfo = async (name: string) => {
    button(target, m.plugins_package_info())!.click();
    const title = m.plugins_package_info_title({ name });
    const page = () => [...target.querySelectorAll('article')].find(
      (element) => element.getAttribute('aria-label') === title,
    );
    await vi.waitFor(() => expect(page()).toBeDefined());
    expect(window.location.hash).toMatch(/\/info$/);
    expect(target.querySelector('[role="dialog"]')).toBeNull();
    return page()!;
  };
  try {
    await vi.waitFor(() => expect(select()).toBeDefined());
    select()!.click();
    await vi.waitFor(() => expect(review()?.textContent).toContain('stdio'));
    expect(rpc).not.toHaveBeenCalledWith('ext/pluginPackage/install', expect.anything());
    if (action === 'cancel') {
      button(review()!, m.common_close())!.click();
      expect(rpc).not.toHaveBeenCalledWith('ext/pluginPackage/install', expect.anything());
    } else {
      button(review()!, m.plugins_package_install())!.click();
      await vi.waitFor(() => expect(target.textContent).toContain(name));
      // jsdom 的动画替身不会推进时间，显式完成审查抽屉的退出。
      review()!.querySelector('[role="group"]')!.parentElement!.dispatchEvent(new Event('outroend'));
      await vi.waitFor(() => expect(select()?.disabled).toBe(false));
      expect(target.textContent).toContain(m.plugins_tabs_skills());
      expect(target.textContent).toContain(m.plugins_tabs_mcp());
      expect(target.textContent).toContain(m.plugins_package_capability_extension());
      const list = target.querySelector('section[aria-label]')!;
      expect(list.textContent).toContain('Built-in example');
      expect(list.textContent).toContain(name);
      expect(list.textContent).toContain(m.plugins_builtin_packages());
      expect(list.querySelectorAll('button[aria-label] svg.lucide-package[width="20"]')).toHaveLength(3);
      expect(target.querySelector('h2')).toBeNull();
      expect(list.querySelector('.rounded-card')).toBeNull();
      const search = target.querySelector('input')!;
      search.value = name.toUpperCase();
      search.dispatchEvent(new Event('input', { bubbles: true }));
      await tick();
      expect(list.textContent).not.toContain('Built-in example');
      expect(list.textContent).toContain(name);
      target.querySelector<HTMLButtonElement>(
        `button[aria-label="${m.plugins_open_package_overview({ name })}"]`,
      )!.click();
      await tick();
      const detail = target.querySelector('article')!;
      expect(detail.textContent).toContain(description);
      expect(detail.querySelector('header svg.lucide-package[width="24"]')).not.toBeNull();
      for (const skill of mockWorkspaceDemoPlugin.contents.skills) {
        expect(detail.querySelector(`section[aria-label="${m.plugins_tabs_skills()}"]`)?.textContent).toContain(skill.name);
      }
      for (const server of mockWorkspaceDemoPlugin.contents.mcpServers) {
        expect(detail.querySelector(`section[aria-label="${m.plugins_tabs_mcp()}"]`)?.textContent).toContain(server);
      }
      expect(detail.textContent).toContain(m.plugins_package_extension_background());
      expect(detail.textContent).not.toContain('v1.0.0');
      expect(detail.querySelector('header')?.textContent).not.toContain(m.plugins_builtin_packages());
      expect(detail.querySelector('.rounded-card')).toBeNull();
      const installedInfo = await showInfo(name);
      expect(installedInfo.textContent).toContain(description);
      expect(installedInfo.textContent).toContain('1.0.0');
      expect(installedInfo.textContent).toContain(author.name);
      expect(installedInfo.querySelector('[role="switch"]')).toBeNull();
      expect(appView.navigateUp()).toBe(true);
      await tick();
      expect(window.location.hash).toBe(`#/plugins/apps/installed/${encodedId}`);
      expect(target.querySelector('article')?.textContent).toContain(description);
      expect(rpc).not.toHaveBeenCalledWith('config/batchWrite', expect.anything());
      expect(appView.navigateUp()).toBe(true);
      await tick();
      target.querySelector('input')!.value = '';
      target.querySelector('input')!.dispatchEvent(new Event('input', { bubbles: true }));
      await tick();
      target.querySelector<HTMLButtonElement>(
        `button[aria-label="${m.plugins_open_package_overview({ name: 'Built-in example' })}"]`,
      )!.click();
      await tick();
      expect(target.querySelector('article')?.textContent).toContain('Show label');
      expect(target.querySelector('article')?.textContent).toContain('Built-in description');
      expect(target.querySelector('article header')?.textContent).toContain(m.plugins_builtin_packages());
      expect(target.querySelector('article header svg.lucide-package[width="24"]')).not.toBeNull();
      const builtInInfo = await showInfo('Built-in example');
      expect(builtInInfo.textContent).toContain('Built-in description');
      expect(builtInInfo.textContent).not.toContain('Show label');
      expect(builtInInfo.textContent).not.toContain(m.plugins_package_info_author());
      expect(appView.navigateUp()).toBe(true);
      await tick();
      expect(target.querySelector('article')?.textContent).toContain('Show label');
      appView.switchToPlugins('extensions');
      await tick();
      const extensions = target.querySelector('section[aria-label]')!;
      expect(extensions.textContent).not.toContain('Built-in example');
      expect(extensions.textContent).toContain('Built-in extension');
      expect(extensions.textContent).toContain(name);
      expect(extensions.querySelector('svg.lucide-package')).toBeNull();
      expect(extensions.querySelector('button[aria-label] svg.lucide-plug')).not.toBeNull();
      expect(select()).toBeUndefined();
      target.querySelector<HTMLButtonElement>(
        `button[aria-label="${m.plugins_open_package_settings({ name })}"]`,
      )!.click();
      await tick();
      expect(window.location.hash).toBe(`#/plugins/extensions/installed/${encodedId}`);
      expect(button(target, m.plugins_agent_packages_background_use())).toBeDefined();
      const extensionSwitch = target.querySelector<HTMLButtonElement>('[role="switch"]')!;
      expect(extensionSwitch.disabled).toBe(false);
      extensionSwitch.click();
      await vi.waitFor(() =>
        expect(target.textContent).toContain(m.plugins_extensions_background_enable_first()),
      );
      expect(appView.navigateUp()).toBe(true);
      await tick();
      expect(target.querySelector('section[aria-label]')?.textContent).toContain(name);
      appView.switchToPlugins('apps');
      await tick();
      const installedSwitch = target.querySelector<HTMLButtonElement>(
        `button[role="switch"][aria-label="${m.plugins_toggle_app_plugin({ name })}"]`,
      );
      expect(installedSwitch?.getAttribute('aria-checked')).toBe('false');
      target.querySelector<HTMLButtonElement>(
        `button[aria-label="${m.plugins_open_package_overview({ name: 'Built-in extension' })}"]`,
      )!.click();
      await tick();
      expect(target.textContent).not.toContain('Extension option');
      button(target, m.plugins_extensions_open_settings())!.click();
      await tick();
      expect(target.textContent).toContain('Extension option');
    }
  } finally {
    await unmount(component);
    appView.switchToPlugins('apps');
    target.remove();
  }
});
