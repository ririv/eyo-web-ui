<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { Check, LoaderCircle, Star } from '@lucide/svelte';
  import SearchField from '$lib/components/controls/SearchField.svelte';
  import { appView } from '$lib/stores/appState.svelte';
  import { mcpPluginDetailKey } from '$lib/navigation/mcpPluginPage';
  import { isMcpRegistryServerConfigured } from '$lib/plugins/mcpRegistry';
  import type { McpRegistryBrowser } from '$lib/plugins/mcpRegistryBrowser.svelte';
  import type { McpConfig } from '$lib/plugins/mcpServerConfig';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import { APP_ACTION_CONTROL_MUTED_CLASS } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime.js';
  import PluginList from './PluginList.svelte';
  import PluginListRow from './PluginListRow.svelte';
  import McpRegistryIcon from './McpRegistryIcon.svelte';
  import McpRegistrySourceTabs from './McpRegistrySourceTabs.svelte';

  let { browser, configs }: { browser: McpRegistryBrowser; configs: Record<string, McpConfig> } = $props();

  let searchQuery = $state(untrack(() => browser.query));
  const list = $derived(browser.list);
  const installed = $derived(Object.values(configs));
  const compactStars = $derived(new Intl.NumberFormat(getLocale(), { notation: 'compact', maximumFractionDigits: 1 }));
  const exactStars = $derived(new Intl.NumberFormat(getLocale()));

  onMount(() => browser.ensureLoaded());

  $effect(() => {
    const next = searchQuery.trim();
    const timer = setTimeout(() => browser.search(next), 300);
    return () => clearTimeout(timer);
  });

  async function loadMore() {
    try {
      await browser.loadMore();
    } catch {
      sharedMessageStore.error(m.plugins_mcp_registry_load_failed());
    }
  }
</script>

<div class="space-y-4">
  <SearchField bind:value={searchQuery} placeholder={m.plugins_mcp_registry_search()} />
  <McpRegistrySourceTabs {browser} />

  <PluginList label={m.plugins_mcp_registry_title()}>
    {#if list.type === 'idle' || list.type === 'loading'}
      {#each Array(6) as _, i (i)}
        <div class="h-16 animate-pulse rounded-list-row bg-surface-muted"></div>
      {/each}
    {:else if list.type === 'failed'}
      <div class="flex flex-col items-center gap-2 px-3 py-8 text-center text-sm text-text-muted">
        <p role="alert">{m.plugins_mcp_registry_load_failed()}</p>
        <p class="selectable-content max-w-full break-words text-xs">{browser.source.baseUrl}</p>
        <button type="button" class="touch-target {APP_ACTION_CONTROL_MUTED_CLASS}" onclick={browser.reload}>
          {m.plugins_mcp_tools_retry()}
        </button>
      </div>
    {:else if list.servers.length === 0}
      <div class="px-3 py-8 text-center text-sm text-text-muted">
        {browser.query ? m.plugins_no_matching_mcp_servers() : m.plugins_mcp_registry_empty()}
      </div>
    {:else}
      {#each list.servers as server (mcpPluginDetailKey({ type: 'registry-server', sourceId: list.sourceId, name: server.name }))}
        {@const detail = mcpPluginDetailKey({ type: 'registry-server', sourceId: list.sourceId, name: server.name })}
        {@const configured = isMcpRegistryServerConfigured(server, installed)}
        {@const stars = server.githubStars}
        {@const starsLabel = stars === null ? null : m.plugins_mcp_registry_github_stars({ count: exactStars.format(stars) })}
        <PluginListRow
          onclick={() => appView.openPluginDetail('discover', detail)}
          ariaLabel={starsLabel === null ? server.title : `${server.title} · ${starsLabel}`}
        >
          {#snippet leading()}
            <McpRegistryIcon src={server.iconUrl} size={32} fallbackSize={20} class="text-text-muted" />
          {/snippet}

          <div class="min-w-0">
            <div class="truncate text-sm font-semibold text-text-primary">{server.title}</div>
            {#if server.description}
              <div class="mt-1 truncate text-xs text-text-muted">{server.description}</div>
            {/if}
          </div>

          {#snippet trailing()}
            {#if stars !== null || configured}
              <div class="flex shrink-0 flex-col items-end gap-1 whitespace-nowrap text-xs text-text-muted">
                {#if stars !== null && starsLabel !== null}
                  <span title={starsLabel} aria-hidden="true" class="inline-flex items-center gap-1">
                    <Star size={12} />{compactStars.format(stars)}
                  </span>
                {/if}
                {#if configured}
                  <span class="inline-flex items-center gap-1">
                    <Check size={13} aria-hidden="true" />{m.plugins_mcp_registry_added()}
                  </span>
                {/if}
              </div>
            {/if}
          {/snippet}
        </PluginListRow>
      {/each}
    {/if}
  </PluginList>

  {#if (list.type === 'ready' && list.nextCursor) || list.type === 'loading-more'}
    <div class="flex justify-center">
      <button
        type="button"
        class="touch-target inline-flex items-center gap-1.5 {APP_ACTION_CONTROL_MUTED_CLASS}"
        disabled={list.type === 'loading-more'}
        onclick={loadMore}
      >
        {#if list.type === 'loading-more'}
          <LoaderCircle size={13} class="motion-safe:animate-spin" aria-hidden="true" />
        {/if}
        {m.archived_sessions_load_more()}
      </button>
    </div>
  {/if}
</div>
