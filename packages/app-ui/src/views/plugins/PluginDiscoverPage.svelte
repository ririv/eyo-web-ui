<script lang="ts">
  import { getContext, onMount, untrack } from 'svelte';
  import { ChevronRight, FolderOpen, GitBranch, Package, Star } from '@lucide/svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import SearchField from '$lib/components/controls/SearchField.svelte';
  import { BuildFeature, isFeatureEnabled } from '$lib/developmentFeatures';
  import { mcpPluginDetailKey } from '$lib/navigation/mcpPluginPage';
  import { isMcpRegistryServerConfigured } from '$lib/plugins/mcpRegistry';
  import { mcpRegistryBrowserFor } from '$lib/plugins/mcpRegistryBrowser.svelte';
  import { mcpServerCatalogFor } from '$lib/plugins/mcpServerCatalog.svelte';
  import {
    localMarketPluginRef, marketCard, marketSourceTitle, pluginMarketplace,
    type MarketplacePluginRef, type PluginMarketCard, type PluginMarketSource,
  } from '$lib/plugins/pluginMarketplace';
  import { pluginSearch, searchResultRef } from '$lib/plugins/pluginSearch.svelte';
  import { appView } from '$lib/stores/appState.svelte';
  import { APP_ACTION_CONTROL_MUTED_CLASS } from '$lib/styles/appControls';
  import type { TabContentDirection } from '$lib/navigation/tabContentMotion';
  import * as m from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime.js';
  import PluginList from './PluginList.svelte';
  import PluginListRow from './PluginListRow.svelte';
  import McpRegistryIcon from './McpRegistryIcon.svelte';
  import { marketplaceSourcesFor } from './marketplaceSources.svelte';
  import MarketplaceFeedback from './MarketplaceFeedback.svelte';

  const SECTION_LIMIT = 6;
  const marketplaceEnabled = isFeatureEnabled(BuildFeature.PluginMarketplace);

  let { query = $bindable(), revision, listDirection }: {
    query: string;
    revision: number;
    listDirection?: TabContentDirection;
  } = $props();

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const api = pluginMarketplace(bridge);
  const registry = mcpRegistryBrowserFor(bridge);
  const mcpCatalog = mcpServerCatalogFor(bridge);
  type Load = { type: 'loading' } | { type: 'empty' }
    | { type: 'ready'; source: PluginMarketSource; sources: PluginMarketSource[]; items: PluginMarketCard[] }
    | { type: 'failed'; message: string };
  let catalog = $state.raw<Load>({ type: 'loading' });
  const market = marketplaceSourcesFor(bridge);
  let generation = 0;
  const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);
  const searchTerm = $derived(query.trim());
  const searcher = pluginSearch(api.search);
  const searchView = $derived(searcher.view(searchTerm));
  const compactStars = $derived(new Intl.NumberFormat(getLocale(), { notation: 'compact', maximumFractionDigits: 1 }));

  type MarketPlugin = { ref: MarketplacePluginRef; marketTitle: string; plugin: PluginMarketCard };
  type Packages = { type: 'loading' } | { type: 'failed'; message: string } | { type: 'ready'; items: MarketPlugin[] };
  const marketTitles = $derived(new Map(catalog.type === 'ready'
    ? catalog.sources.map((source) => [source.id, marketSourceTitle(source)])
    : []));
  const packages = $derived.by((): Packages => {
    if (searchView.type === 'loading') return searchView;
    if (searchView.type === 'failed') return searchView;
    if (searchView.type === 'ready') {
      return { type: 'ready', items: searchView.results.filter(({ plugin }) => !plugin.installed).slice(0, SECTION_LIMIT)
        .map((result) => ({
          ref: searchResultRef(result),
          marketTitle: marketTitles.get(result.marketplacePath ?? result.marketplaceName) ?? result.marketplaceName,
          plugin: marketCard(result.plugin),
        })) };
    }
    if (catalog.type === 'failed' || catalog.type === 'loading') return catalog;
    if (catalog.type === 'empty') return { type: 'ready', items: [] };
    const { source, items } = catalog;
    return { type: 'ready', items: items.map((plugin) => ({
      ref: localMarketPluginRef(source, plugin.name), marketTitle: marketSourceTitle(source), plugin,
    })) };
  });

  const configured = $derived(Object.values(mcpCatalog.state.snapshot.configs));
  const registryList = $derived(registry.list);
  const servers = $derived(registryList.type === 'ready' || registryList.type === 'loading-more'
    ? registryList.servers
      .filter((server) => !isMcpRegistryServerConfigured(server, configured))
      .slice(0, SECTION_LIMIT)
      .map((server) => ({ server, sourceId: registryList.sourceId }))
    : []);

  async function reload() {
    const request = ++generation;
    try {
      const { sources, marketplaceLoadErrors } = await market.sync.sources();
      if (request !== generation) return;
      const source = sources[0];
      if (!source) {
        catalog = marketplaceLoadErrors.length
          ? { type: 'failed', message: marketplaceLoadErrors.map(({ message }) => message).join('\n') }
          : { type: 'empty' };
        return;
      }
      const { items } = await api.page(source.id, 'uninstalled', SECTION_LIMIT);
      if (request === generation) catalog = { type: 'ready', source, sources, items };
    } catch (error) {
      if (request === generation) catalog = { type: 'failed', message: errorMessage(error) };
    }
  }

  $effect(() => {
    if (!marketplaceEnabled) return;
    void revision;
    void market.revision;
    untrack(() => { void reload(); });
    return () => { generation++; };
  });

  onMount(() => {
    void mcpCatalog.ensureLoaded();
    registry.ensureLoaded();
  });

  $effect(() => {
    const next = searchTerm;
    void revision;
    void market.revision;
    const timer = setTimeout(() => {
      registry.search(next);
      if (marketplaceEnabled) void searcher.run(next);
    }, 300);
    return () => clearTimeout(timer);
  });

  function openRegistry() {
    appView.openPluginDetail('discover', mcpPluginDetailKey({ type: 'registry' }));
  }
</script>

<div class="space-y-6">
  <SearchField bind:value={query} placeholder={marketplaceEnabled ? m.plugins_discover_search() : m.plugins_mcp_registry_search()} />

  {#if marketplaceEnabled}
    <section class="space-y-2" aria-labelledby="plugins-discover-packages">
      {@render sectionHeader('plugins-discover-packages', m.plugins_tabs_apps(), () => appView.openPluginMarketplace())}
      <MarketplaceFeedback status={market.status} sync={market.sync} />
      <PluginList label={m.plugins_tabs_apps()} direction={listDirection}>
        {#if catalog.type === 'empty' && searchView.type === 'browse' && market.sync.active}
          {@render skeleton()}
        {:else if catalog.type === 'empty' && searchView.type === 'browse'}
          <div class="flex flex-col items-center gap-3 px-3 py-8 text-center">
            <p class="text-sm text-text-muted">{m.plugins_discover_market_guide()}</p>
            <div class="flex flex-wrap justify-center gap-2">
              <button type="button" class="touch-target inline-flex items-center gap-1.5 {APP_ACTION_CONTROL_MUTED_CLASS}"
                disabled={market.busy} onclick={market.addRepository}>
                <GitBranch size={14} aria-hidden="true" />{m.plugins_market_add_repository()}
              </button>
              <button type="button" class="touch-target inline-flex items-center gap-1.5 {APP_ACTION_CONTROL_MUTED_CLASS}"
                disabled={market.busy} onclick={() => void market.addDirectory()}>
                <FolderOpen size={14} aria-hidden="true" />{m.plugins_market_add_folder()}
              </button>
            </div>
          </div>
        {:else if packages.type === 'loading'}
          {@render skeleton()}
        {:else if packages.type === 'failed'}
          <p role="alert" class="selectable-content break-words px-3 py-6 text-sm text-danger">{packages.message}</p>
        {:else if packages.items.length === 0}
          <p class="px-3 py-6 text-center text-sm text-text-muted">
            {searchTerm ? m.plugins_market_no_packages() : m.plugins_discover_packages_all_installed()}
          </p>
        {:else}
          {#each packages.items as { ref, marketTitle, plugin } (JSON.stringify(ref))}
            <PluginListRow onclick={() => appView.openMarketplacePlugin(ref)}>
              {#snippet leading()}<Package size={20} />{/snippet}
              <span class="block truncate font-semibold text-text-primary">{plugin.displayName ?? plugin.name}</span>
              <span class="mt-1 block truncate text-xs text-text-muted">
                {plugin.shortDescription ?? m.plugins_market_source({ name: marketTitle })}
              </span>
            </PluginListRow>
          {/each}
        {/if}
      </PluginList>
    </section>
  {/if}

  <section class="space-y-2" aria-labelledby="plugins-discover-mcp">
    {@render sectionHeader('plugins-discover-mcp', m.plugins_tabs_mcp(), openRegistry)}
    <PluginList label={m.plugins_tabs_mcp()} direction={listDirection}>
      {#if registryList.type === 'idle' || registryList.type === 'loading'}
        {@render skeleton()}
      {:else if registryList.type === 'failed'}
        <div class="flex flex-col items-center gap-2 px-3 py-6 text-center text-sm text-text-muted">
          <p role="alert">{m.plugins_mcp_registry_load_failed()}</p>
          <button type="button" class="touch-target {APP_ACTION_CONTROL_MUTED_CLASS}" onclick={registry.reload}>
            {m.plugins_mcp_tools_retry()}
          </button>
        </div>
      {:else if servers.length === 0}
        <p class="px-3 py-6 text-center text-sm text-text-muted">
          {registry.query ? m.plugins_no_matching_mcp_servers() : m.plugins_discover_mcp_all_added()}
        </p>
      {:else}
        {#each servers as { server, sourceId } (server.name)}
          <PluginListRow
            onclick={() => appView.openPluginDetail('discover', mcpPluginDetailKey({
              type: 'registry-server', sourceId, name: server.name,
            }))}
          >
            {#snippet leading()}<McpRegistryIcon src={server.iconUrl} size={32} fallbackSize={20} class="text-text-muted" />{/snippet}
            <span class="block truncate text-sm font-semibold text-text-primary">{server.title}</span>
            {#if server.description}
              <span class="mt-1 block truncate text-xs text-text-muted">{server.description}</span>
            {/if}
            {#snippet trailing()}
              {#if server.githubStars !== null}
                <span class="inline-flex items-center gap-1 whitespace-nowrap text-xs" aria-hidden="true">
                  <Star size={12} />{compactStars.format(server.githubStars)}
                </span>
              {/if}
            {/snippet}
          </PluginListRow>
        {/each}
      {/if}
    </PluginList>
  </section>
</div>

{#snippet sectionHeader(id: string, title: string, viewAll: () => void)}
  <div class="flex items-center justify-between gap-2 px-1">
    <h2 {id} class="min-w-0 truncate text-sm font-semibold text-text-secondary">{title}</h2>
    <button
      type="button"
      class="touch-target inline-flex shrink-0 items-center gap-0.5 text-xs text-text-muted transition-colors hover:text-text-primary"
      aria-label={m.plugins_discover_view_all_named({ name: title })}
      onclick={viewAll}
    >
      {m.plugins_discover_view_all()}<ChevronRight size={14} aria-hidden="true" />
    </button>
  </div>
{/snippet}

{#snippet skeleton()}
  {#each Array(3) as _, i (i)}
    <div class="h-16 animate-pulse rounded-list-row bg-surface-muted"></div>
  {/each}
{/snippet}
