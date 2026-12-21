// @vitest-environment jsdom
import { mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
import { MockBridgeImpl } from '$lib/bridge/mock';
import { parseMcpPluginPage } from '$lib/navigation/mcpPluginPage';
import { dialogStore } from '$lib/stores/dialogStore.svelte';
import * as m from '$lib/paraglide/messages.js';
import { appView } from '$lib/stores/appState.svelte';
import McpServersTab from './McpServersTab.svelte';
import McpServerActions from './McpServerActions.svelte';

it('服务操作菜单随短文案收窄，同时保留常规行高', async () => {
  const component = mount(McpServerActions, {
    target: document.body,
    props: { canEdit: true, canReload: true, onEdit: vi.fn(), onRemove: vi.fn(), onReload: vi.fn() },
  });
  try {
    document.querySelector<HTMLButtonElement>(`button[aria-label="${m.common_more()}"]`)!.click();
    await tick();
    const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
    expect(menu.classList.contains('w-max')).toBe(true);
    expect(menu.classList.contains('min-w-40')).toBe(false);
    const items = [...menu.querySelectorAll('[role="menuitem"]')];
    expect(items.map((item) => item.textContent?.trim())).toEqual([
      m.common_edit(), m.plugins_reload_mcp_server(), m.common_remove(),
    ]);
    expect(items.every((item) => item.classList.contains('min-h-10'))).toBe(true);
  } finally {
    await unmount(component);
  }
});

it('同一宿主切换详情和重新打开均复用轻量清单，只有手动刷新会重新请求', async () => {
  const mock = new MockBridgeImpl(() => {});
  const mcpServerStatusList = vi.fn((params: Parameters<BridgeClient['mcpServerStatusList']>[0]) =>
    mock.mcpServerStatusList(params),
  );
  const configRead = vi.fn(() => mock.callV2('config/read'));
  const context = new Map([[BRIDGE_CONTEXT_KEY, { mcpServerStatusList, configRead }]]);
  const target = document.body.appendChild(document.createElement('div'));
  const render = (page: Parameters<typeof parseMcpPluginPage>[0] = null) => mount(McpServersTab, {
    target, context, props: { page: parseMcpPluginPage(page) },
  });
  let view = render();
  try {
    const filesystem = () => target.querySelector(`button[aria-label="${m.plugins_mcp_open_details({ name: 'filesystem' })}"]`);
    await vi.waitFor(() => expect(filesystem()?.textContent).toContain(m.plugins_tools_count({ count: 2 })));
    expect(filesystem()?.querySelector('.lucide-play')).toBeNull();
    expect(mcpServerStatusList).toHaveBeenCalledExactlyOnceWith({ detail: 'toolsAndAuthOnly' });
    expect(configRead).toHaveBeenCalledExactlyOnceWith({ includeLayers: false });

    await unmount(view);
    view = render('server:filesystem');
    await tick();
    expect(target.querySelector('article')?.textContent).toContain('Read File');
    await unmount(view);
    view = render();
    await tick();
    expect(filesystem()?.textContent).toContain(m.plugins_tools_count({ count: 2 }));
    expect(mcpServerStatusList).toHaveBeenCalledTimes(1);

    const refresh = target.querySelector<HTMLButtonElement>(`button[title="${m.plugins_refresh_mcp_servers()}"]`)!;
    refresh.click();
    refresh.click();
    await vi.waitFor(() => expect(mcpServerStatusList).toHaveBeenCalledTimes(2));
    expect(configRead).toHaveBeenCalledTimes(2);
  } finally {
    await unmount(view);
    target.remove();
  }
});

it('Mock 全量清单包含资源，轻量清单保留工具但不返回资源', async () => {
  const mock = new MockBridgeImpl(() => {});
  const full = (await mock.mcpServerStatusList({ serverName: 'filesystem', detail: 'full' })).data[0];
  const light = (await mock.mcpServerStatusList({ serverName: 'filesystem', detail: 'toolsAndAuthOnly' })).data[0];
  expect(full.resources).toHaveLength(1);
  expect(full.resourceTemplates).toHaveLength(1);
  expect(light.resources).toEqual([]);
  expect(light.resourceTemplates).toEqual([]);
  expect(light.tools).toEqual(full.tools);
});

it('本地配置先显示：目录超时保留服务开关，只重试失败的服务', async () => {
  const mock = new MockBridgeImpl(() => {});
  type CatalogResult = Awaited<ReturnType<BridgeClient['mcpServerStatusList']>>;
  const catalog = await mock.callV2<CatalogResult>('mcpServerStatus/list', { detail: 'toolsAndAuthOnly' });
  const first = Promise.withResolvers<typeof catalog>();
  const retry = Promise.withResolvers<typeof catalog>();
  const list = vi.fn<BridgeClient['mcpServerStatusList']>().mockImplementationOnce(() => first.promise)
    .mockImplementationOnce(() => retry.promise);
  const configRead = vi.fn(() => mock.callV2('config/read'));
  const target = document.body.appendChild(document.createElement('div'));
  const view = mount(McpServersTab, {
    target,
    props: { page: { type: 'list' } },
    context: new Map([[BRIDGE_CONTEXT_KEY, { mcpServerStatusList: list, configRead }]]),
  });
  try {
    const row = (name: string) => target.querySelector(`button[aria-label="${m.plugins_mcp_open_details({ name })}"]`);
    const toggle = () => target.querySelector<HTMLButtonElement>(
      `button[aria-label="${m.plugins_toggle_mcp_server({ name: 'filesystem' })}"]`,
    );
    await vi.waitFor(() => expect(row('filesystem')?.textContent).toContain(m.plugins_mcp_tools_loading()));
    const originalToggle = toggle();
    expect(originalToggle?.disabled).toBe(false);
    expect(row('search')?.textContent).toContain(m.plugins_tools_count({ count: 0 }));

    first.resolve({ ...catalog, data: catalog.data.map((item) => ({
      ...item, tools: {}, toolsError: 'MCP startup timed out',
    })) });
    await vi.waitFor(() => expect(row('filesystem')?.textContent).toContain(m.plugins_mcp_details_tools_failed()));
    expect(row('filesystem')?.textContent).not.toContain(m.plugins_tools_count({ count: 0 }));
    expect(toggle()).toBe(originalToggle);

    const retryButton = target.querySelector<HTMLButtonElement>(
      `button[title="${m.plugins_mcp_tools_retry_named({ name: 'filesystem' })}"]`,
    );
    expect(retryButton).not.toBeNull();
    retryButton!.click();
    await vi.waitFor(() => expect(row('filesystem')?.textContent).toContain(m.plugins_mcp_tools_loading()));
    expect(list.mock.calls).toEqual([
      [{ detail: 'toolsAndAuthOnly' }],
      [{ detail: 'toolsAndAuthOnly', serverName: 'filesystem' }],
    ]);
    retry.resolve(catalog);
    await vi.waitFor(() => expect(row('filesystem')?.textContent).toContain(m.plugins_tools_count({ count: 2 })));
    expect(configRead).toHaveBeenCalledOnce();
  } finally {
    first.resolve(catalog);
    retry.resolve(catalog);
    await unmount(view);
    target.remove();
  }
});

it('开关服务后，工具数更新但服务顺序和已发现的图标不变', async () => {
  const bridge = new MockBridgeImpl(() => {});
  await bridge.callV2('config/value/write', {
    keyPath: 'mcp_servers.search',
    value: { url: 'https://mcp.example.com/search', enabled: true },
    mergeStrategy: 'replace',
  });
  const target = document.createElement('div');
  document.body.append(target);
  const component = mount(McpServersTab, {
    target,
    props: { page: { type: 'list' } },
    context: new Map([[BRIDGE_CONTEXT_KEY, {
      mcpServerStatusList: () => bridge.mcpServerStatusList(),
      configRead: () => bridge.callV2('config/read'),
      configValueWrite: (params: Parameters<BridgeClient['configValueWrite']>[0]) =>
        bridge.callV2('config/value/write', params),
      mcpServerReload: () => bridge.mcpServerReload(),
    }]]),
  });
  try {
    const button = (name: string) => target.querySelector<HTMLButtonElement>(
      `button[aria-label="${m.plugins_mcp_open_details({ name })}"]`,
    );
    await vi.waitFor(() => expect(button('search')?.textContent).toContain(m.plugins_tools_count({ count: 1 })));
    const filesystemIcon = () => button('filesystem')?.querySelector('img')?.getAttribute('src');
    await vi.waitFor(() => expect(filesystemIcon()).toMatch(/^data:image\//));
    const discoveredIcon = filesystemIcon();
    const toggle = target.querySelector<HTMLButtonElement>(
      `button[aria-label="${m.plugins_toggle_mcp_server({ name: 'filesystem' })}"]`,
    )!;
    for (const [enabled, toolCount] of [[false, 0], [true, 2]] as const) {
      toggle.click();
      await vi.waitFor(() => expect(button('filesystem')?.textContent).toContain(
        m.plugins_tools_count({ count: toolCount }),
      ));
      expect(toggle.getAttribute('aria-checked')).toBe(String(enabled));
      expect(filesystemIcon()).toBe(discoveredIcon);
      expect(button('filesystem')!.compareDocumentPosition(button('search')!)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    }
  } finally {
    await unmount(component);
    target.remove();
  }
});

it('服务详情独立展示版本，并在开关下方复用操作菜单', async () => {
  appView.switchToPlugins('mcp');
  const target = document.createElement('div');
  document.body.append(target);
  const bridge = new MockBridgeImpl(() => {});
  const confirm = vi.spyOn(dialogStore, 'confirm').mockImplementation(() => {});
  const list = vi.fn((params: Parameters<BridgeClient['mcpServerStatusList']>[0]) =>
    bridge.mcpServerStatusList(params),
  );
  const configValueWrite = vi.fn((params: Parameters<BridgeClient['configValueWrite']>[0]) =>
    bridge.callV2('config/value/write', params),
  );
  const component = mount(McpServersTab, {
    target,
    props: { get page() { return parseMcpPluginPage(appView.pluginDetail); } },
    context: new Map([[BRIDGE_CONTEXT_KEY, {
      mcpServerStatusList: list,
      configRead: () => bridge.callV2('config/read'),
      configValueWrite,
      mcpServerReload: () => bridge.mcpServerReload(),
    }]]),
  });
  try {
    const openDetails = () => target.querySelector<HTMLButtonElement>(
      `button[aria-label="${m.plugins_mcp_open_details({ name: 'filesystem' })}"]`,
    );
    await vi.waitFor(() => expect(openDetails()).not.toBeNull());
    await vi.waitFor(() => expect(openDetails()?.querySelector('img')).not.toBeNull());
    expect(openDetails()?.textContent).not.toContain('1.0.0');
    const listIcon = openDetails()!.querySelector('img')!.getAttribute('src');
    const search = target.querySelector(`button[aria-label="${m.plugins_mcp_open_details({ name: 'search' })}"]`);
    expect(search?.querySelector('img')).toBeNull();
    expect(search?.querySelector('svg')).not.toBeNull();
    openDetails()!.click();
    await tick();
    await vi.waitFor(() => expect(target.querySelector('article header img')?.getAttribute('src')).toBe(listIcon));
    expect(target.querySelector('article')?.textContent).toContain('Read File');
    expect(target.querySelector('article')?.textContent).toContain('List Directory');
    expect(target.querySelector('input')).toBeNull();
    expect(target.querySelector('article header')?.textContent).not.toContain('1.0.0');
    const metadata = target.querySelector('article > header + dl');
    expect([...metadata!.querySelectorAll('dt')].map((term) => term.textContent)).toEqual([
      m.plugins_package_info_version(),
    ]);
    expect(metadata?.querySelector('dd')?.textContent).toBe('1.0.0');
    const toggleLabel = m.plugins_toggle_mcp_server({ name: 'filesystem' });
    const toggle = () => target.querySelector<HTMLButtonElement>(
      `article header button[role="switch"][aria-label="${toggleLabel}"]`,
    );
    async function openMenu() {
      const more = target.querySelector<HTMLButtonElement>(`article header button[aria-label="${m.common_more()}"]`)!;
      expect(toggle()?.nextElementSibling?.contains(more)).toBe(true);
      more.click();
      await tick();
      return [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    }
    expect(toggle()?.getAttribute('aria-checked')).toBe('true');
    const menu = await openMenu();
    expect(menu.map((item) => item.textContent?.trim())).toEqual([
      m.common_edit(), m.plugins_reload_mcp_server(), m.common_remove(),
    ]);
    menu[1]!.click();
    await vi.waitFor(() => expect(list).toHaveBeenCalledWith({
      detail: 'toolsAndAuthOnly', serverName: 'filesystem',
    }));
    (await openMenu())[0]!.click();
    await tick();
    expect(target.querySelector<HTMLInputElement>('#mcp-name')?.value).toBe('filesystem');
    expect(appView.navigateUp()).toBe(true);
    await tick();
    expect(target.querySelector('article')?.textContent).toContain('Read File');

    toggle()!.click();
    await vi.waitFor(() => {
      expect(toggle()?.getAttribute('aria-checked')).toBe('false');
      expect(target.querySelector('article ul')).toBeNull();
      expect(configValueWrite).toHaveBeenCalledWith(expect.objectContaining({
        keyPath: 'mcp_servers.filesystem',
        value: expect.objectContaining({ enabled: false }),
      }));
    });
    expect(appView.navigateUp()).toBe(true);
    await tick();
    const listToggle = target.querySelector(`button[role="switch"][aria-label="${toggleLabel}"]`);
    expect(listToggle?.getAttribute('aria-checked')).toBe('false');

    openDetails()!.click();
    await tick();
    (await openMenu())[2]!.click();
    expect(confirm).toHaveBeenCalledOnce();
    expect(appView.pluginDetail).toBe('server:filesystem');
    confirm.mock.calls[0]![0].onConfirm();
    await vi.waitFor(() => {
      expect(appView.pluginDetail).toBeNull();
      expect(openDetails()).toBeNull();
    });
  } finally {
    confirm.mockRestore();
    await unmount(component);
    target.remove();
    appView.switchToPlugins('mcp');
  }
});
