<script lang="ts">
  import { onMount } from 'svelte';
  import { LoaderCircle } from '@lucide/svelte';
  import { APP_ACTION_CONTROL_MUTED_CLASS } from '$lib/styles/appControls';
  import type { curatedSync } from './curatedSync.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import type { MarketStatus } from './marketplaceSources.svelte';

  let { status, sync }: { status: MarketStatus; sync: ReturnType<typeof curatedSync> } = $props();
  onMount(() => sync.observe());
</script>

{#snippet progress(label: string)}
  <p role="status" class="flex items-center gap-2 text-sm text-text-muted">
    <LoaderCircle size={15} class="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
    {label}
  </p>
{/snippet}

{#if sync.phase === 'checking'}
  {@render progress(m.plugins_market_sync_checking())}
{:else if sync.phase === 'downloading'}
  {@render progress(m.plugins_market_sync_downloading())}
{:else if sync.phase === 'updating'}
  {@render progress(m.plugins_market_sync_updating())}
{:else if sync.phase === 'failed' || sync.phase === 'unavailable'}
  <div class="flex items-center gap-3">
    <p role="alert" class="min-w-0 text-sm text-text-muted">
      {sync.phase === 'failed' ? m.plugins_market_sync_failed() : m.plugins_market_sync_unavailable()}
    </p>
    <button type="button" class="touch-target shrink-0 {APP_ACTION_CONTROL_MUTED_CLASS}" onclick={sync.retry}>
      {m.plugins_market_sync_retry()}
    </button>
  </div>
{/if}

{#if status.type === 'adding' || status.type === 'changing'}
  {@render progress(status.type === 'adding' ? m.plugins_market_adding() : m.plugins_market_working())}
{:else if status.type === 'failed'}
  <p role="alert" class="selectable-content whitespace-pre-wrap break-words text-sm text-danger">{status.message}</p>
{/if}
