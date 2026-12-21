<script lang="ts">
  import { onMount, getContext } from 'svelte';
  import { LoaderCircle, RefreshCw } from '@lucide/svelte';
  import { IconButton, Switch } from '@ririv/shared-kit-svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { dialogStore } from '$lib/stores/dialogStore.svelte';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import McpEditor from '$lib/components/settings/McpEditor.svelte';
  import PluginListRow from './PluginListRow.svelte';
  import PluginList from './PluginList.svelte';
  import PluginTabToolbar from './PluginTabToolbar.svelte';
  import PluginAddFab from './PluginAddFab.svelte';
  import McpServerActions from './McpServerActions.svelte';
  import McpServerDetails from './McpServerDetails.svelte';
  import McpServerIcon from './McpServerIcon.svelte';
  import McpRegistryBrowserPage from './McpRegistryBrowserPage.svelte';
  import McpRegistryServerPage from './McpRegistryServerPage.svelte';
  import PluginPageScroll from './PluginPageScroll.svelte';
  import type { AppPageContentWidth } from '$lib/styles/appControls';
  import { mcpRegistryBrowserFor } from '$lib/plugins/mcpRegistryBrowser.svelte';
  import { mcpOauthLoginFor } from '$lib/plugins/mcpOauthLogin.svelte';
  import { appView, AppViewType } from '$lib/stores/appState.svelte';
  import { mcpPluginDetailKey, parseMcpPluginPage } from '$lib/navigation/mcpPluginPage';
  import type { TabContentDirection } from '$lib/navigation/tabContentMotion';
  import { mcpServerCatalogFor, type McpServerItem } from '$lib/plugins/mcpServerCatalog.svelte';
  import { serializeMcpConfig, type McpConfig } from '$lib/plugins/mcpServerConfig';
  import * as m from '$lib/paraglide/messages.js';

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);

  let { page, listDirection, registryPageWidth = '3xl' }: {
    page: ReturnType<typeof parseMcpPluginPage>;
    listDirection?: TabContentDirection;
    registryPageWidth?: AppPageContentWidth;
  } = $props();

  const catalog = mcpServerCatalogFor(bridge);
  const registry = mcpRegistryBrowserFor(bridge);
  const oauth = mcpOauthLoginFor(bridge);
  const servers = $derived(catalog.state.snapshot.servers);
  const serverConfigs = $derived(catalog.state.snapshot.configs);
  const isLoading = $derived(catalog.state.type === 'reading-config' || catalog.state.type === 'discovering'
    || (catalog.state.type === 'idle' && servers.length === 0));
  const loadFailed = $derived(catalog.state.type === 'config-failed' || catalog.state.type === 'discovery-failed');
  let searchQuery = $state('');
  let normalizedSearchQuery = $derived(searchQuery.trim().toLowerCase());
  let filteredServers = $derived(
    normalizedSearchQuery
      ? servers.filter((server) =>
          [server.name, server.tools.status?.authStatus].some((text) =>
            text?.toLowerCase().includes(normalizedSearchQuery),
          ),
        )
      : servers,
  );
  const selectedServer = $derived(page.type === 'server'
    ? servers.find((server) => server.name === page.name)
    : undefined);
  const registryServer = $derived(page.type === 'registry-server' ? registry.server(page) : undefined);
  const editingConfig = $derived(page.type === 'edit' ? serverConfigs[page.name] : undefined);

  onMount(() => { void catalog.ensureLoaded(); });

  async function reloadAfterConfigChange() {
    await bridge.mcpServerReload();
    catalog.invalidate();
    // 保存完成后允许退出编辑，不把远端目录发现算作保存的一部分。
    void catalog.refresh();
  }

  async function handleSaveServer(config: McpConfig) {
    try {
      await bridge.configValueWrite({
        keyPath: `mcp_servers.${config.name}`,
        value: serializeMcpConfig(config),
        mergeStrategy: 'replace',
      });
      await reloadAfterConfigChange();
    } catch (e) {
      console.error('Failed to save MCP server', e);
      sharedMessageStore.error(m.plugins_save_mcp_server_failed());
      throw e;
    }
  }

  /** 市场添加后直接进入服务详情；需要登录的远程服务立即打开浏览器授权。 */
  async function handleAddFromRegistry(config: McpConfig) {
    await handleSaveServer(config);
    if (config.transport === 'streamable_http') {
      try {
        const { data } = await bridge.mcpServerStatusList({ detail: 'toolsAndAuthOnly', serverName: config.name });
        if (data.find((entry) => entry.name === config.name)?.authStatus === 'notLoggedIn') void oauth.start(config.name);
      } catch (error) {
        console.error('查询 MCP 服务登录状态失败', error);
      }
    }
    appView.openPluginDetail('mcp', mcpPluginDetailKey({ type: 'server', name: config.name }));
  }

  function handleRemoveServer(server: McpServerItem) {
    if (!serverConfigs[server.name]) return;
    dialogStore.confirm({
      title: m.plugins_remove_mcp_server(),
      message: m.plugins_remove_mcp_server_confirm({ name: server.name }),
      confirmText: m.common_remove(),
      onConfirm: () => {
        removeServer(server.name);
      },
    });
  }

  async function removeServer(name: string) {
    try {
      await bridge.configValueWrite({
        keyPath: `mcp_servers.${name}`,
        value: null,
        mergeStrategy: 'replace',
      });
      await reloadAfterConfigChange();
      if (appView.current === AppViewType.Plugins && appView.activePluginTab === 'mcp'
        && appView.pluginDetail === mcpPluginDetailKey({ type: 'server', name })) {
        appView.closePluginDetail(true);
      }
    } catch (e) {
      console.error('Failed to remove MCP server', e);
      sharedMessageStore.error(m.plugins_remove_mcp_server_failed());
    }
  }

  async function handleToggleServer(server: McpServerItem, enabled: boolean) {
    const config = serverConfigs[server.name];
    if (!config) return;
    const previous = config.enabled;
    catalog.setEnabled(server.name, enabled, {
      type: enabled ? 'loading' : 'disabled', status: server.tools.status,
    });
    try {
      await bridge.configValueWrite({
        keyPath: `mcp_servers.${server.name}`,
        value: serializeMcpConfig({ ...config, enabled }),
        mergeStrategy: 'replace',
      });
      await reloadAfterConfigChange();
    } catch (e) {
      console.error('Failed to toggle MCP server', e);
      sharedMessageStore.error(m.plugins_toggle_mcp_server_failed());
      catalog.setEnabled(server.name, previous, server.tools);
    }
  }

  function openEdit(server: McpServerItem) {
    if (!serverConfigs[server.name]) return;
    appView.openPluginDetail('mcp', mcpPluginDetailKey({ type: 'edit', name: server.name }));
  }

  function openAdd() {
    appView.openPluginDetail('mcp', mcpPluginDetailKey({ type: 'new' }));
  }
</script>

{#if page.type === 'registry'}
  <McpRegistryBrowserPage browser={registry} configs={serverConfigs} />
{:else if page.type === 'registry-server'}
  {#if registryServer}
    {#key mcpPluginDetailKey(page)}
      <McpRegistryServerPage
        server={registryServer}
        configs={serverConfigs}
        width={registryPageWidth}
        onSave={handleAddFromRegistry}
      />
    {/key}
  {:else}
    <PluginPageScroll label={m.plugins_mcp_registry_title()} width={registryPageWidth}>
      <p role="alert" class="text-sm text-text-muted">{m.plugins_mcp_details_not_found()}</p>
    </PluginPageScroll>
  {/if}
{:else if page.type === 'new' || editingConfig}
  <McpEditor
    initialConfig={page.type === 'new' ? null : editingConfig}
    onClose={() => appView.navigateUp()}
    onSave={handleSaveServer}
  />
{:else if selectedServer}
  {@const server = selectedServer}
  {@const config = serverConfigs[server.name] ?? null}
  <McpServerDetails
    name={server.name}
    directory={server.tools}
    iconCache={server.iconCache}
    toggle={config ? {
      enabled: config.enabled,
      onChange: (enabled) => { void handleToggleServer(server, enabled); },
    } : null}
    onRetry={() => { void catalog.refreshServer(server.name); }}
    login={{
      state: oauth.state(server.name),
      onStart: () => { void oauth.start(server.name); },
      onReopen: () => oauth.reopen(server.name),
    }}
  >
    {#snippet actions()}{@render serverMenu(server)}{/snippet}
  </McpServerDetails>
{:else if page.type === 'list'}
  <div class="space-y-4">
    <PluginTabToolbar
      bind:value={searchQuery}
      placeholder={m.plugins_search_servers()}
    >
      {#snippet actions()}
        <IconButton size="xl" onclick={catalog.refresh} title={m.plugins_refresh_mcp_servers()}>
          <RefreshCw size={16} class={isLoading ? 'motion-safe:animate-spin' : ''} />
        </IconButton>
      {/snippet}
    </PluginTabToolbar>

    {#if catalog.state.type === 'config-failed' && servers.length > 0}
      <p role="alert" class="px-3 text-xs text-text-muted">{m.plugins_load_mcp_servers_failed()}</p>
    {/if}
    <PluginList label={m.plugins_tabs_mcp()} direction={listDirection}>
      {#if isLoading && servers.length === 0}
        {#each Array(5) as _, i (i)}
          <div class="h-14 animate-pulse rounded-list-row bg-surface-muted"></div>
        {/each}
      {:else if loadFailed && servers.length === 0}
        <div class="px-3 py-8 text-center text-sm text-text-muted">
          {m.plugins_load_mcp_servers_failed()}
        </div>
      {:else if filteredServers.length === 0}
        <div class="px-3 py-8 text-center text-sm text-text-muted">
          {normalizedSearchQuery ? m.plugins_no_matching_mcp_servers() : m.plugins_no_mcp_servers()}
        </div>
      {:else}
        {#each filteredServers as server (server.name)}
          {@const canEditConfig = Boolean(serverConfigs[server.name])}
          {@const isEnabled = serverConfigs[server.name]?.enabled !== false}
          <PluginListRow
            onclick={() => appView.openPluginDetail('mcp', mcpPluginDetailKey({ type: 'server', name: server.name }))}
            ariaLabel={m.plugins_mcp_open_details({ name: server.name })}
          >
            {#snippet leading()}
              <McpServerIcon status={server.tools.status} iconCache={server.iconCache} size={32} fallbackSize={20} class="text-text-muted" />
            {/snippet}

            <div class="min-w-0">
              <div class="truncate text-sm font-semibold text-text-primary">{server.name}</div>
              <div class="mt-1 flex items-center gap-3 text-xs text-text-muted">
                {#if server.tools.type === 'loading'}
                  <span class="inline-flex min-w-0 items-center gap-1" role="status">
                    <LoaderCircle size={11} class="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
                    <span class="truncate">{m.plugins_mcp_tools_loading()}</span>
                  </span>
                {:else if server.tools.type === 'failed'}
                  <span class="truncate" role="status">{m.plugins_mcp_details_tools_failed()}</span>
                {:else}
                  <span>{m.plugins_tools_count({ count: server.tools.type === 'ready' ? Object.keys(server.tools.status.tools).length : 0 })}</span>
                {/if}
              </div>
            </div>

            {#snippet trailing()}
              <div class="flex items-center gap-1">
                {#if server.tools.type === 'failed'}
                  <IconButton size="md" title={m.plugins_mcp_tools_retry_named({ name: server.name })}
                    onclick={() => { void catalog.refreshServer(server.name); }}>
                    <RefreshCw size={15} aria-hidden="true" />
                  </IconButton>
                {/if}
                <Switch
                  checked={isEnabled}
                  disabled={!canEditConfig}
                  label={m.plugins_toggle_mcp_server({ name: server.name })}
                  onChange={(checked: boolean) => handleToggleServer(server, checked)}
                />
                {@render serverMenu(server)}
              </div>
            {/snippet}
          </PluginListRow>
        {/each}
      {/if}
    </PluginList>
    <PluginAddFab onAdd={openAdd} />
  </div>
{:else if loadFailed}
  <p role="alert" class="text-sm text-text-muted">{m.plugins_load_mcp_servers_failed()}</p>
{:else if isLoading && page.type !== 'invalid'}
  <p role="status" class="text-sm text-text-muted">{m.plugins_mcp_details_loading()}</p>
{:else}
  <p role="alert" class="text-sm text-text-muted">{m.plugins_mcp_details_not_found()}</p>
{/if}

{#snippet serverMenu(server: McpServerItem)}
  {@const config = serverConfigs[server.name]}
  <McpServerActions
    canEdit={config !== undefined}
    canReload={config?.enabled !== false && server.tools.type !== 'loading'}
    onEdit={() => openEdit(server)}
    onRemove={() => handleRemoveServer(server)}
    onReload={() => { void catalog.refreshServer(server.name); }}
  />
{/snippet}
