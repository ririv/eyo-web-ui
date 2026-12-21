// @vitest-environment jsdom
import { AppPluginCapability, type ApplicationPluginManagerState, type UiIcon } from '@ririv/app-plugin-runtime';
import { flushSync, mount, tick, unmount, type ComponentProps } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { expect, it, vi } from 'vitest';
import type { AppPluginListItem } from '$lib/plugins/appPluginList';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import * as developmentFeatures from '$lib/developmentFeatures';
import * as m from '$lib/paraglide/messages.js';
import { appView } from '$lib/stores/appState.svelte';
import AppPluginsTab from './AppPluginsTab.svelte';

const manager = vi.hoisted(() => {
  let state: ApplicationPluginManagerState = { type: 'ready', operation: { type: 'idle' } };
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setState(next: ApplicationPluginManagerState) {
      state = next;
      for (const listener of listeners) listener();
    },
  };
});

it('提供与所需服务只在详情显示，列表仍锁定正在使用的提供方', async () => {
  const consumer: AppPluginListItem = {
    id: 'browser', name: '文件浏览器', version: '1', description: '',
    icon: { mount() {} }, configuration: [], capabilities: [AppPluginCapability.UiSlots],
    providedServices: [],
    activation: 'enabled', state: { type: 'active', version: '1' },
    requirements: [
      { id: 'filePreview', label: m.plugins_service_file_preview(), providerName: 'Preview Engine' },
      { id: 'search', label: m.mock_plugin_service_search(), providerName: 'Search Engine' },
    ],
  };
  const provider: AppPluginListItem = {
    ...consumer, id: 'preview', name: 'Preview Engine', requirements: [], requiredBy: ['文件浏览器'],
    providedServices: [m.plugins_service_file_preview()],
  };
  const office: AppPluginListItem = {
    ...consumer, id: 'office', name: 'Office preview', providedServices: [m.plugins_service_office()],
    requirements: [
      { id: 'word', label: m.plugins_service_word(), providerName: 'Word Preview' },
      { id: 'excel', label: m.plugins_service_excel(), providerName: 'Excel Preview' },
      { id: 'powerpoint', label: m.plugins_service_powerpoint(), providerName: 'PowerPoint Preview' },
    ],
  };
  const betterOffice: AppPluginListItem = {
    ...office,
    id: 'betteroffice',
    name: 'BetterOffice',
    requirements: [],
    providedServices: ['Office', 'Word', 'Excel', 'PowerPoint'],
  };
  const detail = fromStore(writable<ComponentProps<typeof AppPluginsTab>['detail']>(null));
  const onToggle = vi.fn();
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(AppPluginsTab, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc: async () => ({ config: {} }) }]]),
    props: {
      get detail() { return detail.current; }, plugins: [consumer, provider, office, betterOffice],
      onDetailTitle: vi.fn(), available: true, showBuiltIn: true, onToggle, onConfigure: async () => true,
    },
  });
  try {
    const dependency = m.plugins_requires_service({ name: m.plugins_service_file_preview() });
    const dependenciesTitle = m.plugins_required_services();
    const providerHint = m.plugins_service_provider({ name: provider.name });
    const reason = m.plugins_required_by({ names: consumer.name });
    const providedTitle = m.plugins_provided_services();
    const providedNames = () => [...host.querySelectorAll(`section[aria-label="${providedTitle}"] li`)]
      .map((item) => item.textContent?.trim());
    flushSync();
    expect(host.textContent).not.toContain(dependency);
    expect(host.textContent).not.toContain(dependenciesTitle);
    expect(host.textContent).not.toContain(providerHint);
    expect(host.textContent).not.toContain(providedTitle);
    expect([...host.querySelectorAll('p')].some((paragraph) => paragraph.textContent?.includes(reason))).toBe(false);
    const label = m.plugins_toggle_app_plugin({ name: provider.name });
    const lockedSwitch = host.querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${label}"]`)!;
    expect(lockedSwitch.getAttribute('aria-disabled')).toBe('true');
    lockedSwitch.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    flushSync();
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toContain(reason);
    lockedSwitch.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    flushSync();
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
    lockedSwitch.dispatchEvent(new PointerEvent('click', { bubbles: true, pointerType: 'touch' }));
    flushSync();
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toContain(reason);
    expect(lockedSwitch.getAttribute('aria-checked')).toBe('true');
    expect(onToggle).not.toHaveBeenCalled();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    flushSync();
    expect(document.body.querySelector('[role="tooltip"]')).toBeNull();
    detail.current = { tab: 'apps', source: 'builtIn', id: consumer.id, page: 'settings' };
    flushSync();
    expect(host.textContent).not.toContain(providedTitle);
    expect([...host.querySelectorAll('h2')].filter((heading) => heading.textContent === dependenciesTitle)).toHaveLength(1);
    const lines = [...host.querySelectorAll(`section[aria-label="${dependenciesTitle}"] li`)]
      .map((line) => line.textContent?.replace(/\s+/g, ' ').trim());
    expect(lines).toEqual([
      `${m.plugins_service_file_preview()} · ${providerHint}`,
      `${m.mock_plugin_service_search()} · ${m.plugins_service_provider({ name: 'Search Engine' })}`,
    ]);
    detail.current = { tab: 'apps', source: 'builtIn', id: provider.id, page: 'settings' };
    flushSync();
    expect(providedNames()).toEqual([m.plugins_service_file_preview()]);
    expect(host.textContent).not.toContain(dependenciesTitle);
    expect(host.textContent).toContain(reason);
    detail.current = { tab: 'apps', source: 'builtIn', id: office.id, page: 'settings' };
    flushSync();
    expect(providedNames()).toEqual([m.plugins_service_office()]);
    expect(host.textContent).toContain(dependenciesTitle);
    expect(host.textContent!.indexOf(providedTitle)).toBeLessThan(host.textContent!.indexOf(dependenciesTitle));
    detail.current = { tab: 'apps', source: 'builtIn', id: betterOffice.id, page: 'settings' };
    flushSync();
    expect(providedNames()).toEqual(['Office', 'Word', 'Excel', 'PowerPoint']);
    const builtInBadge = [...host.querySelectorAll('header span.inline-flex')].find(
      (badge) => badge.textContent?.trim() === m.plugins_builtin_packages(),
    );
    const serviceBadges = [...host.querySelectorAll(`section[aria-label="${providedTitle}"] li > span`)];
    expect(builtInBadge?.classList.contains('backdrop-blur-sm')).toBe(true);
    expect(builtInBadge?.parentElement?.classList.contains('items-center')).toBe(true);
    expect(serviceBadges.map((badge) => badge.className)).toEqual(
      Array.from({ length: 4 }, () => builtInBadge?.className),
    );
    expect(serviceBadges.every((badge) => badge.parentElement?.classList.contains('flex'))).toBe(true);
  } finally {
    await unmount(component);
    host.remove();
  }
});

vi.mock('$lib/plugins/applicationPluginContext', () => ({ useApplicationPlugins: () => manager }));
vi.mock('$lib/plugins/pluginRuntimeContext', () => ({
  useAppPluginRuntime: () => ({ subscribe: () => () => {} }),
}));

it.each(['apps', 'extensions'] as const)('%s 只在独立详情页显示插件版本', async (tab) => {
  using feature = vi.spyOn(developmentFeatures, 'isFeatureEnabled');
  feature.mockImplementation((name) => name === developmentFeatures.BuildFeature.ApplicationPlugins);
  appView.switchToPlugins(tab);
  const plugin: AppPluginListItem = {
    id: 'built-in-plugin',
    name: 'built-in-plugin',
    version: '1.2.3',
    description: '',
    icon: { mount: () => () => {} },
    configuration: [],
    capabilities: [AppPluginCapability.UiSlots],
    providedServices: [],
    activation: 'disabled',
    state: { type: 'inactive' },
  };
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(AppPluginsTab, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc: async () => ({ config: {} }) }]]),
    props: {
      tab,
      get detail() {
        return appView.pluginPackageDetail;
      },
      plugins: [plugin],
      available: true,
      showBuiltIn: true,
      onDetailTitle: vi.fn(),
      onToggle: vi.fn(),
      onConfigure: async () => true,
    },
  });

  try {
    await tick();
    const label = tab === 'apps'
      ? m.plugins_open_package_overview({ name: plugin.name })
      : m.plugins_open_package_settings({ name: plugin.name });
    const row = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
    expect(row.textContent).toContain(plugin.name);
    expect(host.textContent).not.toContain(plugin.version);
    row.click();
    await tick();
    const header = host.querySelector('article header')!;
    expect(header.querySelector('h1')?.textContent).toBe(plugin.name);
    expect(host.textContent).not.toContain(plugin.version);

    const details = [...header.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === m.plugins_package_info(),
    )!;
    details.click();
    await tick();
    const versionLabel = [...host.querySelectorAll('article dl dt')].find(
      (label) => label.textContent === m.plugins_package_info_version(),
    );
    expect(versionLabel?.nextElementSibling?.textContent).toBe(plugin.version);
  } finally {
    await unmount(component);
    host.remove();
    appView.switchToPlugins('apps');
  }
});

it('串行期间只让当前插件显出禁用样式，其它图标保持原位', async () => {
  const icon: UiIcon = {
    mount: vi.fn((host: HTMLElement) => {
      const glyph = document.createElement('span');
      glyph.dataset.testIcon = '';
      host.append(glyph);
      return () => glyph.remove();
    }),
  };
  const makePlugin = (id: string): AppPluginListItem => ({
    id,
    name: id,
    version: '1',
    description: '',
    icon,
    configuration: [],
    capabilities: [AppPluginCapability.UiSlots],
    providedServices: [],
    activation: 'disabled',
    state: { type: 'inactive' },
  });
  const plugins = fromStore(writable([makePlugin('first-plugin'), makePlugin('second-plugin')]));
  const onToggle = vi.fn((id: string) => {
    manager.setState({ type: 'ready', operation: { type: 'changing', pluginId: id } });
    plugins.current = plugins.current.map((entry) => ({ ...entry }));
  });
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(AppPluginsTab, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc: async () => ({ config: {} }) }]]),
    props: {
      detail: null,
      tab: 'extensions',
      onDetailTitle: vi.fn(),
      get plugins() {
        return plugins.current;
      },
      available: true,
      showBuiltIn: true,
      onToggle,
      onConfigure: async () => true,
    },
  });

  try {
    await tick();
    const glyphs = [...host.querySelectorAll('[data-test-icon]')];
    const [first, second] = host.querySelectorAll<HTMLButtonElement>('[role="switch"]');
    first!.click();
    flushSync();
    expect(first!.disabled).toBe(true);
    expect(second!.disabled).toBe(true);
    expect(first!.classList.contains('disabled:opacity-100!')).toBe(false);
    expect(second!.classList.contains('disabled:opacity-100!')).toBe(true);
    second!.click();
    expect(onToggle).toHaveBeenCalledExactlyOnceWith('first-plugin', true);

    manager.setState({ type: 'ready', operation: { type: 'idle' } });
    plugins.current = plugins.current.map((entry) => ({ ...entry }));
    flushSync();
    expect(second!.disabled).toBe(false);
    expect(icon.mount).toHaveBeenCalledTimes(2);
    expect([...host.querySelectorAll('[data-test-icon]')]).toEqual(glyphs);
  } finally {
    await unmount(component);
    host.remove();
    manager.setState({ type: 'ready', operation: { type: 'idle' } });
  }
});
