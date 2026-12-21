<script lang="ts">
  import { getContext, untrack } from 'svelte';
  import { FolderOpen, GitBranch, Package, Plus, RefreshCw, Trash2 } from '@lucide/svelte';
  import { ActionMenu, AppTabs, IconButton, type ActionMenuItem } from '@ririv/shared-kit-svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import {
    localMarketPluginRef, marketCard, marketSourceTitle, pluginMarketplace,
    type MarketplacePluginRef, type PluginMarketCard, type PluginMarketSource,
  } from '$lib/plugins/pluginMarketplace';
  import { pluginMarketBrowse } from '$lib/plugins/pluginMarketBrowse.svelte';
  import { pluginSearch, searchResultRef } from '$lib/plugins/pluginSearch.svelte';
  import { dialogStore } from '$lib/stores/dialogStore.svelte';
  import { appView } from '$lib/stores/appState.svelte';
  import { APP_ACTION_CONTROL_MUTED_CLASS, APP_PILL_TAB_CLASS } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';
  import PluginTabToolbar from './PluginTabToolbar.svelte';
  import PluginList from './PluginList.svelte';
  import PluginListRow from './PluginListRow.svelte';
  import { marketplaceSourcesFor } from './marketplaceSources.svelte';
  import MarketplaceFeedback from './MarketplaceFeedback.svelte';
  import { usePluginPageFloating } from './pluginPageFloating';

  const PAGE_SIZE = 30;

  let { query = $bindable(), revision }: { query: string; revision: number } = $props();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const api = pluginMarketplace(bridge);
  type Catalog = Awaited<ReturnType<typeof api.sources>>;
  type Load = { type: 'loading' } | { type: 'ready'; value: Catalog } | { type: 'failed'; message: string };
  let catalog = $state.raw<Load>({ type: 'loading' });
  const market = marketplaceSourcesFor(bridge);
  let generation = 0;
  const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);
  const searchTerm = $derived(query.trim());
  const searcher = pluginSearch(api.search);
  const searchView = $derived(searcher.view(searchTerm));

  type Group = { key: string; title: string; plugins: { ref: MarketplacePluginRef; plugin: PluginMarketCard }[] };
  const sources = $derived(catalog.type === 'ready' ? catalog.value.sources : []);
  const searchGroups = $derived.by((): Group[] => {
    if (searchView.type !== 'ready') return [];
    const titles = new Map(sources.map((source) => [source.id, marketSourceTitle(source)]));
    const byMarket = new Map<string, Group>();
    for (const result of searchView.results) {
      const key = result.marketplacePath ?? result.marketplaceName;
      const group = byMarket.get(key) ?? {
        key, title: titles.get(key) ?? result.marketplaceName, plugins: [],
      };
      group.plugins.push({ ref: searchResultRef(result), plugin: marketCard(result.plugin) });
      byMarket.set(key, group);
    }
    return [...byMarket.values()];
  });

  let selectedMarket = $state<string>();
  const marketTabs = $derived(sources.map((source) => ({ value: source.id, label: marketSourceTitle(source) })));
  const activeMarket = $derived(sources.find(({ id }) => id === selectedMarket) ?? sources[0]);
  const activeId = $derived(activeMarket?.id);
  const browse = pluginMarketBrowse((sourceId, cursor) => api.page(sourceId, 'all', PAGE_SIZE, cursor));
  const browsing = $derived(browse.state);
  const page = usePluginPageFloating();
  let moreButton = $state<HTMLButtonElement>();

  $effect(() => {
    const sourceId = activeId;
    if (!sourceId || searchTerm) return;
    untrack(() => { void browse.open(sourceId); });
    return () => { browse.cancel(); };
  });

  $effect(() => {
    const button = moreButton;
    const scroller = page?.scroller;
    if (!button || !scroller || browsing.type !== 'ready' || browsing.more.type !== 'idle') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void browse.loadMore();
    }, { root: scroller });
    observer.observe(button);
    return () => observer.disconnect();
  });

  $effect(() => {
    const next = searchTerm;
    void revision;
    void market.revision;
    const timer = setTimeout(() => void searcher.run(next), next ? 300 : 0);
    return () => clearTimeout(timer);
  });

  async function reload() {
    const request = ++generation;
    catalog = { type: 'loading' };
    try {
      const value = await market.sync.sources();
      if (request === generation) catalog = { type: 'ready', value };
    } catch (error) {
      if (request === generation) catalog = { type: 'failed', message: errorMessage(error) };
    }
  }

  $effect(() => {
    void revision;
    void market.revision;
    untrack(() => { void reload(); });
    return () => { generation++; };
  });

  let addMenuOpen = $state(false);
  let addTrigger = $state<HTMLButtonElement>();
  const addItems: ActionMenuItem[] = [
    { id: 'repository', label: m.plugins_market_add_repository(), icon: GitBranch, onSelect: market.addRepository },
    { id: 'directory', label: m.plugins_market_add_folder(), icon: FolderOpen, onSelect: () => void market.addDirectory() },
  ];

  function confirmRemove(source: PluginMarketSource) {
    dialogStore.confirm({
      title: m.plugins_market_remove(),
      message: m.plugins_market_remove_confirm({ name: marketSourceTitle(source) }),
      intent: 'danger',
      onConfirm: () => market.change(() => api.remove(source.name)),
    });
  }
</script>

{#snippet managedActions(source: PluginMarketSource)}
  {#if source.managed}
    <div class="flex shrink-0 items-center gap-1">
      {#if source.managed === 'git'}
        <IconButton size="lg" title={m.plugins_market_update()} disabled={market.busy} onclick={() => void market.change(() => api.upgrade(source.name))}>
          <RefreshCw size={15} />
        </IconButton>
      {/if}
      <IconButton size="lg" title={m.plugins_market_remove()} disabled={market.busy} onclick={() => confirmRemove(source)}>
        <Trash2 size={15} />
      </IconButton>
    </div>
  {/if}
{/snippet}

{#snippet refreshAction()}
  <IconButton size="xl" title={m.plugins_market_refresh()} disabled={market.busy} onclick={() => void reload()}>
    <RefreshCw size={16} />
  </IconButton>
{/snippet}

{#snippet row(ref: MarketplacePluginRef, plugin: PluginMarketCard)}
  <PluginListRow onclick={() => appView.openMarketplacePlugin(ref)}>
    {#snippet leading()}<Package size={20} />{/snippet}
    <span class="block truncate font-semibold text-text-primary">{plugin.displayName ?? plugin.name}</span>
    {#if plugin.shortDescription}
      <span class="block truncate text-xs text-text-muted">{plugin.shortDescription}</span>
    {/if}
    {#snippet trailing()}
      {#if plugin.installed}
        <span class="text-xs text-text-muted">{m.plugins_market_installed()}</span>
      {/if}
    {/snippet}
  </PluginListRow>
{/snippet}

<div class="space-y-4">
  <PluginTabToolbar bind:value={query} placeholder={m.plugins_market_search()} actions={refreshAction} />
  <div class="flex items-center gap-2">
    {#if activeMarket && marketTabs.length > 1 && !searchTerm}
      <AppTabs
        tabClass={APP_PILL_TAB_CLASS}
        indicatorClass="rounded-full"
        ariaLabel={m.plugins_market_switch()}
        class="scrollbar-hide min-w-0 flex-1"
        options={marketTabs}
        value={activeMarket.id}
        onChange={(value: string) => (selectedMarket = value)}
      />
    {:else}
      <div class="flex-1"></div>
    {/if}
    {#if activeMarket && !searchTerm}
      {@render managedActions(activeMarket)}
    {/if}
    <div class="flex shrink-0 items-center">
      <IconButton
        bind:element={addTrigger}
        size="lg"
        title={m.plugins_market_add()}
        ariaExpanded={addMenuOpen}
        disabled={market.busy}
        onclick={() => (addMenuOpen = !addMenuOpen)}
      >
        <Plus size={15} />
      </IconButton>
    </div>
  </div>
  <ActionMenu
    open={addMenuOpen}
    items={addItems}
    side="bottom"
    align="end"
    fitContentWidth
    exclude={[addTrigger]}
    triggerElement={addTrigger}
    onClose={() => (addMenuOpen = false)}
  />
  <MarketplaceFeedback status={market.status} sync={market.sync} />
  {#if catalog.type === 'loading'}
    <p role="status" class="text-sm text-text-muted">{m.plugins_package_loading()}</p>
  {:else if catalog.type === 'failed'}
    <p role="alert" class="selectable-content break-words text-sm text-danger">{catalog.message}</p>
  {:else}
    {#each catalog.value.marketplaceLoadErrors as { marketplacePath, message } (marketplacePath)}
      <p role="alert" class="selectable-content break-words text-sm text-danger">{message}</p>
    {/each}
    {#if sources.length === 0 && !searchTerm && !market.sync.active}
      <p class="text-sm text-text-muted">{m.plugins_market_empty()}</p>
    {/if}
    {#if searchView.type === 'loading'}
      <p role="status" class="text-sm text-text-muted">{m.plugins_package_loading()}</p>
    {:else if searchView.type === 'failed'}
      <p role="alert" class="selectable-content break-words text-sm text-danger">{searchView.message}</p>
    {:else if searchView.type === 'ready'}
      {#each searchGroups as group (group.key)}
        <section>
          <div class="flex items-center gap-2 px-1">
            <h2 class="min-w-0 truncate text-sm font-semibold text-text-secondary">{group.title}</h2>
          </div>
          <PluginList label={group.title}>
            {#each group.plugins as { ref, plugin } (JSON.stringify(ref))}
              {@render row(ref, plugin)}
            {/each}
          </PluginList>
        </section>
      {:else}
        <p class="text-sm text-text-muted">{m.plugins_market_no_packages()}</p>
      {/each}
    {:else if activeMarket}
      {#if browsing.type === 'idle' || browsing.sourceId !== activeMarket.id || browsing.type === 'loading'}
        <p role="status" class="text-sm text-text-muted">{m.plugins_package_loading()}</p>
      {:else if browsing.type === 'failed'}
        <p role="alert" class="selectable-content break-words text-sm text-danger">{browsing.message}</p>
      {:else}
        <PluginList label={marketSourceTitle(activeMarket)}>
          {#each browsing.items as plugin (plugin.id)}
            {@render row(localMarketPluginRef(activeMarket, plugin.name), plugin)}
          {:else}
            <p class="px-3 py-4 text-sm text-text-muted">{m.plugins_market_no_packages()}</p>
          {/each}
        </PluginList>
        {#if browsing.more.type === 'failed'}
          <p role="alert" class="selectable-content break-words text-sm text-danger">{browsing.more.message}</p>
        {/if}
        {#if browsing.nextCursor}
          <div class="flex justify-center">
            <button type="button" bind:this={moreButton} disabled={browsing.more.type === 'loading'}
              class="touch-target {APP_ACTION_CONTROL_MUTED_CLASS}" onclick={() => void browse.loadMore()}>
              {browsing.more.type === 'loading' ? m.plugins_package_loading() : m.archived_sessions_load_more()}
            </button>
          </div>
        {/if}
      {/if}
    {/if}
  {/if}
</div>
