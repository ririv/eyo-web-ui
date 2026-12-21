<script lang="ts" module>
  import type { Component } from 'svelte';
  import type { PageStackEntry } from '$lib/navigation/pageStack';

  export type SettingsDetailEntry = PageStackEntry & {
    title: () => string;
    content:
      | { type: 'models'; providerId: string | null }
      | { type: 'execution'; connection: { profileId: string | null } | null }
      | { type: 'phone-control-history' }
      | { type: 'page'; component: Component };
  };
</script>

<script lang="ts">
  import { OverlayScrollbar } from '@ririv/agent-ui';
  import PageHeader from '$lib/components/ui/PageHeader.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { APP_PAGE_CONTENT_INLINE_CLASS, APP_PAGE_CONTENT_WIDTH_CLASS } from '$lib/styles/appControls';
  import type { LayoutMode } from '$lib/viewport/layoutMode';
  import ExecutionProvidersPage from './pages/ExecutionProvidersPage.svelte';
  import ModelsPage from './pages/ModelsPage.svelte';
  import PhoneControlHistoryPage from './phoneControl/PhoneControlHistoryPage.svelte';

  let { page, layout, topEdge, onBack }: {
    page: SettingsDetailEntry;
    layout: LayoutMode;
    topEdge: 'screen' | 'panel';
    onBack: () => void;
  } = $props();
  let executionTitle = $state<string | null>(null);
  let scroll = $state<HTMLElement>();
  let content = $state<HTMLElement>();
  const scrollId = $props.id();
</script>

<PageHeader {layout} {topEdge} splitWidth="2xl" onBack={layout === 'stacked' || page.depth > 0 ? onBack : undefined}>
  {#snippet content()}
    <span class="font-medium text-text-primary">{executionTitle ?? page.title()}</span>
  {/snippet}
</PageHeader>
<div class="relative min-h-0 flex-1">
  <div
    id={scrollId}
    data-settings-detail-scroll
    bind:this={scroll}
    class="overlay-scrollbar-target h-full overflow-y-auto pb-10 {layout === 'split'
      ? 'pt-5'
      : 'pt-4'} {APP_PAGE_CONTENT_INLINE_CLASS}"
  >
    <div bind:this={content} class="mx-auto {APP_PAGE_CONTENT_WIDTH_CLASS['2xl']}">
      {#if page.content.type === 'models'}
        <ModelsPage presentation={{ type: 'settings', providerId: page.content.providerId }} />
      {:else if page.content.type === 'execution'}
        <ExecutionProvidersPage connection={page.content.connection} bind:detailTitle={executionTitle} />
      {:else if page.content.type === 'phone-control-history'}
        <PhoneControlHistoryPage />
      {:else}
        <page.content.component />
      {/if}
    </div>
  </div>
  <OverlayScrollbar container={scroll} {content} controls={scrollId} label={m.scrollbar_settings_detail()} />
</div>
